module.exports = {
  up: async (db) => {
    // Invoice headers: simple records to manage supplier invoices
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS accounting_invoices (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          receipt_id INTEGER,
          supplier_id INTEGER,
          invoice_no TEXT,
          invoice_date DATETIME,
          currency TEXT DEFAULT 'USD',
          total_amount REAL NOT NULL,
          status TEXT DEFAULT 'DRAFT', -- DRAFT, POSTED, VOID
          posted_entry_id INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => err ? reject(err) : resolve());
    });

    // Helpful indexes for lookups
    const indexSQLs = [
      "CREATE INDEX IF NOT EXISTS idx_invoices_no ON accounting_invoices(invoice_no)",
      "CREATE INDEX IF NOT EXISTS idx_invoices_status ON accounting_invoices(status)",
      "CREATE INDEX IF NOT EXISTS idx_invoices_receipt ON accounting_invoices(receipt_id)"
    ];
    for (const sql of indexSQLs) {
      await new Promise((resolve, reject) => db.run(sql, (err) => err ? reject(err) : resolve()));
    }
  },

  down: async (db) => {
    await new Promise((resolve, reject) => {
      db.run("DROP TABLE IF EXISTS accounting_invoices", (err) => err ? reject(err) : resolve());
    });
  }
};
