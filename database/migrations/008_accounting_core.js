module.exports = {
  up: async (db) => {
    // Accounts (Chart of Accounts)
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS accounting_accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          type TEXT NOT NULL, -- Asset, Liability, Equity, Revenue, Expense
          is_active INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => err ? reject(err) : resolve());
    });

    // Journal Entries
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS accounting_journal_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entry_no TEXT,
          source_type TEXT, -- e.g., RECEIPT, REQUISITION, RECEIPT_REVERSAL
          source_id INTEGER,
          party_id INTEGER, -- supplier/customer optional
          description TEXT,
          currency TEXT,
          posting_date DATETIME DEFAULT CURRENT_TIMESTAMP,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => err ? reject(err) : resolve());
    });

    // Journal Lines
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS accounting_journal_lines (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entry_id INTEGER NOT NULL,
          account_code TEXT NOT NULL,
          debit REAL DEFAULT 0,
          credit REAL DEFAULT 0,
          material_id INTEGER,
          qty REAL,
          unit TEXT,
          remarks TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (entry_id) REFERENCES accounting_journal_entries(id) ON DELETE CASCADE
        )
      `, (err) => err ? reject(err) : resolve());
    });

    // Settings (key/value mapping for default accounts)
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS accounting_settings (
          key TEXT PRIMARY KEY,
          value TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => err ? reject(err) : resolve());
    });

    // Indexes
    const indexSQLs = [
      "CREATE INDEX IF NOT EXISTS idx_accounts_code ON accounting_accounts(code)",
      "CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON accounting_journal_lines(entry_id)",
      "CREATE INDEX IF NOT EXISTS idx_journal_entries_source ON accounting_journal_entries(source_type, source_id)"
    ];
    for (const sql of indexSQLs) {
      await new Promise((resolve, reject) => db.run(sql, (err) => err ? reject(err) : resolve()));
    }

    // Seed default accounts if missing
    const defaults = [
      { code: '1000', name: 'Cash', type: 'Asset' },
      { code: '1010', name: 'Bank', type: 'Asset' },
      { code: '1100', name: 'Inventory', type: 'Asset' },
      { code: '1200', name: 'Accounts Receivable', type: 'Asset' },
      { code: '2000', name: 'Accounts Payable', type: 'Liability' },
      { code: '2100', name: 'Goods Received Not Invoiced (GRNI)', type: 'Liability' },
      { code: '4000', name: 'Revenue', type: 'Revenue' },
      { code: '5000', name: 'Cost of Goods Sold (COGS)', type: 'Expense' },
      { code: '5100', name: 'Inventory Issue Expense', type: 'Expense' },
      { code: '5200', name: 'Inventory Adjustment Gain', type: 'Revenue' },
      { code: '5300', name: 'Inventory Adjustment Loss', type: 'Expense' },
    ];
    for (const a of defaults) {
      await new Promise((resolve, reject) => {
        db.run(
          `INSERT OR IGNORE INTO accounting_accounts (code, name, type) VALUES (?, ?, ?)`,
          [a.code, a.name, a.type],
          (err) => (err ? reject(err) : resolve())
        );
      });
    }

    // Seed default settings
    const settings = [
      { key: 'inventory_account', value: '1100' },
      { key: 'grni_account', value: '2100' },
      { key: 'cogs_account', value: '5000' },
      { key: 'issue_expense_account', value: '5100' }
    ];
    for (const s of settings) {
      await new Promise((resolve, reject) => {
        db.run(
          `INSERT OR IGNORE INTO accounting_settings (key, value) VALUES (?, ?)`,
          [s.key, s.value],
          (err) => (err ? reject(err) : resolve())
        );
      });
    }
  },

  down: async (db) => {
    const drops = [
      "DROP TABLE IF EXISTS accounting_journal_lines",
      "DROP TABLE IF EXISTS accounting_journal_entries",
      "DROP TABLE IF EXISTS accounting_settings",
      "DROP TABLE IF EXISTS accounting_accounts"
    ];
    for (const sql of drops) {
      await new Promise((resolve, reject) => db.run(sql, (err) => err ? reject(err) : resolve()));
    }
  }
};
