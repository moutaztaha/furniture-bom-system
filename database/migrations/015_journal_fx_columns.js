module.exports = {
  up: async (db) => {
    const run = (sql, params = []) => new Promise((resolve, reject) => {
      db.run(sql, params, function(err){ if (err) return reject(err); resolve(this); });
    });

    // Add functional currency to journal entries
    await run(`ALTER TABLE accounting_journal_entries ADD COLUMN functional_currency TEXT`);

    // Add functional amounts and FX metadata to journal lines
    await run(`ALTER TABLE accounting_journal_lines ADD COLUMN functional_debit REAL DEFAULT 0`);
    await run(`ALTER TABLE accounting_journal_lines ADD COLUMN functional_credit REAL DEFAULT 0`);
    await run(`ALTER TABLE accounting_journal_lines ADD COLUMN fx_rate REAL DEFAULT 1`);
    await run(`ALTER TABLE accounting_journal_lines ADD COLUMN fx_rate_date TEXT`);

    // Backfill existing entries with the current functional currency setting
    await run(`
      UPDATE accounting_journal_entries
      SET functional_currency = (
        SELECT value FROM accounting_settings WHERE key = 'functional_currency'
      )
      WHERE functional_currency IS NULL
    `);
  },
  down: async (_db) => {
    // No-op: dropping columns in SQLite is non-trivial and not supported here
    return;
  }
};
