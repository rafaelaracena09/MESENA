const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieSession = require("cookie-session");
const multer = require("multer");
const bcrypt = require("bcryptjs");

const C = require("./config");
const db = require("./db");
const { quote, METHODS } = require("./fees");
const paypal = require("./paypal");

const app = express();
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const plusMin = (m) => new Date(Date.now() + m * 60000).toISOString();

app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://www.paypal.com", "https://*.paypal.com", "https://*.paypalobjects.com"],
      frameSrc: ["https://*.paypal.com", "https://www.paypal.com"],
      connectSrc: ["'self'", "https://*.paypal.com", "https://*.paypalobjects.com"],
      imgSrc: ["'self'", "data:", "blob:", "https://*.paypal.com", "https://*.paypalobjects.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(cookieSession({
  name: "mecenas",
  secret: C.SESSION_SECRET,
  httpOnly: true,
  sameSite: "lax",
  secure: C.NODE_ENV === "production",
  maxAge: 30 * 24 * 3600 * 1000,
}));

// El webhook necesita el cuerpo crudo
app.post("/api/paypal/webhook", express.raw({ type: "*/*", limit: "1mb" }), async (req, res) => {
  try {
    const event = JSON.parse(req.body.toString("utf8"));
    if (!(await paypal.verifyWebhook(req.headers, event))) return res.status(400).end();
    const r = event.resource || {};
    if (event.event_type === "PAYMENT.CAPTURE.REFUNDED" || event.event_type === "PAYMENT.CAPTURE.REVERSED") {
      const orderId = r.supplementary_data?.related_ids?.order_id;
      const p = orderId && db.prepare("SELECT * FROM payments WHERE paypal_order_id=?").get(orderId);
      if (p) {
        db.prepare("UPDATE payments SET status='refunded' WHERE id=?").run(p.id);
        db.prepare("UPDATE bills SET status='verified', reserved_by=NULL, reserved_until=NULL WHERE id=? AND status='funded'").run(p.bill_id);
      }
    }
    res.json({ ok: true });
  } catch (e) {
    console.error("webhook", e.message);
    res.status(500).end();
  }
});

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "..", "public"), { maxAge: "1h" }));

// ---------- utilidades
const fail = (res, code, status = 400) => res.status(status).json({ error: code });
const me = (req) => (req.session?.uid ? db.prepare("SELECT id,name,email,city,is_admin FROM users WHERE id=?").get(req.session.uid) : null);
const auth = (req, res, next) => { const u = me(req); if (!u) return fail(res, "auth_required", 401); req.user = u; next(); };
const admin = (req, res, next) => { const u = me(req); if (!u?.is_admin) return fail(res, "forbidden", 403); req.user = u; next(); };
const shortName = (n) => { const p = String(n).trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
const releaseExpired = () => {
  const t = now();
  const stale = db.prepare("SELECT id FROM payments WHERE status IN ('created','awaiting_transfer') AND bill_id IN (SELECT id FROM bills WHERE reserved_until < ?)").all(t);
  for (const s of stale) db.prepare("UPDATE payments SET status='cancelled' WHERE id=?").run(s.id);
  db.prepare("UPDATE bills SET reserved_by=NULL, reserved_until=NULL WHERE reserved_until < ?").run(t);
};
const publicBill = (b) => ({
  id: b.id, name: shortName(b.owner_name), city: b.owner_city, type: b.bill_type, issuer: b.issuer,
  account: b.account_ref.replace(/.(?=.{4})/g, "•"), amount_cents: b.amount_cents, due_date: b.due_date,
  message: b.message, has_sample: !!b.sample_path,
});

const upload = multer({
  storage: multer.diskStorage({
    destination: path.join(C.DATA_DIR, "uploads"),
    filename: (req, f, cb) => cb(null, uid() + (path.extname(f.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "") || "")),
  }),
  limits: { fileSize: C.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, f, cb) => cb(null, ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(f.mimetype)),
});
const sendFile = (res, p, mime) => { res.type(mime); res.set("Cache-Control", "private, max-age=300"); res.sendFile(path.join(C.DATA_DIR, "uploads", path.basename(p))); };

// ---------- configuración pública
app.get("/api/config", (req, res) => res.json({
  paypalMode: C.PAYPAL_MODE,
  paypalClientId: C.PAYPAL_MODE === "mock" ? null : C.PAYPAL_CLIENT_ID,
  paypalSdkParams: C.PAYPAL_SDK_PARAMS,
  cryptoNetworks: Object.keys(C.CRYPTO_WALLETS),
  usdToSar: C.USD_TO_SAR,
  maxBillCents: C.MAX_BILL_CENTS,
  methods: Object.fromEntries(Object.entries(METHODS).filter(([k]) => k === "usd" || Object.keys(C.CRYPTO_WALLETS).length).map(([k, v]) => [k, v.label])),
}));

// ---------- cuentas
const authLimit = rateLimit({ windowMs: 15 * 60000, limit: 30, standardHeaders: true, legacyHeaders: false });
app.post("/api/auth/register", authLimit, (req, res) => {
  const { name, email, password, city } = req.body || {};
  if (!name || !email || !password || String(password).length < 8 || !/^\S+@\S+\.\S+$/.test(email)) return fail(res, "invalid_fields");
  const e = String(email).trim().toLowerCase();
  if (db.prepare("SELECT 1 FROM users WHERE email=?").get(e)) return fail(res, "email_taken", 409);
  const id = uid();
  const first = db.prepare("SELECT COUNT(*) n FROM users").get().n === 0; // el primer usuario es administrador
  db.prepare("INSERT INTO users (id,name,email,city,pass_hash,is_admin) VALUES (?,?,?,?,?,?)")
    .run(id, String(name).trim().slice(0, 80), e, String(city || "").trim().slice(0, 80), bcrypt.hashSync(String(password), 10), first ? 1 : 0);
  req.session.uid = id;
  res.json({ user: me(req) });
});
app.post("/api/auth/login", authLimit, (req, res) => {
  const { email, password } = req.body || {};
  const u = db.prepare("SELECT * FROM users WHERE email=?").get(String(email || "").trim().toLowerCase());
  if (!u || !bcrypt.compareSync(String(password || ""), u.pass_hash)) return fail(res, "bad_credentials", 401);
  req.session.uid = u.id;
  res.json({ user: me(req) });
});
app.post("/api/auth/logout", (req, res) => { req.session = null; res.json({ ok: true }); });
app.get("/api/me", (req, res) => res.json({ user: me(req) }));

// ---------- feed y facturas
app.get("/api/feed", auth, (req, res) => {
  releaseExpired();
  const rows = db.prepare(`SELECT b.*, u.name owner_name, u.city owner_city FROM bills b JOIN users u ON u.id=b.user_id
    WHERE b.status='verified' AND b.user_id<>? AND (b.reserved_until IS NULL OR b.reserved_by=?)
    ORDER BY b.due_date ASC LIMIT 50`).all(req.user.id, req.user.id);
  res.json({ bills: rows.map(publicBill) });
});

app.post("/api/bills", auth, (req, res) => upload.single("file")(req, res, (err) => {
  if (err) return fail(res, err.code === "LIMIT_FILE_SIZE" ? "file_too_large" : "upload_failed");
  const f = req.file, b = req.body || {};
  const cents = Math.round(Number(b.amount) * 100);
  const bad = !f || !b.bill_type || !b.issuer || !b.account_ref || !b.due_date || !(cents > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(b.due_date);
  if (bad) { if (f) fs.unlink(f.path, () => {}); return fail(res, f ? "invalid_fields" : "file_required"); }
  if (cents > C.MAX_BILL_CENTS) { fs.unlink(f.path, () => {}); return fail(res, "amount_too_high"); }
  const id = uid();
  db.prepare(`INSERT INTO bills (id,user_id,bill_type,issuer,account_ref,amount_cents,due_date,message,file_path,file_mime)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, req.user.id, String(b.bill_type).slice(0, 40), String(b.issuer).slice(0, 80),
    String(b.account_ref).slice(0, 60), cents, b.due_date, String(b.message || "").slice(0, 200), f.filename, f.mimetype);
  res.json({ id });
}));

app.get("/api/bills/mine", auth, (req, res) => {
  const rows = db.prepare("SELECT id,bill_type,issuer,account_ref,amount_cents,due_date,status,review_notes,issuer_payment_ref,created_at FROM bills WHERE user_id=? ORDER BY created_at DESC").all(req.user.id);
  res.json({ bills: rows });
});

app.get("/api/bills/:id/sample", auth, (req, res) => {
  const b = db.prepare("SELECT * FROM bills WHERE id=?").get(req.params.id);
  if (!b?.sample_path) return fail(res, "not_found", 404);
  const visible = ["verified", "funded", "paid_to_issuer"].includes(b.status) || b.user_id === req.user.id || req.user.is_admin;
  if (!visible) return fail(res, "not_found", 404);
  sendFile(res, b.sample_path, b.sample_mime);
});
app.get("/api/bills/:id/file", auth, (req, res) => {
  const b = db.prepare("SELECT * FROM bills WHERE id=?").get(req.params.id);
  if (!b || (b.user_id !== req.user.id && !req.user.is_admin)) return fail(res, "not_found", 404);
  sendFile(res, b.file_path, b.file_mime);
});

// ---------- pagos
app.get("/api/quote/:billId", auth, (req, res) => {
  const b = db.prepare("SELECT amount_cents FROM bills WHERE id=? AND status='verified'").get(req.params.billId);
  if (!b) return fail(res, "not_found", 404);
  const out = {};
  for (const m of Object.keys(METHODS)) out[m] = quote(b.amount_cents, m);
  res.json(out);
});

function reserve(billId, userId, minutes) {
  releaseExpired();
  const r = db.prepare(`UPDATE bills SET reserved_by=?, reserved_until=? WHERE id=? AND status='verified' AND user_id<>?
    AND (reserved_until IS NULL OR reserved_by=?)`).run(userId, plusMin(minutes), billId, userId, userId);
  return r.changes === 1;
}

app.post("/api/orders", auth, async (req, res) => {
  const { billId, method, network } = req.body || {};
  if (!METHODS[method]) return fail(res, "invalid_method");
  if (method === "crypto" && !C.CRYPTO_WALLETS[network]) return fail(res, "invalid_network");
  const bill = db.prepare("SELECT * FROM bills WHERE id=?").get(billId);
  if (!bill || !reserve(billId, req.user.id, method === "crypto" ? C.CRYPTO_RESERVE_MINUTES : C.RESERVE_MINUTES)) return fail(res, "bill_unavailable", 409);
  const q = quote(bill.amount_cents, method);
  const pid = uid();
  db.prepare("INSERT INTO payments (id,bill_id,payer_id,method,bill_cents,fee_cents,proc_cents,total_cents,status) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(pid, bill.id, req.user.id, method, q.bill_cents, q.fee_cents, q.proc_cents, q.total_cents, method === "crypto" ? "awaiting_transfer" : "created");
  if (method === "crypto") {
    db.prepare("UPDATE payments SET funding_source=? WHERE id=?").run(network, pid);
    return res.json({ paymentId: pid, quote: q, network, address: C.CRYPTO_WALLETS[network], expiresAt: plusMin(C.CRYPTO_RESERVE_MINUTES) });
  }
  try {
    const order = await paypal.createOrder({ paymentId: pid, bill, q });
    db.prepare("UPDATE payments SET paypal_order_id=? WHERE id=?").run(order.id, pid);
    res.json({ paymentId: pid, orderId: order.id, quote: q });
  } catch (e) {
    console.error("createOrder", e.message, e.details || "");
    db.prepare("UPDATE payments SET status='failed' WHERE id=?").run(pid);
    db.prepare("UPDATE bills SET reserved_by=NULL, reserved_until=NULL WHERE id=?").run(bill.id);
    fail(res, "paypal_error", 502);
  }
});

app.post("/api/orders/:orderId/capture", auth, async (req, res) => {
  const p = db.prepare("SELECT * FROM payments WHERE paypal_order_id=? AND payer_id=?").get(req.params.orderId, req.user.id);
  if (!p) return fail(res, "not_found", 404);
  if (p.status === "captured") return res.json({ ok: true, paymentId: p.id });
  try {
    const c = await paypal.captureOrder(p.paypal_order_id);
    const okAmount = !c.amount || Math.round(Number(c.amount) * 100) === p.total_cents;
    if (c.status !== "COMPLETED" || !okAmount) throw new Error(`captura ${c.status} ${c.amount}`);
    db.transaction(() => {
      db.prepare("UPDATE payments SET status='captured', paypal_capture_id=?, funding_source=?, captured_at=? WHERE id=?").run(c.captureId, c.fundingSource, now(), p.id);
      db.prepare("UPDATE bills SET status='funded', reserved_by=NULL, reserved_until=NULL WHERE id=?").run(p.bill_id);
    })();
    res.json({ ok: true, paymentId: p.id, captureId: c.captureId });
  } catch (e) {
    console.error("capture", e.message, e.details || "");
    db.prepare("UPDATE payments SET status='failed' WHERE id=?").run(p.id);
    db.prepare("UPDATE bills SET reserved_by=NULL, reserved_until=NULL WHERE id=?").run(p.bill_id);
    fail(res, "capture_failed", 502);
  }
});

app.post("/api/payments/:id/cancel", auth, (req, res) => {
  const p = db.prepare("SELECT * FROM payments WHERE id=? AND payer_id=? AND status IN ('created','awaiting_transfer')").get(req.params.id, req.user.id);
  if (!p) return fail(res, "not_found", 404);
  db.prepare("UPDATE payments SET status='cancelled' WHERE id=?").run(p.id);
  db.prepare("UPDATE bills SET reserved_by=NULL, reserved_until=NULL WHERE id=? AND reserved_by=?").run(p.bill_id, req.user.id);
  res.json({ ok: true });
});

app.post("/api/payments/:id/crypto-tx", auth, (req, res) => {
  const tx = String(req.body?.txHash || "").trim();
  if (!/^[A-Za-z0-9]{20,120}$/.test(tx)) return fail(res, "invalid_tx");
  const p = db.prepare("SELECT * FROM payments WHERE id=? AND payer_id=? AND method='crypto' AND status='awaiting_transfer'").get(req.params.id, req.user.id);
  if (!p) return fail(res, "not_found", 404);
  db.prepare("UPDATE payments SET status='pending_confirmation', paypal_capture_id=? WHERE id=?").run(tx, p.id);
  // la factura queda reservada hasta que el administrador confirme la transacción
  db.prepare("UPDATE bills SET reserved_until=? WHERE id=?").run(plusMin(7 * 24 * 60), p.bill_id);
  res.json({ ok: true });
});

app.get("/api/payments/mine", auth, (req, res) => {
  const rows = db.prepare(`SELECT p.id,p.method,p.funding_source,p.bill_cents,p.fee_cents,p.proc_cents,p.total_cents,p.status,p.created_at,p.paypal_capture_id,
    b.issuer,b.bill_type,b.status bill_status,b.issuer_payment_ref,u.name owner_name FROM payments p JOIN bills b ON b.id=p.bill_id JOIN users u ON u.id=b.user_id
    WHERE p.payer_id=? AND p.status IN ('captured','pending_confirmation','refunded') ORDER BY p.created_at DESC`).all(req.user.id);
  res.json({ payments: rows.map((r) => ({ ...r, owner_name: shortName(r.owner_name), service_cents: r.fee_cents + r.proc_cents })) });
});

// ---------- administración
app.get("/api/admin/bills", admin, (req, res) => {
  const st = String(req.query.status || "pending_review");
  const rows = db.prepare(`SELECT b.*, u.name owner_name, u.email owner_email, u.city owner_city FROM bills b JOIN users u ON u.id=b.user_id
    WHERE b.status=? ORDER BY b.created_at ASC LIMIT 200`).all(st);
  res.json({ bills: rows.map(({ file_path, sample_path, ...r }) => ({ ...r, has_sample: !!sample_path })) });
});
app.post("/api/admin/bills/:id/review", admin, (req, res) => {
  const { approve, notes, useOriginalAsSample } = req.body || {};
  const b = db.prepare("SELECT * FROM bills WHERE id=? AND status IN ('pending_review','rejected')").get(req.params.id);
  if (!b) return fail(res, "not_found", 404);
  if (approve && useOriginalAsSample && b.file_mime.startsWith("image/")) {
    db.prepare("UPDATE bills SET sample_path=?, sample_mime=? WHERE id=?").run(b.file_path, b.file_mime, b.id);
  }
  db.prepare("UPDATE bills SET status=?, review_notes=?, reviewed_by=?, reviewed_at=? WHERE id=?")
    .run(approve ? "verified" : "rejected", String(notes || "").slice(0, 300), req.user.id, now(), b.id);
  res.json({ ok: true });
});
app.post("/api/admin/bills/:id/sample", admin, (req, res) => upload.single("file")(req, res, (err) => {
  if (err || !req.file || !req.file.mimetype.startsWith("image/")) return fail(res, "upload_failed");
  db.prepare("UPDATE bills SET sample_path=?, sample_mime=? WHERE id=?").run(req.file.filename, req.file.mimetype, req.params.id);
  res.json({ ok: true });
}));
app.post("/api/admin/bills/:id/paid", admin, (req, res) => {
  const ref = String(req.body?.reference || "").trim();
  if (!ref) return fail(res, "invalid_fields");
  const r = db.prepare("UPDATE bills SET status='paid_to_issuer', issuer_payment_ref=?, issuer_paid_at=? WHERE id=? AND status='funded'").run(ref.slice(0, 80), now(), req.params.id);
  if (!r.changes) return fail(res, "not_found", 404);
  res.json({ ok: true });
});
app.get("/api/admin/crypto", admin, (req, res) => {
  const rows = db.prepare(`SELECT p.*, b.issuer, u.email payer_email FROM payments p JOIN bills b ON b.id=p.bill_id JOIN users u ON u.id=p.payer_id
    WHERE p.method='crypto' AND p.status='pending_confirmation' ORDER BY p.created_at ASC`).all();
  res.json({ payments: rows.map((r) => ({ ...r, address: C.CRYPTO_WALLETS[r.funding_source] || "" })) });
});
app.post("/api/admin/payments/:id/crypto", admin, (req, res) => {
  const ok = !!req.body?.confirm;
  const p = db.prepare("SELECT * FROM payments WHERE id=? AND method='crypto' AND status='pending_confirmation'").get(req.params.id);
  if (!p) return fail(res, "not_found", 404);
  db.transaction(() => {
    db.prepare("UPDATE payments SET status=?, captured_at=? WHERE id=?").run(ok ? "captured" : "failed", ok ? now() : null, p.id);
    db.prepare(`UPDATE bills SET ${ok ? "status='funded'," : ""} reserved_by=NULL, reserved_until=NULL WHERE id=?`).run(p.bill_id);
  })();
  res.json({ ok: true });
});
app.get("/api/admin/summary", admin, (req, res) => {
  const s = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(bill_cents),0) bills, COALESCE(SUM(fee_cents),0) fees, COALESCE(SUM(proc_cents),0) proc, COALESCE(SUM(total_cents),0) total
    FROM payments WHERE status='captured'`).get();
  const c = Object.fromEntries(db.prepare("SELECT status, COUNT(*) n FROM bills GROUP BY status").all().map((r) => [r.status, r.n]));
  res.json({ payments: s, bills: c });
});

app.use("/api", (req, res) => fail(res, "not_found", 404));
app.use((req, res) => res.sendFile(path.join(__dirname, "..", "public", "index.html")));

if (require.main === module) {
  app.listen(C.PORT, () => console.log(`Mecenas en http://localhost:${C.PORT} (PayPal: ${C.PAYPAL_MODE})`));
}
module.exports = app;
