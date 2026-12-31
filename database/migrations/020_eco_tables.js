module.exports.up = async (db) => {
  await new Promise((resolve, reject) => db.serialize(() => {
    db.run('BEGIN');
    const stmts = [
      `CREATE TABLE IF NOT EXISTS bom_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bom_id INTEGER NOT NULL,
        version_no INTEGER NOT NULL,
        snapshot TEXT NOT NULL,
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS bom_eco (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bom_id INTEGER NOT NULL,
        change_notes TEXT,
        effectivity_date DATETIME,
        status TEXT DEFAULT 'PROPOSED',
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS bom_substitutes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bom_id INTEGER NOT NULL,
        material_id INTEGER NOT NULL,
        substitute_id INTEGER NOT NULL,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`
    ];
    let pending = stmts.length;
    stmts.forEach(sql => db.run(sql, [], (err) => {
      if (err) return reject(err);
      if (--pending === 0) db.run('COMMIT', [], (e) => e ? reject(e) : resolve());
    }));
  }));
};
