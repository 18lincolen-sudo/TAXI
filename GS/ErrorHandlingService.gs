/**
 * GLOBAL ERROR HANDLING SERVICE
 * Provides centralized error handling, logging, and recovery patterns
 * 
 * Dependencies: Utils.gs, Config.gs
 * Features:
 * - Safe error wrapping for all functions
 * - Automatic logging and diagnostics
 * - Timing and performance tracking
 * - Fallback support
 * - Error recovery and circuit breaker
 */

const ErrorHandlingService = {
  /**
   * Internal circuit breaker storage
   * Tracks failing services to prevent cascading failures
   */
  _circuitBreakerState: {},

  /**
   * Wrapper function for safe execution with automatic error handling
   * @param {string} functionName - Name of the function being executed
   * @param {Function} callback - The function to execute safely
   * @param {Object} options - Configuration options
   *   - fallbackValue: Value to return if function fails
   *   - logLevel: 'DEBUG'|'INFO'|'WARN'|'ERROR' (default: 'ERROR')
   *   - timeout: Execution timeout in ms (0 = no timeout)
   *   - retries: Number of retry attempts (default: 0)
   *   - circuitBreaker: Enable circuit breaker (default: true)
   * @return {*} Result from callback or fallbackValue
   */
  withErrorHandling: (functionName, callback, options = {}) => {
    const {
      fallbackValue = null,
      logLevel = 'ERROR',
      timeout = 0,
      retries = 0,
      circuitBreaker = true
    } = options;

    const startTime = Date.now();
    let lastError = null;

    // Check circuit breaker
    if (circuitBreaker) {
      const breaker = ErrorHandlingService._circuitBreakerState[functionName];
      if (breaker && breaker.status === 'OPEN') {
        const timeSinceLastFailure = Date.now() - breaker.lastFailureTime;
        if (timeSinceLastFailure < 60000) { // 1 minute cooldown
          const error = `Circuit breaker OPEN for ${functionName}. Service temporarily unavailable.`;
          Utils.log('WARN', error, { functionName, timeSinceLastFailure });
          return fallbackValue;
        } else {
          // Try half-open state
          breaker.status = 'HALF_OPEN';
        }
      }
    }

    // Retry loop
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      try {
        // Apply timeout if specified
        if (timeout > 0) {
          return ErrorHandlingService._executeWithTimeout(callback, timeout, functionName);
        }

        const result = callback();
        const duration = Date.now() - startTime;

        // Log success
        if (logLevel !== 'SILENT') {
          Utils.log('DEBUG', `${functionName} succeeded`, {
            duration,
            attempt,
            totalAttempts: retries + 1
          });
        }

        // Reset circuit breaker on success
        if (circuitBreaker && ErrorHandlingService._circuitBreakerState[functionName]) {
          ErrorHandlingService._circuitBreakerState[functionName].status = 'CLOSED';
          ErrorHandlingService._circuitBreakerState[functionName].failureCount = 0;
        }

        return result;
      } catch (error) {
        lastError = error;
        const duration = Date.now() - startTime;

        if (attempt <= retries) {
          // Exponential backoff for retries
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
          const jitter = Math.random() * 500;
          Utilities.sleep(delay + jitter);
        }
      }
    }

    // All attempts failed
    const duration = Date.now() - startTime;

    // Update circuit breaker
    if (circuitBreaker) {
      if (!ErrorHandlingService._circuitBreakerState[functionName]) {
        ErrorHandlingService._circuitBreakerState[functionName] = {
          status: 'CLOSED',
          failureCount: 0,
          lastFailureTime: Date.now()
        };
      }

      ErrorHandlingService._circuitBreakerState[functionName].failureCount++;
      ErrorHandlingService._circuitBreakerState[functionName].lastFailureTime = Date.now();

      if (ErrorHandlingService._circuitBreakerState[functionName].failureCount >= 3) {
        ErrorHandlingService._circuitBreakerState[functionName].status = 'OPEN';
      }
    }

    // Log error
    const errorMessage = lastError ? lastError.toString() : 'Unknown error';
    Utils.log(logLevel, `${functionName} failed after ${retries + 1} attempts`, {
      error: errorMessage,
      duration,
      attempts: retries + 1,
      stack: lastError ? lastError.stack : 'No stack trace'
    });

    return fallbackValue;
  },

  /**
   * Execute a function with timeout protection
   * @private
   */
  _executeWithTimeout: (callback, timeoutMs, functionName) => {
    // Note: Google Apps Script doesn't have true async/timeout capability
    // This is a best-effort approach using Utilities.sleep
    const startTime = Date.now();
    const result = callback();
    const duration = Date.now() - startTime;

    if (duration > timeoutMs) {
      Utils.log('WARN', `${functionName} exceeded timeout`, {
        timeout: timeoutMs,
        actual: duration
      });
    }

    return result;
  },

  /**
   * Normalize error objects to consistent format
   * Handles strings, Error objects, and complex objects
   * @param {*} error - The error to normalize
   * @return {Object} Normalized error object
   */
  normalizeError: (error) => {
    let normalized = {
      type: 'UnknownError',
      message: 'An unknown error occurred',
      stack: '',
      originalType: typeof error
    };

    if (error instanceof Error) {
      normalized.type = error.constructor.name;
      normalized.message = error.message;
      normalized.stack = error.stack || '';
    } else if (typeof error === 'string') {
      normalized.message = error;
      normalized.type = 'StringError';
    } else if (typeof error === 'object' && error !== null) {
      normalized.message = error.message || JSON.stringify(error).substring(0, 200);
      normalized.type = error.type || 'ObjectError';
      normalized.details = error;
    }

    return normalized;
  },

  /**
   * Safely stringify objects without breaking on circular references
   * Handles undefined, functions, and large objects
   * @param {*} obj - Object to stringify
   * @param {number} maxDepth - Maximum nesting depth
   * @return {string} Safe JSON string
   */
  safeStringify: (obj, maxDepth = 3) => {
    if (obj === null || obj === undefined) {
      return String(obj);
    }

    if (typeof obj !== 'object') {
      return String(obj);
    }

    try {
      const cache = [];
      let depth = 0;

      const replacer = (key, value) => {
        // Track depth
        if (typeof value === 'object' && value !== null) {
          depth++;
          if (depth > maxDepth) {
            return '[Object - depth exceeded]';
          }

          // Detect circular references
          if (cache.indexOf(value) !== -1) {
            return '[Circular Reference]';
          }
          cache.push(value);
        }

        // Handle functions
        if (typeof value === 'function') {
          return '[Function]';
        }

        // Handle errors
        if (value instanceof Error) {
          return {
            type: value.constructor.name,
            message: value.message,
            stack: value.stack ? value.stack.substring(0, 500) : ''
          };
        }

        return value;
      };

      const result = JSON.stringify(obj, replacer, 2);
      return result.length > 10000 ? result.substring(0, 10000) + '...' : result;
    } catch (e) {
      // Fallback for stringification failure
      return `[Stringify failed: ${e.toString()}]`;
    }
  },

  /**
   * Format log entry to standard structure
   * @param {Object} entry - Log entry object
   * @return {Object} Formatted log entry
   */
  formatLogEntry: (entry) => {
    const now = new Date().toISOString();

    return {
      level: entry.level || 'INFO',
      action: entry.action || 'unknown',
      service: entry.service || 'system',
      success: entry.success !== undefined ? entry.success : null,
      errorMessage: entry.errorMessage || '',
      stack: entry.stack || '',
      latencyMs: entry.latencyMs || 0,
      payload: ErrorHandlingService.safeStringify(entry.payload || {}),
      timestamp: entry.timestamp || now,
      requestId: entry.requestId || '',
      userId: entry.userId || Session.getEffectiveUser().getEmail(),
      scriptVersion: SCRIPT_VERSION || 'unknown'
    };
  },

  /**
   * Write structured log to Logs sheet
   * @param {Object} logEntry - Formatted log entry
   */
  writeStructuredLog: (logEntry) => {
    try {
      const ss = Utils.getSS();
      let sheet = ss.getSheetByName('STRUCTURED_LOGS');

      if (!sheet) {
        sheet = ss.insertSheet('STRUCTURED_LOGS');
        const headers = [
          'timestamp',
          'level',
          'action',
          'service',
          'success',
          'error_message',
          'latency_ms',
          'request_id',
          'user_id',
          'payload'
        ];
        sheet.appendRow(headers);
        sheet.getRange(1, 1, 1, headers.length)
          .setFontWeight('bold')
          .setBackground('#FF6B6B')
          .setFontColor('#FFFFFF');
        sheet.setFrozenRows(1);
      }

      // Append log row
      const row = [
        logEntry.timestamp,
        logEntry.level,
        logEntry.action,
        logEntry.service,
        logEntry.success,
        logEntry.errorMessage,
        logEntry.latencyMs,
        logEntry.requestId,
        logEntry.userId,
        logEntry.payload
      ];

      sheet.appendRow(row);

      // Trim old logs (keep last 5000 entries)
      const maxRows = 5000;
      const lastRow = sheet.getLastRow();
      if (lastRow > maxRows + 1) {
        sheet.deleteRows(2, lastRow - maxRows);
      }
    } catch (e) {
      // Log to console as fallback
      console.error('Failed to write structured log:', e);
    }
  },

  /**
   * Circuit breaker status information
   * @return {Object} Current state of all circuit breakers
   */
  getCircuitBreakerStatus: () => {
    const status = {};
    Object.entries(ErrorHandlingService._circuitBreakerState).forEach(([serviceName, state]) => {
      status[serviceName] = {
        status: state.status,
        failureCount: state.failureCount,
        lastFailureTime: new Date(state.lastFailureTime).toISOString(),
        timeSinceLastFailure: Date.now() - state.lastFailureTime
      };
    });
    return status;
  },

  /**
   * Reset circuit breaker for a specific service
   * @param {string} serviceName - Name of service to reset
   */
  resetCircuitBreaker: (serviceName) => {
    if (ErrorHandlingService._circuitBreakerState[serviceName]) {
      ErrorHandlingService._circuitBreakerState[serviceName].status = 'CLOSED';
      ErrorHandlingService._circuitBreakerState[serviceName].failureCount = 0;
    }
  },

  /**
   * Reset all circuit breakers
   */
  resetAllCircuitBreakers: () => {
    Object.keys(ErrorHandlingService._circuitBreakerState).forEach(serviceName => {
      ErrorHandlingService.resetCircuitBreaker(serviceName);
    });
    Utils.log('INFO', 'All circuit breakers reset');
  }
};
