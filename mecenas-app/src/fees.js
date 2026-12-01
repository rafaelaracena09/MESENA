const C = require("./config");

const METHODS = {
  usd: { label: "PayPal (USD)", pct: () => C.USD_PCT, fixed: () => C.USD_FIXED_CENTS },
  crypto: { label: "Crypto (USDT/USDC)", pct: () => C.CRYPTO_PCT, fixed: () => C.CRYPTO_FIXED_CENTS },
};

/**
 * Calcula el cobro en centavos. El mecenas paga:
 *   factura + comisión de mediación (FEE_RATE) + costo de procesamiento de PayPal,
 * con el costo de PayPal "inflado" para que, tras el descuento de PayPal,
 * la factura y la comisión lleguen completas.
 */
function quote(billCents, method) {
  const m = METHODS[method];
  if (!m) throw new Error("Método de pago no válido");
  const fee = Math.round(billCents * C.FEE_RATE);
  const total = Math.ceil((billCents + fee + m.fixed()) / (1 - m.pct()));
  const proc = total - billCents - fee;
  // service_cents = lo que se muestra al mecenas como una sola línea "Service fee"
  return { method, bill_cents: billCents, fee_cents: fee, proc_cents: proc, service_cents: fee + proc, total_cents: total };
}

const cents = (c) => (c / 100).toFixed(2);

module.exports = { quote, METHODS, cents };
