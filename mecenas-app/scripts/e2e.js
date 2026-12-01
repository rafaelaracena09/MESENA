// Prueba de punta a punta en modo simulado (sin PayPal real).
process.env.DATA_DIR = require("path").join(require("os").tmpdir(), "mecenas-e2e-" + Date.now());
process.env.PAYPAL_MODE = "mock";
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
  console.log("OK: registro, verificación, feed, reserva, PayPal simulado, pago al emisor, cripto y resumen.");
  console.log("Comisiones cobradas:", sum.payments.fees / 100, "USD");
  srv.close(); process.exit(0);
})().catch((e) => { console.error("FALLÓ:", e); srv.close(); process.exit(1); });
