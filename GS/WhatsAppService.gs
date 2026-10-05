/**
 * WHATSAPP HARDENING SERVICE
 * Robust WhatsApp messaging with comprehensive error handling and recovery
 * 
 * Dependencies: Utils.gs, Config.gs, ErrorHandlingService.gs
 * Features:
 * - Phone number validation and normalization
 * - Automatic retry with exponential backoff
 * - Timeout protection
 * - Template error detection
 * - Rate limit detection and handling
 * - Token expiry detection
 * - Message delivery tracking
 * - Safe failure without breaking order flow
 */

const WhatsAppService = {
  /**
   * Phone number validation for WhatsApp
   * Ensures 10-digit Israeli format or valid international format
   * @param {string} phone - Phone number to validate
   * @return {boolean} True if valid for WhatsApp
   */
  isValidPhoneNumber: (phone) => {
    if (!phone) return false;

    const normalized = Utils.normalizePhone(String(phone));

    // Israeli number format: 0XXXXXXXXX (10 digits starting with 0)
    if (/^0[2-9]\d{7,8}$/.test(normalized)) {
      return true;
    }

    // Allow 9-digit 5XX numbers (mobile)
    if (/^05\d{8}$/.test(normalized)) {
      return true;
    }

    return false;
  },

  /**
   * Validate phone number and provide recommendations
   * @param {string} phone - Phone number to validate
   * @return {Object} { valid, normalized, issues, recommendations }
   */
  validatePhoneNumber: (phone) => {
    const result = {
      valid: false,
      normalized: '',
      issues: [],
      recommendations: []
    };

    if (!phone) {
      result.issues.push('Phone number is empty');
      result.recommendations.push('Provide a valid phone number');
      return result;
    }

    const normalized = Utils.normalizePhone(String(phone));
    result.normalized = normalized;

    // Check format
    if (!/^\d+$/.test(normalized)) {
      result.issues.push('Phone number contains non-digit characters');
    }

    if (normalized.length < 9) {
      result.issues.push('Phone number too short');
      result.recommendations.push('Israeli numbers should be at least 9 digits');
    }

    if (normalized.length > 15) {
      result.issues.push('Phone number too long');
    }

    // Check if it's a valid Israeli number
    if (!/^0[2-9]\d{7,8}$/.test(normalized) && !/^05\d{8}$/.test(normalized)) {
      result.issues.push('Phone number does not match Israeli format');
      result.recommendations.push('Use format: 05XXXXXXXX or 02-XXXXXXXX');
    }

    result.valid = result.issues.length === 0;
    return result;
  },

  /**
   * Detect error types in WhatsApp API responses
   * @private
   * @param {number} statusCode - HTTP status code
   * @param {string} responseBody - Response body
   * @param {string} errorMessage - Error message (if any)
   * @return {Object} Error classification
   */
  _classifyError: (statusCode, responseBody = '', errorMessage = '') => {
    const classification = {
      statusCode,
      type: 'UNKNOWN',
      retryable: false,
      message: errorMessage || '',
      cause: '',
      resolution: ''
    };

    // Combine error message from body and message param
    const fullError = (responseBody + errorMessage).toLowerCase();

    // Status code based classification
    if (statusCode === 401) {
      classification.type = 'INVALID_TOKEN';
      classification.cause = 'API token is invalid or expired';
      classification.resolution = 'Update BRIDGE_API_KEY in Settings';
    } else if (statusCode === 403) {
      classification.type = 'FORBIDDEN';
      classification.cause = 'Access denied';
      classification.resolution = 'Check if token has WhatsApp permission';
    } else if (statusCode === 429) {
      classification.type = 'RATE_LIMITED';
      classification.retryable = true;
      classification.cause = 'Too many requests in short time';
      classification.resolution = 'Wait before retrying. Contact support if quota limits are low.';
    } else if (statusCode === 400) {
      classification.type = 'BAD_REQUEST';
      classification.cause = 'Invalid request parameters';

      if (fullError.includes('invalid phone') || fullError.includes('invalid_phone')) {
        classification.type = 'INVALID_PHONE';
        classification.cause = 'Phone number is invalid for WhatsApp';
        classification.resolution = 'Validate phone number format (must be 10 digits)';
      } else if (fullError.includes('template') || fullError.includes('invalid_template')) {
        classification.type = 'INVALID_TEMPLATE';
        classification.cause = 'Template ID or parameters invalid';
        classification.resolution = 'Verify template name and parameters';
      } else if (fullError.includes('message_too_long')) {
        classification.type = 'MESSAGE_TOO_LONG';
        classification.cause = 'Message exceeds WhatsApp size limit';
        classification.resolution = 'Shorten the message (max ~4096 chars)';
      }
    } else if (statusCode === 500 || statusCode === 502 || statusCode === 503) {
      classification.type = 'SERVER_ERROR';
      classification.retryable = true;
      classification.cause = 'WhatsApp/Bridge server error';
      classification.resolution = 'Retry after a short delay';
    } else if (statusCode === 504) {
      classification.type = 'TIMEOUT';
      classification.retryable = true;
      classification.cause = 'Request timed out';
      classification.resolution = 'Retry with increased timeout';
    } else if (statusCode === 410) {
      classification.type = 'PHONE_INVALID';
      classification.cause = 'Phone number not registered with WhatsApp';
      classification.resolution = 'Verify phone number is correct and registered';
    }

    // Content-based error detection
    if (fullError.includes('quota') || fullError.includes('limit')) {
      classification.type = 'QUOTA_EXCEEDED';
      classification.retryable = false;
      classification.cause = 'Message quota exceeded for this period';
      classification.resolution = 'Wait until next billing period or upgrade plan';
    }

    if (fullError.includes('expired')) {
      classification.type = 'TOKEN_EXPIRED';
      classification.retryable = false;
      classification.cause = 'API token has expired';
      classification.resolution = 'Refresh API token in Settings';
    }

    if (fullError.includes('unregistered') || fullError.includes('not registered')) {
      classification.type = 'UNREGISTERED_USER';
      classification.retryable = false;
      classification.cause = 'User not registered with WhatsApp';
      classification.resolution = 'Verify phone number and try again later';
    }

    return classification;
  },

  /**
   * Send WhatsApp message with full error handling and retry logic
   * Safe failure - returns success flag but never throws
   * @param {string} phoneNumber - Recipient phone number
   * @param {string} message - Message text
   * @param {Object} settings - Settings object
   * @param {Object} options - Additional options
   *   - maxRetries: Number of retry attempts
   *   - timeout: Timeout in ms
   *   - context: Context info for logging
   * @return {Object} { ok, messageId, statusCode, error, errorType, details, retried }
   */
  sendMessage: (recipient, message, settings, options = {}) => {
    const {
      maxRetries = 2,
      timeout = 5000,
      context = {}
    } = options;

    const result = {
      ok: false,
      messageId: null,
      statusCode: 0,
      error: null,
      errorType: null,
      details: {},
      retried: 0,
      testedAt: new Date().toISOString()
    };

    const companyName = String((settings && settings.COMPANY_NAME) || '').trim();
    const originalMessage = String(message || '');
    const messageText = companyName && !originalMessage.includes(companyName)
      ? `${originalMessage}\n\n${companyName}`
      : originalMessage;

    if (!recipient || String(recipient).trim().length === 0) {
      result.error = 'Recipient not provided';
      result.errorType = 'NO_RECIPIENT';
      return result;
    }

    const normalizedRecipient = String(recipient).trim();
    const isJid = normalizedRecipient.includes('@');
    let target = normalizedRecipient;

    if (!isJid) {
      const phoneValidation = WhatsAppService.validatePhoneNumber(normalizedRecipient);
      if (!phoneValidation.valid) {
        result.error = 'Invalid phone number: ' + phoneValidation.issues.join(', ');
        result.errorType = 'INVALID_PHONE';
        result.details = phoneValidation;

        Utils.log('WARN', 'WhatsApp: Invalid phone number', {
          recipient: normalizedRecipient,
          normalized: phoneValidation.normalized,
          issues: phoneValidation.issues
        });

        return result;
      }
      target = phoneValidation.normalized;
    }

    if (!messageText || messageText.trim().length === 0) {
      result.error = 'Message is empty';
      result.errorType = 'EMPTY_MESSAGE';
      return result;
    }

    if (messageText.length > 4096) {
      result.error = 'Message exceeds maximum length (4096 characters)';
      result.errorType = 'MESSAGE_TOO_LONG';
      return result;
    }

    let lastError = null;
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        const response = WhatsAppService._sendRawMessage(
          target,
          messageText,
          settings,
          timeout,
          { isJid, role: context.role || 'dispatcher' }
        );

        result.statusCode = response.statusCode;

        if (response.ok) {
          result.ok = true;
          result.messageId = response.messageId;
          result.details = response.details;

          Utils.log('DEBUG', 'WhatsApp message sent successfully', {
            recipient: target,
            messageId: response.messageId,
            attempts: attempt,
            ...context
          });

          return result;
        }

        lastError = response;
        const errorClass = WhatsAppService._classifyError(
          response.statusCode,
          response.responseBody,
          response.errorMessage
        );

        result.errorType = errorClass.type;
        result.error = errorClass.message || response.errorMessage;

        if (attempt < maxRetries + 1 && errorClass.retryable) {
          const baseDelay = 500;
          const exponentialDelay = baseDelay * Math.pow(2, attempt - 1);
          const jitter = Math.random() * 500;
          const delay = Math.min(exponentialDelay + jitter, 5000);

          Utils.log('INFO', `WhatsApp send failed, retrying (attempt ${attempt}/${maxRetries + 1})`, {
            errorType: errorClass.type,
            statusCode: response.statusCode,
            delay,
            cause: errorClass.cause,
            recipient: target,
            ...context
          });

          Utilities.sleep(delay);
          result.retried = attempt;
        } else {
          Utils.log('WARN', `WhatsApp send failed (non-retryable or max retries)`, {
            errorType: errorClass.type,
            statusCode: response.statusCode,
            attempts: attempt,
            cause: errorClass.cause,
            resolution: errorClass.resolution,
            recipient: target,
            ...context
          });

          return result;
        }
      } catch (e) {
        lastError = e;
        const delay = 500 * Math.pow(2, attempt - 1);

        Utils.log('ERROR', `WhatsApp send exception (attempt ${attempt})`, {
          exception: e.toString(),
          stack: e.stack,
          recipient: target,
          ...context
        });

        if (attempt < maxRetries + 1) {
          Utilities.sleep(delay);
          result.retried = attempt;
        } else {
          result.error = e.toString();
          result.errorType = 'EXCEPTION';
          return result;
        }
      }
    }

    result.error = lastError?.errorMessage || 'All retry attempts failed';
    result.statusCode = lastError?.statusCode || 0;
    return result;
  },

  /**
   * Send raw message to WhatsApp bridge
   * @private
   */
  _sendRawMessage: (recipient, message, settings, timeout, options = {}) => {
    const bridgeUrls = Utils.getWhatsAppUrls(settings);
    const bridgeKey = Utils.getSecret('BRIDGE_API_KEY') || settings['BRIDGE_API_KEY'];
    const { isJid = false, role = 'dispatcher' } = options;

    if (!bridgeUrls || bridgeUrls.length === 0) {
      return {
        ok: false,
        statusCode: 0,
        errorMessage: 'No bridge URLs configured',
        responseBody: ''
      };
    }

    if (!bridgeKey || bridgeKey.length < 5) {
      return {
        ok: false,
        statusCode: 0,
        errorMessage: 'Bridge API key not configured',
        responseBody: ''
      };
    }

    const jid = isJid ? recipient : Utils.PhoneFormatter.toWhatsappJid(recipient, false);
    if (!jid) {
      return {
        ok: false,
        statusCode: 0,
        errorMessage: 'Invalid WhatsApp recipient',
        responseBody: ''
      };
    }

    const senderRole = ['dispatcher', 'driver', 'passenger'].includes(String(role)) ? String(role) : 'dispatcher';
    const payload = {
      jid,
      text: message,
      role: senderRole,
      requestId: `req_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`
    };

    for (const bridgeUrl of bridgeUrls) {
      try {
        const url = `${bridgeUrl}/new-order`;
        const response = UrlFetchApp.fetch(url, {
          method: 'POST',
          contentType: 'application/json',
          headers: { 'x-api-key': bridgeKey },
          payload: JSON.stringify(payload),
          muteHttpExceptions: true,
          timeout
        });

        const statusCode = response.getResponseCode();
        const responseBody = response.getContentText();

        if (statusCode === 200) {
          try {
            const json = JSON.parse(responseBody);

            if (json.success !== undefined) {
              if (!json.details || json.details.length === 0) {
                return {
                  ok: true,
                  statusCode: 200,
                  messageId: payload.requestId,
                  details: { bridge: bridgeUrl }
                };
              }
              const failures = json.details.filter(d => d && d.ok === false);
              if (failures.length > 0) {
                return {
                  ok: false,
                  statusCode: 200,
                  errorMessage: failures.map(f => f.error || 'Failed').join('; '),
                  responseBody: JSON.stringify(failures)
                };
              }
              const firstOk = json.details[0];
              return {
                ok: true,
                statusCode: 200,
                messageId: firstOk?.id || payload.requestId,
                details: { bridge: bridgeUrl }
              };
            } else if (json.ok) {
              return {
                ok: true,
                statusCode: 200,
                messageId: json.messageId || payload.requestId,
                details: { bridge: bridgeUrl }
              };
            }

            return {
              ok: false,
              statusCode: 200,
              errorMessage: json.error || 'Bridge returned unsuccessful response',
              responseBody
            };
          } catch (parseError) {
            return {
              ok: false,
              statusCode: 200,
              errorMessage: 'Invalid JSON response from bridge',
              responseBody: responseBody.substring(0, 500)
            };
          }
        }

        Utils.log('DEBUG', `Bridge ${bridgeUrl} returned ${statusCode}`, {
          statusCode,
          preview: responseBody.substring(0, 100)
        });

        if (statusCode === 401 || statusCode === 403) {
          return {
            ok: false,
            statusCode,
            errorMessage: 'Authentication failed with bridge',
            responseBody
          };
        }
      } catch (e) {
        Utils.log('DEBUG', `Bridge fetch error for ${bridgeUrl}`, {
          error: e.toString()
        });
      }
    }

    return {
      ok: false,
      statusCode: 0,
      errorMessage: 'All bridge endpoints failed',
      responseBody: ''
    };
  },

  /**
   * Broadcast message to multiple recipients
   * Returns array of results, continues on individual failures
   * @param {Array<string>} phoneNumbers - Array of phone numbers
   * @param {string} message - Message to send
   * @param {Object} settings - Settings object
   * @return {Object} { totalCount, successCount, failureCount, results }
   */
  broadcastMessage: (phoneNumbers, message, settings) => {
    if (!Array.isArray(phoneNumbers)) {
      return {
        ok: false,
        error: 'phoneNumbers must be an array'
      };
    }

    const results = {
      totalCount: phoneNumbers.length,
      successCount: 0,
      failureCount: 0,
      details: []
    };

    phoneNumbers.forEach((phone, index) => {
      try {
        const result = WhatsAppService.sendMessage(phone, message, settings, {
          context: { broadcastIndex: index, totalBroadcast: phoneNumbers.length }
        });

        if (result.ok) {
          results.successCount++;
        } else {
          results.failureCount++;
        }

        results.details.push({
          phone,
          ok: result.ok,
          messageId: result.messageId,
          error: result.error,
          errorType: result.errorType
        });
      } catch (e) {
        results.failureCount++;
        results.details.push({
          phone,
          ok: false,
          error: e.toString(),
          errorType: 'EXCEPTION'
        });
      }
    });

    Utils.log('INFO', 'WhatsApp broadcast completed', {
      totalCount: results.totalCount,
      successCount: results.successCount,
      failureCount: results.failureCount
    });

    return results;
  },

  /**
   * Get WhatsApp service health status
   * @param {Object} settings - Settings object
   * @return {Object} Health status
   */
  getHealthStatus: (settings) => {
    const status = {
      bridgeConfigured: false,
      bridgeUrls: [],
      apiKeyConfigured: false,
      details: {}
    };

    const bridgeUrls = Utils.getWhatsAppUrls(settings);
    const apiKey = Utils.getSecret('BRIDGE_API_KEY') || settings['BRIDGE_API_KEY'];

    status.bridgeUrls = bridgeUrls;
    status.bridgeConfigured = bridgeUrls.length > 0;
    status.apiKeyConfigured = apiKey && apiKey.length > 5;

    return status;
  }
};
