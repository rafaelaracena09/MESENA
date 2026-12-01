// Fondo anual de donaciones: saldo, vista previa y reparto por necesidad.
const C = require("./config");
const db = require("./db");

// Tipos de factura admitidos (la clave se guarda en la base; la interfaz la traduce)
const BILL_TYPES = [
  "Electricity", "Water", "Gas", "Internet", "Phone", "Rent", "Mortgage", "Tuition", "SchoolSupplies",
  "Health", "Medicine", "Hospital", "Insurance", "Childcare", "Transport", "Loan", "Funeral", "Legal", "Other",
];

const lastDistribution = () => db.prepare("SELECT * FROM distributions ORDER BY year DESC LIMIT 1").get();

/** Fecha del próximo reparto (ISO yyyy-mm-dd) y año del ciclo que se repartirá. */
function nextDistribution(today = new Date()) {
  const [mm, dd] = C.POOL_DISTRIBUTION_DATE.split("-").map(Number);
  // El reparto de este año sigue pendiente aunque la fecha haya pasado, hasta que el administrador lo ejecute.
  const last = lastDistribution();
  let year = today.getUTCFullYear();
  if (last && last.year >= year) year = last.year + 1;
  const date = new Date(Date.UTC(year, mm - 1, dd)).toISOString().slice(0, 10);
  return { year, date, due: today.toISOString().slice(0, 10) >= date };
}

/** Estado del ciclo actual: donaciones confirmadas sin repartir, comisión y saldo disponible. */
function cycle() {
  const d = db.prepare("SELECT COUNT(*) n, COUNT(DISTINCT user_id) donors, COALESCE(SUM(amount_cents),0) cents FROM donations WHERE status='confirmed' AND distribution_id IS NULL").get();
  const pending = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_cents),0) cents FROM donations WHERE status='pending_confirmation'").get();
  const carryIn = lastDistribution()?.carry_out_cents || 0;
  const fee = Math.round(d.cents * C.POOL_FEE_RATE);
  return {
    donations_count: d.n, donors: d.donors, donations_cents: d.cents,
    pending_count: pending.n, pending_cents: pending.cents,
    fee_rate: C.POOL_FEE_RATE, fee_cents: fee, carry_in_cents: carryIn,
    available_cents: d.cents - fee + carryIn,
    next: nextDistribution(),
  };
}

/**
 * Elige facturas por necesidad: primero el nivel de necesidad (5 = urgente),
 * luego la fecha de vencimiento más próxima y, a igualdad, la de menor monto.
 * Solo se pagan facturas completas; lo que sobra pasa al año siguiente.
 */
function plan() {
  const c = cycle();
  const t = new Date().toISOString();
  const candidates = db.prepare(`SELECT b.id, b.bill_type, b.issuer, b.amount_cents, b.due_date, b.need_level, b.household_size, u.name owner_name, u.city owner_city
    FROM bills b JOIN users u ON u.id=b.user_id
    WHERE b.status='verified' AND (b.reserved_until IS NULL OR b.reserved_until < ?)
    ORDER BY b.need_level DESC, b.due_date ASC, b.amount_cents ASC`).all(t);
  let left = c.available_cents;
  const picked = [];
  for (const b of candidates) {
    if (b.amount_cents <= left) { picked.push(b); left -= b.amount_cents; }
  }
  return { cycle: c, picked, allocated_cents: c.available_cents - left, carry_out_cents: left, candidates: candidates.length };
}

/** Ejecuta el reparto del año. Devuelve la fila de distributions creada. */
function distribute(adminId, { uid, now }) {
  return db.transaction(() => {
    const p = plan();
    const year = p.cycle.next.year;
    if (db.prepare("SELECT 1 FROM distributions WHERE year=?").get(year)) throw Object.assign(new Error("already_distributed"), { code: "already_distributed" });
    const id = uid();
    db.prepare(`INSERT INTO distributions (id,year,donations_cents,fee_cents,carry_in_cents,allocated_cents,carry_out_cents,bills_count,created_by)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(id, year, p.cycle.donations_cents, p.cycle.fee_cents, p.cycle.carry_in_cents, p.allocated_cents, p.carry_out_cents, p.picked.length, adminId);
    db.prepare("UPDATE donations SET distribution_id=? WHERE status='confirmed' AND distribution_id IS NULL").run(id);
    const pay = db.prepare(`INSERT INTO payments (id,bill_id,payer_id,method,funding_source,bill_cents,fee_cents,proc_cents,total_cents,status,captured_at,distribution_id)
      VALUES (?,?,?,'pool','Mecenas Fund',?,0,0,?,'captured',?,?)`);
    const fund = db.prepare("UPDATE bills SET status='funded', reserved_by=NULL, reserved_until=NULL WHERE id=? AND status='verified'");
    for (const b of p.picked) {
      if (fund.run(b.id).changes) pay.run(uid(), b.id, adminId, b.amount_cents, b.amount_cents, now(), id);
    }
    return db.prepare("SELECT * FROM distributions WHERE id=?").get(id);
  })();
}

module.exports = { BILL_TYPES, cycle, plan, distribute, nextDistribution };
