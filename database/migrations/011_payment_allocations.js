module.exports = {
  up: async (db) => {
    // Allocation lines: map a payment to one or more invoices with allocated amounts
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS accounting_payment_allocations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          payment_id INTEGER NOT NULL,
          invoice_id INTEGER NOT NULL,
          amount REAL NOT NULL,
          notes TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => err ? reject(err) : resolve());
    });

    const indexSQLs = [
      "CREATE INDEX IF NOT EXISTS idx_allocations_payment ON accounting_payment_allocations(payment_id)",
      "CREATE INDEX IF NOT EXISTS idx_allocations_invoice ON accounting_payment_allocations(invoice_id)",
      "CREATE INDEX IF NOT EXISTS idx_allocations_payment_invoice ON accounting_payment_allocations(payment_id, invoice_id)"
    ];
    for (const sql of indexSQLs) {
      await new Promise((resolve, reject) => db.run(sql, (err) => err ? reject(err) : resolve()));
    }
  },

  down: async (db) => {
    await new Promise((resolve, reject) => {
      db.run("DROP TABLE IF EXISTS accounting_payment_allocations", (err) => err ? reject(err) : resolve());
    });
  }
};
