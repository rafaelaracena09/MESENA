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
const pool = require("./pool");
const shop = require("./shop");
if (C.DONATION_BTC_ADDRESS) C.DONATION_LINKS["Bitcoin (BTC)"] = "bitcoin:" + C.DONATION_BTC_ADDRESS;
if (C.DONATION_ETH_ADDRESS) C.DONATION_LINKS["Ethereum (ETH)"] = "ethereum:" + C.DONATION_ETH_ADDRESS;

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
app.use(express.static(path.join(__dirname, "..", "public"), {
  maxAge: "1h",
  // el HTML y el service worker siempre se revalidan para que una versión nueva llegue enseguida
  setHeaders: (res, p) => { if (/\.(html|webmanifest)$|sw\.js$/.test(p)) res.setHeader("Cache-Control", "no-cache"); },
}));

// ---------- utilidades
const fail = (res, code, status = 400) => res.status(status).json({ error: code });
const USER_COLS = "id,name,email,city,country,phone,bio,lang,role,anon_default,is_admin,created_at";
const me = (req) => (req.session?.uid ? db.prepare(`SELECT ${USER_COLS} FROM users WHERE id=?`).get(req.session.uid) : null);
const ROLES = ["patron", "requester", "both"];
const LANGS = ["en", "ar", "pt", "fr"];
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
  message: b.message, has_sample: !!b.sample_path, need_level: b.need_level, household_size: b.household_size,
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
  billTypes: pool.BILL_TYPES,
  donationLinks: C.DONATION_LINKS,
  donationWallets: Object.keys(C.DONATION_LINKS).length ? {} : C.DONATION_WALLETS,
  operator: C.OPERATOR_NAME,
  poolFeeRate: C.POOL_FEE_RATE,
  minDonationCents: C.MIN_DONATION_CENTS,
  nextDistribution: pool.nextDistribution(),
  languages: LANGS,
  methods: Object.fromEntries(Object.entries(METHODS).filter(([k]) => k === "usd" || Object.keys(C.CRYPTO_WALLETS).length).map(([k, v]) => [k, v.label])),
}));

// ---------- cuentas
const authLimit = rateLimit({ windowMs: 15 * 60000, limit: 30, standardHeaders: true, legacyHeaders: false });
app.post("/api/auth/register", authLimit, (req, res) => {
  const { name, email, password, city, country, role, lang } = req.body || {};
  if (!name || !email || !password || String(password).length < 8 || !/^\S+@\S+\.\S+$/.test(email)) return fail(res, "invalid_fields");
  const e = String(email).trim().toLowerCase();
  if (db.prepare("SELECT 1 FROM users WHERE email=?").get(e)) return fail(res, "email_taken", 409);
  const id = uid();
  // Con ADMIN_EMAILS definido, solo esos correos son administradores; si no, el primer usuario registrado.
  const isAdmin = C.ADMIN_EMAILS.length ? C.ADMIN_EMAILS.includes(e) : db.prepare("SELECT COUNT(*) n FROM users").get().n === 0;
  db.prepare("INSERT INTO users (id,name,email,city,country,role,lang,pass_hash,is_admin) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(id, String(name).trim().slice(0, 80), e, String(city || "").trim().slice(0, 80), String(country || "").trim().slice(0, 60),
      ROLES.includes(role) ? role : "both", LANGS.includes(lang) ? lang : "", bcrypt.hashSync(String(password), 10), isAdmin ? 1 : 0);
  req.session.uid = id;
  res.json({ user: me(req) });
});
app.post("/api/auth/login", authLimit, (req, res) => {
  const { email, password } = req.body || {};
  const u = db.prepare("SELECT * FROM users WHERE email=?").get(String(email || "").trim().toLowerCase());
  if (!u || !bcrypt.compareSync(String(password || ""), u.pass_hash)) return fail(res, "bad_credentials", 401);
  if (C.ADMIN_EMAILS.includes(u.email) && !u.is_admin) db.prepare("UPDATE users SET is_admin=1 WHERE id=?").run(u.id);
  req.session.uid = u.id;
  res.json({ user: me(req) });
});
app.post("/api/auth/logout", (req, res) => { req.session = null; res.json({ ok: true }); });
app.get("/api/me", (req, res) => res.json({ user: me(req) }));

// ---------- perfil
const profileStats = (id) => ({
  bills_posted: db.prepare("SELECT COUNT(*) n FROM bills WHERE user_id=?").get(id).n,
  bills_helped: db.prepare("SELECT COUNT(*) n FROM bills WHERE user_id=? AND status IN ('funded','paid_to_issuer')").get(id).n,
  received_cents: db.prepare("SELECT COALESCE(SUM(amount_cents),0) c FROM bills WHERE user_id=? AND status IN ('funded','paid_to_issuer')").get(id).c,
  paid_count: db.prepare("SELECT COUNT(*) n FROM payments WHERE payer_id=? AND status='captured' AND method<>'pool'").get(id).n,
  paid_cents: db.prepare("SELECT COALESCE(SUM(bill_cents),0) c FROM payments WHERE payer_id=? AND status='captured' AND method<>'pool'").get(id).c,
  donated_count: db.prepare("SELECT COUNT(*) n FROM donations WHERE user_id=? AND status='confirmed'").get(id).n,
  donated_cents: db.prepare("SELECT COALESCE(SUM(amount_cents),0) c FROM donations WHERE user_id=? AND status='confirmed'").get(id).c,
});
app.get("/api/profile", auth, (req, res) => res.json({ user: req.user, stats: profileStats(req.user.id) }));
app.put("/api/profile", auth, (req, res) => {
  const b = req.body || {};
  const name = String(b.name ?? req.user.name).trim();
  if (!name) return fail(res, "invalid_fields");
  db.prepare("UPDATE users SET name=?, city=?, country=?, phone=?, bio=?, lang=?, role=?, anon_default=? WHERE id=?").run(
    name.slice(0, 80), String(b.city ?? "").trim().slice(0, 80), String(b.country ?? "").trim().slice(0, 60),
    String(b.phone ?? "").trim().slice(0, 30), String(b.bio ?? "").trim().slice(0, 400),
    LANGS.includes(b.lang) ? b.lang : "", ROLES.includes(b.role) ? b.role : "both", b.anon_default ? 1 : 0, req.user.id);
  res.json({ user: me(req), stats: profileStats(req.user.id) });
});
app.post("/api/profile/password", auth, authLimit, (req, res) => {
  const { current, next } = req.body || {};
  const u = db.prepare("SELECT pass_hash FROM users WHERE id=?").get(req.user.id);
  if (!bcrypt.compareSync(String(current || ""), u.pass_hash)) return fail(res, "bad_credentials", 401);
  if (String(next || "").length < 8) return fail(res, "invalid_fields");
  db.prepare("UPDATE users SET pass_hash=? WHERE id=?").run(bcrypt.hashSync(String(next), 10), req.user.id);
  res.json({ ok: true });
});

// ---------- cifras públicas para la portada
app.get("/api/stats", (req, res) => {
  const paid = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_cents),0) c FROM bills WHERE status IN ('funded','paid_to_issuer')").get();
  const c = pool.cycle();
  res.json({
    bills_paid: paid.n, paid_cents: paid.c,
    live_bills: db.prepare("SELECT COUNT(*) n FROM bills WHERE status='verified'").get().n,
    patrons: db.prepare("SELECT COUNT(DISTINCT payer_id) n FROM payments WHERE status='captured' AND method<>'pool'").get().n + c.donors,
    pool_cents: c.donations_cents + c.carry_in_cents, pool_goal_cents: C.FUND_GOAL_CENTS, pool_donors: c.donors, pool_fee_rate: c.fee_rate, next_distribution: c.next,
  });
});

// ---------- donaciones al fondo anual
app.post("/api/donations", auth, (req, res) => {
  const { network, amount, txHash, message, anonymous, unit, usdEstimate } = req.body || {};
  const viaLink = !!C.DONATION_LINKS[network];
  if (!viaLink && (Object.keys(C.DONATION_LINKS).length || !C.DONATION_WALLETS[network])) return fail(res, "invalid_network");
  // En BTC se acepta cualquier monto; el administrador fija el valor en USD al confirmar.
  const isBtc = unit === "BTC" || unit === "ETH"; // cripto: cualquier monto, el USD se fija al confirmar
  const btc = isBtc ? Number(amount) : 0;
  if (isBtc && !(btc > 0 && btc < 100)) return fail(res, "invalid_fields");
  const cents = isBtc ? Math.max(1, Math.round(Number(usdEstimate || 0) * 100)) : Math.round(Number(amount) * 100);
  if (!isBtc && !(cents >= C.MIN_DONATION_CENTS)) return fail(res, "amount_too_low");
  const tx = String(txHash || "").trim();
  if (!(viaLink ? /^(0x)?[A-Za-z0-9-]{6,120}$/ : /^[A-Za-z0-9]{20,120}$/).test(tx)) return fail(res, "invalid_tx");
  if (db.prepare("SELECT 1 FROM donations WHERE tx_hash=?").get(tx)) return fail(res, "tx_used", 409);
  const id = uid();
  db.prepare("INSERT INTO donations (id,user_id,network,amount_cents,amount_btc,tx_hash,message,anonymous) VALUES (?,?,?,?,?,?,?,?)")
    .run(id, req.user.id, network, cents, isBtc ? `${btc} ${unit}` : "", tx, String(message || "").trim().slice(0, 200), anonymous ? 1 : 0);
  res.json({ id });
});
app.get("/api/donations/mine", auth, (req, res) => {
  const rows = db.prepare(`SELECT d.id,d.network,d.amount_cents,d.amount_btc,d.tx_hash,d.status,d.anonymous,d.created_at,d.review_notes,x.year distribution_year
    FROM donations d LEFT JOIN distributions x ON x.id=d.distribution_id WHERE d.user_id=? ORDER BY d.created_at DESC`).all(req.user.id);
  res.json({ donations: rows });
});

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
  const bad = !f || !pool.BILL_TYPES.includes(b.bill_type) || !b.issuer || !b.account_ref || !b.due_date || !(cents > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(b.due_date);
  if (bad) { if (f) fs.unlink(f.path, () => {}); return fail(res, f ? "invalid_fields" : "file_required"); }
  if (cents > C.MAX_BILL_CENTS) { fs.unlink(f.path, () => {}); return fail(res, "amount_too_high"); }
  const id = uid();
  const household = Math.max(0, Math.min(30, parseInt(b.household_size, 10) || 0));
  db.prepare(`INSERT INTO bills (id,user_id,bill_type,issuer,account_ref,amount_cents,due_date,message,file_path,file_mime,household_size)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, req.user.id, b.bill_type, String(b.issuer).slice(0, 80),
    String(b.account_ref).slice(0, 60), cents, b.due_date, String(b.message || "").slice(0, 200), f.filename, f.mimetype, household);
  res.json({ id });
}));

app.get("/api/bills/mine", auth, (req, res) => {
  const rows = db.prepare(`SELECT b.id,b.bill_type,b.issuer,b.account_ref,b.amount_cents,b.due_date,b.status,b.review_notes,b.issuer_payment_ref,b.created_at,
    (SELECT method FROM payments p WHERE p.bill_id=b.id AND p.status='captured' LIMIT 1) paid_via FROM bills b WHERE b.user_id=? ORDER BY b.created_at DESC`).all(req.user.id);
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
const BILL_STATUSES = ["pending_review", "verified", "rejected", "funded", "paid_to_issuer"];
app.get("/api/admin/bills", admin, (req, res) => {
  const st = String(req.query.status || "pending_review");
  const q = "%" + String(req.query.q || "").trim().slice(0, 60) + "%";
  const rows = db.prepare(`SELECT b.*, u.name owner_name, u.email owner_email, u.city owner_city, u.country owner_country, u.phone owner_phone,
    (SELECT method FROM payments p WHERE p.bill_id=b.id AND p.status='captured' LIMIT 1) paid_via
    FROM bills b JOIN users u ON u.id=b.user_id
    WHERE (?='all' OR b.status=?) AND (b.issuer LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR b.account_ref LIKE ?)
    ORDER BY ${st === "verified" ? "b.need_level DESC, b.due_date ASC" : "b.created_at ASC"} LIMIT 300`).all(st, st, q, q, q, q);
  res.json({ bills: rows.map(({ file_path, sample_path, ...r }) => ({ ...r, has_sample: !!sample_path })) });
});
app.post("/api/admin/bills/:id/review", admin, (req, res) => {
  const { approve, notes, useOriginalAsSample, needLevel } = req.body || {};
  const b = db.prepare("SELECT * FROM bills WHERE id=? AND status IN ('pending_review','rejected')").get(req.params.id);
  if (!b) return fail(res, "not_found", 404);
  if (approve && useOriginalAsSample && b.file_mime.startsWith("image/")) {
    db.prepare("UPDATE bills SET sample_path=?, sample_mime=? WHERE id=?").run(b.file_path, b.file_mime, b.id);
  }
  const need = Math.max(1, Math.min(5, parseInt(needLevel, 10) || b.need_level || 3));
  db.prepare("UPDATE bills SET status=?, review_notes=?, reviewed_by=?, reviewed_at=?, need_level=? WHERE id=?")
    .run(approve ? "verified" : "rejected", String(notes || "").slice(0, 300), req.user.id, now(), need, b.id);
  res.json({ ok: true });
});
// cambiar el nivel de necesidad (afecta el orden del feed para el reparto del fondo)
app.post("/api/admin/bills/:id/need", admin, (req, res) => {
  const need = parseInt(req.body?.needLevel, 10);
  if (!(need >= 1 && need <= 5)) return fail(res, "invalid_fields");
  const r = db.prepare("UPDATE bills SET need_level=? WHERE id=?").run(need, req.params.id);
  if (!r.changes) return fail(res, "not_found", 404);
  res.json({ ok: true });
});
// retirar del feed una factura publicada (vuelve a verificación)
app.post("/api/admin/bills/:id/unpublish", admin, (req, res) => {
  const r = db.prepare("UPDATE bills SET status='pending_review', reserved_by=NULL, reserved_until=NULL, review_notes=? WHERE id=? AND status='verified'")
    .run(String(req.body?.notes || "").slice(0, 300), req.params.id);
  if (!r.changes) return fail(res, "not_found", 404);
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
    FROM payments WHERE status='captured' AND method<>'pool'`).get();
  const c = Object.fromEntries(db.prepare("SELECT status, COUNT(*) n FROM bills GROUP BY status").all().map((r) => [r.status, r.n]));
  const poolFees = db.prepare("SELECT COALESCE(SUM(fee_cents),0) total, COALESCE(SUM(CASE WHEN fee_status='sent' THEN fee_cents ELSE 0 END),0) sent FROM distributions").get();
  const users = db.prepare("SELECT COUNT(*) n FROM users").get().n;
  const cyc = pool.cycle();
  // ingresos de la plataforma: comisión del 3 % cobrada + 10 % de repartos hechos + 10 % acumulado del ciclo actual
  const income = s.fees + poolFees.total + cyc.fee_cents;
  const milestones = C.MILESTONES.map((m) => ({ ...m, reached: income >= m.cents }));
  res.json({ payments: s, bills: c, pool: { ...cyc, fees_total_cents: poolFees.total, fees_sent_cents: poolFees.sent }, users, income_cents: income, milestones });
});

// donaciones al fondo
app.get("/api/admin/donations", admin, (req, res) => {
  const st = String(req.query.status || "pending_confirmation");
  const rows = db.prepare(`SELECT d.*, u.name donor_name, u.email donor_email, x.year distribution_year FROM donations d JOIN users u ON u.id=d.user_id
    LEFT JOIN distributions x ON x.id=d.distribution_id WHERE (?='all' OR d.status=?) ORDER BY d.created_at ${st === "pending_confirmation" ? "ASC" : "DESC"} LIMIT 300`).all(st, st);
  res.json({ donations: rows.map((r) => ({ ...r, address: C.DONATION_WALLETS[r.network] || C.DONATION_LINKS[r.network] || "" })) });
});
app.post("/api/admin/donations/:id", admin, (req, res) => {
  const ok = !!req.body?.confirm;
  const cents = req.body?.amount !== undefined && req.body.amount !== "" ? Math.round(Number(req.body.amount) * 100) : null;
  const d = db.prepare("SELECT * FROM donations WHERE id=? AND status='pending_confirmation'").get(req.params.id);
  if (!d) return fail(res, "not_found", 404);
  if (cents !== null && !(cents > 0)) return fail(res, "invalid_fields");
  // el administrador puede corregir el monto al que realmente llegó en la cadena
  db.prepare("UPDATE donations SET status=?, amount_cents=?, review_notes=?, confirmed_by=?, confirmed_at=? WHERE id=?")
    .run(ok ? "confirmed" : "rejected", cents ?? d.amount_cents, String(req.body?.notes || "").slice(0, 300), req.user.id, now(), d.id);
  res.json({ ok: true });
});

// fondo anual: estado, vista previa del reparto e historial
app.get("/api/admin/pool", admin, (req, res) => {
  const p = pool.plan();
  const history = db.prepare("SELECT * FROM distributions ORDER BY year DESC").all();
  res.json({
    cycle: p.cycle, feePaypal: C.POOL_FEE_PAYPAL, candidates: p.candidates,
    preview: { bills: p.picked.map((b) => ({ ...b, owner_name: shortName(b.owner_name) })), allocated_cents: p.allocated_cents, carry_out_cents: p.carry_out_cents },
    history,
  });
});
app.post("/api/admin/pool/distribute", admin, (req, res) => {
  const p = pool.plan();
  if (Number(req.body?.year) !== p.cycle.next.year) return fail(res, "invalid_fields");
  if (!p.cycle.next.due && !req.body?.early) return fail(res, "not_due");
  try {
    res.json({ distribution: pool.distribute(req.user.id, { uid, now }) });
  } catch (e) {
    if (e.code === "already_distributed") return fail(res, "already_distributed", 409);
    throw e;
  }
});
app.post("/api/admin/distributions/:id/fee", admin, (req, res) => {
  const ref = String(req.body?.reference || "").trim();
  if (!ref) return fail(res, "invalid_fields");
  const r = db.prepare("UPDATE distributions SET fee_status='sent', fee_reference=?, fee_sent_at=? WHERE id=? AND fee_status='pending'").run(ref.slice(0, 80), now(), req.params.id);
  if (!r.changes) return fail(res, "not_found", 404);
  res.json({ ok: true });
});

// usuarios
app.get("/api/admin/users", admin, (req, res) => {
  const q = "%" + String(req.query.q || "").trim().slice(0, 60) + "%";
  const rows = db.prepare(`SELECT u.id,u.name,u.email,u.city,u.country,u.phone,u.role,u.is_admin,u.created_at,
    (SELECT COUNT(*) FROM bills b WHERE b.user_id=u.id) bills,
    (SELECT COALESCE(SUM(bill_cents),0) FROM payments p WHERE p.payer_id=u.id AND p.status='captured' AND p.method<>'pool') paid_cents,
    (SELECT COALESCE(SUM(amount_cents),0) FROM donations d WHERE d.user_id=u.id AND d.status='confirmed') donated_cents
    FROM users u WHERE u.name LIKE ? OR u.email LIKE ? OR u.city LIKE ? ORDER BY u.created_at DESC LIMIT 300`).all(q, q, q);
  res.json({ users: rows });
});

// ---------- páginas públicas: términos, robots y sitemap
const pageUrl = () => C.PUBLIC_URL.startsWith("http://localhost") ? "https://mesena.onrender.com" : C.PUBLIC_URL;
app.get("/robots.txt", (req, res) => res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${pageUrl()}/sitemap.xml\n`));
app.get("/sitemap.xml", (req, res) => res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${pageUrl()}/</loc></url><url><loc>${pageUrl()}/shop</loc></url><url><loc>${pageUrl()}/terms</loc></url></urlset>`));
app.get("/terms", (req, res) => {
  const op = C.OPERATOR_NAME.replace(/[<>&"]/g, ""), fee = Math.round(C.POOL_FEE_RATE * 100), svc = Math.round(C.FEE_RATE * 100);
  const contact = C.CONTACT_EMAIL ? `by email at <a href="mailto:${C.CONTACT_EMAIL.replace(/[<>"]/g, "")}">${C.CONTACT_EMAIL.replace(/[<>"]/g, "")}</a>` : "through the support contact shown in the app";
  res.setHeader("Cache-Control", "no-cache");
  res.type("html").send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Terms and Privacy · Mecenas</title><link rel="stylesheet" href="/styles.css?v=6"></head>
<body><main class="landing legal" style="max-width:760px;margin:0 auto;padding:24px 16px 60px">
<p><a href="/">← Mecenas</a></p><h1>Terms of use and privacy</h1><p class="fine">Last updated: ${new Date().toISOString().slice(0, 10)} · Beta version</p>
<h2>Who operates Mecenas</h2><p>Mecenas is a mediation platform operated by ${op}, from the Dominican Republic. You can contact us ${contact}.</p>
<h2>What Mecenas does</h2><p>People post real bills. Before a bill is shown, we try to confirm it with the issuing company. Patrons can pay a bill, and we pay the issuing company directly. Money for a bill is never sent to the person who posted it.</p>
<h2>Fees</h2><p>When you pay a bill directly, you see the bill amount, a service fee (${svc}% for Mecenas plus the card or PayPal processing cost) and the total before you pay.</p>
<h2>The Mecenas Fund</h2><p>Donations to the Fund (PayPal, card, Bitcoin or Ethereum) are pooled. Once a year we pay complete verified bills, starting with the highest level of need and the nearest due date, until the Fund runs out; anything left carries into the next year. ${fee}% of what the Fund collects goes to ${op} as a platform fee. Mecenas is not a registered charity: payments and donations are not tax-deductible. Crypto donations are only valid on the network shown next to each address; funds sent on another network may be lost.</p>
<h2>Your responsibilities</h2><p>Post only real bills in your own name or that you are authorized to share. Do not post false or altered documents. We may reject or remove any bill or account at our discretion.</p>
<h2>Privacy</h2><p>We store your name, email, city, country and optional phone and bio, the bills you upload and your payment and donation records. Bill images are shown publicly only after we hide personal data, or with your consent. We use this data to run Mecenas and to verify bills with issuers. We do not sell your data. Payments are processed by PayPal; crypto transfers happen on public blockchains. You can ask us to delete your account and data at any time.</p>
<h2>Beta</h2><p>Mecenas is in beta. Features may change and the service may be interrupted. Use is at your own risk, to the extent permitted by law.</p>
</main></body></html>`);
});

// ---------- tienda (Mecenas Shop)
shop.seed();
shop.mount(app, { fail, me, admin, upload, sendFile });
app.get(["/shop", "/shop/*rest"], (req, res) => { res.setHeader("Cache-Control", "no-cache"); res.sendFile(path.join(__dirname, "..", "public", "shop.html")); });

app.use("/api", (req, res) => fail(res, "not_found", 404));
app.use((req, res) => { res.setHeader("Cache-Control", "no-cache"); res.sendFile(path.join(__dirname, "..", "public", "index.html")); });

if (require.main === module) {
  app.listen(C.PORT, () => console.log(`Mecenas en http://localhost:${C.PORT} (PayPal: ${C.PAYPAL_MODE})`));
}
module.exports = app;
