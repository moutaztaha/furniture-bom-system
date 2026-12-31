/**
 * Journal Entry Helper Utility
 * Shared function for auto-creating journal entries from any transaction.
 * 
 * Usage:
 *   const { createJournalEntry } = require('../utils/journalEntryHelper');
 *   const jeId = await createJournalEntry(db, {
 *       reference: 'MR-20260302-001',
 *       date: '2026-03-02',
 *       description: 'Material Issue for Production',
 *       currency: 'EGP',
 *       lines: [
 *           { account_code: '1400', debit: 5000, credit: 0, description: 'WIP - MR-001' },
 *           { account_code: '1300', debit: 0, credit: 5000, description: 'Raw Materials - MR-001' }
 *       ]
 *   });
 */

const { logger } = require('./logger');

// Default account codes — can be overridden per call or via accounting_default_accounts table
const DEFAULT_ACCOUNTS = {
    // Assets
    INVENTORY_RAW_MATERIALS: '1300',
    INVENTORY_FINISHED_GOODS: '1310',
    ACCOUNTS_RECEIVABLE: '1200',
    GR_IR_CLEARING: '1350',  // Goods Receipt / Invoice Receipt clearing

    // Liabilities
    ACCOUNTS_PAYABLE: '2001',
    SALARY_PAYABLE: '2100',

    // Expenses
    COGS: '5001',
    SALARY_EXPENSE: '6100',
    WIP: '1400',             // Work in Progress
    INVENTORY_ADJUSTMENT: '5500',

    // Revenue
    REVENUE: '4001',
};

/**
 * Create a balanced journal entry with multiple lines.
 * Returns the journal entry ID.
 * 
 * @param {object} db - database connection
 * @param {object} params - { reference, date, description, currency, lines: [{account_code, debit, credit, description}] }
 * @returns {Promise<number>} journal entry ID
 */
async function createJournalEntry(db, params) {
    const { reference, date, description, currency = 'EGP', lines = [], cost_center_id = null } = params;

    if (!lines.length) throw new Error('Journal entry must have at least one line');

    // Validate: total debits must equal total credits
    const totalDebit = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
    const totalCredit = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new Error(`Unbalanced JE: debits (${totalDebit}) != credits (${totalCredit})`);
    }

    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run(
                `INSERT INTO accounting_journal_entries (reference, entry_date, description, currency, status, cost_center_id, created_at, updated_at)
                 VALUES (?, ?, ?, ?, 'POSTED', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
                [reference, date || new Date().toISOString().split('T')[0], description, currency, cost_center_id],
                function (err) {
                    if (err) return reject(err);
                    const jeId = this.lastID;

                    const stmt = db.prepare(
                        `INSERT INTO accounting_journal_lines (entry_id, account_code, debit_amount, credit_amount, description)
                         VALUES (?, ?, ?, ?, ?)`
                    );

                    for (const line of lines) {
                        stmt.run([jeId, line.account_code, Number(line.debit) || 0, Number(line.credit) || 0, line.description || '']);
                    }

                    stmt.finalize((fErr) => {
                        if (fErr) return reject(fErr);
                        logger.info(`Auto-JE created: ${reference} (ID: ${jeId}) — Debit: ${totalDebit}, Credit: ${totalCredit}${cost_center_id ? ' CC:' + cost_center_id : ''}`);
                        resolve(jeId);
                    });
                }
            );
        });
    });
}

/**
 * Fetch custom account code from accounting_default_accounts table, or fall back to DEFAULT_ACCOUNTS.
 */
async function getAccountCode(db, accountKey) {
    return new Promise((resolve) => {
        db.get(`SELECT account_code FROM accounting_default_accounts WHERE account_key = ?`, [accountKey], (err, row) => {
            if (row && row.account_code) return resolve(row.account_code);
            resolve(DEFAULT_ACCOUNTS[accountKey] || accountKey);
        });
    });
}

module.exports = {
    createJournalEntry,
    getAccountCode,
    DEFAULT_ACCOUNTS,
};
