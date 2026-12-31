const logger = require('./logger');

// Standard error response format
class APIError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.timestamp = new Date().toISOString();
  }
}

// Specific error types
class ValidationError extends APIError {
  constructor(message, details = null) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

class NotFoundError extends APIError {
  constructor(resource = 'Resource', id = null) {
    const message = id ? `${resource} with ID ${id} not found` : `${resource} not found`;
    super(message, 404, 'NOT_FOUND', { resource, id });
  }
}

class UnauthorizedError extends APIError {
  constructor(message = 'Unauthorized access', details = null) {
    super(message, 401, 'UNAUTHORIZED', details);
  }
}

class ForbiddenError extends APIError {
  constructor(message = 'Access forbidden', details = null) {
    super(message, 403, 'FORBIDDEN', details);
  }
}

class ConflictError extends APIError {
  constructor(message = 'Resource conflict', details = null) {
    super(message, 409, 'CONFLICT', details);
  }
}

class DatabaseError extends APIError {
  constructor(message = 'Database operation failed', details = null) {
    super(message, 500, 'DATABASE_ERROR', details);
  }
}

class BusinessLogicError extends APIError {
  constructor(message, details = null) {
    super(message, 422, 'BUSINESS_LOGIC_ERROR', details);
  }
}

class RateLimitError extends APIError {
  constructor(message = 'Rate limit exceeded', details = null) {
    super(message, 429, 'RATE_LIMIT_EXCEEDED', details);
  }
}

class ServiceUnavailableError extends APIError {
  constructor(message = 'Service temporarily unavailable', details = null) {
    super(message, 503, 'SERVICE_UNAVAILABLE', details);
  }
}

// Error response formatter
function formatErrorResponse(error) {
  const response = {
    success: false,
    error: {
      message: error.message,
      code: error.code || 'INTERNAL_ERROR',
      timestamp: error.timestamp || new Date().toISOString()
    }
  };

  // Add details if provided (but sanitize sensitive information)
  if (error.details) {
    response.error.details = sanitizeErrorDetails(error.details);
  }

  // Add request ID if available
  if (error.requestId) {
    response.error.request_id = error.requestId;
  }

  // Add validation errors if it's a validation error
  if (error.code === 'VALIDATION_ERROR' && Array.isArray(error.details)) {
    response.error.validation_errors = error.details;
  }

  return response;
}

// Sanitize error details to remove sensitive information
function sanitizeErrorDetails(details) {
  if (typeof details !== 'object' || details === null) {
    return details;
  }

  const sensitiveKeys = [
    'password', 'token', 'secret', 'key', 'auth', 'credential',
    'api_key', 'apikey', 'private_key', 'access_token', 'refresh_token'
  ];

  const sanitizeObject = (obj) => {
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      const lowerKey = key.toLowerCase();
      if (sensitiveKeys.some(sensitive => lowerKey.includes(sensitive))) {
        sanitized[key] = '[REDACTED]';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = sanitizeObject(value);
      } else {
        sanitized[key] = value;
      }
    }
    return sanitized;
  };

  return sanitizeObject(details);
}

// Global error handler middleware
function globalErrorHandler(err, req, res, next) {
  let error;

  // If it's already an APIError, use it directly
  if (err instanceof APIError) {
    error = err;
  }
  // Handle validation errors from validation middleware
  else if (err.name === 'ValidationError' || err.code === 'VALIDATION_ERROR') {
    error = new ValidationError(err.message, err.details || [err.message]);
  }
  // Handle database errors
  else if (err.code === 'SQLITE_ERROR' || err.code === 'DATABASE_ERROR') {
    logger.error('Database error:', err);
    error = new DatabaseError('Database operation failed', { 
      code: err.code,
      errno: err.errno,
      sql: err.sql 
    });
  }
  // Handle unique constraint violations
  else if (err.code === 'SQLITE_CONSTRAINT' && err.message.includes('UNIQUE')) {
    error = new ConflictError('Resource already exists', { 
      field: extractFieldFromUniqueConstraint(err.message) 
    });
  }
  // Handle foreign key constraint violations
  else if (err.code === 'SQLITE_CONSTRAINT' && err.message.includes('FOREIGN KEY')) {
    error = new BusinessLogicError('Referenced resource does not exist', { 
      constraint: 'FOREIGN_KEY' 
    });
  }
  // Handle JWT errors
  else if (err.name === 'JsonWebTokenError') {
    error = new UnauthorizedError('Invalid authentication token');
  }
  else if (err.name === 'TokenExpiredError') {
    error = new UnauthorizedError('Authentication token has expired');
  }
  // Handle multer (file upload) errors
  else if (err.code === 'LIMIT_FILE_SIZE') {
    error = new ValidationError('File size too large');
  }
  else if (err.code === 'LIMIT_FILE_COUNT') {
    error = new ValidationError('Too many files uploaded');
  }
  else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    error = new ValidationError('Unexpected file field');
  }
  // Default to internal server error
  else {
    logger.error('Unhandled error:', err);
    error = new APIError(
      process.env.NODE_ENV === 'production' 
        ? 'An internal server error occurred' 
        : err.message,
      500,
      'INTERNAL_ERROR',
      process.env.NODE_ENV === 'development' ? { stack: err.stack } : null
    );
  }

  // Log the error with request context
  logger.error('API Error:', {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userId: req.user?.id,
    error: {
      message: error.message,
      code: error.code,
      statusCode: error.statusCode,
      details: error.details
    }
  });

  // Send error response
  res.status(error.statusCode).json(formatErrorResponse(error));
}

// Helper function to extract field name from unique constraint error
function extractFieldFromUniqueConstraint(errorMessage) {
  const match = errorMessage.match(/UNIQUE constraint failed: \w+\.(\w+)/);
  return match ? match[1] : 'unknown_field';
}

// 404 handler for unmatched routes
function notFoundHandler(req, res) {
  const error = new NotFoundError(`Route ${req.method} ${req.originalUrl}`);
  res.status(404).json(formatErrorResponse(error));
}

// Async error wrapper for route handlers
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// Retry mechanism for transient errors
async function withRetry(fn, options = {}) {
  const {
    maxRetries = 3,
    retryDelay = 1000,
    backoffMultiplier = 2,
    retryableErrors = ['DATABASE_ERROR', 'SERVICE_UNAVAILABLE']
  } = options;

  let lastError;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      // Don't retry if it's not a retryable error
      if (!retryableErrors.includes(error.code) && attempt === maxRetries) {
        throw error;
      }
      
      // Don't retry on the last attempt
      if (attempt === maxRetries) {
        throw error;
      }
      
      // Calculate delay with exponential backoff
      const delay = retryDelay * Math.pow(backoffMultiplier, attempt);
      
      logger.warn(`Retry attempt ${attempt + 1} after ${delay}ms`, {
        error: error.message,
        code: error.code
      });
      
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
}

module.exports = {
  APIError,
  ValidationError,
  NotFoundError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  DatabaseError,
  BusinessLogicError,
  RateLimitError,
  ServiceUnavailableError,
  formatErrorResponse,
  globalErrorHandler,
  notFoundHandler,
  asyncHandler,
  withRetry
};