module.exports = {
  up: async (db, logger) => {
    // Helper to run SQL and ignore errors about existing columns
    const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, (err) => err ? reject(err) : resolve()));
    const runIgnore = async (sql, params = []) => {
      try { await run(sql, params); } catch (e) { if (logger) console.warn && console.warn(`Migration note: ${e.message}`); }
    };

    try {
      // Extend purchase invoices (accounting_invoices) with tax fields
      await runIgnore(`ALTER TABLE accounting_invoices ADD COLUMN subtotal_amount REAL DEFAULT 0`);
      await runIgnore(`ALTER TABLE accounting_invoices ADD COLUMN tax_rate REAL DEFAULT 0`);
      await runIgnore(`ALTER TABLE accounting_invoices ADD COLUMN tax_amount REAL DEFAULT 0`);
      await runIgnore(`ALTER TABLE accounting_invoices ADD COLUMN is_tax_inclusive INTEGER DEFAULT 0`);
      await runIgnore(`ALTER TABLE accounting_invoices ADD COLUMN tax_code TEXT`);

      // Extend sales invoices with tax fields
      await runIgnore(`ALTER TABLE accounting_sales_invoices ADD COLUMN subtotal_amount REAL DEFAULT 0`);
      await runIgnore(`ALTER TABLE accounting_sales_invoices ADD COLUMN tax_rate REAL DEFAULT 0`);
      await runIgnore(`ALTER TABLE accounting_sales_invoices ADD COLUMN tax_amount REAL DEFAULT 0`);
      await runIgnore(`ALTER TABLE accounting_sales_invoices ADD COLUMN is_tax_inclusive INTEGER DEFAULT 0`);
      await runIgnore(`ALTER TABLE accounting_sales_invoices ADD COLUMN tax_code TEXT`);

      // Seed default tax accounts if not present
      const accounts = [
        { code: '1300', name: 'VAT/GST Input Tax Recoverable', type: 'Asset' },
        { code: '2200', name: 'VAT/GST Output Tax Payable', type: 'Liability' },
      ];
      for (const a of accounts) {
        await run(`INSERT OR IGNORE INTO accounting_accounts (code, name, type) VALUES (?, ?, ?)`, [a.code, a.name, a.type]);
      }

      // Seed commonly referenced settings if missing (safe defaults)
      const settings = [
        { key: 'tax_input_account', value: '1300' },
        { key: 'tax_output_account', value: '2200' },
        { key: 'tax_rate_percent', value: '10' },
        { key: 'bank_account', value: '1010' },
        { key: 'ar_account', value: '1200' },
        { key: 'ap_account', value: '2000' },
        { key: 'revenue_account', value: '4000' },
      ];
      for (const s of settings) {
        await run(`INSERT OR IGNORE INTO accounting_settings (key, value) VALUES (?, ?)`, [s.key, s.value]);
      }

      // Bank reconciliation: statements and lines
      await run(`
        CREATE TABLE IF NOT EXISTS accounting_bank_statements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          bank_account_code TEXT,
          currency TEXT DEFAULT 'USD',
          statement_start_date DATETIME,
          statement_end_date DATETIME,
          opening_balance REAL DEFAULT 0,
          closing_balance REAL DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await run(`
        CREATE TABLE IF NOT EXISTS accounting_bank_statement_lines (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          statement_id INTEGER NOT NULL,
          txn_date DATETIME,
          description TEXT,
          amount REAL NOT NULL,
          currency TEXT DEFAULT 'USD',
          reference TEXT,
          external_id TEXT,
          matched INTEGER DEFAULT 0,
          matched_entry_id INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (statement_id) REFERENCES accounting_bank_statements(id) ON DELETE CASCADE
        )
      `);

      // Helpful indexes
      await run(`CREATE INDEX IF NOT EXISTS idx_bank_stmt_dates ON accounting_bank_statements(statement_start_date, statement_end_date)`);
      await run(`CREATE INDEX IF NOT EXISTS idx_bank_stmt_lines_stmt ON accounting_bank_statement_lines(statement_id)`);
      await run(`CREATE INDEX IF NOT EXISTS idx_bank_stmt_lines_match ON accounting_bank_statement_lines(matched, matched_entry_id)`);
    } catch (e) {
      if (logger) console.error && console.error('013_accounting_tax_and_bank migration failed', e);
      throw e;
    }
  },

  down: async (db, logger) => {
    const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, (err) => err ? reject(err) : resolve()));
    try {
      // Drop bank reconciliation tables
      await run(`DROP TABLE IF EXISTS accounting_bank_statement_lines`);
      await run(`DROP TABLE IF EXISTS accounting_bank_statements`);
      // We do not remove columns from invoices tables in down migration to avoid data loss
      // and because SQLite ALTER TABLE drop column is non-trivial.
    } catch (e) {
      if (logger) console.error && console.error('013_accounting_tax_and_bank down migration failed', e);
      throw e;
    }
  }
};
