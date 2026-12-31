const { getDatabase } = require('../database/init');

(async () => {
  const db = await getDatabase();
  db.all('SELECT id, name, email, is_active FROM suppliers ORDER BY id DESC LIMIT 5', [], (err, rows) => {
    if (err) {
      console.error('Error querying suppliers:', err.message);
      process.exit(1);
    }
    console.log(JSON.stringify(rows, null, 2));
    process.exit(0);
  });
})();