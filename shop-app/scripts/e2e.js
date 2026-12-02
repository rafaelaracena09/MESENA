// Prueba de punta a punta de Mecenas Shop en modo simulado.
process.env.DATA_DIR = require("path").join(require("os").tmpdir(), "mshop-e2e-" + Date.now());
process.env.PAYPAL_MODE = "mock";
process.env.ADMIN_EMAIL = "owner@x.com";
process.env.ADMIN_PASSWORD = "very-secret-123";
const assert = require("assert");
const app = require("../src/server");
const srv = app.listen(0);
const base = `http://127.0.0.1:${srv.address().port}`;
const jar = () => { let c = ""; return async (path, opts = {}) => {
  const o = { ...opts, headers: { ...(opts.headers || {}), cookie: c } };
  if (opts.json) { o.body = JSON.stringify(opts.json); o.headers["Content-Type"] = "application/json"; o.method = o.method || "POST"; }
  const r = await fetch(base + path, o);
  const sc = r.headers.getSetCookie?.() || [];
  if (sc.length) c = sc.map((s) => s.split(";")[0]).join("; ");
  return { status: r.status, body: await r.json().catch(() => ({})) };
}; };

(async () => {
  const guest = jar(), adm = jar();
  assert.strictEqual((await guest("/api/shop/config")).body.payMode, "mock");
  const prods = (await guest("/api/shop/products")).body.products;
  assert.strictEqual(prods.length, 18, "catálogo base de 18 productos");
  const cheap = prods.find((p) => p.slug === "choc-chip-cookies-12oz"), fryer = prods.find((p) => p.slug === "air-fryer-6qt");
  const q = (await guest("/api/shop/quote", { json: { items: [{ id: cheap.id, qty: 2, price_cents: 1 }] } })).body;
  assert.strictEqual(q.subtotal_cents, cheap.price_cents * 2, "precio del servidor");
  assert.strictEqual(q.shipping_cents, 599);
  assert.strictEqual(q.fund_cents, undefined, "sin aporte al Fondo");
  const ship = { name: "Lauren Ortiz", email: "lauren@x.com", address1: "12 Main St", city: "Austin", state: "TX", zip: "73301" };
  assert.strictEqual((await guest("/api/shop/orders", { json: { ...ship, zip: "ABC", items: [{ id: cheap.id, qty: 1 }] } })).status, 400);
  assert.strictEqual((await guest("/api/shop/orders", { json: { ...ship, items: [{ id: cheap.id, qty: 99 }] } })).body.error, "qty_limit");
  const ord = (await guest("/api/shop/orders", { json: { ...ship, items: [{ id: fryer.id, qty: 1 }, { id: cheap.id, qty: 1 }] } })).body;
  assert.strictEqual(ord.order.shipping_cents, 0, "envío gratis desde US$35");
  assert.strictEqual((await jar()(`/api/shop/orders/${ord.order.id}?t=bad`)).status, 404);
  await guest(`/api/shop/orders/${ord.order.id}/paypal`, { json: { token: ord.token } });
  assert.strictEqual((await guest(`/api/shop/orders/${ord.order.id}/capture`, { json: { token: ord.token } })).body.order.status, "paid");
  assert.strictEqual((await guest(`/api/shop/orders/${ord.order.id}/capture`, { json: { token: ord.token } })).body.order.status, "paid");
  // administrador
  assert.strictEqual((await adm("/api/admin/shop/orders")).status, 403);
  assert.strictEqual((await adm("/api/admin/login", { json: { email: "owner@x.com", password: "nope" } })).status, 401);
  assert.strictEqual((await adm("/api/admin/login", { json: { email: "OWNER@x.com", password: "very-secret-123" } })).status, 200);
  assert.strictEqual((await adm("/api/me")).body.admin, true);
  assert.strictEqual((await adm("/api/admin/shop/products")).body.products.find((p) => p.id === fryer.id).stock, 99);
  const o2 = (await guest("/api/shop/orders", { json: { ...ship, items: [{ id: cheap.id, qty: 1 }] } })).body;
  assert.strictEqual((await adm(`/api/admin/shop/orders/${o2.order.id}/status`, { json: { status: "paid" } })).body.error, "reference_required");
  await adm(`/api/admin/shop/orders/${o2.order.id}/status`, { json: { status: "paid", reference: "5TY123" } });
  assert.strictEqual((await adm(`/api/admin/shop/orders/${o2.order.id}/status`, { json: { status: "shipped", tracking: "1Z999" } })).body.order.status, "shipped");
  await adm(`/api/admin/shop/orders/${o2.order.id}/status`, { json: { status: "refunded" } });
  assert.strictEqual((await adm("/api/admin/shop/products")).body.products.find((p) => p.id === cheap.id).stock, 99, "el reembolso devuelve inventario");
  assert.strictEqual((await adm("/api/admin/shop/summary")).body.sold.n, 1);
  const np = await adm("/api/admin/shop/products", { json: { slug: "test-item", name_en: "Test item", category: "home", price_cents: 500 } });
  await adm(`/api/admin/shop/products/${np.body.id}`, { method: "PUT", json: { active: false } });
  assert.ok(!(await guest("/api/shop/products")).body.products.some((p) => p.id === np.body.id));
  await adm("/api/admin/logout", { json: {} });
  assert.strictEqual((await adm("/api/me")).body.admin, false);
  const html = await (await fetch(base + "/p/air-fryer-6qt")).text();
  assert.ok(html.includes("Mecenas Shop") && !/Fund|Fondo/.test(html), "página sin el Fondo");
  assert.ok((await (await fetch(base + "/sitemap.xml")).text()).includes("/p/air-fryer-6qt"));
  console.log("OK: Mecenas Shop independiente — catálogo, precios del servidor, pedidos, pago simulado, inventario, admin propio, reembolso, sitemap.");
  srv.close(); process.exit(0);
})().catch((e) => { console.error("FALLÓ:", e); srv.close(); process.exit(1); });
