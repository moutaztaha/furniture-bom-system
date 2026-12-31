const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('f:/AI/BOM - Copy (4)/database/bom.sqlite');
db.all("PRAGMA table_info(cabinet_parts)", (err, rows) => {
  if (err) console.error(err);
  else console.log(rows);
});