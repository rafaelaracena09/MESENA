const path = require("path");

// Carga simple de .env (sin dependencias)
try {
  const fs = require("fs");
  const p = path.join(__dirname, "..", ".env");
  if (fs.existsSync(p)) {
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
} catch (e) { /* sin .env */ }

const env = process.env;
const num = (v, d) => (v === undefined || v === "" ? d : Number(v));

module.exports = {
  PORT: num(env.PORT, 3000),
  NODE_ENV: env.NODE_ENV || "development",
  DATA_DIR: env.DATA_DIR || path.join(__dirname, "..", "data"),
  SESSION_SECRET: env.SESSION_SECRET || "cambia-este-secreto-en-produccion",
  PUBLIC_URL: env.PUBLIC_URL || "http://localhost:3000",

  // PayPal: mock | sandbox | live
  PAYPAL_MODE: env.PAYPAL_MODE || "mock",
  PAYPAL_CLIENT_ID: env.PAYPAL_CLIENT_ID || "",
  PAYPAL_CLIENT_SECRET: env.PAYPAL_CLIENT_SECRET || "",
  PAYPAL_WEBHOOK_ID: env.PAYPAL_WEBHOOK_ID || "",
  PAYPAL_SDK_PARAMS: env.PAYPAL_SDK_PARAMS || "",

  // Comisión de mediación de la plataforma
  FEE_RATE: num(env.FEE_RATE, 0.03),
  // Costo de PayPal que se traslada al mecenas (tarifas EE. UU. 2026)
  USD_PCT: num(env.USD_PCT, 0.0349),
  USD_FIXED_CENTS: num(env.USD_FIXED_CENTS, 49),
  // Cripto directo a la billetera de la plataforma (funciona desde RD).
  // PayPal Pay with Crypto solo existe para comercios de EE. UU.
  CRYPTO_PCT: num(env.CRYPTO_PCT, 0),
  CRYPTO_FIXED_CENTS: num(env.CRYPTO_FIXED_CENTS, 0),
  // JSON: {"USDT (TRON TRC-20)":"T...","USDC (Polygon)":"0x..."}
  CRYPTO_WALLETS: (() => { try { return JSON.parse(env.CRYPTO_WALLETS || "{}"); } catch (e) { return {}; } })(),
  CRYPTO_RESERVE_MINUTES: num(env.CRYPTO_RESERVE_MINUTES, 60),
  USD_TO_SAR: num(env.USD_TO_SAR, 3.75),

  // Administradores: correos separados por coma. Si está vacío, el primer usuario registrado es administrador.
  ADMIN_EMAILS: String(env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),

  // Fondo anual de donaciones en cripto
  // Billeteras para donaciones (JSON como CRYPTO_WALLETS). Si no se define, usa CRYPTO_WALLETS.
  DONATION_WALLETS: (() => { try { return JSON.parse(env.DONATION_WALLETS || env.CRYPTO_WALLETS || "{}"); } catch (e) { return {}; } })(),
  // Donaciones solo por enlaces de pago (JSON nombre → URL). Si hay enlaces, no se muestran direcciones de billetera.
  DONATION_LINKS: (() => { try { return JSON.parse(env.DONATION_LINKS || '{"PayPal or card":"https://www.paypal.com/ncp/payment/LJU8TJSM6JJEA","Ko-fi":"https://ko-fi.com/mecenasfund"}'); } catch (e) { return {}; } })(),
  // Dirección BTC para donar (única opción cripto). Se agrega como enlace bitcoin: con copia de la dirección.
  DONATION_BTC_ADDRESS: env.DONATION_BTC_ADDRESS || "",
  DONATION_ETH_ADDRESS: env.DONATION_ETH_ADDRESS || "", // red Ethereum (ERC-20)
  OPERATOR_NAME: env.OPERATOR_NAME || "Luxeloot",
  CONTACT_EMAIL: env.CONTACT_EMAIL || "", // correo de contacto público (opcional)
  // Metas de ingresos de la plataforma (centavos): pagar servidor y luego publicidad
  MILESTONES: (() => { try { return JSON.parse(env.MILESTONES || '[{"cents":10000,"key":"server","cost":"US$7/mo"},{"cents":100000,"key":"ads","cost":""}]'); } catch (e) { return []; } })(), // empresa que opera Mecenas (se muestra en la portada y en los enlaces)
  POOL_FEE_RATE: num(env.POOL_FEE_RATE, 0.10), // 10 % de lo que genera el fondo
  POOL_FEE_PAYPAL: env.POOL_FEE_PAYPAL || "", // cuenta PayPal que recibe ese 10 %
  POOL_DISTRIBUTION_DATE: env.POOL_DISTRIBUTION_DATE || "12-15", // MM-DD, una vez al año
  MIN_DONATION_CENTS: num(env.MIN_DONATION_CENTS, 100),
  // Tienda (Mecenas Shop)
  SHOP_FUND_RATE: num(env.SHOP_FUND_RATE, 0.05),          // % del subtotal de cada pedido pagado que va al Fondo
  SHOP_SHIPPING_CENTS: num(env.SHOP_SHIPPING_CENTS, 599),  // envío fijo en EE. UU.
  SHOP_FREE_SHIP_CENTS: num(env.SHOP_FREE_SHIP_CENTS, 3500), // envío gratis desde este subtotal
  SHOP_MAX_QTY: num(env.SHOP_MAX_QTY, 10),
  SHOP_PAY_LINK: env.SHOP_PAY_LINK || "https://www.paypal.com/ncp/payment/LJU8TJSM6JJEA",
  FUND_GOAL_CENTS: num(env.FUND_GOAL_CENTS, 100000), // meta pública del Fondo (barra de progreso en la portada)

  MAX_BILL_CENTS: num(env.MAX_BILL_CENTS, 100000), // US$1,000 por factura
  RESERVE_MINUTES: num(env.RESERVE_MINUTES, 15),
  MAX_UPLOAD_MB: num(env.MAX_UPLOAD_MB, 5),
};
