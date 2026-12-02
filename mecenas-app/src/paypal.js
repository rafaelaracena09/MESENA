const crypto = require("crypto");
const C = require("./config");
const { cents } = require("./fees");

const BASE = C.PAYPAL_MODE === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
const mockOrders = new Map();

async function token() {
  const auth = Buffer.from(`${C.PAYPAL_CLIENT_ID}:${C.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const r = await fetch(`${BASE}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!r.ok) throw new Error(`PayPal token ${r.status}: ${await r.text()}`);
  return (await r.json()).access_token;
}

async function api(method, path, body, extraHeaders = {}) {
  const t = await token();
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(`PayPal ${path} ${r.status}`);
    err.details = data;
    throw err;
  }
  return data;
}

/** Crea una orden con el desglose: factura, comisión y procesamiento. */
async function createOrder({ paymentId, bill, q }) {
  if (C.PAYPAL_MODE === "mock") {
    const id = "MOCK-" + crypto.randomBytes(6).toString("hex").toUpperCase();
    mockOrders.set(id, { amount: cents(q.total_cents), paymentId });
    return { id };
  }
  const item = (name, c) => ({ name: name.slice(0, 127), quantity: "1", category: "DIGITAL_GOODS", unit_amount: { currency_code: "USD", value: cents(c) } });
  return api("POST", "/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{
      reference_id: bill.id,
      custom_id: paymentId,
      description: `Bill payment ${bill.issuer} via Mecenas`.slice(0, 127),
      amount: {
        currency_code: "USD",
        value: cents(q.total_cents),
        breakdown: { item_total: { currency_code: "USD", value: cents(q.total_cents) } },
      },
      items: [
        item(`Bill payment: ${bill.issuer} (${bill.bill_type})`, q.bill_cents),
        item("Service fee", q.service_cents),
      ],
    }],
    application_context: { brand_name: "Mecenas", shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" },
  }, { "PayPal-Request-Id": paymentId });
}

/** Captura la orden y devuelve { status, captureId, amount, fundingSource }. */
async function captureOrder(orderId) {
  if (C.PAYPAL_MODE === "mock") {
    const o = mockOrders.get(orderId);
    if (!o) throw new Error("Orden simulada no encontrada");
    return { status: "COMPLETED", captureId: "MOCKCAP-" + crypto.randomBytes(5).toString("hex").toUpperCase(), amount: o.amount, fundingSource: "mock" };
  }
  const d = await api("POST", `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {}, { "PayPal-Request-Id": "cap-" + orderId });
  const cap = d.purchase_units?.[0]?.payments?.captures?.[0] || {};
  return {
    status: d.status,
    captureId: cap.id,
    amount: cap.amount?.value,
    fundingSource: Object.keys(d.payment_source || {})[0] || "paypal",
  };
}

/** Verifica la firma de un webhook con la API de PayPal. */
async function verifyWebhook(headers, event) {
  if (C.PAYPAL_MODE === "mock") return true;
  if (!C.PAYPAL_WEBHOOK_ID) return false;
  const d = await api("POST", "/v1/notifications/verify-webhook-signature", {
    auth_algo: headers["paypal-auth-algo"],
    cert_url: headers["paypal-cert-url"],
    transmission_id: headers["paypal-transmission-id"],
    transmission_sig: headers["paypal-transmission-sig"],
    transmission_time: headers["paypal-transmission-time"],
    webhook_id: C.PAYPAL_WEBHOOK_ID,
    webhook_event: event,
  });
  return d.verification_status === "SUCCESS";
}

/** Orden de la tienda: productos físicos con envío a la dirección que dio el cliente. */
async function createShopOrder(order) {
  if (C.PAYPAL_MODE === "mock") {
    const id = "MOCK-" + crypto.randomBytes(6).toString("hex").toUpperCase();
    mockOrders.set(id, { amount: cents(order.total_cents), shopOrderId: order.id });
    return { id };
  }
  const money = (c) => ({ currency_code: "USD", value: cents(c) });
  return api("POST", "/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{
      reference_id: order.code,
      custom_id: "shop:" + order.id,
      description: `Mecenas Shop order ${order.code}`,
      amount: {
        currency_code: "USD",
        value: cents(order.total_cents),
        breakdown: { item_total: money(order.subtotal_cents), shipping: money(order.shipping_cents) },
      },
      items: order.items.map((i) => ({ name: i.name.slice(0, 127), sku: i.slug, quantity: String(i.qty), category: "PHYSICAL_GOODS", unit_amount: money(i.price_cents) })),
      shipping: {
        name: { full_name: order.name.slice(0, 300) },
        address: { address_line_1: order.address1, address_line_2: order.address2 || undefined, admin_area_2: order.city, admin_area_1: order.state, postal_code: order.zip, country_code: "US" },
      },
    }],
    application_context: { brand_name: "Mecenas Shop", shipping_preference: "SET_PROVIDED_ADDRESS", user_action: "PAY_NOW" },
  }, { "PayPal-Request-Id": "shop-" + order.id });
}

module.exports = { createOrder, createShopOrder, captureOrder, verifyWebhook };
