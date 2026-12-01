const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const { DATA_DIR } = require("./config");

fs.mkdirSync(path.join(DATA_DIR, "uploads"), { recursive: true });
const db = new Database(path.join(DATA_DIR, "mecenas.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL DEFAULT '',
  pass_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  bill_type TEXT NOT NULL,
  issuer TEXT NOT NULL,
  account_ref TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  due_date TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  file_path TEXT NOT NULL,
  file_mime TEXT NOT NULL,
  sample_path TEXT,
  sample_mime TEXT,
  -- pending_review | verified | rejected | funded | paid_to_issuer
  status TEXT NOT NULL DEFAULT 'pending_review',
  review_notes TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  reserved_by TEXT REFERENCES users(id),
  reserved_until TEXT,
  issuer_payment_ref TEXT,
  issuer_paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS bills_status ON bills(status);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  bill_id TEXT NOT NULL REFERENCES bills(id),
  payer_id TEXT NOT NULL REFERENCES users(id),
  method TEXT NOT NULL,             -- usd | crypto (lo que eligió el mecenas)
  funding_source TEXT,              -- lo que PayPal reporta al capturar
  bill_cents INTEGER NOT NULL,
  fee_cents INTEGER NOT NULL,
  proc_cents INTEGER NOT NULL,
  total_cents INTEGER NOT NULL,
  paypal_order_id TEXT UNIQUE,
  paypal_capture_id TEXT,
  -- created | captured | failed | cancelled | refunded
  status TEXT NOT NULL DEFAULT 'created',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  captured_at TEXT
);
CREATE INDEX IF NOT EXISTS payments_payer ON payments(payer_id);

-- Donaciones en cripto al fondo anual
CREATE TABLE IF NOT EXISTS donations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  network TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  tx_hash TEXT NOT NULL UNIQUE,
  message TEXT NOT NULL DEFAULT '',
  anonymous INTEGER NOT NULL DEFAULT 0,
  -- pending_confirmation | confirmed | rejected
  status TEXT NOT NULL DEFAULT 'pending_confirmation',
  review_notes TEXT NOT NULL DEFAULT '',
  confirmed_by TEXT REFERENCES users(id),
  confirmed_at TEXT,
  distribution_id TEXT REFERENCES distributions(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS donations_status ON donations(status);

-- Reparto anual del fondo
CREATE TABLE IF NOT EXISTS distributions (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL UNIQUE,
  donations_cents INTEGER NOT NULL,   -- donaciones nuevas del ciclo
  fee_cents INTEGER NOT NULL,         -- comisión de la plataforma (POOL_FEE_RATE)
  carry_in_cents INTEGER NOT NULL,    -- saldo que venía del reparto anterior
  allocated_cents INTEGER NOT NULL,   -- pagado a facturas
  carry_out_cents INTEGER NOT NULL,   -- saldo que pasa al próximo año
  bills_count INTEGER NOT NULL,
  fee_status TEXT NOT NULL DEFAULT 'pending', -- pending | sent
  fee_reference TEXT,
  fee_sent_at TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Migraciones suaves: agrega columnas nuevas si la base ya existía
const addCol = (table, col, def) => {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
};
addCol("users", "country", "TEXT NOT NULL DEFAULT ''");
addCol("users", "phone", "TEXT NOT NULL DEFAULT ''");
addCol("users", "bio", "TEXT NOT NULL DEFAULT ''");
addCol("users", "lang", "TEXT NOT NULL DEFAULT ''");
addCol("users", "role", "TEXT NOT NULL DEFAULT 'both'"); // patron | requester | both
addCol("users", "anon_default", "INTEGER NOT NULL DEFAULT 0");
addCol("bills", "need_level", "INTEGER NOT NULL DEFAULT 3"); // 1 (baja) a 5 (urgente)
addCol("bills", "household_size", "INTEGER NOT NULL DEFAULT 0");
addCol("payments", "distribution_id", "TEXT");
addCol("donations", "amount_btc", "TEXT NOT NULL DEFAULT ''"); // monto en BTC declarado por el donante

module.exports = db;
