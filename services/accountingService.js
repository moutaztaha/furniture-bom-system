const { getDatabase } = require('../database/init');
const { ValidationError, NotFoundError, DatabaseError } = require('../utils/errors');
const logger = require('../utils/logger');

class AccountingService {
  constructor() {
    this.NORMAL_DEBIT_TYPES = new Set(['ASSET', 'EXPENSE']);
    this.NORMAL_CREDIT_TYPES = new Set(['LIABILITY', 'EQUITY', 'REVENUE']);
    this.VALID_ACCOUNT_TYPES = new Set(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']);
  }

  normalSide(type) {
    if (this.NORMAL_DEBIT_TYPES.has(String(type).toUpperCase())) return 'DEBIT';
    if (this.NORMAL_CREDIT_TYPES.has(String(type).toUpperCase())) return 'CREDIT';
    return 'DEBIT'; // default to debit if unknown
  }

  safeDateStr(v, fallback) {
    if (!v) return fallback;
    const d = new Date(v);
    return isNaN(d.getTime()) ? fallback : d.toISOString();
  }

  async executeQuery(db, query, params = []) {
    return new Promise((resolve, reject) => {
      db.all(query, params, (err, rows) => {
        if (err) {
          logger.error('Database query error:', err);
          reject(new DatabaseError('Database operation failed'));
        } else {
          resolve(rows);
        }
      });
    });
  }

  async executeGet(db, query, params = []) {
    return new Promise((resolve, reject) => {
      db.get(query, params, (err, row) => {
        if (err) {
          logger.error('Database get error:', err);
          reject(new DatabaseError('Database operation failed'));
        } else {
          resolve(row);
        }
      });
    });
  }

  async executeRun(db, query, params = []) {
    return new Promise((resolve, reject) => {
      db.run(query, params, function(err) {
        if (err) {
          logger.error('Database run error:', err);
          reject(new DatabaseError('Database operation failed'));
        } else {
          resolve({ lastID: this.lastID, changes: this.changes });
        }
      });
    });
  }

  // Accounts Management
  async getAccounts() {
    const db = await getDatabase();
    try {
      const accounts = await this.executeQuery(db, 
        'SELECT id, code, name, type, is_active FROM accounting_accounts ORDER BY code ASC'
      );
      return accounts || [];
    } finally {
      db.close();
    }
  }

  async getAccountByCode(code) {
    if (!code) {
      throw new ValidationError('Account code is required');
    }

    const db = await getDatabase();
    try {
      const account = await this.executeGet(db,
        'SELECT id, code, name, type, is_active FROM accounting_accounts WHERE code = ?',
        [String(code)]
      );
      
      if (!account) {
        throw new NotFoundError('Account not found');
      }
      
      return account;
    } finally {
      db.close();
    }
  }

  async createAccount(code, name, type) {
    if (!code || !name || !type) {
      throw new ValidationError('Code, name, and type are required');
    }

    const accountType = String(type).toUpperCase();
    if (!this.VALID_ACCOUNT_TYPES.has(accountType)) {
      throw new ValidationError('Invalid account type');
    }

    const db = await getDatabase();
    try {
      // Check if account code already exists
      const existing = await this.executeGet(db,
        'SELECT 1 FROM accounting_accounts WHERE code = ?',
        [String(code)]
      );
      
      if (existing) {
        throw new ValidationError('Account code already exists');
      }

      const result = await this.executeRun(db,
        'INSERT INTO accounting_accounts (code, name, type, is_active) VALUES (?, ?, ?, 1)',
        [String(code), String(name), accountType]
      );

      return {
        id: result.lastID,
        code: String(code),
        name: String(name),
        type: accountType,
        is_active: 1
      };
    } finally {
      db.close();
    }
  }

  async updateAccount(code, updates) {
    if (!code) {
      throw new ValidationError('Account code is required');
    }

    const updateFields = [];
    const params = [];

    if (typeof updates.name === 'string') {
      updateFields.push('name = ?');
      params.push(updates.name);
    }

    if (typeof updates.type === 'string') {
      const accountType = updates.type.toUpperCase();
      if (!this.VALID_ACCOUNT_TYPES.has(accountType)) {
        throw new ValidationError('Invalid account type');
      }
      updateFields.push('type = ?');
      params.push(accountType);
    }

    if (typeof updates.is_active !== 'undefined') {
      updateFields.push('is_active = ?');
      params.push(updates.is_active ? 1 : 0);
    }

    if (updateFields.length === 0) {
      throw new ValidationError('No fields to update');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        `UPDATE accounting_accounts SET ${updateFields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE code = ?`,
        [...params, String(code)]
      );

      if (result.changes === 0) {
        throw new NotFoundError('Account not found');
      }

      return { code: String(code), updated: true };
    } finally {
      db.close();
    }
  }

  async deleteAccount(code) {
    if (!code) {
      throw new ValidationError('Account code is required');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        'UPDATE accounting_accounts SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE code = ?',
        [String(code)]
      );

      if (result.changes === 0) {
        throw new NotFoundError('Account not found');
      }

      return { code: String(code), is_active: 0 };
    } finally {
      db.close();
    }
  }

  // Settings Management
  async getSettings() {
    const db = await getDatabase();
    try {
      const settings = await this.executeQuery(db,
        'SELECT key, value FROM accounting_settings ORDER BY key ASC'
      );
      
      const map = {};
      for (const setting of settings || []) {
        map[setting.key] = setting.value;
      }
      
      return map;
    } finally {
      db.close();
    }
  }

  async updateSetting(key, value) {
    if (typeof key === 'undefined' || typeof value === 'undefined') {
      throw new ValidationError('Key and value are required');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        'UPDATE accounting_settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?',
        [String(value), key]
      );

      if (result.changes === 0) {
        // Insert if not exists
        const insertResult = await this.executeRun(db,
          'INSERT INTO accounting_settings (key, value) VALUES (?, ?)',
          [key, String(value)]
        );
        
        if (insertResult.changes === 0) {
          throw new DatabaseError('Failed to upsert setting');
        }
      }

      return { key, value: String(value) };
    } finally {
      db.close();
    }
  }

  // Exchange Rates Management
  async getExchangeRates(filters = {}) {
    const db = await getDatabase();
    try {
      const queryFilters = [];
      const params = [];

      if (filters.from_currency) {
        queryFilters.push('UPPER(from_currency) = UPPER(?)');
        params.push(filters.from_currency);
      }

      if (filters.to_currency) {
        queryFilters.push('UPPER(to_currency) = UPPER(?)');
        params.push(filters.to_currency);
      }

      if (filters.date_from) {
        const dateFrom = this.safeDateStr(filters.date_from);
        if (dateFrom) {
          queryFilters.push('datetime(rate_date) >= datetime(?)');
          params.push(dateFrom);
        }
      }

      if (filters.date_to) {
        const dateTo = this.safeDateStr(filters.date_to);
        if (dateTo) {
          queryFilters.push('datetime(rate_date) <= datetime(?)');
          params.push(dateTo);
        }
      }

      const whereClause = queryFilters.length ? `WHERE ${queryFilters.join(' AND ')}` : '';
      const limit = Math.min(500, Math.max(1, Number(filters.limit || 100)));
      const offset = Math.max(0, Number(filters.offset || 0));

      const rates = await this.executeQuery(db,
        `SELECT id, from_currency, to_currency, rate, rate_date, source, created_at, updated_at
         FROM exchange_rates ${whereClause}
         ORDER BY datetime(rate_date) DESC, id DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );

      return rates || [];
    } finally {
      db.close();
    }
  }

  async getLatestExchangeRate(fromCurrency, toCurrency) {
    if (!fromCurrency || !toCurrency) {
      throw new ValidationError('From and to currencies are required');
    }

    const db = await getDatabase();
    try {
      const rate = await this.executeGet(db,
        `SELECT id, from_currency, to_currency, rate, rate_date, source, created_at, updated_at
         FROM exchange_rates
         WHERE UPPER(from_currency) = UPPER(?) AND UPPER(to_currency) = UPPER(?)
         ORDER BY datetime(rate_date) DESC, id DESC
         LIMIT 1`,
        [fromCurrency, toCurrency]
      );

      if (!rate) {
        throw new NotFoundError('Exchange rate not found');
      }

      return rate;
    } finally {
      db.close();
    }
  }

  async createExchangeRate(fromCurrency, toCurrency, rate, rateDate, source) {
    if (!fromCurrency || !toCurrency || typeof rate === 'undefined') {
      throw new ValidationError('From currency, to currency, and rate are required');
    }

    if (isNaN(rate) || rate <= 0) {
      throw new ValidationError('Rate must be a positive number');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        `INSERT INTO exchange_rates (from_currency, to_currency, rate, rate_date, source)
         VALUES (?, ?, ?, ?, ?)`,
        [String(fromCurrency).toUpperCase(), String(toCurrency).toUpperCase(), 
         Number(rate), rateDate || new Date().toISOString(), source || 'manual']
      );

      return {
        id: result.lastID,
        from_currency: String(fromCurrency).toUpperCase(),
        to_currency: String(toCurrency).toUpperCase(),
        rate: Number(rate),
        rate_date: rateDate || new Date().toISOString(),
        source: source || 'manual'
      };
    } finally {
      db.close();
    }
  }

  async updateExchangeRate(fromCurrency, toCurrency, rate, rateDate, source) {
    if (!fromCurrency || !toCurrency || typeof rate === 'undefined') {
      throw new ValidationError('From currency, to currency, and rate are required');
    }

    if (isNaN(rate) || rate <= 0) {
      throw new ValidationError('Rate must be a positive number');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        `UPDATE exchange_rates 
         SET rate = ?, rate_date = ?, source = ?, updated_at = CURRENT_TIMESTAMP
         WHERE UPPER(from_currency) = UPPER(?) AND UPPER(to_currency) = UPPER(?)`,
        [Number(rate), rateDate || new Date().toISOString(), source || 'manual',
         String(fromCurrency).toUpperCase(), String(toCurrency).toUpperCase()]
      );

      if (result.changes === 0) {
        throw new NotFoundError('Exchange rate not found');
      }

      return {
        from_currency: String(fromCurrency).toUpperCase(),
        to_currency: String(toCurrency).toUpperCase(),
        rate: Number(rate),
        rate_date: rateDate || new Date().toISOString(),
        source: source || 'manual',
        updated: true
      };
    } finally {
      db.close();
    }
  }

  async deleteExchangeRate(fromCurrency, toCurrency) {
    if (!fromCurrency || !toCurrency) {
      throw new ValidationError('From and to currencies are required');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        `DELETE FROM exchange_rates 
         WHERE UPPER(from_currency) = UPPER(?) AND UPPER(to_currency) = UPPER(?)`,
        [String(fromCurrency).toUpperCase(), String(toCurrency).toUpperCase()]
      );

      if (result.changes === 0) {
        throw new NotFoundError('Exchange rate not found');
      }

      return { 
        from_currency: String(fromCurrency).toUpperCase(),
        to_currency: String(toCurrency).toUpperCase(),
        deleted: true 
      };
    } finally {
      db.close();
    }
  }

  // Accounting Periods Management
  async getAccountingPeriods() {
    const db = await getDatabase();
    try {
      const periods = await this.executeQuery(db,
        `SELECT id, name, start_date, end_date, status, created_at, updated_at
         FROM accounting_periods
         ORDER BY datetime(start_date) DESC`
      );
      return periods || [];
    } finally {
      db.close();
    }
  }

  async createAccountingPeriod(name, startDate, endDate) {
    if (!name || !startDate || !endDate) {
      throw new ValidationError('Name, start date, and end date are required');
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new ValidationError('Invalid date format');
    }

    if (start >= end) {
      throw new ValidationError('Start date must be before end date');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        `INSERT INTO accounting_periods (name, start_date, end_date, status)
         VALUES (?, ?, ?, 'open')`,
        [String(name), start.toISOString(), end.toISOString()]
      );

      return {
        id: result.lastID,
        name: String(name),
        start_date: start.toISOString(),
        end_date: end.toISOString(),
        status: 'open'
      };
    } finally {
      db.close();
    }
  }

  async openAccountingPeriod(periodId) {
    if (!periodId) {
      throw new ValidationError('Period ID is required');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        `UPDATE accounting_periods 
         SET status = 'open', updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'closed'`,
        [periodId]
      );

      if (result.changes === 0) {
        throw new NotFoundError('Closed period not found');
      }

      return { id: periodId, status: 'open' };
    } finally {
      db.close();
    }
  }

  async closeAccountingPeriod(periodId) {
    if (!periodId) {
      throw new ValidationError('Period ID is required');
    }

    const db = await getDatabase();
    try {
      const result = await this.executeRun(db,
        `UPDATE accounting_periods 
         SET status = 'closed', updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'open'`,
        [periodId]
      );

      if (result.changes === 0) {
        throw new NotFoundError('Open period not found');
      }

      return { id: periodId, status: 'closed' };
    } finally {
      db.close();
    }
  }

  // Journal Entries Management
  async getJournalEntries(filters = {}) {
    const db = await getDatabase();
    try {
      const queryFilters = [];
      const params = [];

      if (filters.period_id) {
        queryFilters.push('je.period_id = ?');
        params.push(filters.period_id);
      }

      if (filters.account_code) {
        queryFilters.push('jel.account_code = ?');
        params.push(filters.account_code);
      }

      if (filters.date_from) {
        const dateFrom = this.safeDateStr(filters.date_from);
        if (dateFrom) {
          queryFilters.push('datetime(je.entry_date) >= datetime(?)');
          params.push(dateFrom);
        }
      }

      if (filters.date_to) {
        const dateTo = this.safeDateStr(filters.date_to);
        if (dateTo) {
          queryFilters.push('datetime(je.entry_date) <= datetime(?)');
          params.push(dateTo);
        }
      }

      const whereClause = queryFilters.length ? `WHERE ${queryFilters.join(' AND ')}` : '';
      const limit = Math.min(1000, Math.max(1, Number(filters.limit || 100)));
      const offset = Math.max(0, Number(filters.offset || 0));

      const entries = await this.executeQuery(db,
        `SELECT je.id, je.entry_number, je.entry_date, je.description, je.reference, je.total_debit, je.total_credit, je.posted, je.created_at, je.updated_at,
                GROUP_CONCAT(jel.account_code || ':' || jel.account_name || ':' || jel.debit || ':' || jel.credit, '|') AS lines
         FROM journal_entries je
         LEFT JOIN journal_entry_lines jel ON je.id = jel.journal_entry_id
         ${whereClause}
         GROUP BY je.id
         ORDER BY datetime(je.entry_date) DESC, je.id DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );

      return entries.map(entry => ({
        ...entry,
        lines: entry.lines ? entry.lines.split('|').map(line => {
          const [account_code, account_name, debit, credit] = line.split(':');
          return {
            account_code,
            account_name,
            debit: parseFloat(debit) || 0,
            credit: parseFloat(credit) || 0
          };
        }) : []
      })) || [];
    } finally {
      db.close();
    }
  }

  async getJournalEntryById(entryId) {
    if (!entryId) {
      throw new ValidationError('Entry ID is required');
    }

    const db = await getDatabase();
    try {
      const entry = await this.executeGet(db,
        `SELECT je.id, je.entry_number, je.entry_date, je.description, je.reference, je.total_debit, je.total_credit, je.posted, je.created_at, je.updated_at,
                GROUP_CONCAT(jel.account_code || ':' || jel.account_name || ':' || jel.debit || ':' || jel.credit, '|') AS lines
         FROM journal_entries je
         LEFT JOIN journal_entry_lines jel ON je.id = jel.journal_entry_id
         WHERE je.id = ?
         GROUP BY je.id`,
        [entryId]
      );

      if (!entry) {
        throw new NotFoundError('Journal entry not found');
      }

      return {
        ...entry,
        lines: entry.lines ? entry.lines.split('|').map(line => {
          const [account_code, account_name, debit, credit] = line.split(':');
          return {
            account_code,
            account_name,
            debit: parseFloat(debit) || 0,
            credit: parseFloat(credit) || 0
          };
        }) : []
      };
    } finally {
      db.close();
    }
  }

  async createJournalEntry(entryData) {
    const { entry_date, description, reference, lines } = entryData;

    if (!entry_date || !description || !lines || !Array.isArray(lines) || lines.length === 0) {
      throw new ValidationError('Entry date, description, and lines are required');
    }

    // Validate that total debits equal total credits
    const totalDebit = lines.reduce((sum, line) => sum + (parseFloat(line.debit) || 0), 0);
    const totalCredit = lines.reduce((sum, line) => sum + (parseFloat(line.credit) || 0), 0);

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new ValidationError('Total debits must equal total credits');
    }

    const db = await getDatabase();
    try {
      // Create journal entry
      const entryResult = await this.executeRun(db,
        `INSERT INTO journal_entries (entry_date, description, reference, total_debit, total_credit, posted)
         VALUES (?, ?, ?, ?, ?, 0)`,
        [entry_date, String(description), reference || null, totalDebit, totalCredit]
      );

      const entryId = entryResult.lastID;

      // Create journal entry lines
      for (const line of lines) {
        if (!line.account_code || !line.account_name) {
          throw new ValidationError('Account code and name are required for each line');
        }

        await this.executeRun(db,
          `INSERT INTO journal_entry_lines (journal_entry_id, account_code, account_name, debit, credit)
           VALUES (?, ?, ?, ?, ?)`,
          [entryId, String(line.account_code), String(line.account_name), 
           parseFloat(line.debit) || 0, parseFloat(line.credit) || 0]
        );
      }

      return await this.getJournalEntryById(entryId);
    } catch (error) {
      // If any error occurs, the entry and lines will be rolled back
      throw error;
    } finally {
      db.close();
    }
  }

  async reverseJournalEntry(entryId, reversalDate, reversalDescription) {
    if (!entryId) {
      throw new ValidationError('Entry ID is required');
    }

    const originalEntry = await this.getJournalEntryById(entryId);
    
    if (originalEntry.posted) {
      throw new ValidationError('Cannot reverse a posted entry');
    }

    // Create reversal entry
    const reversalLines = originalEntry.lines.map(line => ({
      account_code: line.account_code,
      account_name: line.account_name,
      debit: line.credit, // Swap debit and credit
      credit: line.debit
    }));

    const reversalEntry = await this.createJournalEntry({
      entry_date: reversalDate || new Date().toISOString(),
      description: reversalDescription || `Reversal of ${originalEntry.entry_number}`,
      reference: `Reversal: ${originalEntry.reference || originalEntry.entry_number}`,
      lines: reversalLines
    });

    return reversalEntry;
  }

  // Financial Reporting
  async getTrialBalance(filters = {}) {
    const db = await getDatabase();
    try {
      const queryFilters = [];
      const params = [];

      if (filters.period_id) {
        queryFilters.push('je.period_id = ?');
        params.push(filters.period_id);
      }

      if (filters.date_from) {
        const dateFrom = this.safeDateStr(filters.date_from);
        if (dateFrom) {
          queryFilters.push('datetime(je.entry_date) >= datetime(?)');
          params.push(dateFrom);
        }
      }

      if (filters.date_to) {
        const dateTo = this.safeDateStr(filters.date_to);
        if (dateTo) {
          queryFilters.push('datetime(je.entry_date) <= datetime(?)');
          params.push(dateTo);
        }
      }

      const whereClause = queryFilters.length ? `WHERE ${queryFilters.join(' AND ')}` : '';

      const trialBalance = await this.executeQuery(db,
        `SELECT aa.code, aa.name, aa.type,
                SUM(CASE WHEN jel.debit > 0 THEN jel.debit ELSE 0 END) as total_debit,
                SUM(CASE WHEN jel.credit > 0 THEN jel.credit ELSE 0 END) as total_credit
         FROM accounting_accounts aa
         LEFT JOIN journal_entry_lines jel ON aa.code = jel.account_code
         LEFT JOIN journal_entries je ON jel.journal_entry_id = je.id AND je.posted = 1
         ${whereClause}
         GROUP BY aa.code, aa.name, aa.type
         ORDER BY aa.code`
      );

      return trialBalance || [];
    } finally {
      db.close();
    }
  }

  async getBalanceSheet(date = new Date().toISOString()) {
    const db = await getDatabase();
    try {
      const balanceSheet = await this.executeQuery(db,
        `SELECT aa.code, aa.name, aa.type,
                SUM(CASE WHEN jel.debit > 0 THEN jel.debit ELSE 0 END) - 
                SUM(CASE WHEN jel.credit > 0 THEN jel.credit ELSE 0 END) as balance
         FROM accounting_accounts aa
         LEFT JOIN journal_entry_lines jel ON aa.code = jel.account_code
         LEFT JOIN journal_entries je ON jel.journal_entry_id = je.id AND je.posted = 1
         WHERE datetime(je.entry_date) <= datetime(?)
         GROUP BY aa.code, aa.name, aa.type
         HAVING balance != 0
         ORDER BY aa.code`,
        [date]
      );

      const assets = balanceSheet.filter(item => item.type === 'ASSET');
      const liabilities = balanceSheet.filter(item => item.type === 'LIABILITY');
      const equity = balanceSheet.filter(item => item.type === 'EQUITY');

      return {
        date,
        assets: assets || [],
        liabilities: liabilities || [],
        equity: equity || [],
        total_assets: assets.reduce((sum, item) => sum + Math.abs(item.balance), 0),
        total_liabilities: liabilities.reduce((sum, item) => sum + Math.abs(item.balance), 0),
        total_equity: equity.reduce((sum, item) => sum + Math.abs(item.balance), 0)
      };
    } finally {
      db.close();
    }
  }

  async getProfitAndLoss(dateFrom, dateTo) {
    if (!dateFrom || !dateTo) {
      throw new ValidationError('Date from and date to are required');
    }

    const db = await getDatabase();
    try {
      const pnl = await this.executeQuery(db,
        `SELECT aa.code, aa.name, aa.type,
                SUM(CASE WHEN jel.debit > 0 THEN jel.debit ELSE 0 END) as total_debit,
                SUM(CASE WHEN jel.credit > 0 THEN jel.credit ELSE 0 END) as total_credit
         FROM accounting_accounts aa
         LEFT JOIN journal_entry_lines jel ON aa.code = jel.account_code
         LEFT JOIN journal_entries je ON jel.journal_entry_id = je.id AND je.posted = 1
         WHERE datetime(je.entry_date) >= datetime(?) AND datetime(je.entry_date) <= datetime(?)
         AND aa.type IN ('REVENUE', 'EXPENSE')
         GROUP BY aa.code, aa.name, aa.type
         ORDER BY aa.code`,
        [dateFrom, dateTo]
      );

      const revenue = pnl.filter(item => item.type === 'REVENUE');
      const expenses = pnl.filter(item => item.type === 'EXPENSE');

      const totalRevenue = revenue.reduce((sum, item) => sum + item.total_credit - item.total_debit, 0);
      const totalExpenses = expenses.reduce((sum, item) => sum + item.total_debit - item.total_credit, 0);

      return {
        date_from: dateFrom,
        date_to: dateTo,
        revenue: revenue || [],
        expenses: expenses || [],
        total_revenue: totalRevenue,
        total_expenses: totalExpenses,
        net_profit: totalRevenue - totalExpenses
      };
    } finally {
      db.close();
    }
  }
}

module.exports = new AccountingService();