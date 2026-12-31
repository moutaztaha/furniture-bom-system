const { getDatabase } = require('../database/init');
const fs = require('fs');

(async () => {
  const db = await getDatabase();
  const logPath = 'scripts/seed_supplier_direct.log';
  const q = `INSERT INTO suppliers (
    name, contact_person, email, phone, address,
    payment_terms, lead_time_days, rating, notes, is_active, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`;

  const vals = [
    'Test Supplier Alpha',
    'Alex Buyer',
    'test-supplier@example.com',
    '1234567890',
    '123 Test St, Test City',
    'NET 30',
    7,
    4.5,
    'Seeded via direct DB insert'
  ];

  db.run(q, vals, function (err) {
    if (err) {
      const log = `ERROR ${err.message}`;
      fs.writeFileSync(logPath, log);
      console.error(log);
      process.exit(1);
    } else {
      const log = `CREATED ${this.lastID}`;
      fs.writeFileSync(logPath, log);
      console.log(log);
      process.exit(0);
    }
  });
})();