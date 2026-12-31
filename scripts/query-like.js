const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbArg = process.argv[2];
const pattern = process.argv[3];
if (!dbArg || !pattern) {
  console.error('Usage: node scripts/query-like.js <dbPath> "<LIKE pattern>"');
  process.exit(1);
}

const dbPath = path.isAbsolute(dbArg) ? dbArg : path.join(process.cwd(), dbArg);

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error(`[${dbPath}] OPEN ERROR: ${err.message}`);
    process.exit(2);
  }
  db.get("SELECT COUNT(*) as cnt FROM sqlite_master WHERE type='table' AND name='materials'", (e, row) => {
    if (e) {
      console.error(`[${dbPath}] ERROR checking materials table: ${e.message}`);
      db.close(() => process.exit(3));
      return;
    }
    if (!row || !row.cnt) {
      console.log(`[${dbPath}] materials table missing`);
      db.close(() => process.exit(0));
      return;
    }
    db.all('SELECT id, name FROM materials WHERE name LIKE ? LIMIT 20', [pattern], (e2, rows) => {
      if (e2) {
        console.error(`[${dbPath}] QUERY ERROR: ${e2.message}`);
      } else {
        console.log(`[${dbPath}] LIKE matches: ${rows.length}`);
        for (const r of rows) {
          console.log(`  id=${r.id} name=${r.name}`);
        }
      }
      db.close(() => process.exit(0));
    });
  });
});