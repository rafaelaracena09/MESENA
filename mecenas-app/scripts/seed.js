// Crea un administrador, un mecenas de prueba y facturas de ejemplo ya verificadas.
// Uso: npm run seed   (solo para pruebas; no usar en producción)
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const C = require("../src/config");
const db = require("../src/db");

const uid = () => crypto.randomUUID();
const addUser = (name, email, city, admin) => {
  const ex = db.prepare("SELECT id FROM users WHERE email=?").get(email);
  if (ex) return ex.id;
  const id = uid();
  db.prepare("INSERT INTO users (id,name,email,city,pass_hash,is_admin) VALUES (?,?,?,?,?,?)").run(id, name, email, city, bcrypt.hashSync("demo12345", 10), admin ? 1 : 0);
  return id;
};
const adminId = addUser("Admin Mecenas", "admin@mecenas.test", "Santo Domingo, DO", true);
addUser("Patron Demo", "patron@mecenas.test", "Riyadh, SA", false);

// imagen mínima de marcador para el archivo de factura
const placeholder = "seed-placeholder.png";
const dest = path.join(C.DATA_DIR, "uploads", placeholder);
if (!fs.existsSync(dest)) fs.copyFileSync(path.join(__dirname, "..", "public", "icon-192.png"), dest);

const bills = [
  ["María Rosario", "maria@mecenas.test", "Santiago, DO", "Electricity", "EDENORTE", "NIC 4128830", 4680, "Three kids at home and the lights must stay on."],
  ["Ana Mateo", "ana@mecenas.test", "San Juan, DO", "Tuition", "Colegio San Rafael", "2026-118", 8500, "My daughter's last term before graduating."],
  ["Carmen Peña", "carmen@mecenas.test", "Santo Domingo, DO", "Internet", "Claro", "80934512", 3190, "I study online at night."],
  ["Pedro Ruiz", "pedro@mecenas.test", "Mexico City, MX", "Electricity", "CFE", "512004778901", 2840, "My grandfather uses an oxygen concentrator."],
];
const due = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
bills.forEach(([name, email, city, type, issuer, acc, cents, msg], i) => {
  const owner = addUser(name, email, city, false);
  if (db.prepare("SELECT 1 FROM bills WHERE user_id=?").get(owner)) return;
  db.prepare(`INSERT INTO bills (id,user_id,bill_type,issuer,account_ref,amount_cents,due_date,message,file_path,file_mime,status,reviewed_by,reviewed_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,'verified',?,datetime('now'))`).run(uid(), owner, type, issuer, acc, cents, due(5 + i * 3), msg, placeholder, "image/png", adminId);
});
console.log("Listo. Usuarios de prueba (contraseña demo12345): admin@mecenas.test, patron@mecenas.test");
