// Mecenas Shop: catálogo, pedidos y panel de administración de la tienda.
// Reutiliza la base de datos, las cuentas, PayPal y el Fondo de Mecenas.
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const C = require("./config");
const db = require("./db");
const paypal = require("./paypal");

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'box',
  name_en TEXT NOT NULL, unit_en TEXT NOT NULL DEFAULT '', desc_en TEXT NOT NULL DEFAULT '',
  name_es TEXT NOT NULL DEFAULT '', unit_es TEXT NOT NULL DEFAULT '', desc_es TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  compare_cents INTEGER NOT NULL DEFAULT 0,
  cost_cents INTEGER NOT NULL DEFAULT 0,       -- costo del proveedor (solo admin)
  stock INTEGER NOT NULL DEFAULT 100,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  image_path TEXT, image_mime TEXT,
  supplier_url TEXT NOT NULL DEFAULT '',        -- enlace del proveedor (solo admin)
  ref_source TEXT NOT NULL DEFAULT '', ref_url TEXT NOT NULL DEFAULT '', ref_metric TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS shop_orders (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  access_token TEXT NOT NULL,
  user_id TEXT REFERENCES users(id),
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  address1 TEXT NOT NULL, address2 TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL, state TEXT NOT NULL, zip TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  items_json TEXT NOT NULL,
  subtotal_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL,
  total_cents INTEGER NOT NULL,
  fund_cents INTEGER NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en',
  -- pending_payment | paid | shipped | delivered | cancelled | refunded
  status TEXT NOT NULL DEFAULT 'pending_payment',
  pay_mode TEXT NOT NULL,                       -- paypal | link | mock
  paypal_order_id TEXT UNIQUE,
  payment_ref TEXT NOT NULL DEFAULT '',          -- id de captura o referencia que anota el admin
  tracking TEXT NOT NULL DEFAULT '',
  admin_notes TEXT NOT NULL DEFAULT '',
  donation_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT, shipped_at TEXT, delivered_at TEXT, closed_at TEXT
);
CREATE INDEX IF NOT EXISTS shop_orders_status ON shop_orders(status);
CREATE INDEX IF NOT EXISTS shop_orders_user ON shop_orders(user_id);
`);

const US_STATES = ["AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","PR"];
const STATUSES = ["pending_payment", "paid", "shipped", "delivered", "cancelled", "refunded"];
const NEXT = { pending_payment: ["paid", "cancelled"], paid: ["shipped", "refunded"], shipped: ["delivered", "refunded"], delivered: ["refunded"], cancelled: [], refunded: [] };
const CATALOG_FILE = path.join(__dirname, "..", "data", "catalog.json");

let CATEGORIES = [];
function loadCatalog() {
  try { return JSON.parse(fs.readFileSync(CATALOG_FILE, "utf8")); } catch (e) { return { categories: [], products: [] }; }
}
/** Carga el catálogo base la primera vez (no pisa cambios hechos desde el panel). */
function seed() {
  const cat = loadCatalog();
  CATEGORIES = cat.categories || [];
  if (db.prepare("SELECT COUNT(*) n FROM products").get().n) return 0;
  const ins = db.prepare(`INSERT INTO products (id,slug,category,icon,name_en,unit_en,desc_en,name_es,unit_es,desc_es,price_cents,compare_cents,sort,ref_source,ref_url,ref_metric)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.transaction(() => (cat.products || []).forEach((p, i) => ins.run(crypto.randomUUID(), p.slug, p.category, p.icon || "box",
    p.en.name, p.en.unit || "", p.en.desc || "", p.es?.name || "", p.es?.unit || "", p.es?.desc || "",
    p.price_cents, p.compare_cents || 0, (i + 1) * 10, p.ref?.source || "", p.ref?.url || "", p.ref?.metric || "")))();
  return (cat.products || []).length;
}

const publicProduct = (p) => ({
  id: p.id, slug: p.slug, category: p.category, icon: p.icon,
  en: { name: p.name_en, unit: p.unit_en, desc: p.desc_en },
  es: { name: p.name_es || p.name_en, unit: p.unit_es || p.unit_en, desc: p.desc_es || p.desc_en },
  price_cents: p.price_cents, compare_cents: p.compare_cents > p.price_cents ? p.compare_cents : 0,
  in_stock: p.stock > 0, low_stock: p.stock > 0 && p.stock <= 5,
  image: p.image_path ? `/api/shop/products/${p.id}/image?v=${encodeURIComponent(p.updated_at)}` : null,
});

/** Calcula el pedido en el servidor; nunca se confía en precios del navegador. */
function price(items) {
  if (!Array.isArray(items) || !items.length || items.length > 30) return { error: "empty_cart" };
  const merged = new Map();
  for (const it of items) {
    const id = String(it?.id || ""), qty = Math.floor(Number(it?.qty));
    if (!id || !(qty >= 1)) return { error: "invalid_item" };
    merged.set(id, (merged.get(id) || 0) + qty);
  }
  const lines = [];
  for (const [id, qty] of merged) {
    const p = db.prepare("SELECT * FROM products WHERE (id=? OR slug=?) AND active=1").get(id, id);
    if (!p) return { error: "product_unavailable", id };
    if (qty > C.SHOP_MAX_QTY) return { error: "qty_limit", id };
    if (qty > p.stock) return { error: "out_of_stock", id: p.id };
    lines.push({ id: p.id, slug: p.slug, name: p.name_en, name_es: p.name_es, unit: p.unit_en, qty, price_cents: p.price_cents, line_cents: p.price_cents * qty });
  }
  const subtotal = lines.reduce((s, l) => s + l.line_cents, 0);
  const shipping = subtotal >= C.SHOP_FREE_SHIP_CENTS ? 0 : C.SHOP_SHIPPING_CENTS;
  return { items: lines, subtotal_cents: subtotal, shipping_cents: shipping, total_cents: subtotal + shipping, fund_cents: Math.round(subtotal * C.SHOP_FUND_RATE) };
}

const payMode = () => process.env.SHOP_PAY_MODE || (C.PAYPAL_MODE !== "mock" ? "paypal" : C.NODE_ENV === "production" ? "link" : "mock");
const newCode = () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (;;) {
    const c = "MS-" + Array.from(crypto.randomBytes(6), (b) => abc[b % abc.length]).join("");
    if (!db.prepare("SELECT 1 FROM shop_orders WHERE code=?").get(c)) return c;
  }
};
const orderView = (o, { admin = false } = {}) => {
  const v = {
    id: o.id, code: o.code, status: o.status, pay_mode: o.pay_mode, created_at: o.created_at, paid_at: o.paid_at, shipped_at: o.shipped_at,
    items: JSON.parse(o.items_json), subtotal_cents: o.subtotal_cents, shipping_cents: o.shipping_cents, total_cents: o.total_cents, fund_cents: o.fund_cents,
    name: o.name, email: o.email, city: o.city, state: o.state, zip: o.zip, address1: o.address1, address2: o.address2, tracking: o.tracking,
  };
  if (o.pay_mode === "link" && o.status === "pending_payment") v.pay_link = C.SHOP_PAY_LINK;
  if (admin) Object.assign(v, { phone: o.phone, notes: o.notes, payment_ref: o.payment_ref, admin_notes: o.admin_notes, user_id: o.user_id, lang: o.lang, donation_id: o.donation_id });
  return v;
};

/** Marca un pedido como pagado: descuenta inventario y aporta al Fondo. Idempotente. */
function markPaid(orderId, { ref = "", by = null } = {}) {
  return db.transaction(() => {
    const o = db.prepare("SELECT * FROM shop_orders WHERE id=?").get(orderId);
    if (!o || o.status !== "pending_payment") return o;
    const t = new Date().toISOString();
    for (const it of JSON.parse(o.items_json)) db.prepare("UPDATE products SET stock=MAX(stock-?,0), updated_at=? WHERE id=?").run(it.qty, t, it.id);
    let donationId = null;
    const donor = o.user_id || by || db.prepare("SELECT id FROM users WHERE is_admin=1 ORDER BY created_at LIMIT 1").get()?.id;
    if (o.fund_cents > 0 && donor) {
      donationId = crypto.randomUUID();
      db.prepare(`INSERT INTO donations (id,user_id,network,amount_cents,tx_hash,message,anonymous,status,confirmed_by,confirmed_at)
        VALUES (?,?,?,?,?,?,1,'confirmed',?,?)`).run(donationId, donor, "SHOP", o.fund_cents, "shop:" + o.id, `Mecenas Shop order ${o.code}`, by, t);
    }
    db.prepare("UPDATE shop_orders SET status='paid', paid_at=?, payment_ref=?, donation_id=? WHERE id=?").run(t, String(ref).slice(0, 120), donationId, o.id);
    return db.prepare("SELECT * FROM shop_orders WHERE id=?").get(o.id);
  })();
}

function mount(app, { fail, me, admin, upload, sendFile }) {
  CATEGORIES = loadCatalog().categories || [];
  const orderLimit = rateLimit({ windowMs: 15 * 60000, limit: 20, standardHeaders: true, legacyHeaders: false });
  const now = () => new Date().toISOString();

  app.get("/api/shop/config", (req, res) => res.json({
    categories: CATEGORIES, payMode: payMode(), fundRate: C.SHOP_FUND_RATE, shippingCents: C.SHOP_SHIPPING_CENTS,
    freeShipCents: C.SHOP_FREE_SHIP_CENTS, maxQty: C.SHOP_MAX_QTY, states: US_STATES, operator: C.OPERATOR_NAME,
    paypalClientId: payMode() === "paypal" ? C.PAYPAL_CLIENT_ID : null,
  }));

  app.get("/api/shop/products", (req, res) => {
    res.set("Cache-Control", "no-cache");
    res.json({ products: db.prepare("SELECT * FROM products WHERE active=1 ORDER BY sort, name_en").all().map(publicProduct) });
  });

  app.get("/api/shop/products/:id/image", (req, res) => {
    const p = db.prepare("SELECT image_path, image_mime FROM products WHERE id=? AND active=1").get(req.params.id);
    if (!p?.image_path) return fail(res, "not_found", 404);
    res.type(p.image_mime); res.set("Cache-Control", "public, max-age=86400");
    res.sendFile(path.join(C.DATA_DIR, "uploads", path.basename(p.image_path)));
  });

  app.post("/api/shop/quote", (req, res) => {
    const q = price(req.body?.items);
    if (q.error) return fail(res, q.error);
    res.json(q);
  });

  app.post("/api/shop/orders", orderLimit, (req, res) => {
    const b = req.body || {};
    const q = price(b.items);
    if (q.error) return res.status(400).json(q);
    const s = (v, n) => String(v ?? "").trim().slice(0, n);
    const email = s(b.email, 160).toLowerCase(), name = s(b.name, 100), address1 = s(b.address1, 160), city = s(b.city, 80);
    const state = s(b.state, 2).toUpperCase(), zip = s(b.zip, 10);
    if (!/^\S+@\S+\.\S+$/.test(email) || !name || !address1 || !city || !US_STATES.includes(state) || !/^\d{5}(-\d{4})?$/.test(zip)) return fail(res, "invalid_fields");
    const u = me(req);
    const o = { id: crypto.randomUUID(), code: newCode(), token: crypto.randomBytes(16).toString("hex") };
    db.prepare(`INSERT INTO shop_orders (id,code,access_token,user_id,email,name,phone,address1,address2,city,state,zip,notes,items_json,subtotal_cents,shipping_cents,total_cents,fund_cents,lang,pay_mode)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(o.id, o.code, o.token, u?.id || null, email, name, s(b.phone, 30), address1, s(b.address2, 160), city, state, zip,
      s(b.notes, 300), JSON.stringify(q.items), q.subtotal_cents, q.shipping_cents, q.total_cents, q.fund_cents, b.lang === "es" ? "es" : "en", payMode());
    const row = db.prepare("SELECT * FROM shop_orders WHERE id=?").get(o.id);
    res.json({ order: orderView(row), token: o.token });
  });

  const byToken = (req) => {
    const o = db.prepare("SELECT * FROM shop_orders WHERE id=?").get(req.params.id);
    if (!o) return null;
    const t = String(req.query.t || req.body?.token || "");
    const u = me(req);
    const ok = (t && t.length === o.access_token.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(o.access_token))) || (u && (u.id === o.user_id || u.is_admin));
    return ok ? o : null;
  };

  app.get("/api/shop/orders/:id", (req, res) => {
    const o = byToken(req);
    if (!o) return fail(res, "not_found", 404);
    res.set("Cache-Control", "no-store");
    res.json({ order: orderView(o) });
  });

  app.post("/api/shop/orders/:id/paypal", async (req, res) => {
    const o = byToken(req);
    if (!o || o.status !== "pending_payment") return fail(res, "not_payable", 409);
    if (o.pay_mode === "link") return fail(res, "use_link", 409);
    try {
      const pp = await paypal.createShopOrder({ ...o, items: JSON.parse(o.items_json) });
      db.prepare("UPDATE shop_orders SET paypal_order_id=? WHERE id=?").run(pp.id, o.id);
      res.json({ paypalOrderId: pp.id });
    } catch (e) {
      console.error("shop paypal", e.message, e.details || "");
      fail(res, "paypal_error", 502);
    }
  });

  app.post("/api/shop/orders/:id/capture", async (req, res) => {
    const o = byToken(req);
    if (!o || !o.paypal_order_id) return fail(res, "not_found", 404);
    if (o.status !== "pending_payment") return res.json({ order: orderView(o) });
    try {
      const c = await paypal.captureOrder(o.paypal_order_id);
      if (c.status !== "COMPLETED") return fail(res, "payment_not_completed", 402);
      res.json({ order: orderView(markPaid(o.id, { ref: c.captureId })) });
    } catch (e) {
      console.error("shop capture", e.message, e.details || "");
      fail(res, "paypal_error", 502);
    }
  });

  app.get("/api/shop/my-orders", (req, res) => {
    const u = me(req);
    if (!u) return fail(res, "auth_required", 401);
    res.json({ orders: db.prepare("SELECT * FROM shop_orders WHERE user_id=? OR email=? ORDER BY created_at DESC LIMIT 50").all(u.id, u.email).map((o) => orderView(o)) });
  });

  // ---------- administración
  app.get("/api/admin/shop/summary", admin, (req, res) => {
    const by = Object.fromEntries(db.prepare("SELECT status, COUNT(*) n, COALESCE(SUM(total_cents),0) total, COALESCE(SUM(fund_cents),0) fund FROM shop_orders GROUP BY status").all().map((r) => [r.status, r]));
    const sold = ["paid", "shipped", "delivered"].reduce((a, k) => ({ n: a.n + (by[k]?.n || 0), total: a.total + (by[k]?.total || 0), fund: a.fund + (by[k]?.fund || 0) }), { n: 0, total: 0, fund: 0 });
    res.json({ byStatus: by, sold, products: db.prepare("SELECT COUNT(*) n, SUM(active) active, SUM(CASE WHEN stock<=5 AND active=1 THEN 1 ELSE 0 END) low FROM products").get() });
  });

  app.get("/api/admin/shop/products", admin, (req, res) => {
    res.json({ products: db.prepare("SELECT * FROM products ORDER BY sort, name_en").all().map((p) => ({ ...publicProduct(p), stock: p.stock, active: !!p.active, sort: p.sort, cost_cents: p.cost_cents, supplier_url: p.supplier_url, ref: { source: p.ref_source, url: p.ref_url, metric: p.ref_metric } })) });
  });

  const productFields = (b, cur = {}) => {
    const s = (v, n, d = "") => (v === undefined ? d : String(v).trim().slice(0, n));
    const i = (v, d) => (v === undefined || v === "" ? d : Math.round(Number(v)));
    const f = {
      slug: s(b.slug, 80, cur.slug).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, ""),
      category: s(b.category, 40, cur.category), icon: s(b.icon, 20, cur.icon || "box"),
      name_en: s(b.name_en, 120, cur.name_en), unit_en: s(b.unit_en, 120, cur.unit_en), desc_en: s(b.desc_en, 1000, cur.desc_en),
      name_es: s(b.name_es, 120, cur.name_es), unit_es: s(b.unit_es, 120, cur.unit_es), desc_es: s(b.desc_es, 1000, cur.desc_es),
      price_cents: i(b.price_cents, cur.price_cents), compare_cents: i(b.compare_cents, cur.compare_cents || 0), cost_cents: i(b.cost_cents, cur.cost_cents || 0),
      stock: i(b.stock, cur.stock ?? 100), active: b.active === undefined ? (cur.active ?? 1) : (b.active ? 1 : 0), sort: i(b.sort, cur.sort || 0),
      supplier_url: s(b.supplier_url, 500, cur.supplier_url),
    };
    if (!f.slug || !f.name_en || !CATEGORIES.some((c) => c.id === f.category) || !(f.price_cents > 0) || f.stock < 0 || f.compare_cents < 0 || f.cost_cents < 0) return null;
    if (f.supplier_url && !/^https:\/\//.test(f.supplier_url)) return null;
    return f;
  };

  app.post("/api/admin/shop/products", admin, (req, res) => {
    const f = productFields(req.body || {});
    if (!f) return fail(res, "invalid_fields");
    if (db.prepare("SELECT 1 FROM products WHERE slug=?").get(f.slug)) return fail(res, "slug_taken", 409);
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO products (id,slug,category,icon,name_en,unit_en,desc_en,name_es,unit_es,desc_es,price_cents,compare_cents,cost_cents,stock,active,sort,supplier_url)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, f.slug, f.category, f.icon, f.name_en, f.unit_en, f.desc_en, f.name_es, f.unit_es, f.desc_es, f.price_cents, f.compare_cents, f.cost_cents, f.stock, f.active, f.sort, f.supplier_url);
    res.json({ id });
  });

  app.put("/api/admin/shop/products/:id", admin, (req, res) => {
    const cur = db.prepare("SELECT * FROM products WHERE id=?").get(req.params.id);
    if (!cur) return fail(res, "not_found", 404);
    const f = productFields(req.body || {}, cur);
    if (!f) return fail(res, "invalid_fields");
    if (db.prepare("SELECT 1 FROM products WHERE slug=? AND id<>?").get(f.slug, cur.id)) return fail(res, "slug_taken", 409);
    db.prepare(`UPDATE products SET slug=?,category=?,icon=?,name_en=?,unit_en=?,desc_en=?,name_es=?,unit_es=?,desc_es=?,price_cents=?,compare_cents=?,cost_cents=?,stock=?,active=?,sort=?,supplier_url=?,updated_at=? WHERE id=?`)
      .run(f.slug, f.category, f.icon, f.name_en, f.unit_en, f.desc_en, f.name_es, f.unit_es, f.desc_es, f.price_cents, f.compare_cents, f.cost_cents, f.stock, f.active, f.sort, f.supplier_url, now(), cur.id);
    res.json({ ok: true });
  });

  app.post("/api/admin/shop/products/:id/image", admin, upload.single("file"), (req, res) => {
    const cur = db.prepare("SELECT id FROM products WHERE id=?").get(req.params.id);
    if (!cur || !req.file || !req.file.mimetype.startsWith("image/")) return fail(res, "invalid_file");
    db.prepare("UPDATE products SET image_path=?, image_mime=?, updated_at=? WHERE id=?").run(req.file.filename, req.file.mimetype, now(), cur.id);
    res.json({ ok: true });
  });

  app.get("/api/admin/shop/orders", admin, (req, res) => {
    const st = STATUSES.includes(req.query.status) ? req.query.status : null;
    const q = `%${String(req.query.q || "").trim()}%`;
    const rows = db.prepare(`SELECT * FROM shop_orders WHERE (? IS NULL OR status=?) AND (code LIKE ? OR email LIKE ? OR name LIKE ?) ORDER BY created_at DESC LIMIT 300`).all(st, st, q, q, q);
    res.json({ orders: rows.map((o) => orderView(o, { admin: true })) });
  });

  app.post("/api/admin/shop/orders/:id/status", admin, (req, res) => {
    const o = db.prepare("SELECT * FROM shop_orders WHERE id=?").get(req.params.id);
    if (!o) return fail(res, "not_found", 404);
    const to = String(req.body?.status || "");
    if (!NEXT[o.status]?.includes(to)) return fail(res, "invalid_transition", 409);
    const ref = String(req.body?.reference || "").trim().slice(0, 120), tracking = String(req.body?.tracking || "").trim().slice(0, 120);
    const notes = req.body?.notes === undefined ? o.admin_notes : String(req.body.notes).slice(0, 500);
    if (to === "paid") {
      if (!ref) return fail(res, "reference_required");
      markPaid(o.id, { ref, by: req.user.id });
    } else if (to === "shipped") {
      if (!tracking) return fail(res, "tracking_required");
      db.prepare("UPDATE shop_orders SET status='shipped', tracking=?, shipped_at=? WHERE id=?").run(tracking, now(), o.id);
    } else if (to === "delivered") {
      db.prepare("UPDATE shop_orders SET status='delivered', delivered_at=? WHERE id=?").run(now(), o.id);
    } else {
      // cancelled | refunded: devuelve el inventario si ya se había descontado y retira el aporte al Fondo si no se ha repartido
      db.transaction(() => {
        if (o.status !== "pending_payment") for (const it of JSON.parse(o.items_json)) db.prepare("UPDATE products SET stock=stock+? WHERE id=?").run(it.qty, it.id);
        if (o.donation_id) db.prepare("UPDATE donations SET status='rejected', review_notes='Order refunded' WHERE id=? AND distribution_id IS NULL").run(o.donation_id);
        db.prepare("UPDATE shop_orders SET status=?, closed_at=?, payment_ref=CASE WHEN ?<>'' THEN ? ELSE payment_ref END WHERE id=?").run(to, now(), ref, ref, o.id);
      })();
    }
    db.prepare("UPDATE shop_orders SET admin_notes=? WHERE id=?").run(notes, o.id);
    res.json({ order: orderView(db.prepare("SELECT * FROM shop_orders WHERE id=?").get(o.id), { admin: true }) });
  });
}

module.exports = { seed, mount, price, markPaid, US_STATES };
