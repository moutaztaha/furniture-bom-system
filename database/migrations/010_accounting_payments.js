module.exports = {
  name: '010_accounting_payments',
  up: async (db, logger) => {
    return new Promise((resolve, reject) => {
      try {
        db.serialize(() => {
          db.run(`
            CREATE TABLE IF NOT EXISTS accounting_payments (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              type TEXT NOT NULL CHECK (type IN ('SUPPLIER','CLIENT')),
              supplier_id INTEGER,
              customer_name TEXT,
              invoice_id INTEGER,
              payment_date DATETIME DEFAULT CURRENT_TIMESTAMP,
              currency TEXT DEFAULT 'USD',
              amount REAL NOT NULL CHECK (amount > 0),
              method TEXT,
              reference TEXT,
              notes TEXT,
              status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','VOID')),
              posted_entry_id INTEGER,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME
            )
          `, (err) => {
            if (err) {
              console.error('Error creating accounting_payments table:', err);
              reject(err);
              return;
            }
          });

          const indexes = [
            `CREATE INDEX IF NOT EXISTS idx_payments_type ON accounting_payments(type)`,
            `CREATE INDEX IF NOT EXISTS idx_payments_supplier ON accounting_payments(supplier_id)`,
            `CREATE INDEX IF NOT EXISTS idx_payments_invoice ON accounting_payments(invoice_id)`,
            `CREATE INDEX IF NOT EXISTS idx_payments_status ON accounting_payments(status)`,
            `CREATE INDEX IF NOT EXISTS idx_payments_date ON accounting_payments(payment_date)`
          ];
          for (const sql of indexes) {
            db.run(sql, (err) => {
              if (err) {
                console.error('Error creating accounting_payments index:', err);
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
      db.run(`DROP TABLE IF EXISTS accounting_payments`, (err) => {
        if (err) {
          console.error('Error dropping accounting_payments table:', err);
          reject(err);
          return;
        }
        resolve();
      });
    });
  }
};
