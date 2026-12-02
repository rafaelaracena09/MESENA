// PayPal Orders v2 para la tienda. En modo "mock" simula órdenes para pruebas.
const crypto = require("crypto");
const C = require("./config");

const BASE = C.PAYPAL_MODE === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
const mockOrders = new Map();
const cents = (c) => (c / 100).toFixed(2);

async function token() {
  const auth = Buffer.from(`${C.PAYPAL_CLIENT_ID}:${C.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const r = await fetch(`${BASE}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
  if (!r.ok) throw new Error(`PayPal token ${r.status}`);
  return (await r.json()).access_token;
}
async function api(method, p, body, extra = {}) {
  const r = await fetch(`${BASE}${p}`, { method, headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", ...extra }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`PayPal ${p} ${r.status}`); e.details = d; throw e; }
  return d;
}

/** Orden con productos físicos y envío a la dirección que dio el cliente. */
async function createShopOrder(order) {
  if (C.PAYPAL_MODE === "mock") {
    const id = "MOCK-" + crypto.randomBytes(6).toString("hex").toUpperCase();
    mockOrders.set(id, { amount: cents(order.total_cents) });
    return { id };
  }
  const money = (c) => ({ currency_code: "USD", value: cents(c) });
  return api("POST", "/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{
      reference_id: order.code, custom_id: order.id, description: `Mecenas Shop order ${order.code}`,
      amount: { currency_code: "USD", value: cents(order.total_cents), breakdown: { item_total: money(order.subtotal_cents), shipping: money(order.shipping_cents) } },
      items: order.items.map((i) => ({ name: i.name.slice(0, 127), sku: i.slug, quantity: String(i.qty), category: "PHYSICAL_GOODS", unit_amount: money(i.price_cents) })),
      shipping: { name: { full_name: order.name.slice(0, 300) }, address: { address_line_1: order.address1, address_line_2: order.address2 || undefined, admin_area_2: order.city, admin_area_1: order.state, postal_code: order.zip, country_code: "US" } },
    }],
    application_context: { brand_name: "Mecenas Shop", shipping_preference: "SET_PROVIDED_ADDRESS", user_action: "PAY_NOW" },
  }, { "PayPal-Request-Id": "shop-" + order.id });
}

async function captureOrder(orderId) {
  if (C.PAYPAL_MODE === "mock") {
    if (!mockOrders.get(orderId)) throw new Error("Orden simulada no encontrada");
    return { status: "COMPLETED", captureId: "MOCKCAP-" + crypto.randomBytes(5).toString("hex").toUpperCase() };
  }
  const d = await api("POST", `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {}, { "PayPal-Request-Id": "cap-" + orderId });
  return { status: d.status, captureId: d.purchase_units?.[0]?.payments?.captures?.[0]?.id };
}

module.exports = { createShopOrder, captureOrder };
