const accountingService = require('../../services/accountingService');
const { getDatabase } = require('../../database/init');
const { ValidationError, NotFoundError, DatabaseError } = require('../../utils/errors');

// Mock the database module
jest.mock('../../database/init');
jest.mock('../../utils/logger', () => ({
  error: jest.fn(),
  info: jest.fn(),
  debug: jest.fn()
}));

describe('AccountingService', () => {
  let mockDb;
  let mockClose;

  beforeEach(() => {
    jest.clearAllMocks();
    
    mockClose = jest.fn();
    mockDb = {
      all: jest.fn(),
      get: jest.fn(),
      run: jest.fn(),
      close: mockClose
    };
    
    getDatabase.mockResolvedValue(mockDb);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getAccounts', () => {
    it('should return all accounts', async () => {
      const mockAccounts = [
        { id: 1, code: '1000', name: 'Cash', type: 'ASSET', is_active: 1 },
        { id: 2, code: '2000', name: 'Accounts Payable', type: 'LIABILITY', is_active: 1 }
      ];
      
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, mockAccounts);
      });

      const result = await accountingService.getAccounts();

      expect(result).toEqual(mockAccounts);
      expect(mockDb.all).toHaveBeenCalledWith(
        'SELECT id, code, name, type, is_active FROM accounting_accounts ORDER BY code ASC',
        [],
        expect.any(Function)
      );
      expect(mockClose).toHaveBeenCalled();
    });

    it('should return empty array when no accounts found', async () => {
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, []);
      });

      const result = await accountingService.getAccounts();

      expect(result).toEqual([]);
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw DatabaseError on database error', async () => {
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(new Error('Database error'), null);
      });

      await expect(accountingService.getAccounts()).rejects.toThrow(DatabaseError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('getAccountByCode', () => {
    it('should return account by code', async () => {
      const mockAccount = { id: 1, code: '1000', name: 'Cash', type: 'ASSET', is_active: 1 };
      
      mockDb.get.mockImplementation((query, params, callback) => {
        callback(null, mockAccount);
      });

      const result = await accountingService.getAccountByCode('1000');

      expect(result).toEqual(mockAccount);
      expect(mockDb.get).toHaveBeenCalledWith(
        'SELECT id, code, name, type, is_active FROM accounting_accounts WHERE code = ?',
        ['1000'],
        expect.any(Function)
      );
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when code is missing', async () => {
      await expect(accountingService.getAccountByCode('')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError when account not found', async () => {
      mockDb.get.mockImplementation((query, params, callback) => {
        callback(null, null);
      });

      await expect(accountingService.getAccountByCode('9999')).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('createAccount', () => {
    it('should create new account', async () => {
      const newAccount = { code: '3000', name: 'Revenue', type: 'REVENUE' };
      
      mockDb.get.mockImplementation((query, params, callback) => {
        callback(null, null); // No existing account
      });
      
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ lastID: 3 }, null);
      });

      const result = await accountingService.createAccount(newAccount.code, newAccount.name, newAccount.type);

      expect(result).toEqual({
        id: 3,
        code: '3000',
        name: 'Revenue',
        type: 'REVENUE',
        is_active: 1
      });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when required fields are missing', async () => {
      await expect(accountingService.createAccount('', 'Name', 'ASSET')).rejects.toThrow(ValidationError);
      await expect(accountingService.createAccount('1000', '', 'ASSET')).rejects.toThrow(ValidationError);
      await expect(accountingService.createAccount('1000', 'Name', '')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw ValidationError for invalid account type', async () => {
      await expect(accountingService.createAccount('1000', 'Name', 'INVALID')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when account code already exists', async () => {
      mockDb.get.mockImplementation((query, params, callback) => {
        callback(null, { 1: 1 }); // Existing account found
      });

      await expect(accountingService.createAccount('1000', 'Name', 'ASSET')).rejects.toThrow(ValidationError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('updateAccount', () => {
    it('should update account name', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 1 }, null);
      });

      const result = await accountingService.updateAccount('1000', { name: 'Updated Cash' });

      expect(result).toEqual({ code: '1000', updated: true });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when code is missing', async () => {
      await expect(accountingService.updateAccount('', { name: 'Updated' })).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when no fields to update', async () => {
      await expect(accountingService.updateAccount('1000', {})).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw ValidationError for invalid account type', async () => {
      await expect(accountingService.updateAccount('1000', { type: 'INVALID' })).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError when account not found', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 0 }, null);
      });

      await expect(accountingService.updateAccount('9999', { name: 'Updated' })).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('deleteAccount', () => {
    it('should deactivate account', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 1 }, null);
      });

      const result = await accountingService.deleteAccount('1000');

      expect(result).toEqual({ code: '1000', is_active: 0 });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when code is missing', async () => {
      await expect(accountingService.deleteAccount('')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError when account not found', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 0 }, null);
      });

      await expect(accountingService.deleteAccount('9999')).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('getSettings', () => {
    it('should return all settings', async () => {
      const mockSettings = [
        { key: 'functional_currency', value: 'USD' },
        { key: 'tax_rate', value: '0.20' }
      ];
      
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, mockSettings);
      });

      const result = await accountingService.getSettings();

      expect(result).toEqual({
        functional_currency: 'USD',
        tax_rate: '0.20'
      });
      expect(mockDb.all).toHaveBeenCalledWith(
        'SELECT key, value FROM accounting_settings ORDER BY key ASC',
        [],
        expect.any(Function)
      );
      expect(mockClose).toHaveBeenCalled();
    });

    it('should return empty object when no settings found', async () => {
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, []);
      });

      const result = await accountingService.getSettings();

      expect(result).toEqual({});
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('updateSetting', () => {
    it('should update existing setting', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 1 }, null);
      });

      const result = await accountingService.updateSetting('functional_currency', 'EUR');

      expect(result).toEqual({ key: 'functional_currency', value: 'EUR' });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should insert new setting when not exists', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        if (query.includes('UPDATE')) {
          callback.call({ changes: 0 }, null);
        } else {
          callback.call({ changes: 1 }, null);
        }
      });

      const result = await accountingService.updateSetting('new_setting', 'value');

      expect(result).toEqual({ key: 'new_setting', value: 'value' });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when key or value is missing', async () => {
      await expect(accountingService.updateSetting(undefined, 'value')).rejects.toThrow(ValidationError);
      await expect(accountingService.updateSetting('key', undefined)).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });
  });

  describe('getExchangeRates', () => {
    it('should return exchange rates with filters', async () => {
      const mockRates = [
        { id: 1, from_currency: 'USD', to_currency: 'EUR', rate: 0.85, rate_date: '2023-01-01' }
      ];
      
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, mockRates);
      });

      const result = await accountingService.getExchangeRates({
        from_currency: 'USD',
        to_currency: 'EUR'
      });

      expect(result).toEqual(mockRates);
      expect(mockDb.all).toHaveBeenCalledWith(
        expect.stringContaining('SELECT id, from_currency, to_currency, rate, rate_date, source, created_at, updated_at'),
        expect.arrayContaining(['USD', 'EUR', 100, 0]),
        expect.any(Function)
      );
      expect(mockClose).toHaveBeenCalled();
    });

    it('should return empty array when no rates found', async () => {
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, []);
      });

      const result = await accountingService.getExchangeRates({});

      expect(result).toEqual([]);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('getLatestExchangeRate', () => {
    it('should return latest exchange rate', async () => {
      const mockRate = { id: 1, from_currency: 'USD', to_currency: 'EUR', rate: 0.85 };
      
      mockDb.get.mockImplementation((query, params, callback) => {
        callback(null, mockRate);
      });

      const result = await accountingService.getLatestExchangeRate('USD', 'EUR');

      expect(result).toEqual(mockRate);
      expect(mockDb.get).toHaveBeenCalledWith(
        expect.stringContaining('SELECT id, from_currency, to_currency, rate, rate_date, source, created_at, updated_at'),
        ['USD', 'EUR'],
        expect.any(Function)
      );
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when currencies are missing', async () => {
      await expect(accountingService.getLatestExchangeRate('', 'EUR')).rejects.toThrow(ValidationError);
      await expect(accountingService.getLatestExchangeRate('USD', '')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError when rate not found', async () => {
      mockDb.get.mockImplementation((query, params, callback) => {
        callback(null, null);
      });

      await expect(accountingService.getLatestExchangeRate('USD', 'EUR')).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('createExchangeRate', () => {
    it('should create new exchange rate', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ lastID: 1 }, null);
      });

      const result = await accountingService.createExchangeRate('USD', 'EUR', 0.85, '2023-01-01', 'manual');

      expect(result).toEqual({
        id: 1,
        from_currency: 'USD',
        to_currency: 'EUR',
        rate: 0.85,
        rate_date: '2023-01-01',
        source: 'manual'
      });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when required fields are missing', async () => {
      await expect(accountingService.createExchangeRate('', 'EUR', 0.85)).rejects.toThrow(ValidationError);
      await expect(accountingService.createExchangeRate('USD', '', 0.85)).rejects.toThrow(ValidationError);
      await expect(accountingService.createExchangeRate('USD', 'EUR', undefined)).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw ValidationError for invalid rate', async () => {
      await expect(accountingService.createExchangeRate('USD', 'EUR', 0)).rejects.toThrow(ValidationError);
      await expect(accountingService.createExchangeRate('USD', 'EUR', -1)).rejects.toThrow(ValidationError);
      await expect(accountingService.createExchangeRate('USD', 'EUR', NaN)).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });
  });

  describe('updateExchangeRate', () => {
    it('should update exchange rate', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 1 }, null);
      });

      const result = await accountingService.updateExchangeRate('USD', 'EUR', 0.90, '2023-01-02', 'updated');

      expect(result).toEqual({
        from_currency: 'USD',
        to_currency: 'EUR',
        rate: 0.90,
        rate_date: '2023-01-02',
        source: 'updated',
        updated: true
      });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw NotFoundError when rate not found', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 0 }, null);
      });

      await expect(accountingService.updateExchangeRate('USD', 'EUR', 0.90)).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('deleteExchangeRate', () => {
    it('should delete exchange rate', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 1 }, null);
      });

      const result = await accountingService.deleteExchangeRate('USD', 'EUR');

      expect(result).toEqual({
        from_currency: 'USD',
        to_currency: 'EUR',
        deleted: true
      });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw NotFoundError when rate not found', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 0 }, null);
      });

      await expect(accountingService.deleteExchangeRate('USD', 'EUR')).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('getAccountingPeriods', () => {
    it('should return all accounting periods', async () => {
      const mockPeriods = [
        { id: 1, name: '2023-Q1', start_date: '2023-01-01', end_date: '2023-03-31', status: 'closed' }
      ];
      
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, mockPeriods);
      });

      const result = await accountingService.getAccountingPeriods();

      expect(result).toEqual(mockPeriods);
      expect(mockDb.all).toHaveBeenCalledWith(
        expect.stringContaining('SELECT id, name, start_date, end_date, status, created_at, updated_at'),
        [],
        expect.any(Function)
      );
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('createAccountingPeriod', () => {
    it('should create new accounting period', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ lastID: 1 }, null);
      });

      const result = await accountingService.createAccountingPeriod('2023-Q1', '2023-01-01', '2023-03-31');

      expect(result).toEqual({
        id: 1,
        name: '2023-Q1',
        start_date: '2023-01-01T00:00:00.000Z',
        end_date: '2023-03-31T00:00:00.000Z',
        status: 'open'
      });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when required fields are missing', async () => {
      await expect(accountingService.createAccountingPeriod('', '2023-01-01', '2023-03-31')).rejects.toThrow(ValidationError);
      await expect(accountingService.createAccountingPeriod('2023-Q1', '', '2023-03-31')).rejects.toThrow(ValidationError);
      await expect(accountingService.createAccountingPeriod('2023-Q1', '2023-01-01', '')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw ValidationError for invalid dates', async () => {
      await expect(accountingService.createAccountingPeriod('2023-Q1', 'invalid', '2023-03-31')).rejects.toThrow(ValidationError);
      await expect(accountingService.createAccountingPeriod('2023-Q1', '2023-01-01', 'invalid')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when start date is after end date', async () => {
      await expect(accountingService.createAccountingPeriod('2023-Q1', '2023-03-31', '2023-01-01')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });
  });

  describe('openAccountingPeriod', () => {
    it('should open closed accounting period', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 1 }, null);
      });

      const result = await accountingService.openAccountingPeriod(1);

      expect(result).toEqual({ id: 1, status: 'open' });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw NotFoundError when period not found', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 0 }, null);
      });

      await expect(accountingService.openAccountingPeriod(999)).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('closeAccountingPeriod', () => {
    it('should close open accounting period', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 1 }, null);
      });

      const result = await accountingService.closeAccountingPeriod(1);

      expect(result).toEqual({ id: 1, status: 'closed' });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw NotFoundError when period not found', async () => {
      mockDb.run.mockImplementation((query, params, callback) => {
        callback.call({ changes: 0 }, null);
      });

      await expect(accountingService.closeAccountingPeriod(999)).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('getJournalEntries', () => {
    it('should return journal entries with filters', async () => {
      const mockEntries = [
        { 
          id: 1, 
          entry_number: 'JE-001', 
          entry_date: '2023-01-01', 
          description: 'Test Entry',
          reference: 'REF-001',
          total_debit: 100,
          total_credit: 100,
          posted: 0,
          created_at: '2023-01-01',
          updated_at: '2023-01-01',
          lines: '1000:Cash:100:0|2000:Accounts Payable:0:100'
        }
      ];
      
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, mockEntries);
      });

      const result = await accountingService.getJournalEntries({ account_code: '1000' });

      expect(result).toHaveLength(1);
      expect(result[0].lines).toHaveLength(2);
      expect(result[0].lines[0]).toEqual({
        account_code: '1000',
        account_name: 'Cash',
        debit: 100,
        credit: 0
      });
      expect(mockClose).toHaveBeenCalled();
    });

    it('should return empty array when no entries found', async () => {
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, []);
      });

      const result = await accountingService.getJournalEntries({});

      expect(result).toEqual([]);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('getJournalEntryById', () => {
    it('should return journal entry by ID', async () => {
      const mockEntry = {
        id: 1,
        entry_number: 'JE-001',
        entry_date: '2023-01-01',
        description: 'Test Entry',
        reference: 'REF-001',
        total_debit: 100,
        total_credit: 100,
        posted: 0,
        created_at: '2023-01-01',
        updated_at: '2023-01-01',
        lines: '1000:Cash:100:0|2000:Accounts Payable:0:100'
      };
      
      mockDb.get.mockImplementation((query, params, callback) => {
        callback(null, mockEntry);
      });

      const result = await accountingService.getJournalEntryById(1);

      expect(result.id).toBe(1);
      expect(result.lines).toHaveLength(2);
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when ID is missing', async () => {
      await expect(accountingService.getJournalEntryById('')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError when entry not found', async () => {
      mockDb.get.mockImplementation((query, params, callback) => {
        callback(null, null);
      });

      await expect(accountingService.getJournalEntryById(999)).rejects.toThrow(NotFoundError);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('createJournalEntry', () => {
    it('should create new journal entry', async () => {
      const entryData = {
        entry_date: '2023-01-01',
        description: 'Test Entry',
        reference: 'REF-001',
        lines: [
          { account_code: '1000', account_name: 'Cash', debit: 100, credit: 0 },
          { account_code: '2000', account_name: 'Accounts Payable', debit: 0, credit: 100 }
        ]
      };

      mockDb.run.mockImplementation((query, params, callback) => {
        if (query.includes('INSERT INTO journal_entries')) {
          callback.call({ lastID: 1 }, null);
        } else {
          callback.call({ changes: 1 }, null);
        }
      });

      // Mock getJournalEntryById to return the created entry
      jest.spyOn(accountingService, 'getJournalEntryById').mockResolvedValue({
        id: 1,
        ...entryData,
        lines: entryData.lines
      });

      const result = await accountingService.createJournalEntry(entryData);

      expect(result.id).toBe(1);
      expect(result.lines).toHaveLength(2);
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when required fields are missing', async () => {
      await expect(accountingService.createJournalEntry({})).rejects.toThrow(ValidationError);
      await expect(accountingService.createJournalEntry({ entry_date: '2023-01-01' })).rejects.toThrow(ValidationError);
      await expect(accountingService.createJournalEntry({ 
        entry_date: '2023-01-01', 
        description: 'Test' 
      })).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when debits do not equal credits', async () => {
      const entryData = {
        entry_date: '2023-01-01',
        description: 'Test Entry',
        lines: [
          { account_code: '1000', account_name: 'Cash', debit: 100, credit: 0 },
          { account_code: '2000', account_name: 'Accounts Payable', debit: 0, credit: 90 }
        ]
      };

      await expect(accountingService.createJournalEntry(entryData)).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });
  });

  describe('reverseJournalEntry', () => {
    it('should reverse journal entry', async () => {
      const originalEntry = {
        id: 1,
        entry_number: 'JE-001',
        entry_date: '2023-01-01',
        description: 'Original Entry',
        reference: 'REF-001',
        posted: 0,
        lines: [
          { account_code: '1000', account_name: 'Cash', debit: 100, credit: 0 },
          { account_code: '2000', account_name: 'Accounts Payable', debit: 0, credit: 100 }
        ]
      };

      jest.spyOn(accountingService, 'getJournalEntryById').mockResolvedValue(originalEntry);
      jest.spyOn(accountingService, 'createJournalEntry').mockResolvedValue({
        id: 2,
        entry_date: '2023-01-02',
        description: 'Reversal of JE-001',
        reference: 'Reversal: REF-001',
        lines: [
          { account_code: '1000', account_name: 'Cash', debit: 0, credit: 100 },
          { account_code: '2000', account_name: 'Accounts Payable', debit: 100, credit: 0 }
        ]
      });

      const result = await accountingService.reverseJournalEntry(1, '2023-01-02', 'Reversal of JE-001');

      expect(result.entry_date).toBe('2023-01-02');
      expect(result.description).toBe('Reversal of JE-001');
      expect(result.lines[0].debit).toBe(0);
      expect(result.lines[0].credit).toBe(100);
    });

    it('should throw ValidationError when entry ID is missing', async () => {
      await expect(accountingService.reverseJournalEntry('')).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError when trying to reverse posted entry', async () => {
      jest.spyOn(accountingService, 'getJournalEntryById').mockResolvedValue({
        id: 1,
        posted: 1,
        lines: []
      });

      await expect(accountingService.reverseJournalEntry(1)).rejects.toThrow(ValidationError);
    });
  });

  describe('getTrialBalance', () => {
    it('should return trial balance', async () => {
      const mockTrialBalance = [
        { code: '1000', name: 'Cash', type: 'ASSET', total_debit: 1000, total_credit: 0 },
        { code: '2000', name: 'Accounts Payable', type: 'LIABILITY', total_debit: 0, total_credit: 500 }
      ];
      
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, mockTrialBalance);
      });

      const result = await accountingService.getTrialBalance({});

      expect(result).toEqual(mockTrialBalance);
      expect(mockDb.all).toHaveBeenCalledWith(
        expect.stringContaining('SELECT aa.code, aa.name, aa.type'),
        [],
        expect.any(Function)
      );
      expect(mockClose).toHaveBeenCalled();
    });

    it('should return empty array when no data found', async () => {
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, []);
      });

      const result = await accountingService.getTrialBalance({});

      expect(result).toEqual([]);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('getBalanceSheet', () => {
    it('should return balance sheet', async () => {
      const mockBalanceSheet = [
        { code: '1000', name: 'Cash', type: 'ASSET', balance: 1000 },
        { code: '2000', name: 'Accounts Payable', type: 'LIABILITY', balance: -500 }
      ];
      
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, mockBalanceSheet);
      });

      const result = await accountingService.getBalanceSheet('2023-01-01');

      expect(result.assets).toHaveLength(1);
      expect(result.liabilities).toHaveLength(1);
      expect(result.total_assets).toBe(1000);
      expect(result.total_liabilities).toBe(500);
      expect(mockClose).toHaveBeenCalled();
    });

    it('should return empty balance sheet when no data found', async () => {
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, []);
      });

      const result = await accountingService.getBalanceSheet('2023-01-01');

      expect(result.assets).toEqual([]);
      expect(result.liabilities).toEqual([]);
      expect(result.equity).toEqual([]);
      expect(result.total_assets).toBe(0);
      expect(result.total_liabilities).toBe(0);
      expect(result.total_equity).toBe(0);
      expect(mockClose).toHaveBeenCalled();
    });
  });

  describe('getProfitAndLoss', () => {
    it('should return profit and loss statement', async () => {
      const mockPnL = [
        { code: '4000', name: 'Sales Revenue', type: 'REVENUE', total_debit: 0, total_credit: 10000 },
        { code: '5000', name: 'Cost of Goods Sold', type: 'EXPENSE', total_debit: 6000, total_credit: 0 }
      ];
      
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, mockPnL);
      });

      const result = await accountingService.getProfitAndLoss('2023-01-01', '2023-12-31');

      expect(result.revenue).toHaveLength(1);
      expect(result.expenses).toHaveLength(1);
      expect(result.total_revenue).toBe(10000);
      expect(result.total_expenses).toBe(6000);
      expect(result.net_profit).toBe(4000);
      expect(mockClose).toHaveBeenCalled();
    });

    it('should throw ValidationError when dates are missing', async () => {
      await expect(accountingService.getProfitAndLoss('', '2023-12-31')).rejects.toThrow(ValidationError);
      await expect(accountingService.getProfitAndLoss('2023-01-01', '')).rejects.toThrow(ValidationError);
      expect(mockClose).not.toHaveBeenCalled();
    });

    it('should return empty P&L when no data found', async () => {
      mockDb.all.mockImplementation((query, params, callback) => {
        callback(null, []);
      });

      const result = await accountingService.getProfitAndLoss('2023-01-01', '2023-12-31');

      expect(result.revenue).toEqual([]);
      expect(result.expenses).toEqual([]);
      expect(result.total_revenue).toBe(0);
      expect(result.total_expenses).toBe(0);
      expect(result.net_profit).toBe(0);
      expect(mockClose).toHaveBeenCalled();
    });
  });
});