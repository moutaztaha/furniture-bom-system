const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'database', 'bom_system.db');
const table = process.argv[2];

if (!table) {
  console.error('Usage: node scripts/inspect_table_sql.js <table_name>');
  process.exit(1);
}

const db = new sqlite3.Database(DB_PATH);
db.all("SELECT name, sql FROM sqlite_master WHERE type='table' AND name = ?", [table], (err, rows) => {
  if (err) {
    console.error(err);
    db.close();
    process.exit(1);
  }
  console.log(JSON.stringify(rows, null, 2));
  db.close();
});