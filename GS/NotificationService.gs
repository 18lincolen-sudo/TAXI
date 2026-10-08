/**
 * NOTIFICATION & BOT SERVICE
 * Consolidated WhatsApp, Telegram, and Bot logic.
 */

const ArchitectureSwitch = {
  ENABLE_FIREBASE_SYNC: true,
  USE_FIREBASE_REALTIME_DB: true,
  ENABLE_AUTO_ARCHIVE: false,
  ENABLE_BATCH_WRITES: true,
  ENABLE_NOTIFICATION_QUEUE: true,  // Queue bridge messages when offline

  isEnabled: (feature) => {
    try {
      const propKey = `ARCH_${feature}`;
      const propVal = PropertiesService.getScriptProperties().getProperty(propKey);
      if (propVal !== null) return propVal === 'true';
    } catch(e) {}
    return ArchitectureSwitch[feature] === true;
  },

  getActiveOrderSource: () => {
    return ArchitectureSwitch.isEnabled('USE_FIREBASE_REALTIME_DB') ? 'FIREBASE' : 'SHEETS';
  }
};

/**
 * Notification Queue - persists failed bridge messages to a sheet
 * so they can be retried at the end of each trigger cycle.
 */
const NotificationQueue = {
  SHEET_NAME: 'NotificationQueue',
  HEADERS: ['created_at', 'order_id', 'channel', 'target', 'message', 'retry_count', 'last_error', 'job_type', 'payload_json', 'queue_id', 'status', 'last_attempt_at', 'next_attempt_at'],

  _ensureSheet: () => {
    const ss = Utils.getSS();
    let sheet = ss.getSheetByName(NotificationQueue.SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(NotificationQueue.SHEET_NAME);
      sheet.appendRow(NotificationQueue.HEADERS);
      sheet.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#f3f3f3');
      sheet.setFrozenRows(1);
    } else {
      Utils.ensureHeaders(NotificationQueue.SHEET_NAME, NotificationQueue.HEADERS);
    }
    return sheet;
  },

  /**
   * Enqueue a failed notification for later retry
   */
  enqueue: (orderId, channel, target, message, error) => {
    if (!ArchitectureSwitch.isEnabled('ENABLE_NOTIFICATION_QUEUE')) return;
    try {
      const sheet = NotificationQueue._ensureSheet();
      sheet.appendRow([Utils.now(), orderId, channel, target, message, 0, error || 'Unknown', '', '', Utilities.getUuid(), 'pending', '', new Date()]);
      Utils.log("INFO", "NotificationQueue: Enqueued", { orderId, channel, target });
      return { ok: true };
    } catch (e) {
      try {
        const fallbackItem = { type: 'channel_notification', orderId, channel, target, message, attempts: 0, queuedAt: Date.now(), lastError: e.toString() };
        const key = `CHANNEL_NOTIFICATION_QUEUE_${Utilities.getUuid()}`;
        PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(fallbackItem));
        Utils.log('WARN', 'NotificationQueue: Channel stored in ScriptProperties fallback', { orderId, channel, key });
        return { ok: true, backend: 'script_properties' };
      } catch (fallbackError) {
        Utils.log("ERROR", "NotificationQueue: Enqueue and fallback failed", { error: e.toString(), fallbackError: fallbackError.toString() });
        return { ok: false, error: `${e}; ${fallbackError}` };
      }
    }
  },

  /** Sheet-backed fallback for durable action jobs when ScriptProperties is full/unavailable. */
  enqueueAction: (jobType, payload, error) => {
    try {
      const sheet = NotificationQueue._ensureSheet();
      const orderId = String(payload && (payload.orderId || payload.order_id || (payload.order && (payload.order.order_id || payload.order.orderId))) || '');
      sheet.appendRow([Utils.now(), orderId, `action:${jobType}`, '', '', 0, error || '', jobType, JSON.stringify(payload || {}), Utilities.getUuid(), 'pending', '', new Date()]);
      Utils.log('WARN', 'NotificationQueue: Action stored in sheet fallback', { orderId, jobType });
      return { ok: true, backend: 'sheet' };
    } catch (e) {
      Utils.log('ERROR', 'NotificationQueue: Action fallback enqueue failed', { jobType, error: e.toString() });
      return { ok: false, error: e.toString() };
    }
  },

  /**
   * Process all queued notifications - called at the end of triggers
   */
  flushQueue: () => {
    if (!ArchitectureSwitch.isEnabled('ENABLE_NOTIFICATION_QUEUE')) return 0;
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(1000)) return 0;
    const batchLimit = 5;
    const claims = [];
    let sheet;
    let headers;
    let col;
    try {
      sheet = NotificationQueue._ensureSheet();
      headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      col = name => headers.indexOf(name);
      const data = sheet.getDataRange().getValues();
      if (data.length <= 1) return 0;
      const now = Date.now();
      for (let i = 1; i < data.length && claims.length < batchLimit; i++) {
        const row = data[i];
        const rowNumber = i + 1;
        const retryCount = Number(row[col('retry_count')]) || 0;
        const status = String(row[col('status')] || 'pending').toLowerCase();
        const nextAttemptAt = row[col('next_attempt_at')] ? new Date(row[col('next_attempt_at')]).getTime() : 0;
        const lastAttemptAt = row[col('last_attempt_at')] ? new Date(row[col('last_attempt_at')]).getTime() : 0;
        const staleClaim = status === 'inflight' && now - lastAttemptAt > 5 * 60 * 1000;
        if (retryCount >= 3 || status === 'failed' || (status === 'inflight' && !staleClaim) || nextAttemptAt > now) continue;

        const queueId = String(row[col('queue_id')] || Utilities.getUuid());
        sheet.getRange(rowNumber, col('queue_id') + 1).setValue(queueId);
        sheet.getRange(rowNumber, col('status') + 1).setValue('inflight');
        sheet.getRange(rowNumber, col('last_attempt_at') + 1).setValue(new Date(now));
        claims.push({ queueId, retryCount, row: row.slice() });
      }
    } catch (e) {
      Utils.log('ERROR', 'NotificationQueue: Claim failed', e.toString());
      return 0;
    } finally {
      try { lock.releaseLock(); } catch (e) {}
    }

    let processed = 0;
    const settings = SettingsService.getMap();
    claims.forEach(claim => {
      const row = claim.row;
      const jobTypeIndex = col('job_type');
      const payloadIndex = col('payload_json');
      const item = {
        orderId: String(row[col('order_id')] || '').trim(),
        channel: String(row[col('channel')] || '').trim(),
        target: String(row[col('target')] || '').trim(),
        message: String(row[col('message')] || '').trim()
      };
      let success = false;
      let lastError = 'Unsupported queued notification';
      try {
        const jobType = jobTypeIndex >= 0 ? String(row[jobTypeIndex] || '').trim() : '';
        if (jobType && payloadIndex >= 0) {
          const payload = JSON.parse(String(row[payloadIndex] || '{}'));
          const result = NotificationQueue._dispatchAction(jobType, payload, settings);
          success = !!(result && result.ok);
          lastError = result && result.error || lastError;
        } else {
          const result = NotificationQueue._sendQueuedChannel(item, settings);
          success = !!(result && result.ok);
          lastError = result && result.error || lastError;
        }
      } catch (e) { lastError = e.toString(); }

      const finalizeLock = LockService.getScriptLock();
      if (!finalizeLock.tryLock(1000)) {
        Utils.log('WARN', 'NotificationQueue: Could not finalize claimed row; stale-claim recovery will retry', { queueId: claim.queueId });
        return;
      }
      try {
        const current = sheet.getDataRange().getValues();
        const queueIdIndex = col('queue_id');
        const currentIndex = current.findIndex((values, index) => index > 0 && String(values[queueIdIndex] || '') === claim.queueId);
        if (currentIndex < 1) return;
        const rowNumber = currentIndex + 1;
        if (success) {
          sheet.deleteRow(rowNumber);
          processed++;
          Utils.log('INFO', 'NotificationQueue: Retried successfully', { orderId: item.orderId, channel: item.channel, queueId: claim.queueId });
        } else {
          const attempts = claim.retryCount + 1;
          const failed = attempts >= 3;
          const delayMs = Math.min(15 * 60 * 1000, 30 * 1000 * Math.pow(2, Math.min(attempts - 1, 5)));
          sheet.getRange(rowNumber, col('retry_count') + 1).setValue(attempts);
          sheet.getRange(rowNumber, col('last_error') + 1).setValue(String(lastError || 'Retry failed').slice(0, 500));
          sheet.getRange(rowNumber, col('status') + 1).setValue(failed ? 'failed' : 'pending');
          sheet.getRange(rowNumber, col('next_attempt_at') + 1).setValue(failed ? '' : new Date(Date.now() + delayMs));
          Utils.log('WARN', 'NotificationQueue: Retry failed', { orderId: item.orderId, channel: item.channel, attempts, failed, error: lastError });
        }
      } catch (e) {
        Utils.log('ERROR', 'NotificationQueue: Finalize failed', { queueId: claim.queueId, error: e.toString() });
      } finally {
        try { finalizeLock.releaseLock(); } catch (e) {}
      }
    });
    return processed;
  },

  _dispatchAction: (jobType, payload, settings) => {
    if (jobType === 'post_create') {
      const pickupDate = payload.pickupDate ? new Date(payload.pickupDate) : null;
      const result = OrderService._executePostCreateActions(payload.orderId, payload.payload || {}, pickupDate, payload.priceVal, payload.pricingRes || null, settings);
      // _executePostCreateActions records total delivery failure as NOTIFICATION_FAILED;
      // that order-level retry path owns subsequent attempts and avoids duplicate broadcasts.
      return result && result.ok ? result : { ok: true, deferredToOrderRetry: true };
    }
    if (jobType === 'assignment') {
      const result = NotificationService.sendDriverAssignment(payload.driver || {}, payload.order || {}, settings);
      if (result && result.ok) NotificationService.sendOrderTakenInGroup(payload.driver || {}, payload.order || {}, settings);
      return result;
    }
    if (jobType === 'payment_driver') return NotificationService.sendPaymentApproved(payload.order || {}, payload.driver || {}, settings);
    if (jobType === 'payment_customer') return NotificationService.sendToCustomer(payload.order || {}, payload.driver || {}, settings);
    if (jobType === 'completion_driver') return NotificationService.sendRideCompleted(payload.order || {}, payload.driver || {}, settings);
    if (jobType === 'completion_customer') {
      const passengerOrder = Object.assign({}, payload.order || {}, { rating_token: payload.ratingToken || '' });
      return NotificationService.sendRideCompletedToCustomer(passengerOrder, payload.driver || {}, settings);
    }
    return { ok: false, error: `Unsupported action job: ${jobType}` };
  },

  _sendQueuedChannel: (item, settings) => {
    if (item.channel === 'whatsapp') {
      return WhatsAppService.sendMessage(item.target, item.message, settings, {
        context: { orderId: item.orderId, role: 'dispatcher', action: 'queue_retry' }
      });
    }
    if (item.channel === 'telegram') {
      const telegramPayload = { chat_id: item.target, text: item.message, parse_mode: 'Markdown' };
      const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
      const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'post', contentType: 'application/json',
        payload: JSON.stringify(telegramPayload), muteHttpExceptions: true
      });
      const ok = resp.getResponseCode() === 200;
      return { ok, error: ok ? '' : `HTTP ${resp.getResponseCode()}` };
    }
    return { ok: false, error: `Unsupported notification channel: ${item.channel}` };
  }
};

const NotificationService = {
  _inviteTtlMs: 24 * 60 * 60 * 1000,
  _inviteGraceAfterPickupMs: 6 * 60 * 60 * 1000,
  _inviteCacheTtlSeconds: (expiresAt, now = Date.now()) =>
    Math.min(6 * 60 * 60, Math.max(1, Math.floor((Number(expiresAt) - now) / 1000))),

  getDriverInviteToken: (orderId) => {
    const id = String(orderId || '').trim();
    if (!id) return '';
    const key = `driver_invite_${id}`;
    const now = Date.now();
    try {
      let cache = null;
      try { cache = CacheService.getScriptCache(); }
      catch (cacheError) { Utils.log('WARN', 'DriverInviteCacheReadFailed', { orderId: id, error: cacheError.toString() }); }
      const removeCached = () => {
        try { if (cache) cache.remove(key); }
        catch (cacheError) { Utils.log('WARN', 'DriverInviteCacheClearFailed', { orderId: id, error: cacheError.toString() }); }
      };
      // New cache entries contain their own expiry. Legacy raw-token entries
      // are deliberately ignored and revalidated against durable storage.
      let cached = null;
      try { cached = cache ? cache.get(key) : null; }
      catch (cacheError) { cache = null; Utils.log('WARN', 'DriverInviteCacheReadFailed', { orderId: id, error: cacheError.toString() }); }
      if (cached) {
        try {
          const cachedRecord = JSON.parse(cached);
          const cachedExpiry = Number(cachedRecord && cachedRecord.expiresAt);
          if (cachedRecord && cachedRecord.token && Number.isFinite(cachedExpiry) && cachedExpiry > now) {
            return String(cachedRecord.token);
          }
        } catch (_) { /* Legacy cache format: use PropertiesService below. */ }
        removeCached();
      }

      const raw = PropertiesService.getScriptProperties().getProperty(key);
      if (!raw) return '';
      const record = JSON.parse(raw);
      const expiresAt = Number(record && record.expiresAt);
      if (!record || !record.token || !Number.isFinite(expiresAt) || expiresAt <= now) {
        PropertiesService.getScriptProperties().deleteProperty(key);
        removeCached();
        return '';
      }
      if (cache) {
        try { cache.put(key, JSON.stringify({ token: String(record.token), expiresAt }), NotificationService._inviteCacheTtlSeconds(expiresAt, now)); }
        catch (cacheError) { Utils.log('WARN', 'DriverInviteCacheWriteFailed', { orderId: id, error: cacheError.toString() }); }
      }
      return String(record.token);
    } catch (e) {
      Utils.log('WARN', 'DriverInviteReadFailed', { orderId: id, error: e.toString() });
      return '';
    }
  },

  createDriverInviteToken: (orderId, order) => {
    const id = String(orderId || '').trim();
    if (!id) return '';
    const key = `driver_invite_${id}`;
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) {
      Utils.log('WARN', 'DriverInviteCreateBusy', { orderId: id });
      return NotificationService.getDriverInviteToken(id);
    }
    try {
      const existing = NotificationService.getDriverInviteToken(id);
      if (existing) return existing;

      const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
      const now = Date.now();
      let expiresAt = now + NotificationService._inviteTtlMs;
      const pickupDate = Utils.parseDate(order && (order.pickup_datetime || order.pickupDate || order.pickupDateTime));
      if (pickupDate && Number.isFinite(pickupDate.getTime())) {
        expiresAt = Math.max(expiresAt, pickupDate.getTime() + NotificationService._inviteGraceAfterPickupMs);
      }
      PropertiesService.getScriptProperties().setProperty(key, JSON.stringify({ token, expiresAt }));
      const persisted = PropertiesService.getScriptProperties().getProperty(key);
      const verified = persisted ? JSON.parse(persisted) : null;
      if (!verified || verified.token !== token || Number(verified.expiresAt) !== expiresAt) {
        throw new Error('Durable invitation token write could not be verified');
      }
      try {
        CacheService.getScriptCache().put(key, JSON.stringify({ token, expiresAt }), NotificationService._inviteCacheTtlSeconds(expiresAt));
      } catch (cacheError) {
        // Durable storage is canonical; a cache write failure must not invalidate it.
        Utils.log('WARN', 'DriverInviteCacheWriteFailed', { orderId: id, error: cacheError.toString() });
      }
      return token;
    } catch (e) {
      Utils.log('ERROR', 'DriverInviteWriteFailed', { orderId: id, error: e.toString() });
      try { CacheService.getScriptCache().remove(key); } catch (_) { /* best effort */ }
      return '';
    } finally {
      try { lock.releaseLock(); } catch (_) { /* best effort */ }
    }
  },

  clearDriverInviteToken: (orderId) => {
    const id = String(orderId || '').trim();
    if (!id) return false;
    const key = `driver_invite_${id}`;
    let cleared = true;
    try {
      CacheService.getScriptCache().remove(key);
    } catch (e) {
      cleared = false;
      Utils.log('WARN', 'DriverInviteCacheClearFailed', { orderId: id, error: e.toString() });
    }
    try {
      PropertiesService.getScriptProperties().deleteProperty(key);
    } catch (e) {
      cleared = false;
      Utils.log('WARN', 'DriverInvitePropertyClearFailed', { orderId: id, error: e.toString() });
    }
    return cleared;
  },

  cleanupExpiredDriverInviteTokens: () => {
    const props = PropertiesService.getScriptProperties();
    const all = props.getProperties();
    const now = Date.now();
    let removed = 0;
    Object.keys(all).forEach(key => {
      if (!key.startsWith('driver_invite_')) return;
      try {
        const record = JSON.parse(all[key]);
        if (!record || !record.token || Number(record.expiresAt) <= now) {
          props.deleteProperty(key);
          CacheService.getScriptCache().remove(key);
          removed++;
        }
      } catch (e) {
        // A malformed record cannot validate an invitation and is safe to remove.
        props.deleteProperty(key);
        CacheService.getScriptCache().remove(key);
        removed++;
      }
    });
    if (removed) Utils.log('INFO', 'DriverInviteExpiredTokensCleaned', { removed });
    return { ok: true, removed };
  },

  _sendWithRetry: (notificationName, notificationFn, maxAttempts = 3, baseDelayMs = 300) => {
    let lastError = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const result = notificationFn();
        if (!result || result.ok === false) throw new Error(result?.error || 'Failed');
        return result;
      } catch (e) {
        lastError = e;
        if (attempt < maxAttempts) Utilities.sleep(baseDelayMs * Math.pow(2, attempt - 1));
      }
    }
    return { ok: false, error: lastError.toString() };
  },

  _getOrderIdFromOrder: (order) => {
    const rawId = order && (order.order_id || order.orderId || order['order_id'] || order.orderid);
    const normalized = String(rawId || '').trim();
    return normalized.replace(/^null$/i, '').trim();
  },

  sendNewOrder: (order, settings, channels, prefixText = '') => {
    const orderId = NotificationService._getOrderIdFromOrder(order);
    const activeChannels = channels || ['whatsapp', 'telegram'];
    
    // [DEBUG] Log the channels being used
    Utils.log('DEBUG', 'NotificationService.sendNewOrder: Channels', {
      orderId,
      receivedChannels: channels,
      activeChannels,
      willSendWhatsApp: activeChannels.includes('whatsapp'),
      willSendTelegram: activeChannels.includes('telegram')
    });
    
    let appUrl = (settings['DRIVER_APP_URL'] || 'https://taxipro-il.netlify.app').split('#')[0];
    if (!appUrl.endsWith('/')) appUrl += '/';
    const inviteToken = NotificationService.createDriverInviteToken(orderId, order);
    if (!inviteToken) {
      Utils.log('ERROR', 'NewOrderBroadcastBlocked: invitation token unavailable', { orderId });
      const tokenError = { ok: false, error: 'Could not securely create the driver invitation. Retry the broadcast.' };
      return {
        ok: false,
        whatsapp: activeChannels.includes('whatsapp') ? tokenError : null,
        telegram: activeChannels.includes('telegram') ? tokenError : null
      };
    }
    const baseAcceptLink = `${appUrl}#/accept-ride?orderId=${encodeURIComponent(orderId || '')}&inviteToken=${encodeURIComponent(inviteToken)}`;
    const formattedDate = Utils.formatDateTime(order.pickup_datetime);

    const groupMessage = (prefixText ? prefixText + "\n" : "") + MessageTemplates.NEW_RIDE_GROUP(
      orderId, order.pickup_address, order.destination_address, order.price, formattedDate, baseAcceptLink, order.notes
    );

    let whatsappRes = activeChannels.includes('whatsapp') ? NotificationService._sendToWhatsApp(groupMessage, settings, null, orderId) : null;
    let telegramRes = null;
    if (activeChannels.includes('telegram')) {
        const inlineKeyboard = [[{ text: '🚖 לחץ לקבלת נסיעה', web_app: { url: baseAcceptLink } }]];
        telegramRes = NotificationService._sendToTelegramGroup(groupMessage, settings, inlineKeyboard);
    }
    // If at least one broadcast succeeded, retry only the failed channel. If
    // every channel failed, leave recovery to the order-level retry path so
    // the same broadcast is not sent by two independent queues.
    const anyChannelDelivered = !!(whatsappRes && whatsappRes.ok || telegramRes && telegramRes.ok);
    if (anyChannelDelivered && whatsappRes && !whatsappRes.ok && settings['TARGET_GROUP_JID']) {
      const queued = NotificationQueue.enqueue(orderId, 'whatsapp', settings['TARGET_GROUP_JID'], groupMessage, whatsappRes.error);
      if (!queued || !queued.ok) Utils.log('ERROR', 'Failed to persist WhatsApp channel retry', { orderId, error: queued && queued.error });
    }
    if (anyChannelDelivered && telegramRes && !telegramRes.ok && settings['TELEGRAM_CHAT_ID']) {
      const queued = NotificationQueue.enqueue(orderId, 'telegram', settings['TELEGRAM_CHAT_ID'], groupMessage, telegramRes.error);
      if (!queued || !queued.ok) Utils.log('ERROR', 'Failed to persist Telegram channel retry', { orderId, error: queued && queued.error });
    }
    Utils.clearCache('Orders');
    return { ok: (whatsappRes?.ok || telegramRes?.ok), whatsapp: whatsappRes, telegram: telegramRes };
  },

  sendDriverAssignment: (driver, order, settings) => {
    const orderId = NotificationService._getOrderIdFromOrder(order);
    let appUrl = (settings['DRIVER_APP_URL'] || 'https://taxipro-il.netlify.app').split('#')[0];
    if (!appUrl.endsWith('/')) appUrl += '/';
    const rideLink = `${appUrl}#/complete-ride?orderId=${encodeURIComponent(orderId || '')}&phone=${encodeURIComponent(Utils.normalizePhone(driver.phone))}`;
    const commission = Number(order.commission) > 0
      ? order.commission
      : calculateCommissionAmount(order.price, settings);
    const message = MessageTemplates.RIDE_APPROVED_MASKED(orderId, order.customer_name, order.pickup_address, order.destination_address, order.price, commission, Utils.formatDateTime(order.pickup_datetime));

    const whatsappMessage = message + `\n\n👇 *פרטים ותשלום:*\n${rideLink}`;
    const telegramKeyboard = [[{ text: '🚙 פרטי נסיעה', web_app: { url: rideLink } }]];
    let whatsappRes = driver.phone ? NotificationService._sendToWhatsApp(whatsappMessage, settings, driver.phone, orderId, 'driver') : { ok: false };
    let telegramRes = driver.telegram_id ? NotificationService._sendToTelegramChatWithButtons(driver.telegram_id, message, telegramKeyboard, settings) : { ok: false };

    const anyAssignmentChannelDelivered = !!(whatsappRes.ok || telegramRes.ok);
    if (anyAssignmentChannelDelivered && driver.phone && !whatsappRes.ok) {
      const queued = NotificationQueue.enqueue(orderId, 'whatsapp', Utils.normalizePhone(driver.phone), whatsappMessage, whatsappRes.error);
      if (!queued || !queued.ok) Utils.log('ERROR', 'Failed to persist driver WhatsApp retry', { orderId, error: queued && queued.error });
    }
    if (anyAssignmentChannelDelivered && driver.telegram_id && !telegramRes.ok) {
      const queued = NotificationQueue.enqueue(orderId, 'telegram', driver.telegram_id, message, telegramRes.error);
      if (!queued || !queued.ok) Utils.log('ERROR', 'Failed to persist driver Telegram retry', { orderId, error: queued && queued.error });
    }

    if (Firebase.isEnabled()) {
        Firebase.push(`notifications/${driver.driver_id}`, { type: 'driver_assignment', title: 'נסיעה חדשה! 🚖', body: `איסוף: ${order.pickup_address}`, order_id: orderId, created_at: Date.now() });
    }
    return { ok: whatsappRes.ok || telegramRes.ok, whatsapp: whatsappRes, telegram: telegramRes };
  },

  _sendToWhatsApp: (text, settings, targetJid = null, orderId = null, role = 'dispatcher') => {
      const target = targetJid || settings['TARGET_GROUP_JID'];
      if (!target) {
        return { ok: false, error: 'Missing WhatsApp recipient or target group', errorType: 'NO_TARGET' };
      }

      try {
        const result = WhatsAppService.sendMessage(target, text, settings, {
            // [FIX ORDER-HANG] maxRetries=0: one attempt only in the createOrder doPost path.
            // Failures are recovered by the RetryQueue (runs every few minutes via trigger).
            // Without this, 3 retries × 5s + sleep could block doPost for 20-30s,
            // causing the frontend 45s timeout to trigger a false "order creation failed" error.
            maxRetries: 0,
            timeout: 8000,
            context: { orderId, role, action: 'whatsapp_notification' }
        });

        return {
            ok: result && result.ok ? true : false,
            bridgeMessageId: result && result.messageId ? result.messageId : null,
            error: result && result.error ? result.error : 'Unknown error',
            errorType: result && result.errorType ? result.errorType : 'UNKNOWN',
            statusCode: result && result.statusCode ? result.statusCode : 0,
            details: result && result.details ? result.details : {}
        };
      } catch (e) {
        Utils.log('ERROR', '_sendToWhatsApp exception', { error: e.toString(), target, orderId });
        return {
          ok: false,
          error: e.toString(),
          errorType: 'EXCEPTION',
          bridgeMessageId: null,
          statusCode: 0,
          details: { exception: e.toString() }
        };
      }
  },

  _sendToTelegramGroup: (text, settings, inlineKeyboard = null) => {
      try {
        const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
        if (!tgToken || !settings['TELEGRAM_CHAT_ID']) return { ok: false, error: 'Missing Telegram group configuration' };
        const payload = { chat_id: settings['TELEGRAM_CHAT_ID'], text, parse_mode: 'Markdown', reply_markup: inlineKeyboard ? { inline_keyboard: inlineKeyboard } : null };
        const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
        const ok = resp.getResponseCode() === 200;
        let messageId = '';
        if (ok) {
          try { messageId = String((JSON.parse(resp.getContentText()).result || {}).message_id || ''); } catch (e) {}
        }
        return { ok, messageId, error: ok ? '' : `HTTP ${resp.getResponseCode()}` };
      } catch (e) {
        Utils.log('ERROR', '_sendToTelegramGroup exception', { error: e.toString() });
        return { ok: false, error: e.toString() };
      }
  },

  _sendToTelegramChatWithButtons: (chatId, text, inlineKeyboard, settings) => {
      try {
        const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
        if (!tgToken || !chatId) return { ok: false, error: 'Missing Telegram recipient configuration' };
        const payload = { chat_id: chatId, text, parse_mode: 'Markdown', reply_markup: { inline_keyboard: inlineKeyboard } };
        const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
        const ok = resp.getResponseCode() === 200;
        return { ok, error: ok ? '' : `HTTP ${resp.getResponseCode()}` };
      } catch (e) {
        Utils.log('ERROR', '_sendToTelegramChatWithButtons exception', { error: e.toString(), chatId });
        return { ok: false, error: e.toString() };
      }
  },

  sendSystemTelegramAlert: (text, settings) => {
      const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
      const chatId = settings['TELEGRAM_CHAT_ID'];
      if (!tgToken || !chatId || !text) return { ok: false, error: 'Telegram alert configuration missing' };

      const cache = PropertiesService.getScriptProperties();
      const key = 'tg_alert_cooldown';
      const last = parseInt(cache.getProperty(key) || '0', 10);
      const now = Math.floor(Date.now() / 1000);
      if (now - last < 300) return { ok: false, error: 'Cooldown active', code: 'COOLING_DOWN' };

      const payload = { chat_id: chatId, text, parse_mode: 'Markdown' };
      const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });

      if (resp.getResponseCode() === 200) {
        cache.setProperty(key, String(now));
      }
      return { ok: resp.getResponseCode() === 200 };
  },

  _escapeMarkdown: (text) => (text || '').replace(/[_*`\[]/g, '\\$&'),
  
  sendToCustomer: (order, driver, settings) => {
    const orderId = NotificationService._getOrderIdFromOrder(order);
    if (!order.customer_phone) return { ok: false, error: 'Missing customer phone' };
    
    const message = MessageTemplates.CUSTOMER_CONFIRMATION(
      orderId,
      driver.driver_name,
      driver.phone,
      '5-10', // Default ETA
      order.pickup_address,
      order.destination_address,
      order.price
    );
    
    return NotificationService._sendToWhatsApp(message, settings, order.customer_phone, orderId, 'passenger');
  },
  
  sendOrderTakenInGroup: (driver, order, settings) => {
    const orderId = NotificationService._getOrderIdFromOrder(order);
    const message = MessageTemplates.RIDE_TAKEN(orderId, driver.driver_name);
    const result = NotificationService._sendToWhatsApp(message, settings, null, orderId, 'dispatcher');
    if (!result.ok) {
      if (settings['TARGET_GROUP_JID']) {
        const queued = NotificationQueue.enqueue(orderId, 'whatsapp', settings['TARGET_GROUP_JID'], message, result.error);
        if (!queued || !queued.ok) Utils.log('ERROR', 'Failed to persist ride-taken group retry', { orderId, error: queued && queued.error });
      }
      Utils.log("WARN", "SendOrderTakenInGroupFailed", {
        orderId,
        driverId: driver.driver_id,
        error: result.error
      });
    }
    return result;
  },

  // [FIX A3] Missing methods restored from audit - called by Order.gs
  
  sendPaymentApproved: (order, driver, settings) => {
    const orderId = NotificationService._getOrderIdFromOrder(order);
    if (!driver || !driver.phone) return { ok: false, error: 'Missing driver details for payment notification' };
    
    let appUrl = (settings['DRIVER_APP_URL'] || 'https://taxipro-il.netlify.app').split('#')[0];
    if (!appUrl.endsWith('/')) appUrl += '/';
    const rideLink = `${appUrl}#/complete-ride?orderId=${encodeURIComponent(orderId || '')}&phone=${encodeURIComponent(Utils.normalizePhone(driver.phone))}`;
    
    const commission = Number(order.commission) > 0
      ? order.commission
      : calculateCommissionAmount(order.price, settings);
    const message = MessageTemplates.RIDE_APPROVED(
      orderId, 
      order.customer_name || order.customerName, 
      order.customer_phone || order.customerPhone, 
      order.pickup_address || order.pickupAddress, 
      order.destination_address || order.destinationAddress, 
      order.price, 
      commission,
      Utils.formatDateTime(order.pickup_datetime || order.pickupDate),
      order.pickup_exact_address || order.pickupExactAddress || '',
      order.destination_exact_address || order.destinationExactAddress || ''
    );
    
    return NotificationService._sendWithRetry('payment_approved_wa', () => 
      NotificationService._sendToWhatsApp(message + `\n\n👇 *פרטים ותשלום:*\n${rideLink}`, settings, driver.phone, orderId, 'driver')
    , 2, 500);
  },
  
  sendRideCompleted: (order, driver, settings) => {
    const orderId = NotificationService._getOrderIdFromOrder(order);
    if (!driver || !driver.phone) return { ok: false, error: 'Missing driver details for completion notification' };
    
    const message = `✅ *נסיעה הושלמה!* 🎉\n\nהזמנה ${orderId || ''} סומנה כנסיעה שהושלמה.\n\n` +
      `💰 *מחיר:* ${order.price || 0} ₪\n` +
      `💳 *עמלה:* ${order.commission || 0} ₪\n` +
      `📊 *רווח:* ${(Number(order.price || 0) - Number(order.commission || 0))} ₪\n\n` +
      `תודה רבה! 🙏`;
    
    return NotificationService._sendWithRetry('ride_completed_wa', () => 
      NotificationService._sendToWhatsApp(message, settings, driver.phone, orderId, 'driver')
    , 2, 500);
  },

  sendRideCompletedToCustomer: (order, driver, settings) => {
    const orderId = NotificationService._getOrderIdFromOrder(order);
    const customerPhone = order.customer_phone || order.customerphone || order.customerPhone;
    if (!customerPhone) return { ok: false, error: 'Missing customer phone for completion notification' };
    const message = `✅ הנסיעה ${orderId || ''} הסתיימה. תודה שבחרתם בנו!` +
      (driver && driver.driver_name ? `\nהנהג: ${driver.driver_name}` : '');
    const passengerAppUrl = String(settings['APP_URL'] || 'https://taxi-pro-il.netlify.app').split('#')[0].replace(/\/+$/, '');
    const ratingToken = String(order.rating_token || order.ratingToken || '').trim();
    const ratingLink = ratingToken
      ? `${passengerAppUrl}/rate-ride?orderId=${encodeURIComponent(orderId)}&token=${encodeURIComponent(ratingToken)}`
      : '';
    const completionMessage = ratingLink
      ? `${message}\n\nנשמח לשמוע ממך חוות דעת על הנסיעה:\n${ratingLink}`
      : message;
    return NotificationService._sendWithRetry('ride_completed_customer_wa', () =>
      NotificationService._sendToWhatsApp(completionMessage, settings, customerPhone, orderId, 'passenger'), 2, 500);
  },
  
  sendDriverArrived: (order, driver, settings) => {
    const orderId = NotificationService._getOrderIdFromOrder(order);
    if (!order.customer_phone) return { ok: false, error: 'Missing customer phone for arrival notification' };
    
    const message = `🚖 *הנהג הגיע!*\n\n` +
      `הנהג ${driver.driver_name || 'שלך'} ממתין בכתובת האיסוף.\n` +
      `📞 טלפן לנהג: [${Utils.normalizePhone(driver.phone)}](tel:${Utils.normalizePhone(driver.phone)})\n\n` +
      `תודה ולהמשיך נסיעה נעימה! 🚗`;
    
    return NotificationService._sendToWhatsApp(message, settings, order.customer_phone, orderId, 'passenger');
  },
  
  handleTelegramCallback: (callbackQuery, settings) => {
    try {
      const { id, message, data } = callbackQuery;
      
      if (data === 'accept_ride') {
        const answerUrl = `https://api.telegram.org/bot${Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN']}/answerCallbackQuery`;
        UrlFetchApp.fetch(answerUrl, {
          method: 'post',
          contentType: 'application/json',
          payload: JSON.stringify({ callback_query_id: id, text: 'הנסיעה נשלחה לקבוצת הוואטסאפ 📨', show_alert: true }),
          muteHttpExceptions: true
        });
      }
      
      return { ok: true };
    } catch (e) {
      Utils.log('ERROR', 'handleTelegramCallback failed', e.toString());
      return { ok: false, error: e.toString() };
    }
  },
  
_broadcast: (channel, message, recipients, settings) => {
     if (!recipients || recipients.length === 0) return { ok: false, error: 'No recipients' };
     
     let successCount = 0;
     recipients.forEach(recipient => {
       try {
         if (channel === 'telegram' && recipient.chatId) {
           const payload = { chat_id: recipient.chatId, text: message, parse_mode: 'Markdown' };
           const url = `https://api.telegram.org/bot${Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN']}/sendMessage`;
           UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
           successCount++;
         } else if (channel === 'whatsapp' && recipient.phone) {
           NotificationService._sendToWhatsApp(message, settings, recipient.phone, null, 'broadcast');
           successCount++;
         }
       } catch (e) {
         Utils.log('WARN', `_broadcast failed for ${channel} recipient`, e.toString());
       }
     });
     
     return { ok: successCount > 0, sentCount: successCount, totalCount: recipients.length };
   },

   setWebhook: (url, settings) => {
     if (!url) return Utils.error('Missing webhook URL');
     
     const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
     if (!tgToken) return Utils.error('Telegram bot token not configured');
     
     try {
       const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/setWebhook`, {
         method: 'post',
         contentType: 'application/json',
         payload: JSON.stringify({ url: url }),
         muteHttpExceptions: true
       });
       
       const result = JSON.parse(resp.getContentText());
       if (result.ok) {
         return Utils.json({ ok: true, message: 'Webhook set successfully' });
       } else {
         return Utils.error('Telegram webhook setup failed: ' + (result.description || 'Unknown error'));
       }
     } catch (e) {
       return Utils.error('setWebhook failed: ' + e.toString());
     }
   },

   deleteWebhook: (settings) => {
     const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
     if (!tgToken) return Utils.error('Telegram bot token not configured');
     
     try {
       const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/deleteWebhook`, {
         method: 'post',
         muteHttpExceptions: true
       });
       
       const result = JSON.parse(resp.getContentText());
       if (result.ok) {
         return Utils.json({ ok: true, message: 'Webhook deleted successfully' });
       } else {
         return Utils.error('Telegram webhook deletion failed: ' + (result.description || 'Unknown error'));
       }
     } catch (e) {
       return Utils.error('deleteWebhook failed: ' + e.toString());
     }
   }
};

const BotService = {
  handleMessage: (msg, settings) => {
    if (String(settings['ENABLE_AUTO_BOT']) !== 'true') return;
    const chatId = String(msg.chat.id);
    const text = (msg.text || '').trim();
    const stateKey = `bot_state_${chatId}`;
    const cache = CacheService.getScriptCache();
    const stateData = JSON.parse(cache.get(stateKey) || '{"state":"IDLE","data":{}}');
    BotService._processState(chatId, text, stateData.state, stateData.data, settings, msg.from);
  },

  _processState: (chatId, text, state, data, settings, user) => {
      let nextState = state;
      let reply = '';
      if (text === '/cancel' || text === 'ביטול') {
          CacheService.getScriptCache().remove(`bot_state_${chatId}`);
          NotificationService._sendToTelegramGroup("❌ בוטל", settings);
          return;
      }
      // Simple State Logic
      if (state === 'IDLE') {
          reply = "📍 מאיפה אוספים?";
          nextState = 'AWAITING_PICKUP';
      } else if (state === 'AWAITING_PICKUP') {
          data.pickup = text;
          reply = "🏁 לאן נוסעים?";
          nextState = 'AWAITING_DESTINATION';
      } else if (state === 'AWAITING_DESTINATION') {
          data.destination = text;
          reply = `✅ הזמנה ל- ${text}. אשר ע"י כתיבת 'כן'`;
          nextState = 'AWAITING_CONFIRMATION';
      }
      if (reply) NotificationService._sendToTelegramGroup(reply, settings);
      CacheService.getScriptCache().put(`bot_state_${chatId}`, JSON.stringify({ state: nextState, data }), 600);
  },

  handleWhatsAppLocation: (payload, settings) => {
    const { source, role, lat, lng, isLive, timestamp, jid, pushName } = payload;
    if (!lat || !lng) return Utils.json({ ok: false, error: 'Missing coordinates' });

    let driverId = null;

    // Map JID → driverId via Drivers sheet (phone normalization)
    if (jid) {
      try {
        const rawPhone = String(jid).split('@')[0];
        const normalized = Utils.normalizePhone(rawPhone);
        const driversMap = Utils.getDataMap('Drivers', 'phone', { transformKey: k => Utils.normalizePhone(k) });
        const found = driversMap.get(normalized);
        if (found) driverId = found.driver_id || found.driverId;
      } catch (e) {
        Utils.log('WARN', 'BotService: JID→driverId lookup failed', { jid, error: e.toString() });
      }
    }

    if (!driverId) {
      return Utils.json({ ok: true, message: 'JID not mapped to driver — location ignored' });
    }

    try {
      Firebase.syncDriverLocation(driverId, {
        lat,
        lng,
        heading: 0,
        isLive: !!isLive,
        timestamp: timestamp || Date.now(),
        pushName: pushName || ''
      });
    } catch (e) {
      Utils.log('ERROR', 'BotService: Firebase sync failed', { driverId, error: e.toString() });
    }

    return Utils.json({ ok: true, driverId, synced: true });
  },

  handleWhatsAppMessage: (payload, settings) => {
    const { message, role, jid } = payload;
    if (!message) return Utils.json({ ok: true, message: 'Empty message ignored' });

    // Route by role — only driver/passenger relevant for business logic
    if (role === 'driver') {
      return OrderService.handleDriverMessage(jid, message, settings);
    }
    if (role === 'passenger') {
      return OrderService.handlePassengerMessage(jid, message, settings);
    }

    return Utils.json({ ok: true, message: 'Message received (unknown role)' });
  },

  /**
   * Send alert to admin via Telegram
   * [FIX] Missing function called by Order.gs when notifications fail
   */
  sendAdminAlert: (message, settings) => {
    if (!message) return { ok: false, error: 'No message provided' };
    
    try {
      const result = NotificationService.sendSystemTelegramAlert(
        `🚨 *ADMIN ALERT*\n\n${message}`,
        settings
      );
      return result;
    } catch (e) {
      Utils.log('ERROR', 'sendAdminAlert failed', { message, error: e.toString() });
      return { ok: false, error: e.toString() };
    }
  }
};

// NOTE: sendAdminAlert is also defined here and in BotService for backward compatibility
// The Order.gs line 252 calls NotificationService.sendAdminAlert()
