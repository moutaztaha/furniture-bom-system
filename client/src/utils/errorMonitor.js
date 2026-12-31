// Error monitoring utility for automatic error detection
class ErrorMonitor {
  constructor() {
    this.errors = [];
    this.warnings = [];
    this.isMonitoring = false;
    this.errorCallbacks = [];
    this.warningCallbacks = [];
  }

  // Start monitoring console errors and warnings
  startMonitoring() {
    if (this.isMonitoring) return;
    
    this.isMonitoring = true;
    
    // Store original console methods
    this.originalError = console.error;
    this.originalWarn = console.warn;
    this.originalLog = console.log;
    // Internal flag to suppress capture while dispatching callbacks
    this._suppressCapture = false;

    // Override console.error
    console.error = (...args) => {
      if (this._suppressCapture) {
        // Bypass monitoring to prevent recursive loops from callbacks
        return this.originalError.apply(console, args);
      }

      // Detect and downgrade specific AntD Input CSP warning to a warning instead of error
      try {
        const joinedMsg = args
          .map(a => (typeof a === 'string' ? a : (a && a.message ? a.message : '')))
          .join(' ');
        const isExtensionMessageError = joinedMsg && (
          joinedMsg.includes('A listener indicated an asynchronous response') ||
          joinedMsg.includes('message channel closed before a response was received')
        );
        if (isExtensionMessageError) {
          return this.originalError.apply(console, args);
        }
        if (joinedMsg && joinedMsg.includes('Warning: [antd: Input] When Input is focused')) {
          const warning = {
            type: 'warning',
            message: joinedMsg,
            timestamp: new Date().toISOString(),
            stack: new Error().stack
          };
          this.warnings.push(warning);
          this.notifyWarningCallbacks(warning);
          return this.originalWarn.apply(console, args);
        }
        // Detect and downgrade AntD Drawer deprecation warnings (bodyStyle/headerStyle)
        const isAntDDrawerDeprecation = joinedMsg && (
          joinedMsg.includes('Warning: [antd: Drawer] `bodyStyle` is deprecated') ||
          joinedMsg.includes('Warning: [antd: Drawer] `headerStyle` is deprecated')
        );
        if (isAntDDrawerDeprecation) {
          const warning = {
            type: 'warning',
            message: joinedMsg,
            timestamp: new Date().toISOString(),
            stack: new Error().stack
          };
          this.warnings.push(warning);
          this.notifyWarningCallbacks(warning);
          return this.originalWarn.apply(console, args);
        }
      } catch (_) {
        // noop: fall through to normal error handling
      }

      const error = {
        type: 'error',
        message: args.join(' '),
        timestamp: new Date().toISOString(),
        stack: new Error().stack
      };
      
      this.errors.push(error);
      this.notifyErrorCallbacks(error);
      
      // Call original console.error
      this.originalError.apply(console, args);
    };

    // Override console.warn
    console.warn = (...args) => {
      if (this._suppressCapture) {
        // Bypass monitoring to prevent recursive loops from callbacks
        return this.originalWarn.apply(console, args);
      }
      const warning = {
        type: 'warning',
        message: args.join(' '),
        timestamp: new Date().toISOString(),
        stack: new Error().stack
      };
      
      this.warnings.push(warning);
      this.notifyWarningCallbacks(warning);
      
      // Call original console.warn
      this.originalWarn.apply(console, args);
    };

    // Listen for unhandled promise rejections
    window.addEventListener('unhandledrejection', (event) => {
      const msg = event.reason?.message || String(event.reason || '');
      if (msg.includes('A listener indicated an asynchronous response') || msg.includes('message channel closed before a response was received')) {
        return;
      }
      const error = {
        type: 'unhandled_promise_rejection',
        message: event.reason?.message || event.reason,
        timestamp: new Date().toISOString(),
        stack: event.reason?.stack
      };
      
      this.errors.push(error);
      this.notifyErrorCallbacks(error);
    });

    // Listen for JavaScript errors
    window.addEventListener('error', (event) => {
      const filename = String(event.filename || '');
      const msg = String(event.message || '');
      if (filename.startsWith('chrome-extension://') || filename.startsWith('moz-extension://') || msg.includes('A listener indicated an asynchronous response')) {
        return;
      }
      const error = {
        type: 'javascript_error',
        message: event.message,
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        timestamp: new Date().toISOString(),
        stack: event.error?.stack
      };
      
      this.errors.push(error);
      this.notifyErrorCallbacks(error);
    });

    console.log('🔍 Error monitoring started');
  }

  // Stop monitoring
  stopMonitoring() {
    if (!this.isMonitoring) return;
    
    this.isMonitoring = false;
    
    // Restore original console methods
    console.error = this.originalError;
    console.warn = this.originalWarn;
    console.log = this.originalLog;
    
    console.log('🔍 Error monitoring stopped');
  }

  // Add callback for errors
  onError(callback) {
    this.errorCallbacks.push(callback);
  }

  // Add callback for warnings
  onWarning(callback) {
    this.warningCallbacks.push(callback);
  }

  // Notify error callbacks
  notifyErrorCallbacks(error) {
    this.errorCallbacks.forEach(callback => {
      try {
        // Suppress console capture while executing callbacks to avoid recursion
        this._suppressCapture = true;
        callback(error);
      } catch (e) {
        // Use original error to prevent infinite loops
        this.originalError('Error in error callback:', e);
      } finally {
        this._suppressCapture = false;
      }
    });
  }

  // Notify warning callbacks
  notifyWarningCallbacks(warning) {
    this.warningCallbacks.forEach(callback => {
      try {
        // Suppress console capture while executing callbacks to avoid recursion
        this._suppressCapture = true;
        callback(warning);
      } catch (e) {
        // Use original warn to prevent infinite loops
        this.originalWarn('Error in warning callback:', e);
      } finally {
        this._suppressCapture = false;
      }
    });
  }

  // Get all errors
  getErrors() {
    return [...this.errors];
  }

  // Get all warnings
  getWarnings() {
    return [...this.warnings];
  }

  // Get recent errors (last N)
  getRecentErrors(count = 10) {
    return this.errors.slice(-count);
  }

  // Get recent warnings (last N)
  getRecentWarnings(count = 10) {
    return this.warnings.slice(-count);
  }

  // Clear all errors and warnings
  clear() {
    this.errors = [];
    this.warnings = [];
  }

  // Get error summary
  getSummary() {
    return {
      totalErrors: this.errors.length,
      totalWarnings: this.warnings.length,
      recentErrors: this.getRecentErrors(5),
      recentWarnings: this.getRecentWarnings(5),
      isMonitoring: this.isMonitoring
    };
  }

  // Auto-fix common React/JavaScript errors
  autoFixSuggestions(error) {
    const message = error.message.toLowerCase();
    const suggestions = [];

    // Common import/export errors
    if (message.includes('is not exported')) {
      suggestions.push({
        type: 'import_fix',
        description: 'Check if the import is using correct syntax (default vs named import)',
        action: 'Review import statement and module exports'
      });
    }

    // useForm warnings
    if (message.includes('useform') && message.includes('not connected')) {
      suggestions.push({
        type: 'form_fix',
        description: 'Form instance not connected to Form component',
        action: 'Add form={form} prop to Form component or use Form.useWatch instead of form.getFieldValue'
      });
    }

    // Missing dependencies
    if (message.includes('module not found')) {
      suggestions.push({
        type: 'dependency_fix',
        description: 'Missing dependency or incorrect path',
        action: 'Check if package is installed or path is correct'
      });
    }

    return suggestions;
  }
}

// Create singleton instance
const errorMonitor = new ErrorMonitor();

export default errorMonitor;