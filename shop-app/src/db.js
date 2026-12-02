const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const { DATA_DIR } = require("./config");

fs.mkdirSync(path.join(DATA_DIR, "uploads"), { recursive: true });
const db = new Database(path.join(DATA_DIR, "shop.db"));
db.pragma("journal_mode = WAL");
module.exports = db;
