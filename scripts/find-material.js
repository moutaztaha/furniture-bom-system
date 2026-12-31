const { getDatabase } = require('../database/init');

const name = process.argv[2];
if (!name) {
  console.error('Usage: node scripts/find-material.js "<material name>"');
  process.exit(1);
}

(async () => {
  const db = await getDatabase();
  db.all('SELECT id, name FROM materials WHERE name = ? LIMIT 10', [name], (err, rows) => {
    if (err) {
      console.error('Query error:', err.message);
    } else {
      console.log(`Matches in server DB: ${rows.length}`);
      rows.forEach(r => console.log(`  id=${r.id} name=${r.name}`));
    }
    db.close();
  });
})();