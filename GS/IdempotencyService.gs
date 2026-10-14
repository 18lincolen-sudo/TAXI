/**
 * Idempotency ledger for mutating API actions.
 *
 * The browser keeps the same key when a request is retried. GAS stores the
 * first successful response for a short period and returns it for duplicates.
 * This protects assignment, payment and ride completion from double clicks,
 * mobile retries and proxy retries.
 */
const IdempotencyService = {
  // CacheService is bounded and avoids filling the 500-property Script
  // Properties quota with one entry per browser command.
  TTL_MS: 6 * 60 * 60 * 1000,
  MAX_RESPONSE_LENGTH: 8000,
  ACTIONS: {
    createOrder: true,
    updateOrder: true,
    acceptRideByPhone: true,
    acceptByTelegramWebApp: true,
    completeOrder: true,
    markPayment: true,
    markPaymentCompleted: true,
    cancelOrder: true,
    registerDriverAndAssignOrder: true,
    registerDriverSelf: true,
    updateDriverProfile: true
  },

  _key: (action, requestId) => {
    const raw = `${String(action || '').trim()}:${String(requestId || '').trim()}`;
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
    return `IDEMP_${Utilities.base64EncodeWebSafe(digest).replace(/=+$/, '')}`;
  },

  _read: (key) => {
    try {
      const raw = CacheService.getScriptCache().get(key);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (!entry || !entry.createdAt || Date.now() - Number(entry.createdAt) > IdempotencyService.TTL_MS) {
        CacheService.getScriptCache().remove(key);
        return null;
      }
      return entry;
    } catch (e) {
      return null;
    }
  },

  _write: (key, action, requestId, responseText) => {
    if (!responseText || responseText.length > IdempotencyService.MAX_RESPONSE_LENGTH) return;
    try {
      CacheService.getScriptCache().put(key, JSON.stringify({
        action,
        requestId,
        createdAt: Date.now(),
        responseText
      }), Math.floor(IdempotencyService.TTL_MS / 1000));
    } catch (e) {
      Utils.log('WARN', 'Idempotency ledger write failed', { action, error: e.toString() });
    }
  },

  execute: (action, requestId, handler) => {
    const cleanId = String(requestId || '').trim();
    if (!cleanId || !IdempotencyService.ACTIONS[action]) return handler();

    const key = IdempotencyService._key(action, cleanId);
    const previous = IdempotencyService._read(key);
    if (previous && previous.responseText) {
      Utils.log('INFO', 'Idempotent request replayed', { action, requestId: cleanId });
      return ContentService.createTextOutput(previous.responseText)
        .setMimeType(ContentService.MimeType.JSON);
    }

    const response = handler();
    try {
      const responseText = response && typeof response.getContent === 'function'
        ? response.getContent()
        : '';
      if (responseText) IdempotencyService._write(key, action, cleanId, responseText);
    } catch (e) {
      Utils.log('WARN', 'Idempotency response capture failed', { action, error: e.toString() });
    }
    return response;
  },

  cleanup: () => {
    // CacheService expires entries automatically. Kept as a trigger-safe
    // hook so deployments can call cleanup without creating a new quota cost.
    return 0;
  }
};
