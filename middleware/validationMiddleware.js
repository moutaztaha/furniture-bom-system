const { ValidationError } = require('../utils/errors');
const logger = require('../utils/logger');

// Common validation patterns
const patterns = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  phone: /^[\+]?[1-9][\d]{0,15}$/,
  alphanumeric: /^[a-zA-Z0-9\s\-_]+$/,
  numeric: /^\d+$/,
  decimal: /^\d+(\.\d{1,2})?$/,
  currency: /^\d+(\.\d{1,4})?$/,
  date: /^\d{4}-\d{2}-\d{2}$/,
  datetime: /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  percentage: /^(100(\.0+)?|[1-9]?\d(\.\d+)?)$/,
  unit: /^[A-Z]{1,3}$/,
  partNumber: /^[A-Z0-9\-]+$/,
  accountCode: /^\d{4}$/,
  bomRevision: /^[A-Z0-9\-]+$/
};

// Validation helper functions
const validators = {
  required: (value, fieldName) => {
    if (value === null || value === undefined || value === '') {
      throw new ValidationError(`${fieldName} is required`);
    }
    return true;
  },

  string: (value, fieldName, options = {}) => {
    if (value !== undefined && value !== null && typeof value !== 'string') {
      throw new ValidationError(`${fieldName} must be a string`);
    }
    
    if (value && options.minLength && value.length < options.minLength) {
      throw new ValidationError(`${fieldName} must be at least ${options.minLength} characters`);
    }
    
    if (value && options.maxLength && value.length > options.maxLength) {
      throw new ValidationError(`${fieldName} must not exceed ${options.maxLength} characters`);
    }
    
    if (value && options.pattern && !options.pattern.test(value)) {
      throw new ValidationError(`${fieldName} format is invalid`);
    }
    
    return true;
  },

  number: (value, fieldName, options = {}) => {
    if (value !== undefined && value !== null && isNaN(Number(value))) {
      throw new ValidationError(`${fieldName} must be a number`);
    }
    
    const numValue = Number(value);
    
    if (options.min !== undefined && numValue < options.min) {
      throw new ValidationError(`${fieldName} must be at least ${options.min}`);
    }
    
    if (options.max !== undefined && numValue > options.max) {
      throw new ValidationError(`${fieldName} must not exceed ${options.max}`);
    }
    
    if (options.positive && numValue <= 0) {
      throw new ValidationError(`${fieldName} must be positive`);
    }
    
    if (options.integer && !Number.isInteger(numValue)) {
      throw new ValidationError(`${fieldName} must be an integer`);
    }
    
    return true;
  },

  boolean: (value, fieldName) => {
    if (value !== undefined && value !== null && typeof value !== 'boolean') {
      throw new ValidationError(`${fieldName} must be a boolean`);
    }
    return true;
  },

  array: (value, fieldName, options = {}) => {
    if (value !== undefined && value !== null && !Array.isArray(value)) {
      throw new ValidationError(`${fieldName} must be an array`);
    }
    
    if (value && options.minLength && value.length < options.minLength) {
      throw new ValidationError(`${fieldName} must have at least ${options.minLength} items`);
    }
    
    if (value && options.maxLength && value.length > options.maxLength) {
      throw new ValidationError(`${fieldName} must not exceed ${options.maxLength} items`);
    }
    
    return true;
  },

  date: (value, fieldName, options = {}) => {
    if (value !== undefined && value !== null) {
      const date = new Date(value);
      if (isNaN(date.getTime())) {
        throw new ValidationError(`${fieldName} must be a valid date`);
      }
      
      if (options.min && new Date(options.min) > date) {
        throw new ValidationError(`${fieldName} must be on or after ${options.min}`);
      }
      
      if (options.max && new Date(options.max) < date) {
        throw new ValidationError(`${fieldName} must be on or before ${options.max}`);
      }
    }
    
    return true;
  },

  email: (value, fieldName) => {
    if (value && !patterns.email.test(value)) {
      throw new ValidationError(`${fieldName} must be a valid email address`);
    }
    return true;
  },

  uuid: (value, fieldName) => {
    if (value && !patterns.uuid.test(value)) {
      throw new ValidationError(`${fieldName} must be a valid UUID`);
    }
    return true;
  }
};

// Validation schemas for different entities
const schemas = {
  // Material validation schema
  material: {
    part_number: (value) => {
      validators.required(value, 'Part number');
      validators.string(value, 'Part number', { maxLength: 50, pattern: patterns.partNumber });
      return true;
    },
    description: (value) => {
      validators.string(value, 'Description', { maxLength: 255 });
      return true;
    },
    unit: (value) => {
      validators.required(value, 'Unit');
      validators.string(value, 'Unit', { maxLength: 10, pattern: patterns.unit });
      return true;
    },
    unit_cost: (value) => {
      validators.number(value, 'Unit cost', { positive: true, max: 999999.99 });
      return true;
    },
    quantity_on_hand: (value) => {
      validators.number(value, 'Quantity on hand', { min: 0, integer: true });
      return true;
    },
    reorder_point: (value) => {
      validators.number(value, 'Reorder point', { min: 0, integer: true });
      return true;
    },
    category: (value) => {
      validators.string(value, 'Category', { maxLength: 50 });
      return true;
    }
  },

  // BOM validation schema
  bom: {
    parent_part_number: (value) => {
      validators.required(value, 'Parent part number');
      validators.string(value, 'Parent part number', { maxLength: 50, pattern: patterns.partNumber });
      return true;
    },
    revision: (value) => {
      validators.required(value, 'Revision');
      validators.string(value, 'Revision', { maxLength: 20, pattern: patterns.bomRevision });
      return true;
    },
    quantity: (value) => {
      validators.required(value, 'Quantity');
      validators.number(value, 'Quantity', { positive: true, max: 999999.9999 });
      return true;
    },
    unit: (value) => {
      validators.required(value, 'Unit');
      validators.string(value, 'Unit', { maxLength: 10, pattern: patterns.unit });
      return true;
    },
    is_active: (value) => {
      validators.boolean(value, 'Is active');
      return true;
    }
  },

  // BOM Item validation schema
  bomItem: {
    child_part_number: (value) => {
      validators.required(value, 'Child part number');
      validators.string(value, 'Child part number', { maxLength: 50, pattern: patterns.partNumber });
      return true;
    },
    quantity: (value) => {
      validators.required(value, 'Quantity');
      validators.number(value, 'Quantity', { positive: true, max: 999999.9999 });
      return true;
    },
    unit: (value) => {
      validators.required(value, 'Unit');
      validators.string(value, 'Unit', { maxLength: 10, pattern: patterns.unit });
      return true;
    },
    reference_designator: (value) => {
      validators.string(value, 'Reference designator', { maxLength: 50 });
      return true;
    }
  },

  // Order validation schema
  order: {
    order_number: (value) => {
      validators.required(value, 'Order number');
      validators.string(value, 'Order number', { maxLength: 50 });
      return true;
    },
    customer_name: (value) => {
      validators.required(value, 'Customer name');
      validators.string(value, 'Customer name', { maxLength: 100 });
      return true;
    },
    order_date: (value) => {
      validators.required(value, 'Order date');
      validators.date(value, 'Order date');
      return true;
    },
    required_date: (value) => {
      validators.date(value, 'Required date');
      return true;
    },
    status: (value) => {
      validators.required(value, 'Status');
      validators.string(value, 'Status', { maxLength: 20 });
      return true;
    }
  },

  // Order Item validation schema
  orderItem: {
    part_number: (value) => {
      validators.required(value, 'Part number');
      validators.string(value, 'Part number', { maxLength: 50, pattern: patterns.partNumber });
      return true;
    },
    quantity: (value) => {
      validators.required(value, 'Quantity');
      validators.number(value, 'Quantity', { positive: true, integer: true, max: 999999 });
      return true;
    },
    unit_price: (value) => {
      validators.number(value, 'Unit price', { positive: true, max: 999999.99 });
      return true;
    }
  },

  // Purchase Request validation schema
  purchaseRequest: {
    requester_name: (value) => {
      validators.required(value, 'Requester name');
      validators.string(value, 'Requester name', { maxLength: 100 });
      return true;
    },
    part_number: (value) => {
      validators.required(value, 'Part number');
      validators.string(value, 'Part number', { maxLength: 50, pattern: patterns.partNumber });
      return true;
    },
    quantity: (value) => {
      validators.required(value, 'Quantity');
      validators.number(value, 'Quantity', { positive: true, integer: true, max: 999999 });
      return true;
    },
    required_date: (value) => {
      validators.required(value, 'Required date');
      validators.date(value, 'Required date');
      return true;
    },
    urgency: (value) => {
      validators.string(value, 'Urgency', { maxLength: 20 });
      return true;
    }
  },

  // Purchase Order validation schema
  purchaseOrder: {
    supplier_name: (value) => {
      validators.required(value, 'Supplier name');
      validators.string(value, 'Supplier name', { maxLength: 100 });
      return true;
    },
    order_date: (value) => {
      validators.required(value, 'Order date');
      validators.date(value, 'Order date');
      return true;
    },
    total_amount: (value) => {
      validators.number(value, 'Total amount', { positive: true, max: 999999.99 });
      return true;
    },
    currency: (value) => {
      validators.string(value, 'Currency', { maxLength: 3, pattern: patterns.unit });
      return true;
    }
  },

  // Accounting Account validation schema
  account: {
    code: (value) => {
      validators.required(value, 'Account code');
      validators.string(value, 'Account code', { maxLength: 10, pattern: patterns.accountCode });
      return true;
    },
    name: (value) => {
      validators.required(value, 'Account name');
      validators.string(value, 'Account name', { maxLength: 100 });
      return true;
    },
    type: (value) => {
      validators.required(value, 'Account type');
      const validTypes = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];
      if (!validTypes.includes(value)) {
        throw new ValidationError('Account type must be one of: ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE');
      }
      return true;
    }
  },

  // Journal Entry validation schema
  journalEntry: {
    entry_date: (value) => {
      validators.required(value, 'Entry date');
      validators.date(value, 'Entry date');
      return true;
    },
    description: (value) => {
      validators.required(value, 'Description');
      validators.string(value, 'Description', { maxLength: 500 });
      return true;
    },
    reference: (value) => {
      validators.string(value, 'Reference', { maxLength: 100 });
      return true;
    },
    lines: (value) => {
      validators.required(value, 'Journal entry lines');
      validators.array(value, 'Journal entry lines', { minLength: 2 });
      return true;
    }
  },

  // Journal Entry Line validation schema
  journalEntryLine: {
    account_code: (value) => {
      validators.required(value, 'Account code');
      validators.string(value, 'Account code', { maxLength: 10, pattern: patterns.accountCode });
      return true;
    },
    account_name: (value) => {
      validators.required(value, 'Account name');
      validators.string(value, 'Account name', { maxLength: 100 });
      return true;
    },
    debit: (value) => {
      validators.number(value, 'Debit', { min: 0, max: 999999.99 });
      return true;
    },
    credit: (value) => {
      validators.number(value, 'Credit', { min: 0, max: 999999.99 });
      return true;
    }
  },

  // Exchange Rate validation schema
  exchangeRate: {
    from_currency: (value) => {
      validators.required(value, 'From currency');
      validators.string(value, 'From currency', { maxLength: 3, pattern: patterns.unit });
      return true;
    },
    to_currency: (value) => {
      validators.required(value, 'To currency');
      validators.string(value, 'To currency', { maxLength: 3, pattern: patterns.unit });
      return true;
    },
    rate: (value) => {
      validators.required(value, 'Exchange rate');
      validators.number(value, 'Exchange rate', { positive: true, max: 9999.9999 });
      return true;
    },
    rate_date: (value) => {
      validators.required(value, 'Rate date');
      validators.date(value, 'Rate date');
      return true;
    }
  },

  // Accounting Period validation schema
  accountingPeriod: {
    name: (value) => {
      validators.required(value, 'Period name');
      validators.string(value, 'Period name', { maxLength: 50 });
      return true;
    },
    start_date: (value) => {
      validators.required(value, 'Start date');
      validators.date(value, 'Start date');
      return true;
    },
    end_date: (value) => {
      validators.required(value, 'End date');
      validators.date(value, 'End date');
      return true;
    }
  }
};

// Main validation function
function validate(data, schema, options = {}) {
  const errors = [];
  const warnings = [];
  const sanitized = {};

  // Validate each field in the schema
  for (const [fieldName, validator] of Object.entries(schema)) {
    try {
      const value = data[fieldName];
      
      // Skip validation if field is optional and not provided
      if (value === undefined || value === null) {
        if (options.required && options.required.includes(fieldName)) {
          errors.push(`${fieldName} is required`);
        }
        continue;
      }

      // Run the validator
      validator(value, fieldName);
      
      // Sanitize and assign value
      if (typeof value === 'string') {
        sanitized[fieldName] = value.trim();
      } else {
        sanitized[fieldName] = value;
      }

    } catch (error) {
      if (error instanceof ValidationError) {
        errors.push(error.message);
      } else {
        logger.error(`Validation error for field ${fieldName}:`, error);
        errors.push(`Invalid value for ${fieldName}`);
      }
    }
  }

  // Check for unknown fields if strict mode is enabled
  if (options.strict) {
    for (const fieldName of Object.keys(data)) {
      if (!schema[fieldName]) {
        warnings.push(`Unknown field: ${fieldName}`);
      }
    }
  }

  // Check business logic validations
  if (options.businessRules && typeof options.businessRules === 'function') {
    try {
      options.businessRules(sanitized, errors, warnings);
    } catch (error) {
      logger.error('Business rule validation error:', error);
      errors.push('Business rule validation failed');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    data: sanitized
  };
}

// Middleware factory for Express routes
function validateRequest(schema, options = {}) {
  return (req, res, next) => {
    try {
      // Determine which part of the request to validate
      let dataToValidate = {};
      if (options.source === 'body') {
        dataToValidate = req.body;
      } else if (options.source === 'params') {
        dataToValidate = req.params;
      } else if (options.source === 'query') {
        dataToValidate = req.query;
      } else {
        // Default: validate body for POST/PUT, params for GET/DELETE
        if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
          dataToValidate = req.body;
        } else {
          dataToValidate = { ...req.params, ...req.query };
        }
      }

      // Validate the data
      const validation = validate(dataToValidate, schema, options);

      if (!validation.isValid) {
        logger.warn(`Validation failed for ${req.method} ${req.path}:`, validation.errors);
        return res.status(400).json({
          error: 'Validation failed',
          details: validation.errors,
          warnings: validation.warnings
        });
      }

      // Store validated data back in the request
      if (options.source === 'body') {
        req.body = validation.data;
      } else if (options.source === 'params') {
        req.params = validation.data;
      } else if (options.source === 'query') {
        req.query = validation.data;
      }

      // Log warnings if any
      if (validation.warnings.length > 0) {
        logger.warn(`Validation warnings for ${req.method} ${req.path}:`, validation.warnings);
      }

      next();
    } catch (error) {
      logger.error(`Validation middleware error for ${req.method} ${req.path}:`, error);
      return res.status(500).json({
        error: 'Validation system error',
        message: 'An error occurred during validation'
      });
    }
  };
}

// Specific validation middleware for common operations
function validatePagination(req, res, next) {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const sortBy = req.query.sort_by || 'id';
    const sortOrder = req.query.sort_order || 'ASC';

    // Validate pagination parameters
    if (page < 1) {
      return res.status(400).json({ error: 'Page must be 1 or greater' });
    }

    if (limit < 1 || limit > 1000) {
      return res.status(400).json({ error: 'Limit must be between 1 and 1000' });
    }

    if (!['ASC', 'DESC'].includes(sortOrder.toUpperCase())) {
      return res.status(400).json({ error: 'Sort order must be ASC or DESC' });
    }

    // Sanitize sort_by to prevent SQL injection
    const allowedSortFields = ['id', 'created_at', 'updated_at', 'name', 'code', 'date'];
    const sanitizedSortBy = allowedSortFields.includes(sortBy.toLowerCase()) ? sortBy : 'id';

    req.pagination = {
      page,
      limit,
      offset: (page - 1) * limit,
      sortBy: sanitizedSortBy,
      sortOrder: sortOrder.toUpperCase()
    };

    next();
  } catch (error) {
    logger.error('Pagination validation error:', error);
    return res.status(500).json({ error: 'Pagination validation failed' });
  }
}

function validateDateRange(req, res, next) {
  try {
    const { date_from, date_to } = req.query;

    if (date_from && date_to) {
      const fromDate = new Date(date_from);
      const toDate = new Date(date_to);

      if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
        return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD' });
      }

      if (fromDate > toDate) {
        return res.status(400).json({ error: 'Date from must be before or equal to date to' });
      }

      // Validate date range is not too large (e.g., max 1 year)
      const oneYearInMs = 365 * 24 * 60 * 60 * 1000;
      if (toDate - fromDate > oneYearInMs) {
        return res.status(400).json({ error: 'Date range cannot exceed 1 year' });
      }
    }

    next();
  } catch (error) {
    logger.error('Date range validation error:', error);
    return res.status(500).json({ error: 'Date range validation failed' });
  }
}

function validateIdParam(req, res, next) {
  try {
    const id = req.params.id;
    
    if (!id) {
      return res.status(400).json({ error: 'ID parameter is required' });
    }

    // Validate that ID is a positive integer
    const numericId = parseInt(id);
    if (isNaN(numericId) || numericId <= 0) {
      return res.status(400).json({ error: 'ID must be a positive integer' });
    }

    req.params.id = numericId;
    next();
  } catch (error) {
    logger.error('ID parameter validation error:', error);
    return res.status(500).json({ error: 'ID parameter validation failed' });
  }
}

module.exports = {
  validate,
  validateRequest,
  validatePagination,
  validateDateRange,
  validateIdParam,
  schemas,
  validators,
  patterns
};