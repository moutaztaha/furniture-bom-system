// Validation utility functions and rules
import { message } from 'antd';

// Common validation patterns
export const VALIDATION_PATTERNS = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  phone: /^[\+]?[1-9][\d]{0,15}$/,
  decimal: /^\d+(\.\d{1,4})?$/,
  positiveNumber: /^[1-9]\d*(\.\d+)?$/,
  alphanumeric: /^[a-zA-Z0-9\s]+$/,
  noSpecialChars: /^[a-zA-Z0-9\s\-_\.]+$/
};

// Validation error messages
export const VALIDATION_MESSAGES = {
  required: (field) => `${field} is required`,
  email: 'Please enter a valid email address',
  phone: 'Please enter a valid phone number',
  decimal: 'Please enter a valid decimal number',
  positiveNumber: 'Please enter a positive number',
  minLength: (field, min) => `${field} must be at least ${min} characters`,
  maxLength: (field, max) => `${field} must not exceed ${max} characters`,
  min: (field, min) => `${field} must be at least ${min}`,
  max: (field, max) => `${field} must not exceed ${max}`,
  alphanumeric: 'Only letters, numbers, and spaces are allowed',
  noSpecialChars: 'Only letters, numbers, spaces, hyphens, underscores, and periods are allowed'
};

// Custom validation rules for Ant Design forms
export const createValidationRules = {
  required: (fieldName, message) => ({
    required: true,
    message: message || VALIDATION_MESSAGES.required(fieldName)
  }),

  email: () => ({
    pattern: VALIDATION_PATTERNS.email,
    message: VALIDATION_MESSAGES.email
  }),

  phone: () => ({
    pattern: VALIDATION_PATTERNS.phone,
    message: VALIDATION_MESSAGES.phone
  }),

  decimal: (fieldName) => ({
    pattern: VALIDATION_PATTERNS.decimal,
    message: VALIDATION_MESSAGES.decimal
  }),

  positiveNumber: (fieldName) => ({
    pattern: VALIDATION_PATTERNS.positiveNumber,
    message: VALIDATION_MESSAGES.positiveNumber
  }),

  minLength: (fieldName, min) => ({
    min: min,
    message: VALIDATION_MESSAGES.minLength(fieldName, min)
  }),

  maxLength: (fieldName, max) => ({
    max: max,
    message: VALIDATION_MESSAGES.maxLength(fieldName, max)
  }),

  range: (fieldName, min, max) => ({
    validator: (_, value) => {
      if (!value) return Promise.resolve();
      const num = parseFloat(value);
      if (num < min || num > max) {
        return Promise.reject(new Error(`${fieldName} must be between ${min} and ${max}`));
      }
      return Promise.resolve();
    }
  }),

  alphanumeric: () => ({
    pattern: VALIDATION_PATTERNS.alphanumeric,
    message: VALIDATION_MESSAGES.alphanumeric
  }),

  noSpecialChars: () => ({
    pattern: VALIDATION_PATTERNS.noSpecialChars,
    message: VALIDATION_MESSAGES.noSpecialChars
  }),

  custom: (validator, message) => ({
    validator: (_, value) => {
      if (validator(value)) {
        return Promise.resolve();
      }
      return Promise.reject(new Error(message));
    }
  })
};

// Material-specific validation rules
export const materialValidationRules = {
  name: [
    createValidationRules.required('Material Name'),
    createValidationRules.minLength('Material Name', 2),
    createValidationRules.maxLength('Material Name', 100)
  ],

  description: [
    createValidationRules.maxLength('Description', 500)
  ],

  currentCost: [
    createValidationRules.required('Current Cost'),
    createValidationRules.positiveNumber('Current Cost'),
    createValidationRules.range('Current Cost', 0.01, 999999.99)
  ],

  purchaseUnit: [
    createValidationRules.required('Purchase Unit')
  ],

  consumptionUnit: [
    createValidationRules.required('Consumption Unit')
  ],

  categoryId: [
    createValidationRules.required('Category')
  ],

  subcategoryId: [
    createValidationRules.required('Subcategory')
  ],

  purchasePackSize: [
    createValidationRules.positiveNumber('Purchase Pack Size'),
    createValidationRules.range('Purchase Pack Size', 1, 999999)
  ],

  supplier: [
    createValidationRules.maxLength('Supplier', 100),
    createValidationRules.noSpecialChars()
  ],

  brand: [
    createValidationRules.maxLength('Brand', 100),
    createValidationRules.noSpecialChars()
  ]
};

// BOM-specific validation rules
export const bomValidationRules = {
  name: [
    createValidationRules.required('BOM Name'),
    createValidationRules.minLength('BOM Name', 2),
    createValidationRules.maxLength('BOM Name', 100),
    createValidationRules.noSpecialChars()
  ],

  description: [
    createValidationRules.maxLength('Description', 500)
  ],

  quantity: [
    createValidationRules.required('Quantity'),
    createValidationRules.positiveNumber('Quantity'),
    createValidationRules.range('Quantity', 0.01, 999999.99)
  ]
};

// Order-specific validation rules
export const orderValidationRules = {
  customerName: [
    createValidationRules.required('Customer Name'),
    createValidationRules.minLength('Customer Name', 2),
    createValidationRules.maxLength('Customer Name', 100),
    createValidationRules.noSpecialChars()
  ],

  customerEmail: [
    createValidationRules.email()
  ],

  customerPhone: [
    createValidationRules.phone()
  ],

  quantity: [
    createValidationRules.required('Quantity'),
    createValidationRules.positiveNumber('Quantity'),
    createValidationRules.range('Quantity', 1, 999999)
  ],

  notes: [
    createValidationRules.maxLength('Notes', 1000)
  ]
};

// Form validation helper functions
export const validateForm = async (form) => {
  try {
    await form.validateFields();
    return { isValid: true, errors: null };
  } catch (errorInfo) {
    const errors = {};
    errorInfo.errorFields.forEach(field => {
      errors[field.name[0]] = field.errors[0];
    });
    return { isValid: false, errors };
  }
};

export const showValidationError = (errors) => {
  const errorMessages = Object.values(errors);
  if (errorMessages.length > 0) {
    message.error(`Validation Error: ${errorMessages[0]}`);
  }
};

export const showFieldError = (fieldName, error) => {
  message.error(`${fieldName}: ${error}`);
};

// Real-time validation helpers
export const createRealTimeValidator = (rules) => {
  return (value) => {
    for (const rule of rules) {
      if (rule.required && (!value || value.toString().trim() === '')) {
        return rule.message;
      }
      if (rule.pattern && value && !rule.pattern.test(value.toString())) {
        return rule.message;
      }
      if (rule.min && value && value.toString().length < rule.min) {
        return rule.message;
      }
      if (rule.max && value && value.toString().length > rule.max) {
        return rule.message;
      }
    }
    return null;
  };
};

// Async validation for unique fields
export const createUniqueValidator = (checkFunction, fieldName, currentId = null) => {
  return {
    validator: async (_, value) => {
      if (!value) return Promise.resolve();
      
      try {
        const exists = await checkFunction(value, currentId);
        if (exists) {
          return Promise.reject(new Error(`${fieldName} already exists`));
        }
        return Promise.resolve();
      } catch (error) {
        return Promise.reject(new Error(`Failed to validate ${fieldName}`));
      }
    }
  };
};

// Form field status helpers
export const getFieldStatus = (form, fieldName) => {
  const fieldError = form.getFieldError(fieldName);
  const fieldTouched = form.isFieldTouched(fieldName);
  
  if (fieldTouched && fieldError.length > 0) {
    return 'error';
  }
  if (fieldTouched && fieldError.length === 0) {
    return 'success';
  }
  return '';
};

export const getFieldFeedback = (form, fieldName) => {
  const fieldError = form.getFieldError(fieldName);
  return fieldError.length > 0 ? fieldError[0] : '';
};

// Supplier validation rules
export const supplierValidationRules = {
    name: /^.{2,100}$/,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    phone: /^[\+]?[1-9][\d]{0,15}$/,
    leadTime: /^\d+$/,
    rating: /^[0-5](\.\d)?$/
};

// Inventory validation rules
export const inventoryValidationRules = {
    quantity: /^\d+(\.\d+)?$/,
    positiveNumber: /^[1-9]\d*(\.\d+)?$/,
    nonNegativeNumber: /^\d+(\.\d+)?$/
};