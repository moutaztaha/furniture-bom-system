const { validate, validateRequest, validatePagination, validateDateRange, validateIdParam, schemas, validators } = require('../../middleware/validationMiddleware');
const { ValidationError } = require('../../utils/errors');

describe('ValidationMiddleware', () => {
  describe('validators', () => {
    describe('required', () => {
      it('should pass for valid values', () => {
        expect(validators.required('value', 'Field')).toBe(true);
        expect(validators.required(0, 'Field')).toBe(true);
        expect(validators.required(false, 'Field')).toBe(true);
      });

      it('should throw ValidationError for invalid values', () => {
        expect(() => validators.required(null, 'Field')).toThrow(ValidationError);
        expect(() => validators.required(undefined, 'Field')).toThrow(ValidationError);
        expect(() => validators.required('', 'Field')).toThrow(ValidationError);
      });
    });

    describe('string', () => {
      it('should pass for valid strings', () => {
        expect(validators.string('valid string', 'Field')).toBe(true);
        expect(validators.string('', 'Field')).toBe(true);
      });

      it('should pass for undefined/null values', () => {
        expect(validators.string(undefined, 'Field')).toBe(true);
        expect(validators.string(null, 'Field')).toBe(true);
      });

      it('should throw ValidationError for non-strings', () => {
        expect(() => validators.string(123, 'Field')).toThrow(ValidationError);
        expect(() => validators.string({}, 'Field')).toThrow(ValidationError);
        expect(() => validators.string([], 'Field')).toThrow(ValidationError);
      });

      it('should validate length constraints', () => {
        expect(validators.string('hello', 'Field', { minLength: 3 })).toBe(true);
        expect(validators.string('hello', 'Field', { maxLength: 10 })).toBe(true);
        
        expect(() => validators.string('hi', 'Field', { minLength: 3 })).toThrow(ValidationError);
        expect(() => validators.string('hello world', 'Field', { maxLength: 5 })).toThrow(ValidationError);
      });

      it('should validate patterns', () => {
        const pattern = /^[A-Z]+$/;
        expect(validators.string('HELLO', 'Field', { pattern })).toBe(true);
        expect(() => validators.string('hello', 'Field', { pattern })).toThrow(ValidationError);
      });
    });

    describe('number', () => {
      it('should pass for valid numbers', () => {
        expect(validators.number(123, 'Field')).toBe(true);
        expect(validators.number('123', 'Field')).toBe(true);
        expect(validators.number(123.45, 'Field')).toBe(true);
      });

      it('should pass for undefined/null values', () => {
        expect(validators.number(undefined, 'Field')).toBe(true);
        expect(validators.number(null, 'Field')).toBe(true);
      });

      it('should throw ValidationError for non-numbers', () => {
        expect(() => validators.number('abc', 'Field')).toThrow(ValidationError);
        expect(() => validators.number({}, 'Field')).toThrow(ValidationError);
        expect(() => validators.number(NaN, 'Field')).toThrow(ValidationError);
      });

      it('should validate range constraints', () => {
        expect(validators.number(5, 'Field', { min: 0, max: 10 })).toBe(true);
        expect(validators.number(5, 'Field', { positive: true })).toBe(true);
        expect(validators.number(5, 'Field', { integer: true })).toBe(true);
        
        expect(() => validators.number(-5, 'Field', { positive: true })).toThrow(ValidationError);
        expect(() => validators.number(5.5, 'Field', { integer: true })).toThrow(ValidationError);
        expect(() => validators.number(15, 'Field', { max: 10 })).toThrow(ValidationError);
      });
    });

    describe('boolean', () => {
      it('should pass for valid booleans', () => {
        expect(validators.boolean(true, 'Field')).toBe(true);
        expect(validators.boolean(false, 'Field')).toBe(true);
      });

      it('should pass for undefined/null values', () => {
        expect(validators.boolean(undefined, 'Field')).toBe(true);
        expect(validators.boolean(null, 'Field')).toBe(true);
      });

      it('should throw ValidationError for non-booleans', () => {
        expect(() => validators.boolean('true', 'Field')).toThrow(ValidationError);
        expect(() => validators.boolean(1, 'Field')).toThrow(ValidationError);
        expect(() => validators.boolean({}, 'Field')).toThrow(ValidationError);
      });
    });

    describe('array', () => {
      it('should pass for valid arrays', () => {
        expect(validators.array([], 'Field')).toBe(true);
        expect(validators.array([1, 2, 3], 'Field')).toBe(true);
        expect(validators.array(['a', 'b'], 'Field')).toBe(true);
      });

      it('should pass for undefined/null values', () => {
        expect(validators.array(undefined, 'Field')).toBe(true);
        expect(validators.array(null, 'Field')).toBe(true);
      });

      it('should throw ValidationError for non-arrays', () => {
        expect(() => validators.array('array', 'Field')).toThrow(ValidationError);
        expect(() => validators.array({}, 'Field')).toThrow(ValidationError);
        expect(() => validators.array(123, 'Field')).toThrow(ValidationError);
      });

      it('should validate length constraints', () => {
        expect(validators.array([1, 2, 3], 'Field', { minLength: 2 })).toBe(true);
        expect(validators.array([1, 2, 3], 'Field', { maxLength: 5 })).toBe(true);
        
        expect(() => validators.array([1], 'Field', { minLength: 2 })).toThrow(ValidationError);
        expect(() => validators.array([1, 2, 3, 4, 5, 6], 'Field', { maxLength: 5 })).toThrow(ValidationError);
      });
    });

    describe('date', () => {
      it('should pass for valid dates', () => {
        expect(validators.date('2023-01-01', 'Field')).toBe(true);
        expect(validators.date('2023-12-31T23:59:59', 'Field')).toBe(true);
        expect(validators.date(new Date(), 'Field')).toBe(true);
      });

      it('should pass for undefined/null values', () => {
        expect(validators.date(undefined, 'Field')).toBe(true);
        expect(validators.date(null, 'Field')).toBe(true);
      });

      it('should throw ValidationError for invalid dates', () => {
        expect(() => validators.date('invalid-date', 'Field')).toThrow(ValidationError);
        expect(() => validators.date('2023-13-01', 'Field')).toThrow(ValidationError);
        expect(() => validators.date('2023-01-32', 'Field')).toThrow(ValidationError);
      });

      it('should validate date range constraints', () => {
        expect(validators.date('2023-06-15', 'Field', { min: '2023-01-01', max: '2023-12-31' })).toBe(true);
        
        expect(() => validators.date('2022-12-31', 'Field', { min: '2023-01-01' })).toThrow(ValidationError);
        expect(() => validators.date('2024-01-01', 'Field', { max: '2023-12-31' })).toThrow(ValidationError);
      });
    });

    describe('email', () => {
      it('should pass for valid emails', () => {
        expect(validators.email('test@example.com', 'Field')).toBe(true);
        expect(validators.email('user.name@company.co.uk', 'Field')).toBe(true);
      });

      it('should pass for undefined/null values', () => {
        expect(validators.email(undefined, 'Field')).toBe(true);
        expect(validators.email(null, 'Field')).toBe(true);
      });

      it('should throw ValidationError for invalid emails', () => {
        expect(() => validators.email('invalid-email', 'Field')).toThrow(ValidationError);
        expect(() => validators.email('@example.com', 'Field')).toThrow(ValidationError);
        expect(() => validators.email('test@', 'Field')).toThrow(ValidationError);
        expect(() => validators.email('test@example', 'Field')).toThrow(ValidationError);
      });
    });

    describe('uuid', () => {
      it('should pass for valid UUIDs', () => {
        expect(validators.uuid('550e8400-e29b-41d4-a716-446655440000', 'Field')).toBe(true);
        expect(validators.uuid('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'Field')).toBe(true);
      });

      it('should pass for undefined/null values', () => {
        expect(validators.uuid(undefined, 'Field')).toBe(true);
        expect(validators.uuid(null, 'Field')).toBe(true);
      });

      it('should throw ValidationError for invalid UUIDs', () => {
        expect(() => validators.uuid('invalid-uuid', 'Field')).toThrow(ValidationError);
        expect(() => validators.uuid('550e8400-e29b-41d4-a716', 'Field')).toThrow(ValidationError);
        expect(() => validators.uuid('550e8400-e29b-41d4-a716-44665544000g', 'Field')).toThrow(ValidationError);
      });
    });
  });

  describe('validate', () => {
    it('should validate data against schema', () => {
      const schema = {
        name: (value) => validators.required(value, 'Name') && validators.string(value, 'Name', { maxLength: 10 }),
        age: (value) => validators.number(value, 'Age', { min: 0, max: 120 })
      };

      const data = { name: 'John', age: 25 };
      const result = validate(data, schema);

      expect(result.isValid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.data.name).toBe('John');
      expect(result.data.age).toBe(25);
    });

    it('should collect validation errors', () => {
      const schema = {
        name: (value) => validators.required(value, 'Name'),
        age: (value) => validators.number(value, 'Age', { min: 18 })
      };

      const data = { name: '', age: 15 };
      const result = validate(data, schema);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Name is required');
      expect(result.errors).toContain('Age must be at least 18');
    });

    it('should trim string values', () => {
      const schema = {
        name: (value) => validators.string(value, 'Name')
      };

      const data = { name: '  John Doe  ' };
      const result = validate(data, schema);

      expect(result.data.name).toBe('John Doe');
    });

    it('should handle optional fields', () => {
      const schema = {
        name: (value) => validators.required(value, 'Name'),
        email: (value) => validators.email(value, 'Email')
      };

      const data = { name: 'John' };
      const result = validate(data, schema);

      expect(result.isValid).toBe(true);
      expect(result.data.name).toBe('John');
      expect(result.data.email).toBeUndefined();
    });

    it('should enforce required fields when specified', () => {
      const schema = {
        name: (value) => validators.string(value, 'Name'),
        email: (value) => validators.email(value, 'Email')
      };

      const data = { name: 'John' };
      const result = validate(data, schema, { required: ['email'] });

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('email is required');
    });

    it('should detect unknown fields in strict mode', () => {
      const schema = {
        name: (value) => validators.string(value, 'Name')
      };

      const data = { name: 'John', unknown: 'value' };
      const result = validate(data, schema, { strict: true });

      expect(result.isValid).toBe(true);
      expect(result.warnings).toContain('Unknown field: unknown');
    });

    it('should apply business rules', () => {
      const schema = {
        start_date: (value) => validators.date(value, 'Start date'),
        end_date: (value) => validators.date(value, 'End date')
      };

      const businessRules = (data, errors) => {
        if (data.start_date && data.end_date) {
          const start = new Date(data.start_date);
          const end = new Date(data.end_date);
          if (start >= end) {
            errors.push('End date must be after start date');
          }
        }
      };

      const data = { start_date: '2023-01-02', end_date: '2023-01-01' };
      const result = validate(data, schema, { businessRules });

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('End date must be after start date');
    });
  });

  describe('schemas', () => {
    describe('material', () => {
      it('should validate valid material data', () => {
        const validMaterial = {
          part_number: 'PART-123',
          description: 'Test part',
          unit: 'EA',
          unit_cost: 10.50,
          quantity_on_hand: 100,
          reorder_point: 20,
          category: 'ELECTRONICS'
        };

        const result = validate(validMaterial, schemas.material);
        expect(result.isValid).toBe(true);
      });

      it('should reject invalid material data', () => {
        const invalidMaterial = {
          part_number: '', // Required
          unit: 'INVALID', // Invalid pattern
          unit_cost: -10, // Negative
          quantity_on_hand: 'not-a-number' // Not a number
        };

        const result = validate(invalidMaterial, schemas.material);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Part number is required');
        expect(result.errors).toContain('Unit cost must be positive');
        expect(result.errors).toContain('Quantity on hand must be a number');
      });
    });

    describe('account', () => {
      it('should validate valid account data', () => {
        const validAccount = {
          code: '1000',
          name: 'Cash Account',
          type: 'ASSET'
        };

        const result = validate(validAccount, schemas.account);
        expect(result.isValid).toBe(true);
      });

      it('should reject invalid account type', () => {
        const invalidAccount = {
          code: '1000',
          name: 'Cash Account',
          type: 'INVALID_TYPE'
        };

        const result = validate(invalidAccount, schemas.account);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Account type must be one of: ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE');
      });
    });

    describe('journalEntry', () => {
      it('should validate valid journal entry data', () => {
        const validEntry = {
          entry_date: '2023-01-01',
          description: 'Test journal entry',
          reference: 'REF-001',
          lines: [
            { account_code: '1000', account_name: 'Cash', debit: 100, credit: 0 },
            { account_code: '2000', account_name: 'Payable', debit: 0, credit: 100 }
          ]
        };

        const result = validate(validEntry, schemas.journalEntry);
        expect(result.isValid).toBe(true);
      });

      it('should reject journal entry without lines', () => {
        const invalidEntry = {
          entry_date: '2023-01-01',
          description: 'Test journal entry'
          // Missing lines
        };

        const result = validate(invalidEntry, schemas.journalEntry);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Journal entry lines is required');
      });
    });
  });

  describe('validateRequest', () => {
    let req, res, next;

    beforeEach(() => {
      req = {
        method: 'POST',
        path: '/test',
        body: {},
        params: {},
        query: {}
      };
      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      };
      next = jest.fn();
    });

    it('should validate request body', () => {
      const schema = { name: (value) => validators.required(value, 'Name') };
      req.body = { name: 'John' };

      const middleware = validateRequest(schema, { source: 'body' });
      middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it('should return 400 for invalid request body', () => {
      const schema = { name: (value) => validators.required(value, 'Name') };
      req.body = {}; // Missing required field

      const middleware = validateRequest(schema, { source: 'body' });
      middleware(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Validation failed',
        details: ['Name is required'],
        warnings: []
      });
      expect(next).not.toHaveBeenCalled();
    });

    it('should validate request params', () => {
      const schema = { id: (value) => validators.required(value, 'ID') };
      req.params = { id: '123' };

      const middleware = validateRequest(schema, { source: 'params' });
      middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.params.id).toBe('123');
    });

    it('should validate request query', () => {
      const schema = { search: (value) => validators.string(value, 'Search') };
      req.query = { search: 'test' };

      const middleware = validateRequest(schema, { source: 'query' });
      middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.query.search).toBe('test');
    });

    it('should use appropriate source based on HTTP method', () => {
      const schema = { name: (value) => validators.required(value, 'Name') };
      
      // POST method should validate body
      req.method = 'POST';
      req.body = { name: 'John' };
      
      const middleware = validateRequest(schema);
      middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.body.name).toBe('John');
    });

    it('should handle validation warnings', () => {
      const schema = { name: (value) => validators.required(value, 'Name') };
      req.body = { name: 'John', unknown: 'field' };

      const middleware = validateRequest(schema, { strict: true });
      middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.body.name).toBe('John');
    });
  });

  describe('validatePagination', () => {
    let req, res, next;

    beforeEach(() => {
      req = { query: {} };
      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      };
      next = jest.fn();
    });

    it('should set default pagination values', () => {
      validatePagination(req, res, next);

      expect(req.pagination).toEqual({
        page: 1,
        limit: 50,
        offset: 0,
        sortBy: 'id',
        sortOrder: 'ASC'
      });
      expect(next).toHaveBeenCalled();
    });

    it('should parse and validate pagination parameters', () => {
      req.query = { page: '2', limit: '25', sort_by: 'name', sort_order: 'DESC' };
      
      validatePagination(req, res, next);

      expect(req.pagination).toEqual({
        page: 2,
        limit: 25,
        offset: 25,
        sortBy: 'name',
        sortOrder: 'DESC'
      });
      expect(next).toHaveBeenCalled();
    });

    it('should return 400 for invalid page', () => {
      req.query = { page: '0' };
      
      validatePagination(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Page must be 1 or greater' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 400 for invalid limit', () => {
      req.query = { limit: '0' };
      
      validatePagination(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Limit must be between 1 and 1000' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should clamp limit to maximum value', () => {
      req.query = { limit: '2000' };
      
      validatePagination(req, res, next);

      expect(req.pagination.limit).toBe(1000);
      expect(next).toHaveBeenCalled();
    });

    it('should return 400 for invalid sort order', () => {
      req.query = { sort_order: 'INVALID' };
      
      validatePagination(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Sort order must be ASC or DESC' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should sanitize sort_by field', () => {
      req.query = { sort_by: 'dangerous; DROP TABLE users;' };
      
      validatePagination(req, res, next);

      expect(req.pagination.sortBy).toBe('id'); // Falls back to default
      expect(next).toHaveBeenCalled();
    });
  });

  describe('validateDateRange', () => {
    let req, res, next;

    beforeEach(() => {
      req = { query: {} };
      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      };
      next = jest.fn();
    });

    it('should pass for valid date range', () => {
      req.query = { date_from: '2023-01-01', date_to: '2023-12-31' };
      
      validateDateRange(req, res, next);

      expect(next).toHaveBeenCalled();
    });

    it('should pass when only one date is provided', () => {
      req.query = { date_from: '2023-01-01' };
      
      validateDateRange(req, res, next);

      expect(next).toHaveBeenCalled();
    });

    it('should return 400 for invalid date format', () => {
      req.query = { date_from: 'invalid-date' };
      
      validateDateRange(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Invalid date format. Use YYYY-MM-DD' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 400 when from date is after to date', () => {
      req.query = { date_from: '2023-12-31', date_to: '2023-01-01' };
      
      validateDateRange(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Date from must be before or equal to date to' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 400 when date range is too large', () => {
      req.query = { date_from: '2020-01-01', date_to: '2025-01-01' };
      
      validateDateRange(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Date range cannot exceed 1 year' });
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('validateIdParam', () => {
    let req, res, next;

    beforeEach(() => {
      req = { params: {} };
      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      };
      next = jest.fn();
    });

    it('should validate and parse positive integer ID', () => {
      req.params = { id: '123' };
      
      validateIdParam(req, res, next);

      expect(req.params.id).toBe(123);
      expect(next).toHaveBeenCalled();
    });

    it('should return 400 when ID is missing', () => {
      req.params = {};
      
      validateIdParam(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'ID parameter is required' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 400 for non-numeric ID', () => {
      req.params = { id: 'abc' };
      
      validateIdParam(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'ID must be a positive integer' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 400 for zero or negative ID', () => {
      req.params = { id: '0' };
      
      validateIdParam(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'ID must be a positive integer' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 400 for decimal ID', () => {
      req.params = { id: '123.45' };
      
      validateIdParam(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'ID must be a positive integer' });
      expect(next).not.toHaveBeenCalled();
    });
  });
});