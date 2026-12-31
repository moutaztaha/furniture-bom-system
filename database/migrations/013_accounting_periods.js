module.exports = {
  name: '013_accounting_periods',
  up: async (db, logger) => {
    return new Promise((resolve, reject) => {
      try {
        db.serialize(() => {
          db.run(`
            CREATE TABLE IF NOT EXISTS accounting_periods (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT UNIQUE,
              start_date DATETIME NOT NULL,
              end_date DATETIME NOT NULL,
              status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
          `, (err) => {
            if (err) {
              if (logger) console.error('Error creating accounting_periods table:', err);
              reject(err);
              return;
            }
          });

          const indexes = [
            `CREATE INDEX IF NOT EXISTS idx_periods_status ON accounting_periods(status)`,
            `CREATE INDEX IF NOT EXISTS idx_periods_start ON accounting_periods(start_date)`,
            `CREATE INDEX IF NOT EXISTS idx_periods_end ON accounting_periods(end_date)`
          ];
          for (const sql of indexes) {
            db.run(sql, (err) => {
              if (err) {
                if (logger) console.error('Error creating accounting_periods index:', err);
                reject(err);
                return;
              }
            });
          }

          resolve();
        });
      } catch (e) {
        reject(e);
      }
    });
  },
  down: async (db, logger) => {
    return new Promise((resolve, reject) => {
      db.run(`DROP TABLE IF EXISTS accounting_periods`, (err) => {
        if (err) {
          if (logger) console.error('Error dropping accounting_periods table:', err);
          reject(err);
          return;
        }
        resolve();
      });
    });
  }
};
