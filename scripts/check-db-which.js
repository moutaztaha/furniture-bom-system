const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPaths = [
  path.join(__dirname, '..', 'database', 'bom_system.db'),
  path.join(__dirname, '..', 'data', 'bom_system.db'),
  path.join(__dirname, '..', 'database', 'bom.db')
];

const targetName = process.argv[2] || 'A485 MASSA 18/2100*2800';

async function checkDb(dbPath) {
  return new Promise((resolve) => {
    const db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.log(`[${dbPath}] OPEN ERROR: ${err.message}`);
        return resolve();
      }
      db.get("SELECT COUNT(*) as cnt FROM sqlite_master WHERE type='table' AND name='materials'", (e, row) => {
        if (e) {
          console.log(`[${dbPath}] ERROR checking materials table: ${e.message}`);
          return db.close(() => resolve());
        }
        if (!row || !row.cnt) {
          console.log(`[${dbPath}] materials table missing`);
          return db.close(() => resolve());
        }
        db.all('SELECT id, name FROM materials WHERE name = ? LIMIT 5', [targetName], (e2, rows) => {
          if (e2) {
            console.log(`[${dbPath}] QUERY ERROR: ${e2.message}`);
          } else {
            console.log(`[${dbPath}] match count: ${rows.length}`);
            for (const r of rows) {
              console.log(`  id=${r.id} name=${r.name}`);
            }
          }
          db.close(() => resolve());
        });
      });
    });
  });
}

(async () => {
  console.log(`Searching for material name: ${targetName}`);
  for (const p of dbPaths) {
    await checkDb(p);
  }
})();