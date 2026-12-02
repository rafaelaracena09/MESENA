// Prueba de punta a punta en modo simulado (sin PayPal real).
process.env.DATA_DIR = require("path").join(require("os").tmpdir(), "mecenas-e2e-" + Date.now());
process.env.PAYPAL_MODE = "mock";
process.env.DONATION_LINKS = "{}"; // las pruebas del fondo usan billeteras; el modo enlaces se prueba aparte
process.env.CRYPTO_WALLETS = JSON.stringify({ "USDT (TRON TRC-20)": "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE" });
const assert = require("assert");
const app = require("../src/server");
const { quote } = require("../src/fees");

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
  // comisión: factura US$100 con PayPal => 100 + 3 + procesamiento, la plataforma conserva 3.00 netos
  const q = quote(10000, "usd");
  assert.strictEqual(q.fee_cents, 300);
  const net = q.total_cents - Math.round(q.total_cents * 0.0349) - 49 - q.bill_cents;
  assert.ok(net >= 299 && net <= 301, "neto " + net);
  assert.strictEqual(quote(10000, "crypto").total_cents, 10300);

  const adm = jar(), req = jar(), pat = jar(), pat2 = jar();
  assert.strictEqual((await adm("/api/auth/register", { json: { name: "Admin", email: "a@x.com", password: "secret123" } })).body.user.is_admin, 1);
  await req("/api/auth/register", { json: { name: "Maria Rosario", email: "m@x.com", password: "secret123", city: "Santiago" } });
  await pat("/api/auth/register", { json: { name: "Khalid", email: "k@x.com", password: "secret123", city: "Riyadh" } });
  await pat2("/api/auth/register", { json: { name: "Fahad", email: "f@x.com", password: "secret123", city: "Jeddah" } });
  assert.strictEqual((await pat("/api/auth/login", { json: { email: "k@x.com", password: "wrong" } })).status, 401);
  await pat("/api/auth/login", { json: { email: "k@x.com", password: "secret123" } });

  // publicar factura
  const fd = new FormData();
  Object.entries({ bill_type: "Electricity", amount: "46.80", issuer: "EDENORTE", due_date: "2026-12-20", account_ref: "NIC 4128830", message: "hola" }).forEach(([k, v]) => fd.append(k, v));
  fd.append("file", new Blob([Buffer.from("89504e470d0a1a0a", "hex")], { type: "image/png" }), "bill.png");
  const posted = await req("/api/bills", { method: "POST", body: fd });
  assert.strictEqual(posted.status, 200, JSON.stringify(posted.body));
  const billId = posted.body.id;
  assert.strictEqual((await pat("/api/feed")).body.bills.length, 0, "no aparece antes de verificar");
  assert.strictEqual((await pat("/api/admin/bills")).status, 403);

  // verificar
  assert.strictEqual((await adm("/api/admin/bills")).body.bills.length, 1);
  await adm(`/api/admin/bills/${billId}/review`, { json: { approve: true, useOriginalAsSample: true } });
  const feed = (await pat("/api/feed")).body.bills;
  assert.strictEqual(feed.length, 1);
  assert.ok(feed[0].account.endsWith("8830") && feed[0].account.includes("•"), "cuenta enmascarada");
  assert.strictEqual(feed[0].name, "Maria R.");
  assert.strictEqual((await req("/api/feed")).body.bills.length, 0, "el dueño no ve su factura");
  assert.strictEqual((await pat(`/api/bills/${billId}/file`)).status, 404, "original privado");

  // reserva: Khalid crea la orden, Fahad no puede
  const o = await pat("/api/orders", { json: { billId, method: "usd" } });
  assert.strictEqual(o.status, 200, JSON.stringify(o.body));
  assert.strictEqual(o.body.quote.service_cents, o.body.quote.fee_cents + o.body.quote.proc_cents);
  assert.strictEqual((await pat2("/api/orders", { json: { billId, method: "usd" } })).status, 409);
  assert.strictEqual((await pat2("/api/feed")).body.bills.length, 0, "reservada no aparece a otros");
  const cap = await pat(`/api/orders/${o.body.orderId}/capture`, { json: {} });
  assert.strictEqual(cap.status, 200, JSON.stringify(cap.body));
  const mine = (await pat("/api/payments/mine")).body.payments;
  assert.strictEqual(mine.length, 1); assert.strictEqual(mine[0].bill_status, "funded");

  // pagar al emisor
  await adm(`/api/admin/bills/${billId}/paid`, { json: { reference: "EDN-998877" } });
  const rb = (await req("/api/bills/mine")).body.bills[0];
  assert.strictEqual(rb.status, "paid_to_issuer"); assert.strictEqual(rb.issuer_payment_ref, "EDN-998877");

  // cripto
  const fd2 = new FormData();
  Object.entries({ bill_type: "Water", amount: "20", issuer: "CORAASAN", due_date: "2026-12-22", account_ref: "55443322" }).forEach(([k, v]) => fd2.append(k, v));
  fd2.append("file", new Blob([Buffer.from("%PDF-1.4")], { type: "application/pdf" }), "b.pdf");
  const b2 = (await req("/api/bills", { method: "POST", body: fd2 })).body.id;
  await adm(`/api/admin/bills/${b2}/review`, { json: { approve: true } });
  const co = await pat2("/api/orders", { json: { billId: b2, method: "crypto", network: "USDT (TRON TRC-20)" } });
  assert.strictEqual(co.body.quote.total_cents, 2060);
  assert.strictEqual((await pat2(`/api/payments/${co.body.paymentId}/crypto-tx`, { json: { txHash: "bad" } })).status, 400);
  await pat2(`/api/payments/${co.body.paymentId}/crypto-tx`, { json: { txHash: "a".repeat(64) } });
  const pend = (await adm("/api/admin/crypto")).body.payments;
  assert.strictEqual(pend.length, 1);
  await adm(`/api/admin/payments/${pend[0].id}/crypto`, { json: { confirm: true } });
  assert.strictEqual((await adm("/api/admin/bills?status=funded")).body.bills.length, 1);

  const sum = (await adm("/api/admin/summary")).body;
  assert.strictEqual(sum.payments.n, 2);
  assert.strictEqual(sum.payments.fees, 140 + 60);
  // ---------- fondo anual de donaciones
  const cfg = (await pat("/api/config")).body;
  assert.ok(cfg.billTypes.includes("Medicine") && cfg.languages.includes("fr"));
  assert.ok(cfg.donationWallets["USDT (TRON TRC-20)"]);
  const dnet = "USDT (TRON TRC-20)";
  assert.strictEqual((await pat("/api/donations", { json: { network: dnet, amount: "0.5", txHash: "b".repeat(64) } })).status, 400, "mínimo");
  const d1 = await pat("/api/donations", { json: { network: dnet, amount: "500", txHash: "c".repeat(64), anonymous: true } });
  assert.strictEqual(d1.status, 200, JSON.stringify(d1.body));
  assert.strictEqual((await pat2("/api/donations", { json: { network: dnet, amount: "1", txHash: "c".repeat(64) } })).status, 409, "hash repetido");
  const d2 = (await pat2("/api/donations", { json: { network: dnet, amount: "200", txHash: "d".repeat(64) } })).body.id;
  const pendD = (await adm("/api/admin/donations")).body.donations;
  assert.strictEqual(pendD.length, 2);
  await adm(`/api/admin/donations/${d1.body.id}`, { json: { confirm: true } });
  await adm(`/api/admin/donations/${d2}`, { json: { confirm: true, amount: "190" } }); // llegó menos en la cadena

  // tres facturas verificadas con distinta necesidad
  const mk = async (type, amount, need, due) => {
    const f = new FormData();
    Object.entries({ bill_type: type, amount, issuer: "X" + amount, due_date: due, account_ref: "ACC" + amount, household_size: "4" }).forEach(([k, v]) => f.append(k, v));
    f.append("file", new Blob([Buffer.from("89504e470d0a1a0a", "hex")], { type: "image/png" }), "b.png");
    const id = (await req("/api/bills", { method: "POST", body: f })).body.id;
    await adm(`/api/admin/bills/${id}/review`, { json: { approve: true, needLevel: need } });
    return id;
  };
  const urgent = await mk("Medicine", "400", 5, "2026-12-30");
  const mid = await mk("Rent", "300", 3, "2026-12-10");
  const small = await mk("Gas", "150", 2, "2026-12-05");
  assert.strictEqual((await req("/api/bills", { method: "POST", body: (() => { const f = new FormData(); f.append("bill_type", "Yacht"); return f; })() })).status, 400);

  // fondo: 690 confirmados, 10 % = 69, disponible 621 → paga 400 (urgente) y 150; 300 no cabe; sobran 71
  const pv = (await adm("/api/admin/pool")).body;
  assert.strictEqual(pv.cycle.donations_cents, 69000);
  assert.strictEqual(pv.cycle.fee_cents, 6900);
  assert.strictEqual(pv.cycle.available_cents, 62100);
  assert.deepStrictEqual(pv.preview.bills.map((b) => b.id), [urgent, small]);
  assert.strictEqual(pv.preview.carry_out_cents, 7100);
  const year = pv.cycle.next.year;
  assert.strictEqual((await pat("/api/admin/pool/distribute", { json: { year, early: true } })).status, 403);
  const dist = await adm("/api/admin/pool/distribute", { json: { year, early: true } });
  assert.strictEqual(dist.status, 200, JSON.stringify(dist.body));
  assert.strictEqual(dist.body.distribution.fee_cents, 6900);
  assert.strictEqual((await adm("/api/admin/pool/distribute", { json: { year, early: true } })).status, 400, "el año ya cambió");
  const after = (await adm("/api/admin/pool")).body;
  assert.strictEqual(after.cycle.next.year, year + 1);
  assert.strictEqual(after.cycle.carry_in_cents, 7100);
  assert.strictEqual(after.cycle.donations_cents, 0);
  assert.strictEqual((await adm(`/api/admin/distributions/${dist.body.distribution.id}/fee`, { json: { reference: "PP-123" } })).status, 200);
  const mineBills = (await req("/api/bills/mine")).body.bills;
  assert.strictEqual(mineBills.find((b) => b.id === urgent).paid_via, "pool");
  assert.strictEqual(mineBills.find((b) => b.id === mid).status, "verified");
  const myDon = (await pat("/api/donations/mine")).body.donations;
  assert.strictEqual(myDon[0].distribution_year, year);

  // perfil y cifras públicas
  const prof = await pat("/api/profile", { method: "PUT", json: { name: "Khalid A", city: "Riyadh", country: "SA", bio: "Helping", lang: "ar", role: "patron" } });
  assert.strictEqual(prof.body.user.role, "patron");
  assert.strictEqual(prof.body.stats.donated_cents, 50000);
  assert.strictEqual((await pat("/api/profile/password", { json: { current: "nope", next: "newpass123" } })).status, 401);
  assert.strictEqual((await pat("/api/profile/password", { json: { current: "secret123", next: "newpass123" } })).status, 200);
  const stats = (await jar()("/api/stats")).body;
  assert.strictEqual(stats.bills_paid, 4);
  assert.strictEqual(stats.pool_cents, 7100);
  assert.strictEqual((await adm("/api/admin/users")).body.users.length, 4);
  const sm = (await adm("/api/admin/summary")).body;
  assert.strictEqual(sm.pool.fees_sent_cents, 6900);
  assert.strictEqual(sm.payments.n, 2, "el resumen de comisiones no cuenta los pagos del fondo");

  // ---------- tienda
  const guest = jar();
  const cfgShop = (await guest("/api/shop/config")).body;
  assert.strictEqual(cfgShop.payMode, "mock");
  const prods = (await guest("/api/shop/products")).body.products;
  assert.ok(prods.length >= 15, "catálogo base cargado");
  const cheap = prods.find((p) => p.slug === "choc-chip-cookies-12oz"), fryer = prods.find((p) => p.slug === "air-fryer-6qt");
  // el precio lo calcula el servidor, aunque el navegador mande otro
  const qShop = (await guest("/api/shop/quote", { json: { items: [{ id: cheap.id, qty: 2, price_cents: 1 }] } })).body;
  assert.strictEqual(qShop.subtotal_cents, cheap.price_cents * 2);
  assert.strictEqual(qShop.shipping_cents, 599);
  const ship = { name: "Lauren Ortiz", email: "lauren@x.com", address1: "12 Main St", city: "Austin", state: "TX", zip: "73301" };
  assert.strictEqual((await guest("/api/shop/orders", { json: { ...ship, state: "ZZ", items: [{ id: cheap.id, qty: 1 }] } })).status, 400);
  assert.strictEqual((await guest("/api/shop/orders", { json: { ...ship, items: [{ id: cheap.id, qty: 99 }] } })).body.error, "qty_limit");
  const ord = (await guest("/api/shop/orders", { json: { ...ship, items: [{ id: fryer.id, qty: 1 }, { id: cheap.id, qty: 1 }] } })).body;
  assert.strictEqual(ord.order.shipping_cents, 0, "envío gratis desde US$35");
  assert.strictEqual(ord.order.fund_cents, Math.round((fryer.price_cents + cheap.price_cents) * 0.05));
  assert.strictEqual((await jar()(`/api/shop/orders/${ord.order.id}?t=wrong`)).status, 404, "sin token no se ve el pedido");
  await guest(`/api/shop/orders/${ord.order.id}/paypal`, { json: { token: ord.token } });
  const paid = (await guest(`/api/shop/orders/${ord.order.id}/capture`, { json: { token: ord.token } })).body.order;
  assert.strictEqual(paid.status, "paid");
  const again = (await guest(`/api/shop/orders/${ord.order.id}/capture`, { json: { token: ord.token } })).body.order;
  assert.strictEqual(again.status, "paid", "capturar dos veces no duplica");
  const statsShop = (await jar()("/api/stats")).body;
  assert.strictEqual(statsShop.pool_cents, 7100 + ord.order.fund_cents, "el aporte de la tienda entra al Fondo");
  const adminProds = (await adm("/api/admin/shop/products")).body.products;
  assert.strictEqual(adminProds.find((p) => p.id === fryer.id).stock, 99, "inventario descontado");
  assert.strictEqual((await pat("/api/admin/shop/orders")).status, 403);
  // pedido pagado por enlace: el admin lo confirma, lo envía y luego lo reembolsa
  const ord2 = (await guest("/api/shop/orders", { json: { ...ship, items: [{ id: cheap.id, qty: 1 }] } })).body;
  assert.strictEqual((await adm(`/api/admin/shop/orders/${ord2.order.id}/status`, { json: { status: "paid" } })).body.error, "reference_required");
  assert.strictEqual((await adm(`/api/admin/shop/orders/${ord2.order.id}/status`, { json: { status: "paid", reference: "5TY12345" } })).body.order.status, "paid");
  assert.strictEqual((await adm(`/api/admin/shop/orders/${ord2.order.id}/status`, { json: { status: "delivered" } })).status, 409);
  assert.strictEqual((await adm(`/api/admin/shop/orders/${ord2.order.id}/status`, { json: { status: "shipped", tracking: "1Z999" } })).body.order.tracking, "1Z999");
  await adm(`/api/admin/shop/orders/${ord2.order.id}/status`, { json: { status: "refunded" } });
  assert.strictEqual((await jar()("/api/stats")).body.pool_cents, 7100 + ord.order.fund_cents, "el reembolso retira su aporte");
  const sumShop = (await adm("/api/admin/shop/summary")).body;
  assert.strictEqual(sumShop.sold.n, 1);
  // crear y editar producto
  const np = await adm("/api/admin/shop/products", { json: { slug: "Test Item", name_en: "Test item", category: "home", price_cents: 500 } });
  assert.strictEqual(np.status, 200);
  assert.strictEqual((await adm(`/api/admin/shop/products/${np.body.id}`, { method: "PUT", json: { active: false } })).status, 200);
  assert.ok(!(await guest("/api/shop/products")).body.products.some((p) => p.id === np.body.id), "inactivo no se muestra");
  const page = await fetch(base + "/shop/p/air-fryer-6qt");
  assert.ok((await page.text()).includes("Mecenas Shop"));
  console.log("OK: tienda — catálogo, precios del servidor, pedido, pago simulado, inventario, aporte al Fondo, reembolso y admin.");

  console.log("OK: fondo de donaciones, reparto por necesidad con 10 %, perfil, cifras públicas y usuarios.");
  console.log("OK: registro, verificación, feed, reserva, PayPal simulado, pago al emisor, cripto y resumen.");
  console.log("Comisiones cobradas:", sum.payments.fees / 100, "USD");
  srv.close(); process.exit(0);
})().catch((e) => { console.error("FALLÓ:", e); srv.close(); process.exit(1); });
