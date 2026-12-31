module.exports = {
  up: async (db) => {
    const run = (sql, params = []) => new Promise((resolve, reject) => {
      db.run(sql, params, function(err){ if (err) return reject(err); resolve(this); });
    });

    // Create exchange_rates table
    await run(`
      CREATE TABLE IF NOT EXISTS exchange_rates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_currency TEXT NOT NULL,
        to_currency TEXT NOT NULL,
        rate REAL NOT NULL,
        rate_date TEXT NOT NULL,
        source TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        UNIQUE(from_currency, to_currency, rate_date)
      )
    `);

    await run(`CREATE INDEX IF NOT EXISTS idx_exrates_pair_date ON exchange_rates (from_currency, to_currency, rate_date)`);

    // Seed functional currency setting if missing
    await run(`INSERT OR IGNORE INTO accounting_settings (key, value) VALUES ('functional_currency', 'EGP')`);
  },
  down: async (db) => {
    const run = (sql, params = []) => new Promise((resolve, reject) => {
      db.run(sql, params, function(err){ if (err) return reject(err); resolve(this); });
    });
    await run(`DROP TABLE IF EXISTS exchange_rates`);
  }
};
