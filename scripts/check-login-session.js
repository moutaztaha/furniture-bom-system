const { getDatabase } = require('../database/init');

(async () => {
  try {
    const db = await getDatabase();
    db.all('SELECT id, user_id, session_token, expires_at, created_at FROM user_sessions ORDER BY id DESC LIMIT 5', (err, rows) => {
      if (err) {
        console.error('Error querying sessions:', err);
      } else {
        console.log('Recent sessions:', rows);
      }
      db.close();
    });
  } catch (e) {
    console.error('Database error:', e);
  }
})();