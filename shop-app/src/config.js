// Configuración de Mecenas Shop (app independiente). Todo se puede cambiar con variables de entorno en Render.
const path = require("path");
const env = process.env;
const num = (v, d) => (v === undefined || v === "" ? d : Number(v));

module.exports = {
  PORT: num(env.PORT, 3000),
  NODE_ENV: env.NODE_ENV || "development",
  DATA_DIR: env.DATA_DIR || path.join(__dirname, "..", "data"),
  SESSION_SECRET: env.SESSION_SECRET || "dev-only-change-me",
  // Administrador: un correo y una contraseña definidos en Render (sin cuentas de clientes)
  ADMIN_EMAIL: String(env.ADMIN_EMAIL || "").trim().toLowerCase(),
  ADMIN_PASSWORD: env.ADMIN_PASSWORD || "",
  OPERATOR_NAME: env.OPERATOR_NAME || "Luxeloot",
  CONTACT_EMAIL: env.CONTACT_EMAIL || "",
  // PayPal: mock (pruebas) | sandbox | live
  PAYPAL_MODE: env.PAYPAL_MODE || "mock",
  PAYPAL_CLIENT_ID: env.PAYPAL_CLIENT_ID || "",
  PAYPAL_CLIENT_SECRET: env.PAYPAL_CLIENT_SECRET || "",
  // Tienda
  SHOP_SHIPPING_CENTS: num(env.SHOP_SHIPPING_CENTS, 599),    // envío fijo en EE. UU.
  SHOP_FREE_SHIP_CENTS: num(env.SHOP_FREE_SHIP_CENTS, 3500), // envío gratis desde este subtotal
  SHOP_MAX_QTY: num(env.SHOP_MAX_QTY, 10),
  SHOP_PAY_LINK: env.SHOP_PAY_LINK || "https://www.paypal.com/ncp/payment/LJU8TJSM6JJEA",
  MAX_UPLOAD_MB: num(env.MAX_UPLOAD_MB, 5),
};
