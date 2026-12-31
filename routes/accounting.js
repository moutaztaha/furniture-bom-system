const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { createJournalEntry, postInvoiceJournal, postInvoiceJournalFromInvoice, postPaymentJournal, postSalesInvoiceJournal, isDateInClosedPeriod, getSetting, getFunctionalCurrency, getExchangeRate } = require('../utils/accounting');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { authenticateToken, checkPermission } = require('./auth');
const { logger } = require('../utils/logger');
const multer = require('multer');
const xlsx = require('xlsx');

// Configure multer for memory storage
const upload = multer({ storage: multer.memoryStorage() });

// Helpers for account behavior
const NORMAL_DEBIT_TYPES = new Set(['ASSET', 'FIXED_ASSET', 'CURRENT_ASSET', 'INTANGIBLE_ASSET', 'EXPENSE']);
const NORMAL_CREDIT_TYPES = new Set(['LIABILITY', 'CURRENT_LIABILITY', 'LONG_TERM_LIABILITY', 'EQUITY', 'REVENUE']);
function normalSide(type) {
  if (NORMAL_DEBIT_TYPES.has(String(type).toUpperCase())) return 'DEBIT';
  if (NORMAL_CREDIT_TYPES.has(String(type).toUpperCase())) return 'CREDIT';
  return 'DEBIT'; // default to debit if unknown
}
function safeDateStr(v, fallback) {
  if (!v) return fallback;
  const d = new Date(v);
  return isNaN(d.getTime()) ? fallback : d.toISOString();
}

// List accounts
router.get('/accounts', auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT id, code, name, type, is_active FROM accounting_accounts ORDER BY code ASC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list accounts' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('Accounts list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Download Template
router.get('/accounts/template/download', authenticateToken, auditMiddleware('accounting', 'read'), (req, res) => {
  const headers = ['code', 'name', 'type', 'description'];
  const csvContent = headers.join(',') + '\n' + '1001,Sample Account,ASSET,Description here';
  res.attachment('chart_of_accounts_template.csv');
  res.send(csvContent);
});

// Export Accounts
router.get('/accounts/export/data', authenticateToken, auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT code, name, type, is_active FROM accounting_accounts ORDER BY code ASC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to export accounts' });

      // Create workbook
      const wb = xlsx.utils.book_new();
      const ws = xlsx.utils.json_to_sheet(rows);
      xlsx.utils.book_append_sheet(wb, ws, 'Accounts');

      const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.attachment('chart_of_accounts.xlsx');
      res.send(buf);
    });
  } catch (e) {
    logger.error('Accounts export error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Import Accounts
router.get('/test-ping', (req, res) => res.json({ msg: 'pong' }));
router.post('/accounts/action/import', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  try {
    const wb = xlsx.read(req.file.buffer, { type: 'buffer' });
    const sheetName = wb.SheetNames[0];
    const sheet = wb.Sheets[sheetName];
    const rows = xlsx.utils.sheet_to_json(sheet);

    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    const db = await getDatabase();
    let success = 0;
    let failed = 0;
    const errors = [];
    const validTypes = new Set(['ASSET', 'FIXED_ASSET', 'CURRENT_ASSET', 'INTANGIBLE_ASSET', 'LIABILITY', 'CURRENT_LIABILITY', 'LONG_TERM_LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']);

    await new Promise((resolve) => {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        const stmt = db.prepare(`
          INSERT INTO accounting_accounts (code, name, type, is_active) 
          VALUES (?, ?, ?, 1)
          ON CONFLICT(code) DO UPDATE SET 
            name = excluded.name, 
            type = excluded.type,
            updated_at = CURRENT_TIMESTAMP
        `);

        rows.forEach((row, index) => {
          const code = String(row.code || '').trim();
          const name = String(row.name || '').trim();
          const type = String(row.type || '').trim().toUpperCase();

          if (!code || !name) {
            failed++;
            errors.push(`Row ${index + 2}: Missing code or name`);
            return;
          }
          if (type && !validTypes.has(type)) {
            failed++;
            errors.push(`Row ${index + 2}: Invalid type '${type}'`);
            return;
          }

          try {
            stmt.run([code, name, type || 'ASSET'], (err) => {
              if (err) {
                failed++;
                errors.push(`Row ${index + 2} (Code ${code}): ${err.message}`);
              } else {
                success++;
              }
            });
          } catch (e) {
            failed++;
            errors.push(`Row ${index + 2}: ${e.message}`);
          }
        });

        stmt.finalize(() => {
          db.run('COMMIT', () => {
            resolve();
          });
        });
      });
    });

    db.close();
    res.json({ success, failed, errors, total: rows.length });

  } catch (e) {
    logger.error('Accounts import error:', e);
    res.status(500).json({ error: 'Internal import error: ' + e.message });
  }
});

// Get account by code
router.get('/accounts/:code', auditMiddleware('accounting', 'read'), async (req, res) => {
  const code = String(req.params.code);
  try {
    const db = await getDatabase();
    db.get(`SELECT id, code, name, type, is_active FROM accounting_accounts WHERE code = ?`, [code], (err, row) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to load account' });
      if (!row) return res.status(404).json({ error: 'Account not found' });
      res.json(row);
    });
  } catch (e) {
    logger.error('Account get error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Create account
router.post('/accounts', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const { code, name, type } = req.body || {};
  const t = String(type || '').toUpperCase();
  const validTypes = new Set(['ASSET', 'FIXED_ASSET', 'CURRENT_ASSET', 'INTANGIBLE_ASSET', 'LIABILITY', 'CURRENT_LIABILITY', 'LONG_TERM_LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']);
  if (!code || !name || !validTypes.has(t)) {
    return res.status(400).json({ error: 'code, name, and valid type are required' });
  }
  try {
    const db = await getDatabase();
    db.get(`SELECT 1 FROM accounting_accounts WHERE code = ?`, [code], (err, row) => {
      if (err) { db.close(); return res.status(500).json({ error: 'Failed to check account uniqueness' }); }
      if (row) { db.close(); return res.status(409).json({ error: 'Account code already exists' }); }
      db.run(`INSERT INTO accounting_accounts (code, name, type, is_active) VALUES (?, ?, ?, 1)`, [String(code), String(name), t], function (err2) {
        db.close();
        if (err2) return res.status(500).json({ error: 'Failed to create account' });
        res.json({ id: this.lastID, code, name, type: t, is_active: 1 });
      });
    });
  } catch (e) {
    logger.error('Account create error:', e);
    res.status(500).json({ error: 'Internal error: ' + e.message, stack: e.stack });
  }
});

// Update account
router.put('/accounts/:code', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const code = String(req.params.code);
  const { name, type, is_active } = req.body || {};
  const updates = [];
  const params = [];
  if (typeof name === 'string') { updates.push('name = ?'); params.push(name); }
  if (typeof type === 'string') {
    const t = type.toUpperCase();
    const validTypes = new Set(['ASSET', 'FIXED_ASSET', 'CURRENT_ASSET', 'INTANGIBLE_ASSET', 'LIABILITY', 'CURRENT_LIABILITY', 'LONG_TERM_LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']);
    if (!validTypes.has(t)) return res.status(400).json({ error: 'Invalid type' });
    updates.push('type = ?'); params.push(t);
  }
  if (typeof is_active !== 'undefined') { updates.push('is_active = ?'); params.push(is_active ? 1 : 0); }
  if (!updates.length) return res.status(400).json({ error: 'No fields to update' });
  try {
    const db = await getDatabase();
    db.run(`UPDATE accounting_accounts SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE code = ?`, [...params, code], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to update account' });
      if (this.changes === 0) return res.status(404).json({ error: 'Account not found' });
      res.json({ code, updated: true });
    });
  } catch (e) {
    logger.error('Account update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Delete (deactivate) account
router.delete('/accounts/:code', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const code = String(req.params.code);
  try {
    const db = await getDatabase();
    // Soft delete: set is_active = 0; keep history intact
    db.run(`UPDATE accounting_accounts SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE code = ?`, [code], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to deactivate account' });
      if (this.changes === 0) return res.status(404).json({ error: 'Account not found' });
      res.json({ code, is_active: 0 });
    });
  } catch (e) {
    logger.error('Account delete error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Get settings
router.get('/settings', auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT key, value FROM accounting_settings ORDER BY key ASC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to load settings' });
      const map = {};
      for (const r of rows || []) map[r.key] = r.value;
      res.json(map);
    });
  } catch (e) {
    logger.error('Settings load error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Update a setting
router.put('/settings/:key', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const key = req.params.key;
  const { value } = req.body;
  if (typeof value === 'undefined') return res.status(400).json({ error: 'Value is required' });
  try {
    const db = await getDatabase();
    db.run(`UPDATE accounting_settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?`, [String(value), key], function (err) {
      if (err) { db.close(); return res.status(500).json({ error: 'Failed to update setting' }); }
      if (this.changes === 0) {
        // Insert if not exists
        db.run(`INSERT INTO accounting_settings (key, value) VALUES (?, ?)`, [key, String(value)], function (err2) {
          db.close();
          if (err2) return res.status(500).json({ error: 'Failed to upsert setting' });
          return res.json({ key, value });
        });
      } else {
        db.close();
        return res.json({ key, value });
      }
    });
  } catch (e) {
    logger.error('Setting update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Exchange Rates APIs - Delegated to sub-module
const exchangeRatesRouter = require('./accounting/exchangeRates');
router.use('/exchange-rates', exchangeRatesRouter);

// Accounting periods
router.get('/periods', auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT * FROM accounting_periods ORDER BY start_date ASC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list periods' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('Periods list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/periods', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const { name, start_date, end_date, status = 'OPEN' } = req.body || {};
  const startIso = safeDateStr(start_date, null);
  const endIso = safeDateStr(end_date, null);
  const st = String(status || 'OPEN').toUpperCase();
  if (!startIso || !endIso) return res.status(400).json({ error: 'start_date and end_date are required' });
  if (new Date(startIso) > new Date(endIso)) return res.status(400).json({ error: 'start_date must be before or equal to end_date' });
  if (!['OPEN', 'CLOSED'].includes(st)) return res.status(400).json({ error: 'Invalid status' });
  try {
    const db = await getDatabase();
    // disallow overlap
    const overlap = await new Promise((resolve, reject) => {
      db.get(
        `SELECT 1 FROM accounting_periods WHERE datetime(?) <= datetime(end_date) AND datetime(?) >= datetime(start_date) LIMIT 1`,
        [startIso, endIso],
        (err, row) => (err ? reject(err) : resolve(!!row))
      );
    });
    if (overlap) { db.close(); return res.status(409).json({ error: 'Period overlaps an existing one' }); }
    await new Promise((resolve, reject) => {
      db.run(
        `INSERT INTO accounting_periods (name, start_date, end_date, status) VALUES (?, ?, ?, ?)`,
        [name || null, startIso, endIso, st],
        (err) => (err ? reject(err) : resolve())
      );
    });
    db.close();
    res.json({ created: true });
  } catch (e) {
    logger.error('Period create error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/periods/:id/open', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid period id' });
  try {
    const db = await getDatabase();
    db.run(`UPDATE accounting_periods SET status = 'OPEN', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to open period' });
      if (this.changes === 0) return res.status(404).json({ error: 'Period not found' });
      res.json({ id, status: 'OPEN' });
    });
  } catch (e) {
    logger.error('Open period error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/periods/:id/close', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid period id' });
  try {
    const db = await getDatabase();
    const period = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_periods WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!period) { db.close(); return res.status(404).json({ error: 'Period not found' }); }
    if (String(period.status || '').toUpperCase() === 'CLOSED') { db.close(); return res.status(400).json({ error: 'Period already closed' }); }

    // Require retained earnings account to post closing entry
    const retained = await new Promise((resolve, reject) => {
      db.get(`SELECT value FROM accounting_settings WHERE key = 'retained_earnings_account'`, [], (err, row) => (err ? reject(err) : resolve(row ? row.value : null)));
    });
    if (!retained) { db.close(); return res.status(400).json({ error: 'Configure retained_earnings_account in Settings before closing a period' }); }

    const accounts = await new Promise((resolve, reject) => {
      db.all(`SELECT code, name, type FROM accounting_accounts WHERE is_active = 1 AND UPPER(type) IN ('REVENUE','EXPENSE') ORDER BY code ASC`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const accCodes = accounts.map(a => a.code);

    let startIso = safeDateStr(period.start_date, null);
    let endIso = safeDateStr(period.end_date, null);
    if (!startIso || !endIso) { db.close(); return res.status(400).json({ error: 'Period dates invalid' }); }

    // Determine currencies used in the period for revenue/expense
    let currencies = await new Promise((resolve, reject) => {
      if (!accCodes.length) return resolve(['EGP']);
      const placeholders = accCodes.map(() => '?').join(',');
      db.all(
        `SELECT DISTINCT je.currency AS currency
         FROM accounting_journal_entries je
         JOIN accounting_journal_lines jl ON jl.entry_id = je.id
         WHERE je.posting_date >= ? AND je.posting_date <= ? AND jl.account_code IN (${placeholders})`,
        [startIso, endIso, ...accCodes],
        (err, rows) => (err ? reject(err) : resolve((rows || []).map(r => r.currency).length ? rows.map(r => r.currency) : ['EGP']))
      );
    });
    if (!Array.isArray(currencies) || !currencies.length) currencies = ['EGP'];

    // For each currency, build and post a closing journal that zeros revenue/expense balances
    for (const cur of currencies) {
      const lines = [];
      let totalRevenueDebits = 0; // debits posted to revenue accounts (to zero them)
      let totalExpenseCredits = 0; // credits posted to expense accounts (to zero them)

      for (const acc of accounts) {
        const sums = await new Promise((resolve, reject) => {
          db.get(
            `SELECT COALESCE(SUM(jl.debit),0) AS debit, COALESCE(SUM(jl.credit),0) AS credit
             FROM accounting_journal_lines jl
             JOIN accounting_journal_entries je ON jl.entry_id = je.id
             WHERE jl.account_code = ? AND je.currency = ? AND je.posting_date >= ? AND je.posting_date <= ?`,
            [acc.code, cur, startIso, endIso],
            (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
          );
        });
        const side = normalSide(acc.type);
        const closing = side === 'DEBIT' ? (Number(sums.debit) - Number(sums.credit)) : (Number(sums.credit) - Number(sums.debit));
        const amt = Math.abs(Number(closing) || 0);
        if (amt <= 0.0001) continue;
        const t = String(acc.type || '').toUpperCase();
        if (t === 'REVENUE') {
          // Revenue typically has credit balance; to zero, post a debit for the balance
          lines.push({ account_code: acc.code, debit: amt, credit: 0, remarks: `Period close ${period.name}` });
          totalRevenueDebits += amt;
        } else if (t === 'EXPENSE') {
          // Expense typically has debit balance; to zero, post a credit for the balance
          lines.push({ account_code: acc.code, debit: 0, credit: amt, remarks: `Period close ${period.name}` });
          totalExpenseCredits += amt;
        }
      }

      // Offset the net profit/loss to retained earnings
      const net = Number(totalRevenueDebits) - Number(totalExpenseCredits);
      if (Math.abs(net) > 0.0001) {
        if (net > 0) {
          // Net profit increases equity: credit retained earnings
          lines.push({ account_code: retained, debit: 0, credit: Math.abs(net), remarks: `Period close ${period.name} - Net Profit` });
        } else {
          // Net loss decreases equity: debit retained earnings
          lines.push({ account_code: retained, debit: Math.abs(net), credit: 0, remarks: `Period close ${period.name} - Net Loss` });
        }
      }

      if (lines.length) {
        await createJournalEntry(db, {
          source_type: 'PERIOD_CLOSE',
          source_id: period.id,
          party_id: null,
          description: `Period Close ${period.name}`,
          currency: cur || 'EGP',
          lines,
          posting_date: new Date(endIso).toISOString(),
        });
      }
    }

    // Finally, mark the period as closed
    await new Promise((resolve, reject) => {
      db.run(`UPDATE accounting_periods SET status = 'CLOSED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], function (err) {
        if (err) return reject(err);
        if (this.changes === 0) return reject(new Error('Period not found'));
        resolve();
      });
    });
    db.close();
    res.json({ id, status: 'CLOSED' });
  } catch (e) {
    logger.error('Close period error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Opening balance posting at period start (per currency)
router.post('/periods/:id/opening-balance', auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid period id' });
  const { lines = [] } = req.body || {};
  if (!Array.isArray(lines) || !lines.length) return res.status(400).json({ error: 'Opening balance lines required' });
  try {
    const db = await getDatabase();
    const period = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_periods WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!period) { db.close(); return res.status(404).json({ error: 'Period not found' }); }
    const status = String(period.status || '').toUpperCase();
    if (status !== 'OPEN') { db.close(); return res.status(400).json({ error: 'Opening balance can only be posted to an OPEN period' }); }

    const startIso = safeDateStr(period.start_date, null);
    if (!startIso) { db.close(); return res.status(400).json({ error: 'Invalid period start date' }); }

    // Validate account codes exist, active, and are only Asset/Liability/Equity
    const usedCodes = Array.from(new Set(lines.map(l => String(l.account_code || '').trim()).filter(Boolean)));
    if (!usedCodes.length) { db.close(); return res.status(400).json({ error: 'Account codes required in lines' }); }
    const placeholders = usedCodes.map(() => '?').join(',');
    const acctRows = await new Promise((resolve, reject) => {
      db.all(`SELECT code, type, is_active FROM accounting_accounts WHERE code IN (${placeholders})`, usedCodes, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const byCode = new Map(acctRows.map(r => [String(r.code), r]));
    const missing = usedCodes.filter(c => !byCode.has(c));
    if (missing.length) { db.close(); return res.status(400).json({ error: `Unknown account codes: ${missing.join(', ')}` }); }
    const inactive = usedCodes.filter(c => !Number(byCode.get(c).is_active));
    if (inactive.length) { db.close(); return res.status(400).json({ error: `Inactive accounts: ${inactive.join(', ')}` }); }
    const invalidTypes = usedCodes.filter(c => !['ASSET', 'LIABILITY', 'EQUITY'].includes(String(byCode.get(c).type || '').toUpperCase()));
    if (invalidTypes.length) { db.close(); return res.status(400).json({ error: `Opening balances must use Asset/Liability/Equity accounts. Invalid: ${invalidTypes.join(', ')}` }); }

    // Validate per-currency balancing and non-negative amounts
    const groups = new Map();
    for (const l of lines) {
      const cur = String(l.currency || 'EGP');
      const debit = Number(l.debit || 0);
      const credit = Number(l.credit || 0);
      if (debit < 0 || credit < 0) { db.close(); return res.status(400).json({ error: 'Debit/Credit cannot be negative' }); }
      const code = String(l.account_code || '').trim();
      if (!code) { db.close(); return res.status(400).json({ error: 'Line missing account_code' }); }
      if (!groups.has(cur)) groups.set(cur, { debit: 0, credit: 0, lines: [] });
      const g = groups.get(cur);
      g.debit += debit;
      g.credit += credit;
      g.lines.push({ account_code: code, debit, credit, remarks: String(l.remarks || '') });
    }
    const unbalanced = Array.from(groups.entries()).filter(([, t]) => Math.abs(Number(t.debit) - Number(t.credit)) >= 0.005);
    if (unbalanced.length) {
      db.close();
      const curs = unbalanced.map(([cur]) => cur).join(', ');
      return res.status(400).json({ error: `Unbalanced totals for currencies: ${curs}` });
    }

    // Prevent duplicate posting: any OPENING_BALANCE entry on the period start for the same currency
    for (const [cur] of groups.entries()) {
      const exists = await new Promise((resolve, reject) => {
        db.get(
          `SELECT id FROM accounting_journal_entries WHERE source_type = 'OPENING_BALANCE' AND posting_date = ? AND currency = ? LIMIT 1`,
          [startIso, cur],
          (err, row) => (err ? reject(err) : resolve(!!row))
        );
      });
      if (exists) { db.close(); return res.status(409).json({ error: `Opening balance already posted for currency ${cur}` }); }
    }

    // Post one journal per currency at period start
    const created = [];
    for (const [cur, t] of groups.entries()) {
      const entryId = await createJournalEntry(db, {
        source_type: 'OPENING_BALANCE',
        source_id: id,
        description: `Opening Balance for ${period.name || ''} (${period.start_date} → ${period.end_date})`,
        currency: cur,
        lines: t.lines,
        posting_date: startIso,
      });
      created.push({ currency: cur, entry_id: entryId });
    }
    db.close();
    res.json({ created });
  } catch (e) {
    logger.error('Opening balance post error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// List journal entries (basic pagination)
router.get('/journal-entries', auditMiddleware('accounting', 'read'), async (req, res) => {
  const { limit = 50, offset = 0 } = req.query;
  const lim = Math.min(200, Math.max(1, Number(limit)));
  const off = Math.max(0, Number(offset));
  try {
    const db = await getDatabase();
    db.all(
      `SELECT je.* FROM accounting_journal_entries je ORDER BY je.created_at DESC LIMIT ? OFFSET ?`,
      [lim, off],
      (err, rows) => {
        if (err) {
          db.close();
          return res.status(500).json({ error: 'Failed to list journal entries' });
        }
        const ids = (rows || []).map(r => r.id);
        if (ids.length === 0) {
          db.close();
          return res.json({ entries: [], lines: {} });
        }
        const placeholders = ids.map(() => '?').join(',');
        db.all(
          `SELECT jl.* FROM accounting_journal_lines jl WHERE jl.entry_id IN (${placeholders}) ORDER BY jl.entry_id ASC, jl.id ASC`,
          ids,
          (lErr, lines) => {
            db.close();
            if (lErr) return res.status(500).json({ error: 'Failed to load journal lines' });
            const grouped = {};
            for (const ln of lines || []) {
              if (!grouped[ln.entry_id]) grouped[ln.entry_id] = [];
              grouped[ln.entry_id].push(ln);
            }
            res.json({ entries: rows || [], lines: grouped });
          }
        );
      }
    );
  } catch (e) {
    logger.error('Journal list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Create manual journal entry
router.post('/journal-entries', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const { description = '', currency = 'EGP', lines = [], source_type = 'MANUAL', source_id = null, party_id = null, posting_date = null } = req.body || {};
  if (!Array.isArray(lines) || !lines.length) return res.status(400).json({ error: 'Journal lines required' });
  // Validate accounts existence and active
  try {
    const db = await getDatabase();
    const uniqueCodes = Array.from(new Set(lines.map(l => String(l.account_code || '').trim()).filter(Boolean)));
    if (!uniqueCodes.length) { db.close(); return res.status(400).json({ error: 'Each line must include account_code' }); }
    const placeholders = uniqueCodes.map(() => '?').join(',');
    const activeAccounts = await new Promise((resolve, reject) => {
      db.all(`SELECT code FROM accounting_accounts WHERE is_active = 1 AND code IN (${placeholders})`, uniqueCodes, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const activeSet = new Set(activeAccounts.map(r => r.code));
    const missing = uniqueCodes.filter(c => !activeSet.has(c));
    if (missing.length) { db.close(); return res.status(400).json({ error: `Unknown or inactive accounts: ${missing.join(', ')}` }); }

    // Attempt create using shared util (validates balancing)
    const entryId = await createJournalEntry(db, { source_type, source_id, party_id, description, currency, lines, posting_date: safeDateStr(posting_date, null) });
    db.close();
    return res.json({ id: entryId });
  } catch (e) {
    logger.error('Manual journal create error:', e);
    return res.status(400).json({ error: e.message || 'Failed to create journal' });
  }
});

// Reverse an existing journal entry by creating the opposite lines
router.post('/journal-entries/:id/reverse', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  const { posting_date = null, description = '' } = req.body || {};
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid journal entry id' });
  try {
    const db = await getDatabase();
    const entry = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_journal_entries WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!entry) { db.close(); return res.status(404).json({ error: 'Journal entry not found' }); }
    const lines = await new Promise((resolve, reject) => {
      db.all(`SELECT * FROM accounting_journal_lines WHERE entry_id = ? ORDER BY id ASC`, [id], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    if (!lines.length) { db.close(); return res.status(400).json({ error: 'No lines to reverse' }); }

    const reversed = lines.map(l => ({
      account_code: l.account_code,
      debit: Number(l.credit || 0),
      credit: Number(l.debit || 0),
      material_id: l.material_id || null,
      qty: l.qty || null,
      unit: l.unit || null,
      remarks: (l.remarks ? `Reversal: ${l.remarks}` : 'Reversal')
    }));

    const newId = await createJournalEntry(db, {
      source_type: 'REVERSAL',
      source_id: id,
      party_id: entry.party_id || null,
      description: description || `Reversal of JE #${id}`,
      currency: entry.currency || 'EGP',
      lines: reversed,
      posting_date: safeDateStr(posting_date, null) || new Date().toISOString()
    });
    db.close();
    return res.json({ id: newId, reversed_of: id });
  } catch (e) {
    logger.error('Journal reversal error:', e);
    return res.status(400).json({ error: e.message || 'Failed to reverse journal' });
  }
});

// Opening Balance posting in functional currency
router.post('/opening-balance', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const { as_of, description, lines = [] } = req.body || {};
  const asOf = safeDateStr(as_of, null);
  if (!asOf) return res.status(400).json({ error: 'as_of date is required' });
  if (!Array.isArray(lines) || !lines.length) return res.status(400).json({ error: 'Provide lines with account_code and debit/credit amounts' });
  try {
    const db = await getDatabase();
    // Period check
    const isClosed = await isDateInClosedPeriod(db, asOf);
    if (isClosed) { db.close(); return res.status(400).json({ error: 'Posting date is in a closed period' }); }
    const functionalCurrency = await getFunctionalCurrency(db);
    // Validate accounts and compute totals
    const codes = [...new Set(lines.map(l => String(l.account_code || '')).filter(Boolean))];
    if (!codes.length) { db.close(); return res.status(400).json({ error: 'Each line must include account_code' }); }
    const placeholders = codes.map(() => '?').join(',');
    const accRows = await new Promise((resolve, reject) => {
      db.all(`SELECT code, type, is_active FROM accounting_accounts WHERE code IN (${placeholders})`, codes, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const foundSet = new Set(accRows.map(r => r.code));
    const missing = codes.filter(c => !foundSet.has(c));
    if (missing.length) { db.close(); return res.status(400).json({ error: `Unknown accounts: ${missing.join(', ')}` }); }
    const inactive = accRows.filter(r => Number(r.is_active || 0) === 0).map(r => r.code);
    if (inactive.length) { db.close(); return res.status(400).json({ error: `Inactive accounts: ${inactive.join(', ')}` }); }

    // Validate amounts and ensure balance
    let totalDebit = 0, totalCredit = 0;
    const sanitized = lines.map(l => {
      const debit = Number(l.debit || 0);
      const credit = Number(l.credit || 0);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || (debit <= 0 && credit <= 0)) {
        throw new Error('Each line requires positive debit or credit amount');
      }
      totalDebit += debit;
      totalCredit += credit;
      return { account_code: String(l.account_code), debit, credit, remarks: l.remarks || 'Opening balance' };
    });
    // Round to cents
    totalDebit = Math.round(totalDebit * 100) / 100;
    totalCredit = Math.round(totalCredit * 100) / 100;
    if (Math.abs(totalDebit - totalCredit) > 0.01) { db.close(); return res.status(400).json({ error: 'Entry is not balanced: debit must equal credit' }); }

    const entryId = await createJournalEntry(db, {
      source_type: 'OPENING_BALANCE',
      source_id: null,
      description: description || `Opening balance as of ${asOf}`,
      currency: functionalCurrency,
      lines: sanitized,
      posting_date: asOf
    });
    db.close();
    res.json({ created: true, entry_id: entryId, lines_count: sanitized.length });
  } catch (e) {
    logger.error('Opening balance error:', e);
    res.status(500).json({ error: e.message || 'Internal error' });
  }
});

// Post invoice for a receipt: reclass GRNI -> AP
router.post('/receipts/:id/invoice', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const receiptId = Number(req.params.id);
  if (!Number.isFinite(receiptId) || receiptId <= 0) return res.status(400).json({ error: 'Invalid receipt id' });
  try {
    const db = await getDatabase();
    const entryId = await postInvoiceJournal(db, receiptId);
    db.close();
    res.json({ id: entryId });
  } catch (e) {
    logger.error('Invoice posting error:', e);
    res.status(400).json({ error: e.message || 'Failed to post invoice' });
  }
});

// Download Template
router.get('/invoices/template/download', authenticateToken, auditMiddleware('accounting', 'read'), (req, res) => {
  const headers = ['supplier_id', 'receipt_id', 'invoice_no', 'invoice_date', 'currency', 'total_amount', 'subtotal_amount', 'tax_rate', 'tax_amount', 'is_tax_inclusive', 'tax_code'];
  const csvContent = headers.join(',') + '\n' + '1,,INV-001,2023-01-01,EGP,1140,1000,14,140,0,VAT14';
  res.attachment('purchase_invoices_template.csv');
  res.send(csvContent);
});

// Export Invoices
router.get('/invoices/export/data', authenticateToken, auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT * FROM accounting_invoices ORDER BY id DESC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to export invoices' });
      const wb = xlsx.utils.book_new();
      const ws = xlsx.utils.json_to_sheet(rows);
      xlsx.utils.book_append_sheet(wb, ws, 'Invoices');
      const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.attachment('purchase_invoices.xlsx');
      res.send(buf);
    });
  } catch (e) {
    logger.error('Invoices export error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Import Invoices
router.post('/invoices/action/import', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    const wb = xlsx.read(req.file.buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet);
    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    const db = await getDatabase();
    let success = 0, failed = 0;
    const errors = [];

    await new Promise((resolve) => {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        const stmt = db.prepare(`
          INSERT INTO accounting_invoices (supplier_id, receipt_id, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_rate, tax_amount, is_tax_inclusive, tax_code, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `);
        for (const row of rows) {
          try {
            if (!row.total_amount) {
              failed++;
              errors.push(`Row missing total_amount: ${JSON.stringify(row)}`);
              continue;
            }
            stmt.run([
              row.supplier_id ? Number(row.supplier_id) : null,
              row.receipt_id ? Number(row.receipt_id) : null,
              row.invoice_no ? String(row.invoice_no) : null,
              safeDateStr(row.invoice_date, new Date().toISOString()),
              String(row.currency || 'EGP'),
              Number(row.total_amount),
              row.subtotal_amount ? Number(row.subtotal_amount) : null,
              row.tax_rate ? Number(row.tax_rate) : null,
              row.tax_amount ? Number(row.tax_amount) : null,
              row.is_tax_inclusive ? 1 : 0,
              row.tax_code ? String(row.tax_code) : null
            ], function (err) {
              if (err) {
                failed++;
                errors.push(`Failed to insert invoice: ${err.message}`);
              } else {
                success++;
              }
            });
          } catch (e) {
            failed++;
            errors.push(`Row error: ${e.message}`);
          }
        }
        stmt.finalize(() => {
          db.run('COMMIT', () => resolve());
        });
      });
    });
    db.close();
    res.json({ success, failed, errors });
  } catch (e) {
    logger.error('Invoice import error:', e);
    res.status(500).json({ error: 'Import failed' });
  }
});

// Simple Invoices CRUD
router.get('/invoices', auditMiddleware('accounting', 'read'), async (req, res) => {
  const { status, supplier_id, receipt_id, from, to, limit = 50, offset = 0 } = req.query || {};
  const lim = Math.min(200, Math.max(1, Number(limit)));
  const off = Math.max(0, Number(offset));
  try {
    const db = await getDatabase();
    const filters = [];
    const params = [];
    if (status) { filters.push('status = ?'); params.push(String(status).toUpperCase()); }
    if (supplier_id) { filters.push('supplier_id = ?'); params.push(Number(supplier_id)); }
    if (receipt_id) { filters.push('receipt_id = ?'); params.push(Number(receipt_id)); }
    if (from || to) {
      const fromIso = safeDateStr(from, '1970-01-01T00:00:00.000Z');
      const toIso = safeDateStr(to, new Date().toISOString());
      // Filter by invoice_date when present, fallback to created_at otherwise
      filters.push(`(
        (invoice_date IS NOT NULL AND datetime(invoice_date) BETWEEN datetime(?) AND datetime(?))
        OR (invoice_date IS NULL AND created_at BETWEEN ? AND ?)
      )`);
      params.push(fromIso, toIso, fromIso, toIso);
    }
    const whereSql = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    db.all(`SELECT * FROM accounting_invoices ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, lim, off], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list invoices' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('Invoices list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.get('/invoices/:id', auditMiddleware('accounting', 'read'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
  try {
    const db = await getDatabase();
    db.get(`SELECT * FROM accounting_invoices WHERE id = ?`, [id], (err, row) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to load invoice' });
      if (!row) return res.status(404).json({ error: 'Invoice not found' });
      res.json(row);
    });
  } catch (e) {
    logger.error('Invoice get error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/invoices', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const {
    receipt_id = null,
    supplier_id = null,
    invoice_no = null,
    invoice_date = null,
    currency = 'EGP',
    total_amount,
    subtotal_amount,
    tax_rate,
    tax_amount,
    is_tax_inclusive,
    tax_code,
  } = req.body || {};
  const amount = Number(total_amount);
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'total_amount must be > 0' });
  const sub = subtotal_amount != null ? Number(subtotal_amount) : null;
  const rate = tax_rate != null ? Number(tax_rate) : null;
  const tax = tax_amount != null ? Number(tax_amount) : null;
  const inclusive = Number(is_tax_inclusive || 0) ? 1 : 0;
  if (sub != null && (!Number.isFinite(sub) || sub < 0)) return res.status(400).json({ error: 'Invalid subtotal_amount' });
  if (rate != null && (!Number.isFinite(rate) || rate < 0)) return res.status(400).json({ error: 'Invalid tax_rate' });
  if (tax != null && (!Number.isFinite(tax) || tax < 0)) return res.status(400).json({ error: 'Invalid tax_amount' });
  try {
    const db = await getDatabase();
    db.run(
      `INSERT INTO accounting_invoices (receipt_id, supplier_id, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_rate, tax_amount, is_tax_inclusive, tax_code, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT')`,
      [receipt_id || null, supplier_id || null, invoice_no || null, invoice_date || null, String(currency || 'EGP'), amount, sub, rate, tax, inclusive, tax_code || null],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to create invoice' });
        res.json({ id: this.lastID });
      }
    );
  } catch (e) {
    logger.error('Invoice create error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.put('/invoices/:id', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
  const { receipt_id, supplier_id, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_rate, tax_amount, is_tax_inclusive, tax_code, status } = req.body || {};
  try {
    const db = await getDatabase();
    const current = await new Promise((resolve, reject) => {
      db.get(`SELECT status FROM accounting_invoices WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!current) { db.close(); return res.status(404).json({ error: 'Invoice not found' }); }
    if (String(current.status || '').toUpperCase() === 'POSTED') { db.close(); return res.status(400).json({ error: 'Posted invoice cannot be updated' }); }
    const updates = [];
    const params = [];
    if (typeof receipt_id !== 'undefined') { updates.push('receipt_id = ?'); params.push(receipt_id || null); }
    if (typeof supplier_id !== 'undefined') { updates.push('supplier_id = ?'); params.push(supplier_id || null); }
    if (typeof invoice_no !== 'undefined') { updates.push('invoice_no = ?'); params.push(invoice_no || null); }
    if (typeof invoice_date !== 'undefined') { updates.push('invoice_date = ?'); params.push(invoice_date || null); }
    if (typeof currency !== 'undefined') { updates.push('currency = ?'); params.push(String(currency || 'EGP')); }
    if (typeof total_amount !== 'undefined') {
      const amt = Number(total_amount);
      if (!Number.isFinite(amt) || amt <= 0) { db.close(); return res.status(400).json({ error: 'Invalid total_amount' }); }
      updates.push('total_amount = ?'); params.push(amt);
    }
    if (typeof subtotal_amount !== 'undefined') {
      const sub = subtotal_amount == null ? null : Number(subtotal_amount);
      if (sub != null && (!Number.isFinite(sub) || sub < 0)) { db.close(); return res.status(400).json({ error: 'Invalid subtotal_amount' }); }
      updates.push('subtotal_amount = ?'); params.push(sub);
    }
    if (typeof tax_rate !== 'undefined') {
      const rate = tax_rate == null ? null : Number(tax_rate);
      if (rate != null && (!Number.isFinite(rate) || rate < 0)) { db.close(); return res.status(400).json({ error: 'Invalid tax_rate' }); }
      updates.push('tax_rate = ?'); params.push(rate);
    }
    if (typeof tax_amount !== 'undefined') {
      const tax = tax_amount == null ? null : Number(tax_amount);
      if (tax != null && (!Number.isFinite(tax) || tax < 0)) { db.close(); return res.status(400).json({ error: 'Invalid tax_amount' }); }
      updates.push('tax_amount = ?'); params.push(tax);
    }
    if (typeof is_tax_inclusive !== 'undefined') { updates.push('is_tax_inclusive = ?'); params.push(Number(is_tax_inclusive) ? 1 : 0); }
    if (typeof tax_code !== 'undefined') { updates.push('tax_code = ?'); params.push(tax_code || null); }
    if (typeof status !== 'undefined') {
      const st = String(status).toUpperCase();
      if (!['DRAFT', 'VOID'].includes(st)) { db.close(); return res.status(400).json({ error: 'Invalid status change' }); }
      updates.push('status = ?'); params.push(st);
    }
    if (!updates.length) { db.close(); return res.status(400).json({ error: 'No fields to update' }); }
    db.run(`UPDATE accounting_invoices SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...params, id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to update invoice' });
      if (this.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
      res.json({ id, updated: true });
    });
  } catch (e) {
    logger.error('Invoice update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.delete('/invoices/:id', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
  try {
    const db = await getDatabase();
    db.run(`UPDATE accounting_invoices SET status = 'VOID', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to void invoice' });
      if (this.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
      res.json({ id, status: 'VOID' });
    });
  } catch (e) {
    logger.error('Invoice delete error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/invoices/:id/post', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
  try {
    const db = await getDatabase();
    const inv = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_invoices WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!inv) { db.close(); return res.status(404).json({ error: 'Invoice not found' }); }
    if (!inv.supplier_id) { db.close(); return res.status(400).json({ error: 'Supplier is required to post invoice' }); }
    const entryId = await postInvoiceJournalFromInvoice(db, id);
    await new Promise((resolve, reject) => {
      db.run(`UPDATE accounting_invoices SET status = 'POSTED', posted_entry_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [entryId, id], (err) => (err ? reject(err) : resolve()));
    });
    db.close();
    res.json({ id, posted_entry_id: entryId });
  } catch (e) {
    logger.error('Invoice posting from record error:', e);
    res.status(400).json({ error: e.message || 'Failed to post invoice' });
  }
});

// Posted invoices with outstanding amounts (for settlement)
router.get('/invoices/outstanding', auditMiddleware('accounting', 'read'), async (req, res) => {
  const supplierId = req.query.supplier_id ? Number(req.query.supplier_id) : null;
  try {
    const db = await getDatabase();
    const baseSql = supplierId
      ? `SELECT * FROM accounting_invoices WHERE status = 'POSTED' AND supplier_id = ?`
      : `SELECT * FROM accounting_invoices WHERE status = 'POSTED'`;
    const params = supplierId ? [supplierId] : [];
    const invoices = await new Promise((resolve, reject) => {
      db.all(baseSql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const result = [];
    for (const inv of invoices) {
      const allocated = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COALESCE(SUM(a.amount), 0) AS allocated_amount
           FROM accounting_payment_allocations a
           JOIN accounting_payments p ON p.id = a.payment_id
           WHERE a.invoice_id = ? AND UPPER(p.type) = 'SUPPLIER'`,
          [inv.id],
          (err, row) => (err ? reject(err) : resolve(Number(row?.allocated_amount || 0)))
        );
      });
      const outstanding = Math.max(0, Number(inv.total_amount || 0) - allocated);
      if (outstanding > 0.0005) {
        result.push({ ...inv, allocated_amount: allocated, outstanding_amount: outstanding });
      }
    }
    db.close();
    res.json(result);
  } catch (e) {
    logger.error('Outstanding invoices error:', e);
    res.status(500).json({ error: 'Failed to load outstanding invoices' });
  }
});

// Posted sales invoices with outstanding amounts (for client receipt allocation)
router.get('/sales-invoices/outstanding', auditMiddleware('accounting', 'read'), async (req, res) => {
  const customerName = (req.query.customer_name || '').trim() || null;
  try {
    const db = await getDatabase();
    const baseSql = customerName
      ? `SELECT * FROM accounting_sales_invoices WHERE status = 'POSTED' AND customer_name = ?`
      : `SELECT * FROM accounting_sales_invoices WHERE status = 'POSTED'`;
    const params = customerName ? [customerName] : [];
    const invoices = await new Promise((resolve, reject) => {
      db.all(baseSql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const result = [];
    for (const inv of invoices) {
      const allocated = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COALESCE(SUM(a.amount), 0) AS allocated_amount
           FROM accounting_payment_allocations a
           JOIN accounting_payments p ON p.id = a.payment_id
           WHERE a.invoice_id = ? AND UPPER(p.type) = 'CLIENT'`,
          [inv.id],
          (err, row) => (err ? reject(err) : resolve(Number(row?.allocated_amount || 0)))
        );
      });
      const outstanding = Math.max(0, Number(inv.total_amount || 0) - allocated);
      if (outstanding > 0.0005) {
        result.push({ ...inv, allocated_amount: allocated, outstanding_amount: outstanding });
      }
    }
    db.close();
    res.json(result);
  } catch (e) {
    logger.error('Outstanding sales invoices error:', e);
    res.status(500).json({ error: 'Failed to load outstanding sales invoices' });
  }
});

// Sales invoices (Accounts Receivable)
// Download Template
router.get('/sales-invoices/template/download', authenticateToken, auditMiddleware('accounting', 'read'), (req, res) => {
  const headers = ['customer_name', 'invoice_no', 'invoice_date', 'currency', 'total_amount', 'subtotal_amount', 'tax_amount', 'status'];
  const csvContent = headers.join(',') + '\n' + 'Acme Corp,SI-001,2023-01-01,EGP,1140,1000,140,DRAFT';
  res.attachment('sales_invoices_template.csv');
  res.send(csvContent);
});

// Export Sales Invoices
router.get('/sales-invoices/export/data', authenticateToken, auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT * FROM accounting_sales_invoices ORDER BY id DESC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to export sales invoices' });
      const wb = xlsx.utils.book_new();
      const ws = xlsx.utils.json_to_sheet(rows);
      xlsx.utils.book_append_sheet(wb, ws, 'Sales Invoices');
      const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.attachment('sales_invoices.xlsx');
      res.send(buf);
    });
  } catch (e) {
    logger.error('Sales invoices export error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Import Sales Invoices
router.post('/sales-invoices/action/import', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    const wb = xlsx.read(req.file.buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet);
    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    const db = await getDatabase();
    let success = 0, failed = 0;
    const errors = [];

    await new Promise((resolve) => {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        const stmt = db.prepare(`
          INSERT INTO accounting_sales_invoices (customer_name, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_amount, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `);
        for (const row of rows) {
          try {
            // Basic validation
            if (!row.customer_name || !row.total_amount) {
              failed++;
              errors.push(`Row missing required fields: ${JSON.stringify(row)}`);
              continue;
            }
            stmt.run([
              String(row.customer_name),
              String(row.invoice_no || ''),
              safeDateStr(row.invoice_date, new Date().toISOString()),
              String(row.currency || 'EGP'),
              Number(row.total_amount),
              Number(row.subtotal_amount || 0),
              Number(row.tax_amount || 0),
              String(row.status || 'DRAFT').toUpperCase()
            ], function (err) {
              if (err) {
                failed++;
                errors.push(`Failed to insert ${row.invoice_no}: ${err.message}`);
              } else {
                success++;
              }
            });
          } catch (e) {
            failed++;
            errors.push(`Row error: ${e.message}`);
          }
        }
        stmt.finalize(() => {
          db.run('COMMIT', () => resolve());
        });
      });
    });
    db.close();
    res.json({ success, failed, errors });
  } catch (e) {
    logger.error('Sales invoice import error:', e);
    res.status(500).json({ error: 'Import failed' });
  }
});

router.get('/sales-invoices', authenticateToken, auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    const invoices = await new Promise((resolve, reject) => {
      db.all(`SELECT * FROM accounting_sales_invoices ORDER BY id DESC`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    db.close();
    res.json(invoices);
  } catch (e) {
    logger.error('Sales invoices list error:', e);
    res.status(500).json({ error: 'Failed to list sales invoices' });
  }
});

router.get('/sales-invoices/:id', authenticateToken, auditMiddleware('accounting', 'read'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
  try {
    const db = await getDatabase();
    const inv = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_sales_invoices WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    db.close();
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    res.json(inv);
  } catch (e) {
    logger.error('Sales invoice get error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/sales-invoices', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const { customer_name, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_rate, tax_amount, is_tax_inclusive, tax_code, status } = req.body || {};
  try {
    const db = await getDatabase();
    const amt = Number(total_amount);
    if (!Number.isFinite(amt) || amt <= 0) { db.close(); return res.status(400).json({ error: 'Invalid total_amount' }); }
    const sub = subtotal_amount != null ? Number(subtotal_amount) : null;
    const rate = tax_rate != null ? Number(tax_rate) : null;
    const tax = tax_amount != null ? Number(tax_amount) : null;
    const inclusive = Number(is_tax_inclusive || 0) ? 1 : 0;
    if (sub != null && (!Number.isFinite(sub) || sub < 0)) { db.close(); return res.status(400).json({ error: 'Invalid subtotal_amount' }); }
    if (rate != null && (!Number.isFinite(rate) || rate < 0)) { db.close(); return res.status(400).json({ error: 'Invalid tax_rate' }); }
    if (tax != null && (!Number.isFinite(tax) || tax < 0)) { db.close(); return res.status(400).json({ error: 'Invalid tax_amount' }); }
    const st = String(status || 'DRAFT').toUpperCase();
    if (!['DRAFT', 'VOID'].includes(st)) { db.close(); return res.status(400).json({ error: 'Invalid status' }); }
    await new Promise((resolve, reject) => {
      db.run(
        `INSERT INTO accounting_sales_invoices (customer_name, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_rate, tax_amount, is_tax_inclusive, tax_code, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [customer_name || null, invoice_no || null, invoice_date || null, String(currency || 'EGP'), amt, sub, rate, tax, inclusive, tax_code || null, st],
        (err) => (err ? reject(err) : resolve())
      );
    });
    const row = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_sales_invoices ORDER BY id DESC LIMIT 1`, [], (err, row) => (err ? reject(err) : resolve(row)));
    });
    db.close();
    res.json(row);
  } catch (e) {
    logger.error('Sales invoice create error:', e);
    res.status(500).json({ error: 'Failed to create sales invoice' });
  }
});

router.put('/sales-invoices/:id', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
  const { customer_name, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_rate, tax_amount, is_tax_inclusive, tax_code, status } = req.body || {};
  try {
    const db = await getDatabase();
    const updates = [];
    const params = [];
    if (typeof customer_name !== 'undefined') { updates.push('customer_name = ?'); params.push(customer_name || null); }
    if (typeof invoice_no !== 'undefined') { updates.push('invoice_no = ?'); params.push(invoice_no || null); }
    if (typeof invoice_date !== 'undefined') { updates.push('invoice_date = ?'); params.push(invoice_date || null); }
    if (typeof currency !== 'undefined') { updates.push('currency = ?'); params.push(String(currency || 'EGP')); }
    if (typeof total_amount !== 'undefined') {
      const amt = Number(total_amount);
      if (!Number.isFinite(amt) || amt <= 0) { db.close(); return res.status(400).json({ error: 'Invalid total_amount' }); }
      updates.push('total_amount = ?'); params.push(amt);
    }
    if (typeof subtotal_amount !== 'undefined') {
      const sub = subtotal_amount == null ? null : Number(subtotal_amount);
      if (sub != null && (!Number.isFinite(sub) || sub < 0)) { db.close(); return res.status(400).json({ error: 'Invalid subtotal_amount' }); }
      updates.push('subtotal_amount = ?'); params.push(sub);
    }
    if (typeof tax_rate !== 'undefined') {
      const rate = tax_rate == null ? null : Number(tax_rate);
      if (rate != null && (!Number.isFinite(rate) || rate < 0)) { db.close(); return res.status(400).json({ error: 'Invalid tax_rate' }); }
      updates.push('tax_rate = ?'); params.push(rate);
    }
    if (typeof tax_amount !== 'undefined') {
      const tax = tax_amount == null ? null : Number(tax_amount);
      if (tax != null && (!Number.isFinite(tax) || tax < 0)) { db.close(); return res.status(400).json({ error: 'Invalid tax_amount' }); }
      updates.push('tax_amount = ?'); params.push(tax);
    }
    if (typeof is_tax_inclusive !== 'undefined') { updates.push('is_tax_inclusive = ?'); params.push(Number(is_tax_inclusive) ? 1 : 0); }
    if (typeof tax_code !== 'undefined') { updates.push('tax_code = ?'); params.push(tax_code || null); }
    if (typeof status !== 'undefined') {
      const st = String(status).toUpperCase();
      if (!['DRAFT', 'VOID'].includes(st)) { db.close(); return res.status(400).json({ error: 'Invalid status change' }); }
      updates.push('status = ?'); params.push(st);
    }
    if (!updates.length) { db.close(); return res.status(400).json({ error: 'No fields to update' }); }
    db.run(`UPDATE accounting_sales_invoices SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...params, id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to update sales invoice' });
      if (this.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
      res.json({ id, updated: true });
    });
  } catch (e) {
    logger.error('Sales invoice update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.delete('/sales-invoices/:id', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
  try {
    const db = await getDatabase();
    db.run(`UPDATE accounting_sales_invoices SET status = 'VOID', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to void sales invoice' });
      if (this.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
      res.json({ id, status: 'VOID' });
    });
  } catch (e) {
    logger.error('Sales invoice delete error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/sales-invoices/:id/post', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
  try {
    const db = await getDatabase();
    const inv = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_sales_invoices WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!inv) { db.close(); return res.status(404).json({ error: 'Invoice not found' }); }
    const entryId = await postSalesInvoiceJournal(db, id);
    await new Promise((resolve, reject) => {
      db.run(`UPDATE accounting_sales_invoices SET status = 'POSTED', posted_entry_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [entryId, id], (err) => (err ? reject(err) : resolve()));
    });
    db.close();
    res.json({ id, posted_entry_id: entryId });
  } catch (e) {
    logger.error('Sales invoice posting error:', e);
    res.status(400).json({ error: e.message || 'Failed to post sales invoice' });
  }
});

// --- Bank Reconciliation ---

// List bank statements
router.get('/bank-statements', auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    const rows = await new Promise((resolve, reject) => db.all(`SELECT * FROM accounting_bank_statements ORDER BY id DESC`, [], (err, r) => (err ? reject(err) : resolve(r || []))));
    db.close();
    res.json(rows);
  } catch (e) {
    logger.error('Bank statements list error:', e);
    res.status(500).json({ error: 'Failed to list bank statements' });
  }
});

// Create a bank statement
router.post('/bank-statements', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const { bank_account_code, currency = 'EGP', statement_start_date, statement_end_date, opening_balance = 0, closing_balance = 0 } = req.body || {};
  try {
    const db = await getDatabase();
    const acct = bank_account_code || await getSetting(db, 'bank_account');
    if (!acct) { db.close(); return res.status(400).json({ error: 'bank_account_code required or settings missing' }); }
    await new Promise((resolve, reject) => db.run(
      `INSERT INTO accounting_bank_statements (bank_account_code, currency, statement_start_date, statement_end_date, opening_balance, closing_balance)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [String(acct), String(currency || 'EGP'), statement_start_date || null, statement_end_date || null, Number(opening_balance) || 0, Number(closing_balance) || 0],
      (err) => (err ? reject(err) : resolve())
    ));
    const row = await new Promise((resolve, reject) => db.get(`SELECT * FROM accounting_bank_statements ORDER BY id DESC LIMIT 1`, [], (err, r) => (err ? reject(err) : resolve(r))));
    db.close();
    res.json(row);
  } catch (e) {
    logger.error('Bank statement create error:', e);
    res.status(500).json({ error: 'Failed to create bank statement' });
  }
});

// Download Template (for bank statement lines)
router.get('/bank-statements/template/download', authenticateToken, auditMiddleware('accounting', 'read'), (req, res) => {
  const headers = ['date', 'description', 'amount', 'reference'];
  const csvContent = headers.join(',') + '\n' + '2023-01-01,Opening Balance,1000,REF123\n2023-01-02,Payment,-500,INV-001';
  res.attachment('bank_statement_template.csv');
  res.send(csvContent);
});

// Export Bank Statements List
router.get('/bank-statements/export/data', authenticateToken, auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT * FROM accounting_bank_statements ORDER BY id DESC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to export bank statements' });
      const wb = xlsx.utils.book_new();
      const ws = xlsx.utils.json_to_sheet(rows);
      xlsx.utils.book_append_sheet(wb, ws, 'BankStatements');
      const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.attachment('bank_statements.xlsx');
      res.send(buf);
    });
  } catch (e) {
    logger.error('Bank statements export error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Import Bank Statements (Bulk lines into a NEW statement or just ignored? 
// Usually bank statement import implies creating a statement + lines from a file.
// For simplicity, let's allow creating a new statement from CSV/Excel)
router.post('/bank-statements/action/import', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    const wb = xlsx.read(req.file.buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet);
    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    // This is tricky: imports often mean importing LINES into an EXISTING statement or CREATING a new one.
    // Let's assume this creates a NEW statement with these lines.
    const db = await getDatabase();

    // We need defaults for the statement header if not provided in file (which they usually aren't)
    // So we'll iterate rows to find min/max date and sum amounts
    let startDate = rows[0].date || rows[0].txn_date || new Date().toISOString();
    let endDate = rows[rows.length - 1].date || rows[rows.length - 1].txn_date || new Date().toISOString();
    let opening = 0;
    let closing = 0; // calculated

    // Create Statement
    await new Promise((resolve, reject) => db.run(
      `INSERT INTO accounting_bank_statements (bank_account_code, currency, statement_start_date, statement_end_date, opening_balance, closing_balance)
        VALUES (?, ?, ?, ?, ?, ?)`,
      ['IMPORTED', 'EGP', safeDateStr(startDate, null), safeDateStr(endDate, null), 0, 0],
      function (err) { return err ? reject(err) : resolve(this.lastID); }
    )).then(async (stmtId) => {
      let running = 0;
      const stmt = db.prepare(`INSERT INTO accounting_bank_statement_lines (statement_id, txn_date, description, amount, currency, reference) VALUES (?, ?, ?, ?, ?, ?)`);
      for (const r of rows) {
        const date = safeDateStr(r.date || r.txn_date, new Date().toISOString());
        const desc = r.description || 'Imported';
        const amt = Number(r.amount || 0);
        const ref = r.reference || '';
        running += amt;
        stmt.run([stmtId, date, desc, amt, 'EGP', ref]);
      }
      stmt.finalize();
      // Update closing
      db.run(`UPDATE accounting_bank_statements SET closing_balance = ? WHERE id = ?`, [running, stmtId]);
    });

    db.close();
    res.json({ success: true, message: 'Imported as new statement' });

  } catch (e) {
    logger.error('Bank statement import error:', e);
    res.status(500).json({ error: 'Import failed' });
  }
});

// Get statement details
router.get('/bank-statements/:id', auditMiddleware('accounting', 'read'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid statement id' });
  try {
    const db = await getDatabase();
    const stmt = await new Promise((resolve, reject) => db.get(`SELECT * FROM accounting_bank_statements WHERE id = ?`, [id], (err, r) => (err ? reject(err) : resolve(r))));
    if (!stmt) { db.close(); return res.status(404).json({ error: 'Statement not found' }); }
    const lines = await new Promise((resolve, reject) => db.all(`SELECT * FROM accounting_bank_statement_lines WHERE statement_id = ? ORDER BY txn_date ASC, id ASC`, [id], (err, r) => (err ? reject(err) : resolve(r || []))));
    db.close();
    res.json({ ...stmt, lines });
  } catch (e) {
    logger.error('Bank statement get error:', e);
    res.status(500).json({ error: 'Failed to load bank statement' });
  }
});

// Add lines to a statement
router.post('/bank-statements/:id/lines', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid statement id' });
  const { lines = [] } = req.body || {};
  if (!Array.isArray(lines) || !lines.length) return res.status(400).json({ error: 'lines array required' });
  try {
    const db = await getDatabase();
    for (const l of lines) {
      const amt = Number(l.amount);
      if (!Number.isFinite(amt)) { db.close(); return res.status(400).json({ error: 'Invalid line amount' }); }
      await new Promise((resolve, reject) => db.run(
        `INSERT INTO accounting_bank_statement_lines (statement_id, txn_date, description, amount, currency, reference, external_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, l.txn_date || null, l.description || null, amt, String(l.currency || 'EGP'), l.reference || null, l.external_id || null],
        (err) => (err ? reject(err) : resolve())
      ));
    }
    const rows = await new Promise((resolve, reject) => db.all(`SELECT * FROM accounting_bank_statement_lines WHERE statement_id = ? ORDER BY txn_date ASC, id ASC`, [id], (err, r) => (err ? reject(err) : resolve(r || []))));
    db.close();
    res.json(rows);
  } catch (e) {
    logger.error('Bank statement add lines error:', e);
    res.status(500).json({ error: 'Failed to add lines' });
  }
});

// Import lines from simple CSV text (date,description,amount,reference)
router.post('/bank-statements/:id/import', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid statement id' });
  const { csv_text } = req.body || {};
  if (!csv_text || typeof csv_text !== 'string') return res.status(400).json({ error: 'csv_text string required' });
  try {
    const db = await getDatabase();
    const lines = csv_text.trim().split(/\r?\n/);
    // detect header
    const header = lines[0].split(',').map(h => h.trim().toLowerCase());
    const startIdx = (header.includes('date') && header.includes('amount')) ? 1 : 0;
    for (let i = startIdx; i < lines.length; i++) {
      const parts = lines[i].split(',');
      if (parts.length < 3) continue;
      const [date, description, amountStr, reference] = [parts[0], parts[1], parts[2], parts[3] || null];
      const amt = Number(String(amountStr).replace(/[^0-9.-]/g, ''));
      if (!Number.isFinite(amt)) continue;
      await new Promise((resolve, reject) => db.run(
        `INSERT INTO accounting_bank_statement_lines (statement_id, txn_date, description, amount, currency, reference)
         VALUES (?, ?, ?, ?, 'EGP', ?)`,
        [id, date || null, description || null, amt, reference],
        (err) => (err ? reject(err) : resolve())
      ));
    }
    const rows = await new Promise((resolve, reject) => db.all(`SELECT * FROM accounting_bank_statement_lines WHERE statement_id = ? ORDER BY txn_date ASC, id ASC`, [id], (err, r) => (err ? reject(err) : resolve(r || []))));
    db.close();
    res.json(rows);
  } catch (e) {
    logger.error('Bank statement CSV import error:', e);
    res.status(500).json({ error: 'Failed to import lines' });
  }
});

// List unmatched lines
router.get('/bank-statements/:id/unmatched', auditMiddleware('accounting', 'read'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid statement id' });
  try {
    const db = await getDatabase();
    const rows = await new Promise((resolve, reject) => db.all(`SELECT * FROM accounting_bank_statement_lines WHERE statement_id = ? AND matched = 0 ORDER BY txn_date ASC, id ASC`, [id], (err, r) => (err ? reject(err) : resolve(r || []))));
    db.close();
    res.json(rows);
  } catch (e) {
    logger.error('Bank statement unmatched error:', e);
    res.status(500).json({ error: 'Failed to load unmatched lines' });
  }
});

// Match a line to a journal entry
router.post('/bank-statements/:id/match', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid statement id' });
  const { line_id, entry_id } = req.body || {};
  const lineId = Number(line_id);
  const entryId = Number(entry_id);
  if (!Number.isFinite(lineId) || lineId <= 0) return res.status(400).json({ error: 'Invalid line_id' });
  if (!Number.isFinite(entryId) || entryId <= 0) return res.status(400).json({ error: 'Invalid entry_id' });
  try {
    const db = await getDatabase();
    const line = await new Promise((resolve, reject) => db.get(`SELECT * FROM accounting_bank_statement_lines WHERE id = ? AND statement_id = ?`, [lineId, id], (err, r) => (err ? reject(err) : resolve(r))));
    if (!line) { db.close(); return res.status(404).json({ error: 'Statement line not found' }); }
    const stmt = await new Promise((resolve, reject) => db.get(`SELECT * FROM accounting_bank_statements WHERE id = ?`, [id], (err, r) => (err ? reject(err) : resolve(r))));
    if (!stmt) { db.close(); return res.status(404).json({ error: 'Statement not found' }); }
    const bankAccount = stmt.bank_account_code || await getSetting(db, 'bank_account');
    const jlRows = await new Promise((resolve, reject) => db.all(
      `SELECT jl.id AS line_id, jl.entry_id, jl.debit, jl.credit, je.description, je.posting_date AS posting_date, je.created_at
       FROM accounting_journal_lines jl
       JOIN accounting_journal_entries je ON je.id = jl.entry_id
       WHERE jl.account_code = ? AND je.currency = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) AND je.id = ?`,
      [bankAccount, stmt.currency || 'EGP', stmt.statement_start_date || '1900-01-01', stmt.statement_end_date || '2999-12-31', entryId],
      (err, r) => (err ? reject(err) : resolve(r || []))
    ));
    if (!jlRows.length) { db.close(); return res.status(404).json({ error: 'Journal entry not found in statement period for bank account' }); }
    const amt = Number(line.amount || 0);
    const matchLine = jlRows.find(r => {
      const debit = Number(r.debit || 0), credit = Number(r.credit || 0);
      return (amt > 0 && Math.abs(debit - amt) < 0.0005) || (amt < 0 && Math.abs(credit - (-amt)) < 0.0005);
    });
    if (!matchLine) { db.close(); return res.status(400).json({ error: 'Journal line amount does not match statement amount' }); }
    await new Promise((resolve, reject) => db.run(`UPDATE accounting_bank_statement_lines SET matched = 1, matched_entry_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [entryId, lineId], (err) => (err ? reject(err) : resolve())));
    const updated = await new Promise((resolve, reject) => db.get(`SELECT * FROM accounting_bank_statement_lines WHERE id = ?`, [lineId], (err, r) => (err ? reject(err) : resolve(r))));
    db.close();
    res.json(updated);
  } catch (e) {
    logger.error('Bank statement match error:', e);
    res.status(500).json({ error: 'Failed to match statement line' });
  }
});

// Generate test sales invoices for AR
router.post('/sales-invoices/generate-test', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const {
    count = 15,
    currency = 'EGP',
    status = 'MIXED',
    customers = ['Acme Corp', 'Globex', 'Umbrella', 'Wayne Enterprises', 'Stark Industries'],
  } = req.body || {};
  const n = Math.min(Math.max(parseInt(count, 10) || 15, 1), 200);
  const rand = (min, max) => Math.random() * (max - min) + min;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const pad2 = (v) => String(v).padStart(2, '0');
  const today = new Date();

  try {
    const db = await getDatabase();
    const created = [];
    for (let i = 0; i < n; i++) {
      const daysAgo = Math.floor(rand(0, 90));
      const invDate = new Date(today.getTime() - daysAgo * 24 * 60 * 60 * 1000);
      const y = invDate.getFullYear();
      const m = pad2(invDate.getMonth() + 1);
      const d = pad2(invDate.getDate());
      const suffix = Math.floor(rand(100, 999));
      const invoiceNo = `SI-${y}${m}${d}-${suffix}`;
      const amount = Math.round(rand(100, 5000) * 100) / 100;
      const cust = pick(Array.isArray(customers) && customers.length ? customers : ['Customer']);
      const initStatus = status === 'MIXED' ? (Math.random() < 0.6 ? 'POSTED' : 'DRAFT') : String(status || 'DRAFT').toUpperCase();

      const insertedId = await new Promise((resolve, reject) => {
        db.run(
          `INSERT INTO accounting_sales_invoices (customer_name, invoice_no, invoice_date, currency, total_amount, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [cust, invoiceNo, invDate.toISOString(), currency, amount, initStatus],
          function (err) { return err ? reject(err) : resolve(this.lastID); }
        );
      });

      let postedEntryId = null;
      if (initStatus === 'POSTED') {
        try {
          const entryId = await postSalesInvoiceJournal(db, insertedId);
          postedEntryId = entryId;
          await new Promise((resolve, reject) => {
            db.run(`UPDATE accounting_sales_invoices SET posted_entry_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [postedEntryId, insertedId], (uErr) => (uErr ? reject(uErr) : resolve()));
          });
        } catch (postErr) {
          await new Promise((resolve, reject) => {
            db.run(`UPDATE accounting_sales_invoices SET status = 'DRAFT', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [insertedId], (uErr) => (uErr ? reject(uErr) : resolve()));
          });
        }
      }

      created.push({ id: insertedId, invoice_no: invoiceNo, status: postedEntryId ? 'POSTED' : initStatus, posted_entry_id: postedEntryId });
    }
    db.close();
    const summary = { total: created.length, posted: created.filter(c => c.status === 'POSTED').length, draft: created.filter(c => c.status === 'DRAFT').length };
    res.json({ summary, invoices: created });
  } catch (e) {
    logger.error('Generate test sales invoices error:', e);
    res.status(500).json({ error: 'Failed to generate test sales invoices' });
  }
});

// Aged Payables (AP) report
router.get('/aging/ap', auditMiddleware('accounting', 'read'), async (req, res) => {
  const asOfStr = safeDateStr(req.query.as_of, new Date().toISOString());
  const asOf = new Date(asOfStr);
  try {
    const db = await getDatabase();
    // Load default payment terms days from settings
    const settings = await new Promise((resolve, reject) => {
      db.all(`SELECT key, value FROM accounting_settings`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const settingsMap = {};
    for (const r of settings) settingsMap[r.key] = r.value;
    let defaultTerms = Number(req.query.terms_days);
    if (!Number.isFinite(defaultTerms) || defaultTerms <= 0) {
      defaultTerms = Number(settingsMap.default_payment_terms_days || 30);
      if (!Number.isFinite(defaultTerms) || defaultTerms <= 0) defaultTerms = 30;
    }

    // Fetch posted invoices
    const invoices = await new Promise((resolve, reject) => {
      db.all(`SELECT id, supplier_id, invoice_no, invoice_date, currency, total_amount, created_at FROM accounting_invoices WHERE status = 'POSTED'`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const msPerDay = 24 * 60 * 60 * 1000;
    const details = [];
    const bySupplier = new Map();

    for (const inv of invoices) {
      const allocated = await new Promise((resolve, reject) => {
        db.get(`SELECT COALESCE(SUM(amount), 0) AS total FROM accounting_payment_allocations WHERE invoice_id = ?`, [inv.id], (err, row) => (err ? reject(err) : resolve(Number(row?.total || 0))));
      });
      const outstanding = Math.max(0, Number(inv.total_amount || 0) - allocated);
      if (outstanding <= 0.0005) continue;
      const invDateRaw = inv.invoice_date || inv.created_at || new Date().toISOString();
      const invDate = new Date(invDateRaw);
      const validInvDate = isNaN(invDate.getTime()) ? new Date(inv.created_at || new Date().toISOString()) : invDate;
      const dueDate = new Date(validInvDate.getTime() + (defaultTerms * msPerDay));
      const daysOverdue = Math.floor((asOf.getTime() - dueDate.getTime()) / msPerDay);
      const overdue = Number.isFinite(daysOverdue) ? daysOverdue : 0;
      const bucket = overdue <= 0 ? 'current' : (overdue <= 30 ? '1_30' : (overdue <= 60 ? '31_60' : (overdue <= 90 ? '61_90' : '90_plus')));
      details.push({
        invoice_id: inv.id,
        supplier_id: inv.supplier_id || null,
        invoice_no: inv.invoice_no || null,
        invoice_date: inv.invoice_date || inv.created_at || null,
        due_date: dueDate.toISOString(),
        currency: inv.currency || 'EGP',
        outstanding_amount: outstanding,
        allocated_amount: allocated,
        bucket,
        days_overdue: overdue,
      });

      const key = String(inv.supplier_id || 'UNKNOWN');
      if (!bySupplier.has(key)) {
        bySupplier.set(key, { supplier_id: inv.supplier_id || null, current: 0, '1_30': 0, '31_60': 0, '61_90': 0, '90_plus': 0, total: 0 });
      }
      const agg = bySupplier.get(key);
      agg[bucket] += outstanding;
      agg.total += outstanding;
    }
    db.close();
    const summary = Array.from(bySupplier.values()).sort((a, b) => (String(a.supplier_id || '').localeCompare(String(b.supplier_id || ''))));
    res.json({ as_of: asOfStr, terms_days: defaultTerms, summary, invoices: details });
  } catch (e) {
    logger.error('Aged AP error:', e);
    res.status(500).json({ error: 'Failed to compute aged payables' });
  }
});

// Aged Receivables (AR) report - placeholder until customer invoices exist
router.get('/aging/ar', auditMiddleware('accounting', 'read'), async (req, res) => {
  const asOfStr = safeDateStr(req.query.as_of, new Date().toISOString());
  const asOf = new Date(asOfStr);
  try {
    const db = await getDatabase();
    // Load default payment terms days from settings
    const settings = await new Promise((resolve, reject) => {
      db.all(`SELECT key, value FROM accounting_settings`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const settingsMap = {};
    for (const r of settings) settingsMap[r.key] = r.value;
    let defaultTerms = Number(req.query.terms_days);
    if (!Number.isFinite(defaultTerms) || defaultTerms <= 0) {
      defaultTerms = Number(settingsMap.default_payment_terms_days || 30);
      if (!Number.isFinite(defaultTerms) || defaultTerms <= 0) defaultTerms = 30;
    }

    // Fetch posted sales invoices
    const invoices = await new Promise((resolve, reject) => {
      db.all(`SELECT id, customer_name, invoice_no, invoice_date, currency, total_amount, created_at FROM accounting_sales_invoices WHERE status = 'POSTED'`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const msPerDay = 24 * 60 * 60 * 1000;
    const details = [];
    const byCustomer = new Map();

    for (const inv of invoices) {
      const allocated = await new Promise((resolve, reject) => {
        db.get(`SELECT COALESCE(SUM(amount), 0) AS total FROM accounting_payment_allocations WHERE invoice_id = ?`, [inv.id], (err, row) => (err ? reject(err) : resolve(Number(row?.total || 0))));
      });
      const outstanding = Math.max(0, Number(inv.total_amount || 0) - allocated);
      if (outstanding <= 0.0005) continue;
      const invDateRaw = inv.invoice_date || inv.created_at || new Date().toISOString();
      const invDate = new Date(invDateRaw);
      const validInvDate = isNaN(invDate.getTime()) ? new Date(inv.created_at || new Date().toISOString()) : invDate;
      const dueDate = new Date(validInvDate.getTime() + (defaultTerms * msPerDay));
      const daysOverdue = Math.floor((asOf.getTime() - dueDate.getTime()) / msPerDay);
      const overdue = Number.isFinite(daysOverdue) ? daysOverdue : 0;
      const bucket = overdue <= 0 ? 'current' : (overdue <= 30 ? '1_30' : (overdue <= 60 ? '31_60' : (overdue <= 90 ? '61_90' : '90_plus')));
      details.push({
        invoice_id: inv.id,
        customer_name: inv.customer_name || null,
        invoice_no: inv.invoice_no || null,
        invoice_date: inv.invoice_date || inv.created_at || null,
        due_date: dueDate.toISOString(),
        currency: inv.currency || 'EGP',
        outstanding_amount: outstanding,
        allocated_amount: allocated,
        bucket,
        days_overdue: overdue,
      });

      const key = String(inv.customer_name || 'UNKNOWN');
      if (!byCustomer.has(key)) {
        byCustomer.set(key, { customer_name: inv.customer_name || null, current: 0, '1_30': 0, '31_60': 0, '61_90': 0, '90_plus': 0, total: 0 });
      }
      const agg = byCustomer.get(key);
      agg[bucket] += outstanding;
      agg.total += outstanding;
    }
    db.close();
    const summary = Array.from(byCustomer.values()).sort((a, b) => (String(a.customer_name || '').localeCompare(String(b.customer_name || ''))));
    res.json({ as_of: asOfStr, terms_days: defaultTerms, summary, invoices: details });
  } catch (e) {
    logger.error('Aged AR error:', e);
    res.status(500).json({ error: 'Failed to compute aged receivables' });
  }
});

// Supplier AP Subledger Statement (posting_date, running balance)
router.get('/subledger/ap', auditMiddleware('accounting', 'read'), async (req, res) => {
  const supplierId = Number(req.query.supplier_id);
  if (!Number.isFinite(supplierId) || supplierId <= 0) return res.status(400).json({ error: 'supplier_id is required' });
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  const mode = String(req.query.mode || 'functional').toLowerCase(); // 'functional' or 'txn'
  const currency = req.query.currency ? String(req.query.currency) : null;
  const { limit = 500, offset = 0 } = req.query;
  const lim = Math.min(1000, Math.max(1, Number(limit)));
  const off = Math.max(0, Number(offset));
  try {
    const db = await getDatabase();
    const apAccount = await getSetting(db, 'ap_account');
    if (!apAccount) { db.close(); return res.status(400).json({ error: 'Accounting setting ap_account missing' }); }
    const useFunctional = mode !== 'txn';
    const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
    const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
    const curFilter = (!useFunctional && currency) ? 'AND UPPER(je.currency) = UPPER(?)' : '';
    const curParam = (!useFunctional && currency) ? [currency] : [];

    const opening = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND je.party_id = ? AND datetime(je.posting_date) < datetime(?) ${curFilter}`,
        [apAccount, supplierId, from, ...curParam],
        (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
      );
    });

    const movements = await new Promise((resolve, reject) => {
      db.all(
        `SELECT je.id AS entry_id, je.posting_date, je.currency, je.source_type, je.source_id, je.description,
                ${debitCol} AS debit, ${creditCol} AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND je.party_id = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilter}
         ORDER BY datetime(je.posting_date) ASC, je.id ASC, jl.id ASC
         LIMIT ? OFFSET ?`,
        [apAccount, supplierId, from, to, ...curParam, lim, off],
        (err, rows) => (err ? reject(err) : resolve(rows || []))
      );
    });

    const openingBalance = Number(opening.credit || 0) - Number(opening.debit || 0); // AP (liability): credit increases payable
    let running = openingBalance;
    const lines = [];
    for (const m of movements) {
      const delta = Number(m.credit || 0) - Number(m.debit || 0);
      running += delta;
      lines.push({ ...m, running_balance: Math.round(running * 100) / 100 });
    }

    const funcCur = await getFunctionalCurrency(db);
    db.close();
    res.json({
      supplier_id: supplierId,
      mode: useFunctional ? 'functional' : 'txn',
      currency: useFunctional ? funcCur : (currency || null),
      period: { from, to },
      opening: { debit: Number(opening.debit || 0), credit: Number(opening.credit || 0), balance: Math.round(openingBalance * 100) / 100 },
      movements: lines,
      closing_balance: Math.round(running * 100) / 100,
    });
  } catch (e) {
    logger.error('AP subledger statement error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Customer AR Subledger Statement (posting_date via journals, joined by customer)
router.get('/subledger/ar', auditMiddleware('accounting', 'read'), async (req, res) => {
  const customerName = String(req.query.customer_name || '').trim();
  if (!customerName) return res.status(400).json({ error: 'customer_name is required' });
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  const mode = String(req.query.mode || 'functional').toLowerCase();
  const currency = req.query.currency ? String(req.query.currency) : null;
  const { limit = 500, offset = 0 } = req.query;
  const lim = Math.min(1000, Math.max(1, Number(limit)));
  const off = Math.max(0, Number(offset));
  try {
    const db = await getDatabase();
    const arAccount = await getSetting(db, 'ar_account');
    if (!arAccount) { db.close(); return res.status(400).json({ error: 'Accounting setting ar_account missing' }); }
    const useFunctional = mode !== 'txn';
    const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
    const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
    const curFilter = (!useFunctional && currency) ? 'AND UPPER(je.currency) = UPPER(?)' : '';
    const curParam = (!useFunctional && currency) ? [currency] : [];

    // Opening: sum AR lines prior to from where source belongs to the customer
    const opening = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         LEFT JOIN accounting_sales_invoices si ON (je.source_type = 'SALES_INVOICE' AND je.source_id = si.id)
         LEFT JOIN accounting_payments p ON (je.source_type = 'PAYMENT' AND je.source_id = p.id)
         WHERE jl.account_code = ? AND datetime(je.posting_date) < datetime(?) ${curFilter}
           AND (
             (je.source_type = 'SALES_INVOICE' AND si.customer_name = ?)
             OR (je.source_type = 'PAYMENT' AND UPPER(p.type) = 'CLIENT' AND p.customer_name = ?)
           )`,
        [arAccount, from, ...curParam, customerName, customerName],
        (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
      );
    });

    const movements = await new Promise((resolve, reject) => {
      db.all(
        `SELECT je.id AS entry_id, je.posting_date, je.currency, je.source_type, je.source_id, je.description,
                COALESCE(si.customer_name, p.customer_name) AS customer_name,
                ${debitCol} AS debit, ${creditCol} AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         LEFT JOIN accounting_sales_invoices si ON (je.source_type = 'SALES_INVOICE' AND je.source_id = si.id)
         LEFT JOIN accounting_payments p ON (je.source_type = 'PAYMENT' AND je.source_id = p.id)
         WHERE jl.account_code = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilter}
           AND (
             (je.source_type = 'SALES_INVOICE' AND si.customer_name = ?)
             OR (je.source_type = 'PAYMENT' AND UPPER(p.type) = 'CLIENT' AND p.customer_name = ?)
           )
         ORDER BY datetime(je.posting_date) ASC, je.id ASC, jl.id ASC
         LIMIT ? OFFSET ?`,
        [arAccount, from, to, ...curParam, customerName, customerName, lim, off],
        (err, rows) => (err ? reject(err) : resolve(rows || []))
      );
    });

    const openingBalance = Number(opening.debit || 0) - Number(opening.credit || 0); // AR (asset): debit increases receivable
    let running = openingBalance;
    const lines = [];
    for (const m of movements) {
      const delta = Number(m.debit || 0) - Number(m.credit || 0);
      running += delta;
      lines.push({ ...m, running_balance: Math.round(running * 100) / 100 });
    }

    const funcCur = await getFunctionalCurrency(db);
    db.close();
    res.json({
      customer_name: customerName,
      mode: useFunctional ? 'functional' : 'txn',
      currency: useFunctional ? funcCur : (currency || null),
      period: { from, to },
      opening: { debit: Number(opening.debit || 0), credit: Number(opening.credit || 0), balance: Math.round(openingBalance * 100) / 100 },
      movements: lines,
      closing_balance: Math.round(running * 100) / 100,
    });
  } catch (e) {
    logger.error('AR subledger statement error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Download Template
router.get('/journal-entries/template/download', authenticateToken, auditMiddleware('accounting', 'read'), (req, res) => {
  const headers = ['description', 'currency', 'posting_date', 'account_code', 'debit', 'credit', 'remarks'];
  const csvContent = headers.join(',') + '\n' + 'Correction,EGP,2023-01-01,1001,100,0,Correction debit\nCorrection,EGP,2023-01-01,1002,0,100,Correction credit';
  res.attachment('journal_template.csv');
  res.send(csvContent);
});

// Export Journal Entries
router.get('/journal-entries/export/data', authenticateToken, auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`
      SELECT je.id, je.posting_date, je.description, je.currency, je.source_type, je.source_id,
             jl.account_code, jl.debit, jl.credit, jl.remarks
      FROM accounting_journal_entries je
      JOIN accounting_journal_lines jl ON je.id = jl.entry_id
      ORDER BY je.posting_date DESC, je.id DESC
    `, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to export journals' });
      const wb = xlsx.utils.book_new();
      const ws = xlsx.utils.json_to_sheet(rows);
      xlsx.utils.book_append_sheet(wb, ws, 'Journals');
      const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.attachment('journal_entries.xlsx');
      res.send(buf);
    });
  } catch (e) {
    logger.error('Journal export error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Import Journal Entries
router.post('/journal-entries/action/import', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    const wb = xlsx.read(req.file.buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet);
    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    // Group rows by Description + Date + Currency to form entries (heuristic)
    const groups = {};
    for (const r of rows) {
      const key = `${r.posting_date}|${r.description}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(r);
    }

    const db = await getDatabase();
    let success = 0, failed = 0;
    const errors = [];

    for (const key of Object.keys(groups)) {
      const lines = groups[key];
      const first = lines[0];
      try {
        const jeLines = lines.map(l => ({
          account_code: String(l.account_code),
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          remarks: l.remarks || ''
        }));
        // Balance check
        const d = jeLines.reduce((s, x) => s + x.debit, 0);
        const c = jeLines.reduce((s, x) => s + x.credit, 0);
        if (Math.abs(d - c) > 0.05) {
          failed++;
          errors.push(`Entry "${first.description}" unbalanced: Debit ${d} != Credit ${c}`);
          continue;
        }

        await createJournalEntry(db, {
          source_type: 'IMPORT',
          description: first.description || 'Imported Entry',
          currency: first.currency || 'EGP',
          posting_date: safeDateStr(first.posting_date, new Date().toISOString()),
          lines: jeLines
        });
        success++;
      } catch (e) {
        failed++;
        errors.push(`Failed to import entry "${first.description}": ${e.message}`);
      }
    }
    db.close();
    res.json({ success, failed, errors });
  } catch (e) {
    logger.error('Journal import error:', e);
    res.status(500).json({ error: 'Import failed' });
  }
});

// Get single journal entry with lines
router.get('/journal-entries/:id', auditMiddleware('accounting', 'read'), async (req, res) => {
  const id = req.params.id;
  try {
    const db = await getDatabase();
    db.get(`SELECT * FROM accounting_journal_entries WHERE id = ?`, [id], (err, entry) => {
      if (err) {
        db.close();
        return res.status(500).json({ error: 'Failed to load journal entry' });
      }
      if (!entry) {
        db.close();
        return res.status(404).json({ error: 'Journal entry not found' });
      }
      db.all(`SELECT * FROM accounting_journal_lines WHERE entry_id = ? ORDER BY id ASC`, [id], (lErr, lines) => {
        db.close();
        if (lErr) return res.status(500).json({ error: 'Failed to load journal lines' });
        res.json({ entry, lines: lines || [] });
      });
    });
  } catch (e) {
    logger.error('Journal fetch error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

module.exports = router;

// FX Revaluation (unrealized) for selected monetary accounts
router.post('/fx/revaluation', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const { as_of, accounts = [] } = req.body || {};
  const asOf = safeDateStr(as_of, null);
  if (!asOf) return res.status(400).json({ error: 'as_of date is required' });
  const accountCodes = Array.isArray(accounts) ? accounts.map(c => String(c)).filter(Boolean) : [];
  if (!accountCodes.length) return res.status(400).json({ error: 'Provide accounts array of monetary account codes to revalue' });
  try {
    const db = await getDatabase();
    // Validate accounts and get types
    const placeholders = accountCodes.map(() => '?').join(',');
    const accRows = await new Promise((resolve, reject) => {
      db.all(`SELECT code, type, is_active FROM accounting_accounts WHERE code IN (${placeholders})`, accountCodes, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const foundSet = new Set(accRows.map(r => r.code));
    const missing = accountCodes.filter(c => !foundSet.has(c));
    if (missing.length) { db.close(); return res.status(400).json({ error: `Unknown accounts: ${missing.join(', ')}` }); }
    const inactive = accRows.filter(r => Number(r.is_active || 0) === 0).map(r => r.code);
    if (inactive.length) { db.close(); return res.status(400).json({ error: `Inactive accounts cannot be revalued: ${inactive.join(', ')}` }); }

    // Required FX gain/loss accounts
    const fxGain = await getSetting(db, 'fx_gain_account');
    const fxLoss = await getSetting(db, 'fx_loss_account');
    if (!fxGain || !fxLoss) { db.close(); return res.status(400).json({ error: 'Configure fx_gain_account and fx_loss_account in Settings' }); }

    const functionalCurrency = await getFunctionalCurrency(db);
    const revalLines = [];

    for (const acc of accRows) {
      // Find distinct currencies used for this account up to as_of
      const currencies = await new Promise((resolve, reject) => {
        db.all(
          `SELECT DISTINCT je.currency AS currency
           FROM accounting_journal_lines jl
           JOIN accounting_journal_entries je ON jl.entry_id = je.id
           WHERE jl.account_code = ? AND datetime(je.posting_date) <= datetime(?)`,
          [acc.code, asOf],
          (err, rows) => (err ? reject(err) : resolve(rows.map(r => r.currency).filter(Boolean)))
        );
      });

      for (const cur of currencies) {
        // Skip functional currency
        if (String(cur).toUpperCase() === String(functionalCurrency).toUpperCase()) continue;
        const sumsTxn = await new Promise((resolve, reject) => {
          db.get(
            `SELECT COALESCE(SUM(jl.debit),0) AS debit, COALESCE(SUM(jl.credit),0) AS credit
             FROM accounting_journal_lines jl
             JOIN accounting_journal_entries je ON jl.entry_id = je.id
             WHERE jl.account_code = ? AND je.currency = ? AND datetime(je.posting_date) <= datetime(?)`,
            [acc.code, cur, asOf],
            (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
          );
        });
        const sumsFunc = await new Promise((resolve, reject) => {
          db.get(
            `SELECT COALESCE(SUM(jl.functional_debit),0) AS debit, COALESCE(SUM(jl.functional_credit),0) AS credit
             FROM accounting_journal_lines jl
             JOIN accounting_journal_entries je ON jl.entry_id = je.id
             WHERE jl.account_code = ? AND je.currency = ? AND je.functional_currency = ? AND datetime(je.posting_date) <= datetime(?)`,
            [acc.code, cur, functionalCurrency, asOf],
            (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
          );
        });

        const txnNet = Number(sumsTxn.debit) - Number(sumsTxn.credit); // positive => debit balance, negative => credit balance
        const funcNet = Number(sumsFunc.debit) - Number(sumsFunc.credit);

        // If no balance in transaction currency, nothing to revalue
        if (Math.abs(txnNet) < 0.0001) continue;

        // Get latest rate as of date
        let rate;
        try {
          rate = await getExchangeRate(db, cur, functionalCurrency, asOf);
        } catch (e) {
          db.close();
          return res.status(400).json({ error: `Missing exchange rate ${cur}->${functionalCurrency} as of ${asOf}` });
        }
        const revaluedFunc = txnNet * rate;
        let delta = revaluedFunc - funcNet; // positive means increase functional balance
        // Round to cents
        delta = Math.round(delta * 100) / 100;
        if (Math.abs(delta) < 0.01) continue;

        const side = normalSide(acc.type);
        if (side === 'DEBIT') {
          if (delta > 0) {
            revalLines.push({ account_code: acc.code, debit: delta, credit: 0, remarks: `FX reval ${cur}→${functionalCurrency} @${rate}` });
            revalLines.push({ account_code: fxGain, debit: 0, credit: delta, remarks: `FX gain ${acc.code}` });
          } else { // delta < 0
            const amt = Math.abs(delta);
            revalLines.push({ account_code: acc.code, debit: 0, credit: amt, remarks: `FX reval ${cur}→${functionalCurrency} @${rate}` });
            revalLines.push({ account_code: fxLoss, debit: amt, credit: 0, remarks: `FX loss ${acc.code}` });
          }
        } else { // CREDIT-side accounts (liabilities)
          if (delta > 0) {
            revalLines.push({ account_code: acc.code, debit: 0, credit: delta, remarks: `FX reval ${cur}→${functionalCurrency} @${rate}` });
            revalLines.push({ account_code: fxLoss, debit: delta, credit: 0, remarks: `FX loss ${acc.code}` });
          } else { // delta < 0
            const amt = Math.abs(delta);
            revalLines.push({ account_code: acc.code, debit: amt, credit: 0, remarks: `FX reval ${cur}→${functionalCurrency} @${rate}` });
            revalLines.push({ account_code: fxGain, debit: 0, credit: amt, remarks: `FX gain ${acc.code}` });
          }
        }
      }
    }

    if (!revalLines.length) { db.close(); return res.json({ created: false, message: 'No revaluation adjustments needed' }); }
    const entryId = await createJournalEntry(db, {
      source_type: 'FX_REVALUATION',
      source_id: null,
      description: `FX Revaluation as of ${asOf}`,
      currency: functionalCurrency,
      lines: revalLines,
      posting_date: asOf
    });
    db.close();
    res.json({ created: true, entry_id: entryId, lines_count: revalLines.length });
  } catch (e) {
    logger.error('FX revaluation error:', e);
    res.status(500).json({ error: e.message || 'Internal error' });
  }
});

// VAT Summary (Input vs Output) using posting_date
router.get('/tax/vat-summary', auditMiddleware('accounting', 'read'), async (req, res) => {
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  const mode = String(req.query.mode || 'functional').toLowerCase(); // 'txn' or 'functional'
  const currency = req.query.currency ? String(req.query.currency) : null;
  try {
    const db = await getDatabase();
    const taxInputAccount = await getSetting(db, 'tax_input_account');
    const taxOutputAccount = await getSetting(db, 'tax_output_account');
    if (!taxInputAccount || !taxOutputAccount) { db.close(); return res.status(400).json({ error: 'Tax account settings missing (tax_input_account/tax_output_account)' }); }

    const useFunctional = mode !== 'txn';
    const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
    const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';

    // Build optional currency filter for transaction mode
    const curFilter = (!useFunctional && currency) ? 'AND UPPER(je.currency) = UPPER(?)' : '';
    const curParam = (!useFunctional && currency) ? [currency] : [];

    const input = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilter}`,
        [taxInputAccount, from, to, ...curParam],
        (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
      );
    });
    const output = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilter}`,
        [taxOutputAccount, from, to, ...curParam],
        (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
      );
    });

    // Compute directional amounts: input tax is net debit; output tax is net credit
    const inputTax = Math.max(0, Number(input.debit || 0) - Number(input.credit || 0));
    const outputTax = Math.max(0, Number(output.credit || 0) - Number(output.debit || 0));
    const netPayable = Math.round((outputTax - inputTax) * 100) / 100;

    db.close();
    res.json({
      mode: useFunctional ? 'functional' : 'txn',
      currency: useFunctional ? await getFunctionalCurrency(await getDatabase()) : (currency || null),
      period: { from, to },
      input: { account_code: taxInputAccount, debit: Number(input.debit || 0), credit: Number(input.credit || 0), amount: Math.round(inputTax * 100) / 100 },
      output: { account_code: taxOutputAccount, debit: Number(output.debit || 0), credit: Number(output.credit || 0), amount: Math.round(outputTax * 100) / 100 },
      net_payable: netPayable,
    });
  } catch (e) {
    logger.error('VAT summary error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// VAT Transactions listing for audit using posting_date
router.get('/tax/vat-transactions', auditMiddleware('accounting', 'read'), async (req, res) => {
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  const mode = String(req.query.mode || 'functional').toLowerCase();
  const currency = req.query.currency ? String(req.query.currency) : null;
  const { limit = 200, offset = 0 } = req.query;
  const lim = Math.min(500, Math.max(1, Number(limit)));
  const off = Math.max(0, Number(offset));
  try {
    const db = await getDatabase();
    const taxInputAccount = await getSetting(db, 'tax_input_account');
    const taxOutputAccount = await getSetting(db, 'tax_output_account');
    if (!taxInputAccount || !taxOutputAccount) { db.close(); return res.status(400).json({ error: 'Tax account settings missing (tax_input_account/tax_output_account)' }); }

    const useFunctional = mode !== 'txn';
    const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
    const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
    const curFilter = (!useFunctional && currency) ? 'AND UPPER(je.currency) = UPPER(?)' : '';
    const curParam = (!useFunctional && currency) ? [currency] : [];

    const rows = await new Promise((resolve, reject) => {
      db.all(
        `SELECT je.id AS entry_id, je.posting_date, je.currency, je.source_type, je.source_id, je.description,
                jl.account_code, ${debitCol} AS debit, ${creditCol} AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code IN (?, ?) AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilter}
         ORDER BY datetime(je.posting_date) ASC, je.id ASC, jl.id ASC
         LIMIT ? OFFSET ?`,
        [taxInputAccount, taxOutputAccount, from, to, ...curParam, lim, off],
        (err, r) => (err ? reject(err) : resolve(r || []))
      );
    });
    db.close();
    res.json(rows || []);
  } catch (e) {
    logger.error('VAT transactions error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Trial Balance
router.get('/trial-balance', auditMiddleware('accounting', 'read'), async (req, res) => {
  const mode = String(req.query.mode || '').toLowerCase();
  const useFunctional = mode === 'functional';
  const currency = String(req.query.currency || 'EGP');
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  try {
    const db = await getDatabase();
    // Load accounts
    const accounts = await new Promise((resolve, reject) => {
      db.all(`SELECT code, name, type FROM accounting_accounts WHERE is_active = 1 ORDER BY code ASC`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const rows = [];
    let totalDebit = 0;
    let totalCredit = 0;
    for (const acc of accounts) {
      const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
      const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
      const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';
      const sums = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
           FROM accounting_journal_lines jl
           JOIN accounting_journal_entries je ON jl.entry_id = je.id
           WHERE jl.account_code = ? AND ${currencyCol} = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?)`,
          [acc.code, currency, from, to],
          (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
        );
      });
      const side = normalSide(acc.type);
      const closing = side === 'DEBIT' ? (Number(sums.debit) - Number(sums.credit)) : (Number(sums.credit) - Number(sums.debit));
      rows.push({ code: acc.code, name: acc.name, type: acc.type, total_debit: Number(sums.debit), total_credit: Number(sums.credit), normal_side: side, closing_balance: closing });
      totalDebit += Number(sums.debit);
      totalCredit += Number(sums.credit);
    }
    db.close();
    res.json({ currency, mode: useFunctional ? 'functional' : 'transaction', from, to, rows, totals: { debit: totalDebit, credit: totalCredit, balanced: Math.abs(totalDebit - totalCredit) < 0.005 } });
  } catch (e) {
    logger.error('Trial Balance error:', e);
    res.status(500).json({ error: 'Failed to compute trial balance' });
  }
});

// Balance Sheet (as of date)
router.get('/balance-sheet', auditMiddleware('accounting', 'read'), async (req, res) => {
  const mode = String(req.query.mode || '').toLowerCase();
  const useFunctional = mode === 'functional';
  const currency = String(req.query.currency || 'EGP');
  const asOf = safeDateStr(req.query.as_of, new Date().toISOString());
  try {
    const db = await getDatabase();
    const accounts = await new Promise((resolve, reject) => {
      db.all(`SELECT code, name, type FROM accounting_accounts WHERE is_active = 1 ORDER BY code ASC`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const assets = [];
    const fixed_assets = [];
    const current_assets = [];
    const intangible_assets = [];
    const liabilities = [];
    const current_liabilities = [];
    const long_term_liabilities = [];
    const equity = [];
    let assetsTotal = 0, liabilitiesTotal = 0, equityTotal = 0;
    for (const acc of accounts) {
      const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
      const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
      const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';
      const sums = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
           FROM accounting_journal_lines jl
           JOIN accounting_journal_entries je ON jl.entry_id = je.id
           WHERE jl.account_code = ? AND ${currencyCol} = ? AND datetime(je.posting_date) <= datetime(?)`,
          [acc.code, currency, asOf],
          (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
        );
      });
      const side = normalSide(acc.type);
      const closing = side === 'DEBIT' ? (Number(sums.debit) - Number(sums.credit)) : (Number(sums.credit) - Number(sums.debit));
      const data = { code: acc.code, name: acc.name, type: acc.type, closing_balance: closing };
      const t = String(acc.type).toUpperCase();

      if (t === 'ASSET') { assets.push(data); assetsTotal += closing; }
      else if (t === 'FIXED_ASSET') { fixed_assets.push(data); assetsTotal += closing; }
      else if (t === 'CURRENT_ASSET') { current_assets.push(data); assetsTotal += closing; }
      else if (t === 'INTANGIBLE_ASSET') { intangible_assets.push(data); assetsTotal += closing; }

      else if (t === 'LIABILITY') { liabilities.push(data); liabilitiesTotal += closing; }
      else if (t === 'CURRENT_LIABILITY') { current_liabilities.push(data); liabilitiesTotal += closing; }
      else if (t === 'LONG_TERM_LIABILITY') { long_term_liabilities.push(data); liabilitiesTotal += closing; }

      else if (t === 'EQUITY') { equity.push(data); equityTotal += closing; }
      // Ignore REVENUE/EXPENSE
    }
    db.close();
    res.json({
      currency,
      mode: useFunctional ? 'functional' : 'transaction',
      as_of: asOf,
      assets, fixed_assets, current_assets, intangible_assets,
      liabilities, current_liabilities, long_term_liabilities,
      equity,
      totals: { assets: assetsTotal, liabilities_equity: (liabilitiesTotal + equityTotal) }
    });
  } catch (e) {
    logger.error('Balance Sheet error:', e);
    res.status(500).json({ error: 'Failed to compute balance sheet' });
  }
});

// Profit & Loss (Income Statement)
router.get('/profit-loss', auditMiddleware('accounting', 'read'), async (req, res) => {
  const mode = String(req.query.mode || '').toLowerCase();
  const useFunctional = mode === 'functional';
  const currency = String(req.query.currency || 'EGP');
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  try {
    const db = await getDatabase();
    const accounts = await new Promise((resolve, reject) => {
      db.all(`SELECT code, name, type FROM accounting_accounts WHERE is_active = 1 ORDER BY code ASC`, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    const revenues = [];
    const expenses = [];
    let revenueTotal = 0, expenseTotal = 0;
    for (const acc of accounts) {
      const t = String(acc.type).toUpperCase();
      if (t !== 'REVENUE' && t !== 'EXPENSE') continue;
      const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
      const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
      const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';
      const sums = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
           FROM accounting_journal_lines jl
           JOIN accounting_journal_entries je ON jl.entry_id = je.id
           WHERE jl.account_code = ? AND ${currencyCol} = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?)`,
          [acc.code, currency, from, to],
          (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
        );
      });
      const side = normalSide(acc.type);
      const closing = side === 'DEBIT' ? (Number(sums.debit) - Number(sums.credit)) : (Number(sums.credit) - Number(sums.debit));
      const data = { code: acc.code, name: acc.name, type: acc.type, period_total: closing };
      if (t === 'REVENUE') { revenues.push(data); revenueTotal += closing; }
      else { expenses.push(data); expenseTotal += closing; }
    }
    db.close();
    res.json({ currency, mode: useFunctional ? 'functional' : 'transaction', from, to, revenues, expenses, totals: { revenue: revenueTotal, expense: expenseTotal, net_income: (revenueTotal - expenseTotal) } });
  } catch (e) {
    logger.error('Profit & Loss error:', e);
    res.status(500).json({ error: 'Failed to compute profit & loss' });
  }
});

// Cash Flow (MVP - based on bank account movements)
router.get('/cash-flow', auditMiddleware('accounting', 'read'), async (req, res) => {
  const currency = String(req.query.currency || 'EGP');
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  try {
    const db = await getDatabase();
    // Determine bank account code from settings
    const bankAccountRow = await new Promise((resolve, reject) => {
      db.get(`SELECT value FROM accounting_settings WHERE key = 'bank_account'`, [], (err, row) => (err ? reject(err) : resolve(row)));
    });
    const bankAccount = bankAccountRow?.value;
    if (!bankAccount) { db.close(); return res.status(400).json({ error: 'Accounting settings missing (bank_account)' }); }

    // Find bank movements in period
    const movements = await new Promise((resolve, reject) => {
      db.all(
        `SELECT je.id AS entry_id, je.source_type, je.source_id, je.description, je.posting_date,
                jl.debit, jl.credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND je.currency = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?)
         ORDER BY datetime(je.posting_date) ASC, je.id ASC`,
        [bankAccount, currency, from, to],
        (err, rows) => (err ? reject(err) : resolve(rows || []))
      );
    });

    let operatingInflows = 0, operatingOutflows = 0, otherInflows = 0, otherOutflows = 0;
    const details = [];
    for (const m of movements) {
      const amount = Number(m.debit || 0) - Number(m.credit || 0); // positive = inflow, negative = outflow
      let category = 'OTHER';
      let subtype = null;
      if (String(m.source_type || '').toUpperCase() === 'PAYMENT') {
        // Determine client vs supplier payment
        const pay = await new Promise((resolve, reject) => {
          db.get(`SELECT type FROM accounting_payments WHERE id = ?`, [m.source_id], (err, row) => (err ? reject(err) : resolve(row)));
        });
        const ptype = String(pay?.type || '').toUpperCase();
        category = 'OPERATING';
        subtype = ptype;
        if (amount >= 0) {
          operatingInflows += amount;
        } else {
          operatingOutflows += -amount;
        }
      } else {
        if (amount >= 0) { otherInflows += amount; } else { otherOutflows += -amount; }
      }
      details.push({
        entry_id: m.entry_id,
        date: m.posting_date,
        description: m.description,
        source_type: m.source_type,
        source_id: m.source_id,
        category,
        subtype,
        inflow: amount >= 0 ? amount : 0,
        outflow: amount < 0 ? -amount : 0,
      });
    }

    const totals = {
      operating_inflows: operatingInflows,
      operating_outflows: operatingOutflows,
      other_inflows: otherInflows,
      other_outflows: otherOutflows,
      net_change: (operatingInflows + otherInflows) - (operatingOutflows + otherOutflows),
    };
    db.close();
    res.json({ currency, from, to, totals, details });
  } catch (e) {
    logger.error('Cash Flow error:', e);
    res.status(500).json({ error: 'Failed to compute cash flow' });
  }
});

// Payments CRUD and posting
// Download Template
router.get('/payments/template/download', authenticateToken, auditMiddleware('accounting', 'read'), (req, res) => {
  const headers = ['type', 'supplier_id', 'customer_name', 'payment_date', 'currency', 'amount', 'method', 'reference', 'status'];
  const csvContent = headers.join(',') + '\n' + 'SUPPLIER,1,,2023-01-01,EGP,500,Cash,REF123,DRAFT';
  res.attachment('payments_template.csv');
  res.send(csvContent);
});

// Export Payments
router.get('/payments/export/data', authenticateToken, auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT * FROM accounting_payments ORDER BY id DESC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to export payments' });
      const wb = xlsx.utils.book_new();
      const ws = xlsx.utils.json_to_sheet(rows);
      xlsx.utils.book_append_sheet(wb, ws, 'Payments');
      const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.attachment('payments.xlsx');
      res.send(buf);
    });
  } catch (e) {
    logger.error('Payments export error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Import Payments
router.post('/payments/action/import', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    const wb = xlsx.read(req.file.buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet);
    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    const db = await getDatabase();
    let success = 0, failed = 0;
    const errors = [];

    await new Promise((resolve) => {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        const stmt = db.prepare(`
          INSERT INTO accounting_payments (type, supplier_id, customer_name, payment_date, currency, amount, method, reference, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `);
        for (const row of rows) {
          try {
            // Type validation
            const type = String(row.type || '').toUpperCase();
            if (!['SUPPLIER', 'CLIENT'].includes(type) || !row.amount) {
              failed++;
              errors.push(`Invalid row (type/amount): ${JSON.stringify(row)}`);
              continue;
            }
            stmt.run([
              type,
              row.supplier_id ? Number(row.supplier_id) : null,
              row.customer_name ? String(row.customer_name) : null,
              safeDateStr(row.payment_date, new Date().toISOString()),
              String(row.currency || 'EGP'),
              Number(row.amount),
              String(row.method || 'Cash'),
              String(row.reference || ''),
              String(row.status || 'DRAFT').toUpperCase()
            ], function (err) {
              if (err) {
                failed++;
                errors.push(`Failed to insert payment: ${err.message}`);
              } else {
                success++;
              }
            });
          } catch (e) {
            failed++;
            errors.push(`Row error: ${e.message}`);
          }
        }
        stmt.finalize(() => {
          db.run('COMMIT', () => resolve());
        });
      });
    });
    db.close();
    res.json({ success, failed, errors });
  } catch (e) {
    logger.error('Payment import error:', e);
    res.status(500).json({ error: 'Import failed' });
  }
});

router.get('/payments', auditMiddleware('accounting', 'read'), async (req, res) => {
  const { type, supplier_id, invoice_id, status } = req.query || {};
  const from = safeDateStr(req.query.from);
  const to = safeDateStr(req.query.to);
  try {
    const db = await getDatabase();
    const where = [];
    const params = [];
    if (type) { where.push('type = ?'); params.push(String(type).toUpperCase()); }
    if (supplier_id) { where.push('supplier_id = ?'); params.push(Number(supplier_id)); }
    if (invoice_id) { where.push('invoice_id = ?'); params.push(Number(invoice_id)); }
    if (status) { where.push('status = ?'); params.push(String(status).toUpperCase()); }
    if (from && to) { where.push('payment_date BETWEEN ? AND ?'); params.push(from, to); }
    const sql = `SELECT * FROM accounting_payments ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY payment_date DESC, id DESC`;
    db.all(sql, params, (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list payments' });
      res.json(rows || []);
    });
  } catch (e) {
    res.status(500).json({ error: 'Internal error' });
  }
});

router.get('/payments/:id', auditMiddleware('accounting', 'read'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    db.get(`SELECT * FROM accounting_payments WHERE id = ?`, [id], (err, row) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to load payment' });
      if (!row) return res.status(404).json({ error: 'Payment not found' });
      res.json(row);
    });
  } catch (e) {
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/payments', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const { type, supplier_id, customer_name, invoice_id, payment_date, currency, amount, method, reference, notes } = req.body || {};
  const t = String(type || '').toUpperCase();
  if (!['SUPPLIER', 'CLIENT'].includes(t)) return res.status(400).json({ error: 'Invalid type' });
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Invalid amount' });
  const date = payment_date || new Date().toISOString();
  try {
    const db = await getDatabase();
    db.run(
      `INSERT INTO accounting_payments (type, supplier_id, customer_name, invoice_id, payment_date, currency, amount, method, reference, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT')`,
      [t, supplier_id || null, customer_name || null, invoice_id || null, date, String(currency || 'EGP'), amt, method || null, reference || null, notes || null],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to create payment' });
        res.json({ id: this.lastID });
      }
    );
  } catch (e) {
    res.status(500).json({ error: 'Internal error' });
  }
});

router.put('/payments/:id', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  const { type, supplier_id, customer_name, invoice_id, payment_date, currency, amount, method, reference, notes, status } = req.body || {};
  try {
    const db = await getDatabase();
    const row = await new Promise((resolve, reject) => {
      db.get(`SELECT status FROM accounting_payments WHERE id = ?`, [id], (err, r) => (err ? reject(err) : resolve(r)));
    });
    if (!row) { db.close(); return res.status(404).json({ error: 'Payment not found' }); }
    if (String(row.status || '').toUpperCase() !== 'DRAFT') { db.close(); return res.status(400).json({ error: 'Only DRAFT payments can be updated' }); }
    const updates = [];
    const params = [];
    if (typeof type !== 'undefined') { const t = String(type || '').toUpperCase(); if (!['SUPPLIER', 'CLIENT'].includes(t)) { db.close(); return res.status(400).json({ error: 'Invalid type' }); } updates.push('type = ?'); params.push(t); }
    if (typeof supplier_id !== 'undefined') { updates.push('supplier_id = ?'); params.push(supplier_id || null); }
    if (typeof customer_name !== 'undefined') { updates.push('customer_name = ?'); params.push(customer_name || null); }
    if (typeof invoice_id !== 'undefined') { updates.push('invoice_id = ?'); params.push(invoice_id || null); }
    if (typeof payment_date !== 'undefined') { updates.push('payment_date = ?'); params.push(payment_date || null); }
    if (typeof currency !== 'undefined') { updates.push('currency = ?'); params.push(String(currency || 'EGP')); }
    if (typeof amount !== 'undefined') { const amt = Number(amount); if (!Number.isFinite(amt) || amt <= 0) { db.close(); return res.status(400).json({ error: 'Invalid amount' }); } updates.push('amount = ?'); params.push(amt); }
    if (typeof method !== 'undefined') { updates.push('method = ?'); params.push(method || null); }
    if (typeof reference !== 'undefined') { updates.push('reference = ?'); params.push(reference || null); }
    if (typeof notes !== 'undefined') { updates.push('notes = ?'); params.push(notes || null); }
    if (typeof status !== 'undefined') { const st = String(status).toUpperCase(); if (!['DRAFT', 'VOID'].includes(st)) { db.close(); return res.status(400).json({ error: 'Invalid status change' }); } updates.push('status = ?'); params.push(st); }
    if (!updates.length) { db.close(); return res.status(400).json({ error: 'No fields to update' }); }
    db.run(`UPDATE accounting_payments SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...params, id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to update payment' });
      if (this.changes === 0) return res.status(404).json({ error: 'Payment not found' });
      res.json({ id, updated: true });
    });
  } catch (e) {
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/payments/:id/post', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    // Validate allocations do not exceed payment amount
    const pay = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_payments WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!pay) { db.close(); return res.status(404).json({ error: 'Payment not found' }); }
    const totalAlloc = await new Promise((resolve, reject) => {
      db.get(`SELECT COALESCE(SUM(amount), 0) AS total FROM accounting_payment_allocations WHERE payment_id = ?`, [id], (err, row) => (err ? reject(err) : resolve(Number(row?.total || 0))));
    });
    if (totalAlloc > Number(pay.amount || 0) + 0.0005) { db.close(); return res.status(400).json({ error: 'Allocations exceed payment amount' }); }
    const entryId = await postPaymentJournal(db, id);
    db.run(`UPDATE accounting_payments SET status = 'POSTED', posted_entry_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [entryId, id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to mark payment posted' });
      res.json({ id: entryId });
    });
  } catch (e) {
    res.status(400).json({ error: e.message || 'Failed to post payment' });
  }
});

router.post('/payments/:id/void', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    db.run(`UPDATE accounting_payments SET status = 'VOID', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'DRAFT'`, [id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to void payment' });
      if (this.changes === 0) return res.status(400).json({ error: 'Only DRAFT payments can be voided' });
      res.json({ id, status: 'VOID' });
    });
  } catch (e) {
    res.status(500).json({ error: 'Internal error' });
  }
});

// Payment allocations CRUD (set/get per payment)
router.get('/payments/:id/allocations', auditMiddleware('accounting', 'read'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    db.all(`SELECT * FROM accounting_payment_allocations WHERE payment_id = ? ORDER BY id ASC`, [id], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to load allocations' });
      res.json(rows || []);
    });
  } catch (e) {
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/payments/:id/allocations', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  const allocations = Array.isArray(req.body?.allocations) ? req.body.allocations : [];
  try {
    const db = await getDatabase();
    const pay = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM accounting_payments WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!pay) { db.close(); return res.status(404).json({ error: 'Payment not found' }); }
    if (String(pay.status || '').toUpperCase() !== 'DRAFT') { db.close(); return res.status(400).json({ error: 'Only DRAFT payments can be allocated' }); }
    const ptype = String(pay.type || '').toUpperCase();

    // Remove previous allocations for this payment
    await new Promise((resolve, reject) => {
      db.run(`DELETE FROM accounting_payment_allocations WHERE payment_id = ?`, [id], (err) => (err ? reject(err) : resolve()));
    });

    // Validate and insert new allocations
    let total = 0;
    for (const a of allocations) {
      const invoiceId = Number(a?.invoice_id);
      const amt = Number(a?.amount);
      const notes = a?.notes || null;
      if (!Number.isFinite(invoiceId) || invoiceId <= 0) { db.close(); return res.status(400).json({ error: 'Invalid invoice_id in allocations' }); }
      if (!Number.isFinite(amt) || amt <= 0) { db.close(); return res.status(400).json({ error: 'Allocation amount must be > 0' }); }

      let inv = null;
      if (String(pay.type || '').toUpperCase() === 'SUPPLIER') {
        // Supplier payment allocation to supplier invoice
        inv = await new Promise((resolve, reject) => {
          db.get(`SELECT * FROM accounting_invoices WHERE id = ?`, [invoiceId], (err, row) => (err ? reject(err) : resolve(row)));
        });
        if (!inv) { db.close(); return res.status(404).json({ error: `Invoice ${invoiceId} not found` }); }
        if (String(inv.status || '').toUpperCase() !== 'POSTED') { db.close(); return res.status(400).json({ error: `Invoice ${invoiceId} not posted` }); }
        if (pay.supplier_id && inv.supplier_id && Number(pay.supplier_id) !== Number(inv.supplier_id)) { db.close(); return res.status(400).json({ error: `Invoice ${invoiceId} belongs to a different supplier` }); }
      } else if (String(pay.type || '').toUpperCase() === 'CLIENT') {
        // Client receipt allocation to sales invoice
        inv = await new Promise((resolve, reject) => {
          db.get(`SELECT * FROM accounting_sales_invoices WHERE id = ?`, [invoiceId], (err, row) => (err ? reject(err) : resolve(row)));
        });
        if (!inv) { db.close(); return res.status(404).json({ error: `Sales invoice ${invoiceId} not found` }); }
        if (String(inv.status || '').toUpperCase() !== 'POSTED') { db.close(); return res.status(400).json({ error: `Sales invoice ${invoiceId} not posted` }); }
        // Optional: validate customer_name matches payment.customer_name if both present
        if ((pay.customer_name || '') && (inv.customer_name || '') && String(pay.customer_name).trim() !== String(inv.customer_name).trim()) {
          db.close(); return res.status(400).json({ error: `Sales invoice ${invoiceId} belongs to a different customer` });
        }
      } else {
        db.close(); return res.status(400).json({ error: 'Unsupported payment type for allocations' });
      }

      // Compute outstanding for the invoice (sum of all allocations against this invoice id)
      const allocatedBefore = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COALESCE(SUM(a.amount), 0) AS total
           FROM accounting_payment_allocations a
           JOIN accounting_payments p ON p.id = a.payment_id
           WHERE a.invoice_id = ? AND UPPER(p.type) = ?`,
          [invoiceId, ptype],
          (err, row) => (err ? reject(err) : resolve(Number(row?.total || 0)))
        );
      });
      const outstanding = Math.max(0, Number(inv.total_amount || 0) - allocatedBefore);
      if (amt > outstanding + 0.0005) { db.close(); return res.status(400).json({ error: `Allocation exceeds outstanding for invoice ${invoiceId}` }); }

      await new Promise((resolve, reject) => {
        db.run(
          `INSERT INTO accounting_payment_allocations (payment_id, invoice_id, amount, notes) VALUES (?, ?, ?, ?)`,
          [id, invoiceId, amt, notes],
          (err) => (err ? reject(err) : resolve())
        );
      });
      total += amt;
    }
    // Optional: warn if over total payment amount
    if (total > Number(pay.amount || 0) + 0.0005) { db.close(); return res.status(400).json({ error: 'Total allocations exceed payment amount' }); }

    db.close();
    res.json({ payment_id: id, total_allocated: total, count: allocations.length });
  } catch (e) {
    logger.error('Set allocations error:', e);
    res.status(500).json({ error: 'Failed to set payment allocations' });
  }
});

// Account Ledger with running balance
router.get('/accounts/:code/ledger', auditMiddleware('accounting', 'read'), async (req, res) => {
  const code = String(req.params.code);
  const mode = String(req.query.mode || '').toLowerCase();
  const useFunctional = mode === 'functional';
  const currency = String(req.query.currency || 'EGP');
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  const limit = Math.min(500, Math.max(1, Number(req.query.limit || 200)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  try {
    const db = await getDatabase();
    const acc = await new Promise((resolve, reject) => {
      db.get(`SELECT code, name, type FROM accounting_accounts WHERE code = ?`, [code], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!acc) {
      db.close();
      return res.status(404).json({ error: 'Account not found' });
    }
    const side = normalSide(acc.type);
    const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
    const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
    const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';
    const openingSums = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND ${currencyCol} = ? AND datetime(je.posting_date) < datetime(?)`,
        [code, currency, from],
        (err, row) => (err ? reject(err) : resolve(row || { debit: 0, credit: 0 }))
      );
    });
    let opening_balance = side === 'DEBIT'
      ? (Number(openingSums.debit) - Number(openingSums.credit))
      : (Number(openingSums.credit) - Number(openingSums.debit));

    const lines = await new Promise((resolve, reject) => {
      db.all(
        `SELECT jl.id, jl.entry_id, jl.debit, jl.credit, jl.functional_debit, jl.functional_credit, jl.fx_rate, jl.material_id, jl.qty, jl.unit, jl.remarks, je.posting_date AS posting_date, je.created_at, je.source_type, je.source_id
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND ${currencyCol} = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?)
         ORDER BY datetime(je.posting_date) ASC, jl.id ASC
         LIMIT ? OFFSET ?`,
        [code, currency, from, to, limit, offset],
        (err, rows) => (err ? reject(err) : resolve(rows || []))
      );
    });
    let running = opening_balance;
    const withBalances = lines.map((ln) => {
      const debitVal = useFunctional ? Number(ln.functional_debit || 0) : Number(ln.debit || 0);
      const creditVal = useFunctional ? Number(ln.functional_credit || 0) : Number(ln.credit || 0);
      const delta = side === 'DEBIT'
        ? (debitVal - creditVal)
        : (creditVal - debitVal);
      running += delta;
      return { ...ln, running_balance: running };
    });

    // Totals for the window and closing balance
    const windowSums = withBalances.reduce((acc, ln) => {
      acc.debit += useFunctional ? Number(ln.functional_debit || 0) : Number(ln.debit || 0);
      acc.credit += useFunctional ? Number(ln.functional_credit || 0) : Number(ln.credit || 0);
      return acc;
    }, { debit: 0, credit: 0 });
    const closing_balance = side === 'DEBIT'
      ? (opening_balance + windowSums.debit - windowSums.credit)
      : (opening_balance + windowSums.credit - windowSums.debit);

    db.close();
    res.json({
      account: acc,
      currency,
      mode: useFunctional ? 'functional' : 'transaction',
      from,
      to,
      opening_balance,
      closing_balance,
      totals: windowSums,
      lines: withBalances
    });
  } catch (e) {
    logger.error('Account Ledger error:', e);
    res.status(500).json({ error: 'Failed to load account ledger' });
  }
});

// Ledger summary across accounts
router.get('/ledger', auditMiddleware('accounting', 'read'), async (req, res) => {
  const mode = String(req.query.mode || '').toLowerCase();
  const useFunctional = mode === 'functional';
  const currency = String(req.query.currency || 'EGP');
  const from = safeDateStr(req.query.from, '1970-01-01T00:00:00.000Z');
  const to = safeDateStr(req.query.to, new Date().toISOString());
  const prefix = req.query.account_code_prefix ? String(req.query.account_code_prefix) : null;
  try {
    const db = await getDatabase();
    // Opening balances per account
    const openingRows = await new Promise((resolve, reject) => {
      const likeSql = prefix ? `AND acc.code LIKE ?` : '';
      const params = prefix ? [currency, from, `${prefix}%`] : [currency, from];
      const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
      const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
      const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';
      db.all(
        `SELECT acc.code, acc.name, acc.type,
                COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         JOIN accounting_accounts acc ON acc.code = jl.account_code
         WHERE ${currencyCol} = ? AND datetime(je.posting_date) < datetime(?) ${likeSql}
         GROUP BY acc.code, acc.name, acc.type
         ORDER BY acc.code ASC`,
        params,
        (err, rows) => (err ? reject(err) : resolve(rows || []))
      );
    });
    const openingMap = new Map();
    for (const r of openingRows) {
      const side = normalSide(r.type);
      const opening = side === 'DEBIT'
        ? (Number(r.debit) - Number(r.credit))
        : (Number(r.credit) - Number(r.debit));
      openingMap.set(r.code, { name: r.name, type: r.type, opening });
    }

    // Window totals per account
    const windowRows = await new Promise((resolve, reject) => {
      const likeSql = prefix ? `AND acc.code LIKE ?` : '';
      const params = prefix ? [currency, from, to, `${prefix}%`] : [currency, from, to];
      const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
      const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
      const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';
      db.all(
        `SELECT acc.code, acc.name, acc.type,
                COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         JOIN accounting_accounts acc ON acc.code = jl.account_code
         WHERE ${currencyCol} = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${likeSql}
         GROUP BY acc.code, acc.name, acc.type
         ORDER BY acc.code ASC`,
        params,
        (err, rows) => (err ? reject(err) : resolve(rows || []))
      );
    });

    const rows = [];
    for (const r of windowRows) {
      const side = normalSide(r.type);
      const opening = openingMap.get(r.code)?.opening || 0;
      const closing = side === 'DEBIT'
        ? (opening + Number(r.debit) - Number(r.credit))
        : (opening + Number(r.credit) - Number(r.debit));
      rows.push({ code: r.code, name: r.name, type: r.type, opening_balance: opening, total_debit: Number(r.debit), total_credit: Number(r.credit), closing_balance: closing, normal_side: side });
    }
    db.close();
    res.json({ currency, mode: useFunctional ? 'functional' : 'transaction', from, to, prefix, rows });
  } catch (e) {
    logger.error('Ledger summary error:', e);
    res.status(500).json({ error: 'Failed to compute ledger summary' });
  }
});

// ===== Default Account Codes (accounting_default_accounts) =====

// List all default account mappings
router.get('/default-accounts', auditMiddleware('accounting', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    db.all(`SELECT id, account_key, account_code, description FROM accounting_default_accounts ORDER BY account_key ASC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list default accounts' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('Default accounts list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Update a default account code
router.put('/default-accounts/:key', authenticateToken, checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
  const key = req.params.key;
  const { account_code, description } = req.body || {};
  if (!account_code) return res.status(400).json({ error: 'account_code is required' });
  try {
    const db = await getDatabase();
    db.run(
      `UPDATE accounting_default_accounts SET account_code = ?, description = COALESCE(?, description), updated_at = CURRENT_TIMESTAMP WHERE account_key = ?`,
      [String(account_code), description || null, key],
      function (err) {
        if (err) { db.close(); return res.status(500).json({ error: 'Failed to update' }); }
        if (this.changes === 0) {
          // Insert if not exists
          db.run(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES (?, ?, ?)`,
            [key, String(account_code), description || key],
            function (err2) {
              db.close();
              if (err2) return res.status(500).json({ error: 'Failed to insert' });
              return res.json({ account_key: key, account_code, created: true });
            });
        } else {
          db.close();
          return res.json({ account_key: key, account_code, updated: true });
        }
      }
    );
  } catch (e) {
    logger.error('Default account update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Protect all accounting routes with authentication
router.use(authenticateToken);
