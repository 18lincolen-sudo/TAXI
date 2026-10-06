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

  _ensureSheet: () => {
    const ss = Utils.getSS();
    let sheet = ss.getSheetByName(NotificationQueue.SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(NotificationQueue.SHEET_NAME);
      sheet.appendRow(['created_at', 'order_id', 'channel', 'target', 'message', 'retry_count', 'last_error']);
      sheet.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#f3f3f3');
      sheet.setFrozenRows(1);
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
      sheet.appendRow([Utils.now(), orderId, channel, target, message, 0, error || 'Unknown']);
      Utils.log("INFO", "NotificationQueue: Enqueued", { orderId, channel, target });
    } catch (e) {
      Utils.log("WARN", "NotificationQueue: Enqueue failed", e.toString());
    }
  },

  /**
   * Process all queued notifications - called at the end of triggers
   */
  flushQueue: () => {
    if (!ArchitectureSwitch.isEnabled('ENABLE_NOTIFICATION_QUEUE')) return 0;
    try {
      const sheet = NotificationQueue._ensureSheet();
      const data = sheet.getDataRange().getValues();
      if (data.length <= 1) return 0;

      const settings = SettingsService.getMap();
      let retried = 0;
      const rowsToKeep = [data[0]];  // Keep header

      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        const orderId = String(row[1] || '').trim();
        const channel = String(row[2] || '').trim();
        const target = String(row[3] || '').trim();
        const message = String(row[4] || '').trim();
        let retryCount = parseInt(row[5] || '0', 10);

        // Skip if max retries exceeded
        if (retryCount >= 3) {
          Utils.log("WARN", "NotificationQueue: Dropping after max retries", { orderId, retryCount });
          continue;
        }

        let success = false;
        if (channel === 'whatsapp') {
          const result = WhatsAppService.sendMessage(target, message, settings, {
            context: { orderId, role: 'dispatcher', action: 'queue_retry' }
          });
          success = result && result.ok;
        } else if (channel === 'telegram') {
          const payload = { chat_id: target, text: message, parse_mode: 'Markdown' };
          const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
          const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
            method: 'post', contentType: 'application/json',
            payload: JSON.stringify(payload), muteHttpExceptions: true
          });
          success = resp.getResponseCode() === 200;
        }

        if (success) {
          retried++;
          Utils.log("INFO", "NotificationQueue: Retried successfully", { orderId, channel });
          // Row is dropped (not added to rowsToKeep)
        } else {
          retryCount++;
          Utils.log("WARN", "NotificationQueue: Retry failed", { orderId, channel, retryCount });
          // Keep for next cycle with incremented retry count
          row[5] = retryCount;
          row[6] = 'Retry failed';
          rowsToKeep.push(row);
        }
      }

      // Rewrite the queue sheet with remaining (unretried) items
      if (rowsToKeep.length > 1) {
        sheet.clearContents();
        sheet.getRange(1, 1, rowsToKeep.length, rowsToKeep[0].length).setValues(rowsToKeep);
      } else {
        sheet.clearContents();
        sheet.getRange(1, 1, 1, data[0].length).setValues([data[0]]);
      }

      return retried;
    } catch (e) {
      Utils.log("ERROR", "NotificationQueue: Flush failed", e.toString());
      return 0;
    }
  }
};

const NotificationService = {
  _inviteTtlMs: 30 * 60 * 1000,

  getDriverInviteToken: (orderId) => {
    const id = String(orderId || '').trim();
    if (!id) return '';
    const key = `driver_invite_${id}`;
    try {
      const cached = CacheService.getScriptCache().get(key);
      if (cached) return cached;
      const raw = PropertiesService.getScriptProperties().getProperty(key);
      if (!raw) return '';
      const record = JSON.parse(raw);
      if (!record || !record.token || Number(record.expiresAt) <= Date.now()) {
        PropertiesService.getScriptProperties().deleteProperty(key);
        return '';
      }
      CacheService.getScriptCache().put(key, String(record.token), Math.floor(Math.max(1, (Number(record.expiresAt) - Date.now()) / 1000)));
      return String(record.token);
    } catch (e) {
      Utils.log('WARN', 'DriverInviteReadFailed', { orderId: id, error: e.toString() });
      return '';
    }
  },

  createDriverInviteToken: (orderId) => {
    const id = String(orderId || '').trim();
    if (!id) return '';
    const key = `driver_invite_${id}`;
    const existing = NotificationService.getDriverInviteToken(id);
    if (existing) return existing;
    const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    const expiresAt = Date.now() + NotificationService._inviteTtlMs;
    try {
      PropertiesService.getScriptProperties().setProperty(key, JSON.stringify({ token, expiresAt }));
      CacheService.getScriptCache().put(key, token, Math.floor(NotificationService._inviteTtlMs / 1000));
    } catch (e) {
      Utils.log('ERROR', 'DriverInviteWriteFailed', { orderId: id, error: e.toString() });
    }
    return token;
  },

  clearDriverInviteToken: (orderId) => {
    const key = `driver_invite_${String(orderId || '').trim()}`;
    try {
      CacheService.getScriptCache().remove(key);
      PropertiesService.getScriptProperties().deleteProperty(key);
    } catch (e) { /* best effort cleanup */ }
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
    const inviteToken = NotificationService.createDriverInviteToken(orderId);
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
    // Persist only failed channels. This preserves a successful channel and
    // avoids replaying the whole broadcast when the other channel is down.
    if (whatsappRes && !whatsappRes.ok && settings['TARGET_GROUP_JID']) {
      NotificationQueue.enqueue(orderId, 'whatsapp', settings['TARGET_GROUP_JID'], groupMessage, whatsappRes.error);
    }
    if (telegramRes && !telegramRes.ok && settings['TELEGRAM_CHAT_ID']) {
      NotificationQueue.enqueue(orderId, 'telegram', settings['TELEGRAM_CHAT_ID'], groupMessage, telegramRes.error);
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

    if (driver.phone && !whatsappRes.ok) {
      NotificationQueue.enqueue(orderId, 'whatsapp', Utils.normalizePhone(driver.phone), whatsappMessage, whatsappRes.error);
    }
    if (driver.telegram_id && !telegramRes.ok) {
      NotificationQueue.enqueue(orderId, 'telegram', driver.telegram_id, message, telegramRes.error);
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
      const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
      if (!tgToken || !settings['TELEGRAM_CHAT_ID']) return { ok: false };
      const payload = { chat_id: settings['TELEGRAM_CHAT_ID'], text, parse_mode: 'Markdown', reply_markup: inlineKeyboard ? { inline_keyboard: inlineKeyboard } : null };
      const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
      const ok = resp.getResponseCode() === 200;
      let messageId = '';
      if (ok) {
        try { messageId = String((JSON.parse(resp.getContentText()).result || {}).message_id || ''); } catch (e) {}
      }
      return { ok, messageId, error: ok ? '' : `HTTP ${resp.getResponseCode()}` };
  },

  _sendToTelegramChatWithButtons: (chatId, text, inlineKeyboard, settings) => {
      const tgToken = Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN'];
      const payload = { chat_id: chatId, text, parse_mode: 'Markdown', reply_markup: { inline_keyboard: inlineKeyboard } };
      const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
      return { ok: resp.getResponseCode() === 200 };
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
