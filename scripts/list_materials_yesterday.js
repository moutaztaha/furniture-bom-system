const path = require('path');
const { getDatabase } = require('../database/init');

(async () => {
  try {
    const db = await getDatabase();
    console.log('Listing materials created yesterday...');

    const query = `
      SELECT 
        m.id, m.name, m.current_cost, m.purchase_unit, m.consumption_unit,
        m.category_id, m.subcategory_id, m.created_at, m.updated_at,
        c.name AS category_name, sc.name AS subcategory_name
      FROM materials m
      LEFT JOIN categories c ON m.category_id = c.id
      LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
      WHERE DATE(m.created_at) = DATE('now', '-1 day')
      ORDER BY m.created_at DESC, m.id DESC
    `;

    db.all(query, [], (err, rows) => {
      if (err) {
        console.error('Error querying materials:', err);
        db.close();
        process.exit(1);
      }

      if (!rows || rows.length === 0) {
        console.log('No materials found for yesterday.');
      } else {
        console.log(JSON.stringify(rows, null, 2));
      }
      db.close();
    });
  } catch (e) {
    console.error('Failed to open database:', e);
    process.exit(1);
  }
})();