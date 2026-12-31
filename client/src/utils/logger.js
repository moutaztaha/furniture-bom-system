/**
 * Client-side Centralized Logging Utility
 * Provides environment-aware logging for React frontend
 */

class ClientLogger {
  constructor() {
    this.isDevelopment = process.env.NODE_ENV === 'development';
    this.isProduction = process.env.NODE_ENV === 'production';
    this.logLevel = process.env.REACT_APP_LOG_LEVEL || (this.isDevelopment ? 'debug' : 'warn');
    
    // Log levels in order of severity
    this.levels = {
      error: 0,
      warn: 1,
      info: 2,
      debug: 3,
      trace: 4
    };
    
    this.currentLevel = this.levels[this.logLevel] || this.levels.info;
  }

  /**
   * Format log message with timestamp and context
   */
  formatMessage(level, message, context = null) {
    const timestamp = new Date().toISOString();
    const levelStr = level.toUpperCase().padEnd(5);
    
    let formatted = `[${timestamp}] ${levelStr} ${message}`;
    
    if (context) {
      formatted += ` | Context:`;
    }
    
    return { formatted, context };
  }

  /**
   * Check if log level should be output
   */
  shouldLog(level) {
    return this.levels[level] <= this.currentLevel;
  }

  /**
   * Error logging - always shown
   */
  error(message, error = null, context = null) {
    if (this.shouldLog('error')) {
      const { formatted, context: ctx } = this.formatMessage('error', message, context);
      console.error(formatted, ctx || '');
      
      if (error) {
        console.error('Error details:', error);
      }
    }
  }

  /**
   * Warning logging
   */
  warn(message, context = null) {
    if (this.shouldLog('warn')) {
      const { formatted, context: ctx } = this.formatMessage('warn', message, context);
      console.warn(formatted, ctx || '');
    }
  }

  /**
   * Info logging - general application flow
   */
  info(message, context = null) {
    if (this.shouldLog('info')) {
      const { formatted, context: ctx } = this.formatMessage('info', message, context);
      console.log(formatted, ctx || '');
    }
  }

  /**
   * Debug logging - development only by default
   */
  debug(message, context = null) {
    if (this.shouldLog('debug')) {
      const { formatted, context: ctx } = this.formatMessage('debug', message, context);
      console.log(formatted, ctx || '');
    }
  }

  /**
   * Trace logging - very verbose, development only
   */
  trace(message, context = null) {
    if (this.shouldLog('trace')) {
      const { formatted, context: ctx } = this.formatMessage('trace', message, context);
      console.log(formatted, ctx || '');
    }
  }

  /**
   * Component lifecycle logging
   */
  component(name, action, props = null) {
    this.debug(`Component ${name}: ${action}`, props);
  }

  /**
   * API request logging
   */
  api(method, endpoint, data = null) {
    this.debug(`API ${method} ${endpoint}`, data);
  }

  /**
   * State management logging
   */
  state(component, action, newState = null) {
    this.debug(`State ${component}: ${action}`, newState);
  }

  /**
   * User interaction logging
   */
  user(action, element = null, data = null) {
    this.debug(`User: ${action}`, { element, data });
  }

  /**
   * Performance timing
   */
  time(label) {
    if (this.shouldLog('debug')) {
      console.time(label);
    }
  }

  timeEnd(label) {
    if (this.shouldLog('debug')) {
      console.timeEnd(label);
    }
  }

  /**
   * Group logging for related operations
   */
  group(label) {
    if (this.shouldLog('debug')) {
      console.group(label);
    }
  }

  groupEnd() {
    if (this.shouldLog('debug')) {
      console.groupEnd();
    }
  }

  /**
   * Conditional logging based on environment
   */
  dev(message, context = null) {
    if (this.isDevelopment) {
      this.debug(`[DEV] ${message}`, context);
    }
  }

  /**
   * Form validation logging
   */
  validation(field, result, errors = null) {
    this.debug(`Validation ${field}: ${result}`, errors);
  }

  /**
   * Route navigation logging
   */
  navigation(from, to, params = null) {
    this.debug(`Navigation: ${from} → ${to}`, params);
  }

  /**
   * Error boundary logging
   */
  errorBoundary(error, errorInfo) {
    this.error('Error Boundary Caught Error', error, errorInfo);
  }
}

// Create singleton instance
const logger = new ClientLogger();

// Export both the class and instance
export default logger;
export { ClientLogger };