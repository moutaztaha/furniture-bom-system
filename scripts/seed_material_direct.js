const { getDatabase } = require('../database/init');
const fs = require('fs');

(async () => {
  const db = await getDatabase();
  const logPath = 'scripts/seed_material_direct.log';
  const q = `INSERT INTO materials (
    name, brand, current_cost, description, image_path,
    category_id, subcategory_id, purchase_unit, consumption_unit,
    base_unit, bom_unit, purchase_pack_size,
    unit_category, custom_conversions, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`;

  const vals = [
    'Test Material Alpha', null, 12.5, 'Seeded via direct DB insert', null,
    null, null, 'COUNT', 'COUNT', 'COUNT', 'COUNT', 1,
    'COUNT', '{}'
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