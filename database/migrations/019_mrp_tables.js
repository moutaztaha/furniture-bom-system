module.exports.up = async (db) => {
  await new Promise((resolve, reject) => db.serialize(() => {
    db.run('BEGIN');
    const stmts = [
      `CREATE TABLE IF NOT EXISTS lead_times (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        material_id INTEGER NOT NULL,
        supplier_id INTEGER,
        days INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS supplier_price_breaks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        supplier_id INTEGER NOT NULL,
        material_id INTEGER NOT NULL,
        min_qty REAL NOT NULL,
        price REAL NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS mrp_recommendations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        material_id INTEGER NOT NULL,
        qty REAL NOT NULL,
        due_date DATETIME,
        source_order_id INTEGER,
        status TEXT DEFAULT 'DRAFT',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`
    ];
    let pending = stmts.length;
    stmts.forEach(sql => db.run(sql, [], (err) => {
      if (err) return reject(err);
      if (--pending === 0) db.run('COMMIT', [], (e) => e ? reject(e) : resolve());
    }));
  }));
};
