const {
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
} = require('../../utils/errors');

describe('Error Utilities', () => {
  describe('Error Classes', () => {
    describe('APIError', () => {
      it('should create error with all properties', () => {
        const error = new APIError('Test error', 400, 'TEST_ERROR', { field: 'value' });
        
        expect(error.message).toBe('Test error');
        expect(error.statusCode).toBe(400);
        expect(error.code).toBe('TEST_ERROR');
        expect(error.details).toEqual({ field: 'value' });
        expect(error.timestamp).toBeDefined();
      });

      it('should create error with default values', () => {
        const error = new APIError('Test error');
        
        expect(error.statusCode).toBe(500);
        expect(error.code).toBe('INTERNAL_ERROR');
        expect(error.details).toBeNull();
      });
    });

    describe('ValidationError', () => {
      it('should create validation error', () => {
        const error = new ValidationError('Invalid input', ['field1', 'field2']);
        
        expect(error.message).toBe('Invalid input');
        expect(error.statusCode).toBe(400);
        expect(error.code).toBe('VALIDATION_ERROR');
        expect(error.details).toEqual(['field1', 'field2']);
      });
    });

    describe('NotFoundError', () => {
      it('should create not found error with ID', () => {
        const error = new NotFoundError('User', 123);
        
        expect(error.message).toBe('User with ID 123 not found');
        expect(error.statusCode).toBe(404);
        expect(error.code).toBe('NOT_FOUND');
        expect(error.details).toEqual({ resource: 'User', id: 123 });
      });

      it('should create not found error without ID', () => {
        const error = new NotFoundError('Resource');
        
        expect(error.message).toBe('Resource not found');
        expect(error.details).toEqual({ resource: 'Resource', id: null });
      });
    });

    describe('DatabaseError', () => {
      it('should create database error', () => {
        const error = new DatabaseError('Connection failed', { code: 'ECONNREFUSED' });
        
        expect(error.message).toBe('Connection failed');
        expect(error.statusCode).toBe(500);
        expect(error.code).toBe('DATABASE_ERROR');
        expect(error.details).toEqual({ code: 'ECONNREFUSED' });
      });
    });

    describe('BusinessLogicError', () => {
      it('should create business logic error', () => {
        const error = new BusinessLogicError('Insufficient inventory', { available: 5, required: 10 });
        
        expect(error.message).toBe('Insufficient inventory');
        expect(error.statusCode).toBe(422);
        expect(error.code).toBe('BUSINESS_LOGIC_ERROR');
        expect(error.details).toEqual({ available: 5, required: 10 });
      });
    });
  });

  describe('formatErrorResponse', () => {
    it('should format API error response', () => {
      const error = new APIError('Test error', 400, 'TEST_ERROR', { field: 'value' });
      const response = formatErrorResponse(error);
      
      expect(response).toEqual({
        success: false,
        error: {
          message: 'Test error',
          code: 'TEST_ERROR',
          timestamp: error.timestamp,
          details: { field: 'value' }
        }
      });
    });

    it('should sanitize sensitive data in error details', () => {
      const error = new APIError('Test error', 400, 'TEST_ERROR', {
        password: 'secret123',
        api_key: 'key123',
        user: { token: 'token123', name: 'John' }
      });
      const response = formatErrorResponse(error);
      
      expect(response.error.details).toEqual({
        password: '[REDACTED]',
        api_key: '[REDACTED]',
        user: { token: '[REDACTED]', name: 'John' }
      });
    });

    it('should add validation errors for validation errors', () => {
      const error = new ValidationError('Validation failed', ['field1', 'field2']);
      const response = formatErrorResponse(error);
      
      expect(response.error.validation_errors).toEqual(['field1', 'field2']);
    });

    it('should handle request ID if present', () => {
      const error = new APIError('Test error');
      error.requestId = 'req-123';
      const response = formatErrorResponse(error);
      
      expect(response.error.request_id).toBe('req-123');
    });
  });

  describe('globalErrorHandler', () => {
    let req, res, next, logger;

    beforeEach(() => {
      req = {
        method: 'GET',
        originalUrl: '/test',
        ip: '127.0.0.1',
        user: { id: 123 }
      };
      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      };
      next = jest.fn();
      
      // Mock console.error to avoid cluttering test output
      jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
      console.error.mockRestore();
    });

    it('should handle APIError directly', () => {
      const error = new APIError('API error', 400, 'API_ERROR');
      
      globalErrorHandler(error, req, res, next);
      
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            message: 'API error',
            code: 'API_ERROR'
          })
        })
      );
    });

    it('should handle ValidationError', () => {
      const error = new ValidationError('Validation failed', ['field1']);
      
      globalErrorHandler(error, req, res, next);
      
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            message: 'Validation failed',
            validation_errors: ['field1']
          })
        })
      );
    });

    it('should handle DatabaseError', () => {
      const error = new Error('Database connection failed');
      error.code = 'SQLITE_ERROR';
      
      globalErrorHandler(error, req, res, next);
      
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            message: 'Database operation failed',
            code: 'DATABASE_ERROR'
          })
        })
      );
    });

    it('should handle unique constraint violations', () => {
      const error = new Error('UNIQUE constraint failed: users.email');
      error.code = 'SQLITE_CONSTRAINT';
      
      globalErrorHandler(error, req, res, next);
      
      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            message: 'Resource already exists',
            code: 'CONFLICT'
          })
        })
      );
    });

    it('should handle foreign key constraint violations', () => {
      const error = new Error('FOREIGN KEY constraint failed');
      error.code = 'SQLITE_CONSTRAINT';
      
      globalErrorHandler(error, req, res, next);
      
      expect(res.status).toHaveBeenCalledWith(422);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            message: 'Referenced resource does not exist',
            code: 'BUSINESS_LOGIC_ERROR'
          })
        })
      );
    });

    it('should handle JWT errors', () => {
      const error = new Error('Invalid token');
      error.name = 'JsonWebTokenError';
      
      globalErrorHandler(error, req, res, next);
      
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            message: 'Invalid authentication token',
            code: 'UNAUTHORIZED'
          })
        })
      );
    });

    it('should handle unknown errors', () => {
      const error = new Error('Unknown error');
      
      globalErrorHandler(error, req, res, next);
      
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            message: 'An internal server error occurred',
            code: 'INTERNAL_ERROR'
          })
        })
      );
    });

    it('should include stack trace in development mode', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      
      const error = new Error('Development error');
      
      globalErrorHandler(error, req, res, next);
      
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            details: expect.objectContaining({
              stack: error.stack
            })
          })
        })
      );
      
      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('notFoundHandler', () => {
    it('should return 404 for unmatched routes', () => {
      const req = {
        method: 'GET',
        originalUrl: '/nonexistent'
      };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      };
      
      notFoundHandler(req, res);
      
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            message: 'Route GET /nonexistent not found',
            code: 'NOT_FOUND'
          })
        })
      );
    });
  });

  describe('asyncHandler', () => {
    it('should handle successful async operations', async () => {
      const mockHandler = jest.fn().mockResolvedValue('success');
      const wrappedHandler = asyncHandler(mockHandler);
      
      const req = {};
      const res = {};
      const next = jest.fn();
      
      await wrappedHandler(req, res, next);
      
      expect(mockHandler).toHaveBeenCalledWith(req, res, next);
      expect(next).not.toHaveBeenCalled();
    });

    it('should handle async operation errors', async () => {
      const error = new Error('Async error');
      const mockHandler = jest.fn().mockRejectedValue(error);
      const wrappedHandler = asyncHandler(mockHandler);
      
      const req = {};
      const res = {};
      const next = jest.fn();
      
      await wrappedHandler(req, res, next);
      
      expect(mockHandler).toHaveBeenCalledWith(req, res, next);
      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('withRetry', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should succeed on first attempt', async () => {
      const mockFn = jest.fn().mockResolvedValue('success');
      
      const result = await withRetry(mockFn);
      
      expect(result).toBe('success');
      expect(mockFn).toHaveBeenCalledTimes(1);
    });

    it('should retry on retryable errors', async () => {
      const mockFn = jest.fn()
        .mockRejectedValueOnce(new DatabaseError('Connection failed'))
        .mockRejectedValueOnce(new DatabaseError('Connection failed'))
        .mockResolvedValue('success');
      
      const promise = withRetry(mockFn, { maxRetries: 2, retryDelay: 100 });
      
      // Advance timers to skip delays
      await jest.advanceTimersByTimeAsync(200);
      const result = await promise;
      
      expect(result).toBe('success');
      expect(mockFn).toHaveBeenCalledTimes(3);
    });

    it('should not retry on non-retryable errors', async () => {
      const nonRetryableError = new ValidationError('Invalid input');
      const mockFn = jest.fn().mockRejectedValue(nonRetryableError);
      
      await expect(withRetry(mockFn)).rejects.toThrow(nonRetryableError);
      expect(mockFn).toHaveBeenCalledTimes(1);
    });

    it('should throw after max retries', async () => {
      const retryableError = new DatabaseError('Connection failed');
      const mockFn = jest.fn().mockRejectedValue(retryableError);
      
      const promise = withRetry(mockFn, { maxRetries: 2, retryDelay: 100 });
      
      // Advance timers to skip delays
      await jest.advanceTimersByTimeAsync(300);
      
      await expect(promise).rejects.toThrow(retryableError);
      expect(mockFn).toHaveBeenCalledTimes(3); // Initial + 2 retries
    });

    it('should use exponential backoff', async () => {
      const mockFn = jest.fn().mockRejectedValue(new DatabaseError('Connection failed'));
      
      const promise = withRetry(mockFn, { 
        maxRetries: 2, 
        retryDelay: 100, 
        backoffMultiplier: 2 
      });
      
      // Check delays
      expect(mockFn).toHaveBeenCalledTimes(1);
      
      await jest.advanceTimersByTimeAsync(100); // First retry after 100ms
      expect(mockFn).toHaveBeenCalledTimes(2);
      
      await jest.advanceTimersByTimeAsync(200); // Second retry after 200ms (100 * 2)
      expect(mockFn).toHaveBeenCalledTimes(3);
      
      await expect(promise).rejects.toThrow(DatabaseError);
    });

    it('should use custom retryable errors', async () => {
      const customError = new Error('Custom retryable error');
      customError.code = 'CUSTOM_ERROR';
      
      const mockFn = jest.fn()
        .mockRejectedValueOnce(customError)
        .mockResolvedValue('success');
      
      const result = await withRetry(mockFn, {
        retryableErrors: ['CUSTOM_ERROR'],
        maxRetries: 1,
        retryDelay: 100
      });
      
      await jest.advanceTimersByTimeAsync(100);
      
      expect(result).toBe('success');
      expect(mockFn).toHaveBeenCalledTimes(2);
    });
  });
});