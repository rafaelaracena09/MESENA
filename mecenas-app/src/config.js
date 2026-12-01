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

  MAX_BILL_CENTS: num(env.MAX_BILL_CENTS, 100000), // US$1,000 por factura
  RESERVE_MINUTES: num(env.RESERVE_MINUTES, 15),
  MAX_UPLOAD_MB: num(env.MAX_UPLOAD_MB, 5),
};
