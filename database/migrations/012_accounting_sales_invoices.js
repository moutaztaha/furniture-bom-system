module.exports = {
  up: async (db, logger) => {
    return new Promise((resolve, reject) => {
      try {
        db.serialize(() => {
          db.run(`
            CREATE TABLE IF NOT EXISTS accounting_sales_invoices (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              customer_name TEXT,
              invoice_no TEXT,
              invoice_date DATETIME,
              currency TEXT DEFAULT 'USD',
              total_amount REAL NOT NULL,
              status TEXT DEFAULT 'DRAFT', -- DRAFT, POSTED, VOID
              posted_entry_id INTEGER,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
          `, (err) => {
            if (err) {
              if (logger) console.error('Error creating accounting_sales_invoices table:', err);
              reject(err);
              return;
            }
          });

          const indexes = [
            `CREATE INDEX IF NOT EXISTS idx_sales_invoices_no ON accounting_sales_invoices(invoice_no)`,
            `CREATE INDEX IF NOT EXISTS idx_sales_invoices_customer ON accounting_sales_invoices(customer_name)`,
            `CREATE INDEX IF NOT EXISTS idx_sales_invoices_status ON accounting_sales_invoices(status)`,
            `CREATE INDEX IF NOT EXISTS idx_sales_invoices_date ON accounting_sales_invoices(invoice_date)`
          ];
          for (const sql of indexes) {
            db.run(sql, (err) => {
              if (err) {
                if (logger) console.error('Error creating accounting_sales_invoices index:', err);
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
      db.run(`DROP TABLE IF EXISTS accounting_sales_invoices`, (err) => {
        if (err) {
          if (logger) console.error('Error dropping accounting_sales_invoices table:', err);
          reject(err);
          return;
        }
        resolve();
      });
    });
  }
};
