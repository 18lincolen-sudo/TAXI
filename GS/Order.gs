/**
 * Order Service
 * Core order management - creation, updates, payment processing
 * 
 * Dependencies: Utils.gs, Config.gs, SettingsService, NotificationService, 
 *               DriverService, PricingService, CustomerService
 */
const OrderService = {
  create: (payload, settings) => {
    Utils.log("DEBUG", "OrderService.create: Entry", { 
      orderId: payload.orderId,
      hasNotificationChannels: !!payload.notificationChannels,
      notificationChannels: payload.notificationChannels,
      payloadKeys: Object.keys(payload)
    });
    
    // 1. Validation
    const validation = OrderService._validateCreatePayload(payload);
    if (!validation.ok) {
      Utils.log("DEBUG", "OrderService.create: Validation returned error", { validation });
      return validation.error;
    }

    const lock = LockService.getScriptLock();
    let orderId = null;
    let postCreateArgs = null;
    try {
      // [FIX C-01] Use tryLock instead of waitLock so the caller gets a clear 503
      // instead of a generic "שגיאה ביצירת ההזמנה" when the system is busy.
      if (!lock.tryLock(CONSTANTS.LOCK_SHORT)) {
        Utils.log("WARN", "OrderService.create: Could not acquire lock", {});
        return Utils.error('המערכת עמוסה כרגע, נסה שוב בעוד שניות ספורות', 503);
      }

      // 2. Pricing & Date Processing
      const { pickupDate, priceVal, pricingRes } = OrderService._resolveOrderDetails(payload, settings);
      if (!pickupDate) return Utils.error('מועד איסוף לא תקין');

      // A client key is authoritative. Without one, use a complete ride
      // fingerprint so different destinations or pickup times never collide.
      const suppliedKey = String(payload.idempotency_key || payload.idempotencyKey || payload.request_id || payload.requestId || '').trim();
      const idempotencyKey = OrderService._generateIdempotencyKey(payload, priceVal, pickupDate, suppliedKey);
      const duplicate = OrderService._checkDuplicate(idempotencyKey, !!suppliedKey);
      if (duplicate) return duplicate;

      // Atomic ID generation and row save.
      const saved = OrderService._saveOrderRow(payload, pickupDate, priceVal, pricingRes, idempotencyKey);
      if (!saved.orderId) return Utils.error('שגיאה בשמירת ההזמנה');

      orderId = saved.orderId;
      // [FIX C-04] Capture args INSIDE lock, then release BEFORE dispatching notifications.
      // This prevents HTTP calls to WhatsApp/Telegram from blocking the sheet lock.
      postCreateArgs = { orderId, payload, pickupDate, priceVal, pricingRes, settings };

    } catch (e) {
      Utils.log("ERROR", "Order Creation Failed", { error: e.toString(), stack: e.stack });
      return Utils.error('שגיאה ביצירת ההזמנה: ' + e.toString());
    } finally {
      try { lock.releaseLock(); } catch (e) { Utils.log("DEBUG", "Lock Release (create)", e.toString()); }
    }

    // [FIX C-04] Notifications run OUTSIDE the lock — HTTP calls cannot block other order operations
    let notificationState = 'sent';
    if (postCreateArgs) {
      try {
        if (OrderService._asyncNotificationsEnabled(postCreateArgs.settings)) {
          const queued = OrderService._enqueuePostCreateActions(postCreateArgs);
          notificationState = queued.backend === 'sheet' ? 'queued_fallback' : 'queued';
        } else {
          const outcome = OrderService._executePostCreateActions(
            postCreateArgs.orderId, postCreateArgs.payload,
            postCreateArgs.pickupDate, postCreateArgs.priceVal,
            postCreateArgs.pricingRes, postCreateArgs.settings
          );
          notificationState = outcome && outcome.ok ? 'sent' : 'retry_pending';
        }
      } catch (e) {
        Utils.log("ERROR", "Post-Create Actions Queue Failed (order saved OK)", { orderId, error: e.toString() });
        notificationState = 'retry_pending';
        try {
          OrderService.update({
            orderId,
            updates: { status: 'NOTIFICATION_FAILED', retry_count: 0, error_log: `Queue persistence failed: ${e}` },
            skipFirebase: false,
            skipAuth: true
          }, settings);
        } catch (updateError) {
          Utils.log('ERROR', 'Could not persist failed notification state', { orderId, error: updateError.toString() });
          notificationState = 'queue_failed';
        }
      }
    }

    return Utils.json({ ok: true, data: {
      orderId,
      notificationState
    } });
  },

  // --- PRIVATE HELPERS ---

  _validateCreatePayload: (payload) => {
    const validation = ValidationService.validate(payload, 'order');
    if (!validation.valid) {
      Utils.log("WARN", "OrderService.create: Validation failed", { errors: validation.errors, payloadKeys: Object.keys(payload) });
      return { ok: false, error: Utils.json({ ok: false, error: 'Validation failed', errors: validation.errors, code: 400 }) };
    }

    const presence = Utils.validatePayload(payload, ['pickup_address', 'destination_address', 'price', 'customer_name', 'customer_phone']);
    if (!presence.ok) {
      Utils.log("WARN", "OrderService.create: Missing required fields", { missing: presence.missing, payloadKeys: Object.keys(payload) });
      return { ok: false, error: Utils.error(`חסר מידע חיוני: ${presence.missing.join(', ')}`) };
    }

    return { ok: true };
  },

  _resolveOrderDetails: (payload, settings) => {
    // Date Parsing
    const pickupDateArr = (payload.pickup_date || payload.pickupDate || "").split(/[/-]/);
    const pickupTimeArr = (payload.pickup_time || payload.pickupTime || "").split(':');
    let pickupDate = null;
    if (pickupDateArr.length === 3 && pickupTimeArr.length >= 2) {
        const [p1, p2, p3] = pickupDateArr.map(Number);
        const [h, m] = pickupTimeArr.map(Number);
        pickupDate = p1 > 1900 ? new Date(p1, p2 - 1, p3, h, m) : new Date(p3, p2 - 1, p1, h, m);
    }

    let priceVal = Utils.parsePrice(payload.price);
    let pricingRes = null;

    if ((!priceVal || priceVal <= 0) && (payload.pickup_address || payload.pickupAddress)) {
        try {
            pricingRes = PricingService.calculate({
                pickupAddress: payload.pickup_address || payload.pickupAddress,
                pickupExactAddress: payload.pickup_exact_address || payload.pickupExactAddress || '',
                destinationAddress: payload.destination_address || payload.destinationAddress,
                destinationExactAddress: payload.destination_exact_address || payload.destinationExactAddress || '',
                pickupLat: payload.pickup_lat || payload.pickupLat,
                pickupLng: payload.pickup_lng || payload.pickupLng,
                destLat: payload.destination_lat || payload.destLat,
                destLng: payload.destination_lng || payload.destLng,
                pickupDate: payload.pickup_date || payload.pickupDate,
                pickupTime: payload.pickup_time || payload.pickupTime
            }, settings);
            if (pricingRes?.ok && pricingRes.data?.price > 0) priceVal = pricingRes.data.price;
        } catch (e) { Utils.log("WARN", "Auto-Price Calc Failed", e.toString()); }
    }

    return { pickupDate, priceVal, pricingRes };
  },

  _generateIdempotencyKey: (payload, price, pickupDate, suppliedKey) => {
    if (suppliedKey) return suppliedKey.slice(0, 200);
    const str = [
      payload.customer_phone || payload.customerPhone || '',
      payload.pickup_address || payload.pickupAddress || '',
      payload.pickup_exact_address || payload.pickupExactAddress || '',
      payload.destination_address || payload.destinationAddress || '',
      payload.destination_exact_address || payload.destinationExactAddress || '',
      pickupDate && Number.isFinite(pickupDate.getTime()) ? pickupDate.getTime() : '',
      price,
      payload.pickup_lat || payload.pickupLat || '',
      payload.pickup_lng || payload.pickupLng || '',
      payload.destination_lat || payload.destinationLat || payload.destLat || '',
      payload.destination_lng || payload.destinationLng || payload.destLng || ''
    ].map(value => String(value).trim()).join('|');
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str)
      .map(b => (b < 0 ? b + 256 : b).toString(16).padStart(2, '0')).join('');
  },

  _checkDuplicate: (key, suppliedKey) => {
    try {
      const ordersByIdemp = Utils.getDataMap('Orders', 'idempotency_key');
      const recent = ordersByIdemp.get(key);
      if (recent && (Date.now() - Utils.parseDate(recent.created_at).getTime() < 10 * 60 * 1000)) {
        Utils.log("WARN", "Order blocked by duplicate check", { idempotencyKey: key, oldOrderId: recent.order_id });
        if (suppliedKey) {
          return Utils.json({ ok: true, data: {
            orderId: recent.order_id,
            notificationState: 'already_exists',
            idempotentReplay: true
          } });
        }
        return Utils.json({ ok: false, error: 'הזמנה כפולה: הזמנה זהה כבר התקבלה במערכת בדקות האחרונות.' });
      }
    } catch (e) {
      Utils.log("WARN", "Duplicate check failed", e.toString());
    }
    return null;
  },

  _saveOrderRow: (payload, pickupDate, price, pricingRes, idempotencyKey) => {
    const sheet = Utils.getSS().getSheetByName('Orders');
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
    const scriptProps = PropertiesService.getScriptProperties();
    const lastId = parseInt(scriptProps.getProperty('LAST_ORDER_ID')) || 1000;
    const newId = lastId + 1;
    const orderId = `TAXI-${newId}`;

    const dataMap = {
      'order_id': orderId,
      'customer_name': Utils.sanitize(payload.customer_name || payload.customerName),
      'customer_phone': Utils.formatPhoneForSheet(payload.customer_phone || payload.customerPhone),
      'pickup_address': Utils.sanitize(payload.pickup_address || payload.pickupAddress),
      'pickup_exact_address': Utils.sanitize(payload.pickup_exact_address || payload.pickupExactAddress || ''),
      'pickup_notes': Utils.sanitize(payload.pickup_notes || payload.pickupNotes || ''),
      'destination_address': Utils.sanitize(payload.destination_address || payload.destinationAddress),
      'destination_exact_address': Utils.sanitize(payload.destination_exact_address || payload.destinationExactAddress || ''),
      'destination_notes': Utils.sanitize(payload.destination_notes || payload.destinationNotes || ''),
      'pickup_datetime': Utils.formatDateTime(pickupDate),
      'price': price,
      'status': OrderStatus.PENDING,
      'idempotency_key': idempotencyKey,
      'created_at': Utils.now(),
      'updated_at': Utils.now(),
      'distance_km': pricingRes?.data?.distanceKm || '',
      'duration': pricingRes?.data?.duration || '',
      'passengers': String(payload.passengers || '1'),
      'luggage': payload.luggage || 0,
      'flight_number': Utils.sanitize(payload.flight_number || payload.flightNumber || ''),
      'payment_method': String(payload.payment_method || payload.paymentMethod || 'cash'),
      'notification_channels': JSON.stringify(OrderService._normalizeNotificationChannels(payload.notification_channels || payload.notificationChannels)),
      'pickup_lat': payload.pickup_lat || payload.pickupLat || '',
      'pickup_lng': payload.pickup_lng || payload.pickupLng || '',
      'destination_lat': payload.destination_lat || payload.destinationLat || payload.destLat || '',
      'destination_lng': payload.destination_lng || payload.destinationLng || payload.destLng || ''
    };

    const row = headers.map(h => dataMap[Utils.getCanonicalMap()[h] || h] || '');
    if (Utils.appendRowWithRetry(sheet, row)) {
      scriptProps.setProperty('LAST_ORDER_ID', String(newId));
      SettingsService.save({ 'LAST_ORDER_ID': newId });
      return { orderId, row };
    }
    Utils.log("ERROR", "Order Row Save Failed", { orderId: orderId, row: row });
    return {};
  },

  _normalizeNotificationChannels: (value) => {
    const allowed = ['whatsapp', 'telegram'];
    let requested = value;
    if (typeof requested === 'string') {
      try { requested = JSON.parse(requested); } catch (_) { requested = [requested]; }
    }
    if (!Array.isArray(requested)) requested = [];
    const normalized = [...new Set(requested.map(channel => String(channel).toLowerCase().trim()).filter(channel => allowed.includes(channel)))];
    return normalized.length ? normalized : ['whatsapp', 'telegram'];
  },

  _asyncNotificationsEnabled: (settings) => {
    const raw = settings && settings.ASYNC_NOTIFICATIONS_ENABLED !== undefined
      ? settings.ASYNC_NOTIFICATIONS_ENABLED
      : PropertiesService.getScriptProperties().getProperty('ASYNC_NOTIFICATIONS_ENABLED');
    return raw === undefined || raw === null || String(raw).trim().toLowerCase() !== 'false';
  },

  _enqueuePostCreateActions: (args) => {
    const key = `POST_CREATE_QUEUE_${args.orderId}`;
    const queueItem = {
      type: 'post_create',
      orderId: args.orderId,
      payload: args.payload,
      pickupDate: args.pickupDate ? args.pickupDate.toISOString() : '',
      priceVal: args.priceVal,
      pricingRes: args.pricingRes || null,
      queuedAt: Date.now()
    };
    const result = OrderService._persistNotificationAction(key, queueItem);
    Utils.log('INFO', 'Order notification queued', { orderId: args.orderId, backend: result.backend });
    return result;
  },

  _persistNotificationAction: (key, item) => {
    try {
      PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(item));
      return { ok: true, backend: 'script_properties' };
    } catch (e) {
      const fallback = NotificationQueue.enqueueAction(item.type, item, e.toString());
      if (fallback && fallback.ok) return fallback;
      throw new Error(`Primary queue and sheet fallback failed: ${e}; ${fallback && fallback.error || 'unknown sheet error'}`);
    }
  },

  _enqueueAssignmentNotification: (args) => {
    const key = `ASSIGNMENT_QUEUE_${args.orderId}`;
    return OrderService._persistNotificationAction(key, {
      type: 'assignment',
      orderId: args.orderId,
      driver: args.driver,
      order: args.order,
      queuedAt: Date.now()
    });
  },

  _enqueuePaymentNotification: (args) => {
    const base = { type: 'payment_approved', orderId: args.orderId,
      order: args.order, driver: args.driver, queuedAt: Date.now() };
    const driver = OrderService._persistNotificationAction(`PAYMENT_DRIVER_QUEUE_${args.orderId}`, Object.assign({}, base, { type: 'payment_driver', channel: 'driver' }));
    const customer = OrderService._persistNotificationAction(`PAYMENT_CUSTOMER_QUEUE_${args.orderId}`, Object.assign({}, base, { type: 'payment_customer', channel: 'customer' }));
    return { ok: true, backend: driver.backend === 'sheet' || customer.backend === 'sheet' ? 'sheet' : 'script_properties' };
  },

  _enqueueCompletionNotification: (args) => {
    const base = { type: 'ride_completed', orderId: args.orderId,
      order: args.order, driver: args.driver, ratingToken: args.ratingToken || '',
      inputPhone: args.inputPhone || '', queuedAt: Date.now() };
    const driver = OrderService._persistNotificationAction(`COMPLETION_DRIVER_QUEUE_${args.orderId}`, Object.assign({}, base, { type: 'completion_driver', channel: 'driver' }));
    const customer = OrderService._persistNotificationAction(`COMPLETION_CUSTOMER_QUEUE_${args.orderId}`, Object.assign({}, base, { type: 'completion_customer', channel: 'customer' }));
    return { ok: true, backend: driver.backend === 'sheet' || customer.backend === 'sheet' ? 'sheet' : 'script_properties' };
  },

  getNotificationQueueStatus: () => {
    const now = Date.now();
    const items = [];
    const props = PropertiesService.getScriptProperties().getProperties();
    const queuePrefixes = ['POST_CREATE_QUEUE_', 'ASSIGNMENT_QUEUE_', 'PAYMENT_DRIVER_QUEUE_', 'PAYMENT_CUSTOMER_QUEUE_', 'COMPLETION_DRIVER_QUEUE_', 'COMPLETION_CUSTOMER_QUEUE_', 'CHANNEL_NOTIFICATION_QUEUE_'];
    const addItem = (key, raw, stateOverride) => {
      let value = {};
      try { value = JSON.parse(raw || '{}'); } catch (e) { value = {}; }
      const baseKey = value.queueKey || key;
      const itemValue = value.item || value;
      const prefix = queuePrefixes.find(prefix => baseKey.indexOf(prefix) === 0) || '';
      const orderId = itemValue.orderId || baseKey.slice(prefix.length);
      const ageReference = stateOverride === 'inflight' ? value.claimedAt : itemValue.queuedAt || value.claimedAt;
      const ageMs = Math.max(0, now - Number(ageReference || now));
      const state = stateOverride || (prefix ? 'queued' : 'unknown');
      items.push({
        id: baseKey,
        orderId: String(orderId || ''),
        type: prefix.replace(/_QUEUE_$/, '').toLowerCase(),
        channel: itemValue.channel || (baseKey.includes('TELEGRAM') ? 'telegram' : baseKey.includes('WHATSAPP') ? 'whatsapp' : 'system'),
        state,
        attempts: Number(itemValue.attempts || 0),
        lastError: String(itemValue.lastError || '').slice(0, 300),
        queuedAt: itemValue.queuedAt || value.claimedAt || null,
        lastAttemptAt: itemValue.lastAttemptAt || null,
        nextAttemptAt: itemValue.nextAttemptAt || null,
        stuck: state === 'inflight' ? ageMs > 5 * 60 * 1000 : (Number(itemValue.attempts || 0) >= 3 && ageMs > 15 * 60 * 1000),
        ageMs
      });
    };
    Object.keys(props).filter(key => queuePrefixes.some(prefix => key.indexOf(prefix) === 0)).forEach(key => addItem(key, props[key]));
    Object.keys(props).filter(key => key.indexOf('INFLIGHT_') === 0).forEach(key => addItem(key, props[key], 'inflight'));

    // Failed individual channel deliveries are persisted in NotificationQueue.
    try {
      const sheet = Utils.getSS().getSheetByName(NotificationQueue.SHEET_NAME);
      if (sheet && sheet.getLastRow() > 1) {
        const values = sheet.getDataRange().getValues();
        const queueHeaders = values[0].map(Utils.normalizeHeader);
        const queueCol = name => queueHeaders.indexOf(name);
        values.slice(1).forEach(row => {
          const createdAt = row[0] instanceof Date ? row[0].getTime() : Number(row[0]) || null;
          const attempts = Number(row[queueCol('retry_count')] >= 0 ? row[queueCol('retry_count')] : row[5] || 0);
          const jobType = String(row[queueCol('job_type')] >= 0 ? row[queueCol('job_type')] || '' : '');
          let actionPayload = {};
          if (jobType) { try { actionPayload = JSON.parse(String(row[queueCol('payload_json')] >= 0 ? row[queueCol('payload_json')] || '{}' : '{}')); } catch (_) {} }
          const rowState = String(row[queueCol('status')] >= 0 ? row[queueCol('status')] || '' : '').toLowerCase();
          const state = rowState === 'failed' || attempts >= 3 ? 'failed' : rowState === 'inflight' ? 'inflight' : 'retry_pending';
          const lastAttemptAt = queueCol('last_attempt_at') >= 0 ? row[queueCol('last_attempt_at')] : null;
          const nextAttemptAt = queueCol('next_attempt_at') >= 0 ? row[queueCol('next_attempt_at')] : null;
          items.push({
            id: `sheet_${row[1]}_${row[2]}_${createdAt || ''}`,
            orderId: String(row[1] || actionPayload.orderId || (actionPayload.order && actionPayload.order.order_id) || ''),
            type: jobType || (String(row[2] || '').indexOf('action:') === 0 ? String(row[2]).slice(7) : 'channel_retry'),
            channel: jobType ? 'GAS outbox' : String(row[2] || 'system'),
            state, attempts, lastError: String(row[6] || '').slice(0, 300),
            queuedAt: createdAt, lastAttemptAt, nextAttemptAt,
            stuck: attempts >= 3 || (createdAt && now - createdAt > 30 * 60 * 1000), ageMs: createdAt ? now - createdAt : 0
          });
        });
      }
    } catch (e) { Utils.log('WARN', 'Queue status read failed', e.toString()); }
    return Utils.json({ ok: true, data: {
      items: items.sort((a, b) => Number(b.queuedAt || 0) - Number(a.queuedAt || 0)),
      summary: {
        total: items.length,
        queued: items.filter(item => item.state === 'queued' || item.state === 'retry_pending').length,
        inflight: items.filter(item => item.state === 'inflight').length,
        stuck: items.filter(item => item.stuck).length
      },
      checkedAt: new Date().toISOString()
    }});
  },

  processQueuedPostCreateActions: () => {
    // Claim queue items while holding the lock, then perform network calls
    // after releasing it. A WhatsApp/Telegram timeout must not block all
    // order creation and assignment requests in the script.
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(CONSTANTS.LOCK_SHORT)) return { ok: false, error: 'Busy' };
    const props = PropertiesService.getScriptProperties();
    const claims = [];
    try {
      const all = props.getProperties();
      const now = Date.now();
      // Recover claims left behind by a terminated Apps Script execution.
      Object.keys(all).filter(k => k.indexOf('INFLIGHT_') === 0).forEach(claimKey => {
        try {
          const claim = JSON.parse(all[claimKey]);
          if (now - Number(claim.claimedAt || 0) > 5 * 60 * 1000 && claim.queueKey && claim.item) {
            props.setProperty(claim.queueKey, JSON.stringify(claim.item));
            props.deleteProperty(claimKey);
          }
        } catch (e) {
          props.deleteProperty(claimKey);
        }
      });
      Object.keys(all)
        .filter(k => k.indexOf('POST_CREATE_QUEUE_') === 0 || k.indexOf('ASSIGNMENT_QUEUE_') === 0 || k.indexOf('PAYMENT_DRIVER_QUEUE_') === 0 || k.indexOf('PAYMENT_CUSTOMER_QUEUE_') === 0 || k.indexOf('COMPLETION_DRIVER_QUEUE_') === 0 || k.indexOf('COMPLETION_CUSTOMER_QUEUE_') === 0 || k.indexOf('CHANNEL_NOTIFICATION_QUEUE_') === 0)
        .forEach(key => {
          let item;
          try { item = JSON.parse(all[key]); } catch (e) { item = {}; }
          if (Number(item.nextAttemptAt || 0) > now) return;
          const claimKey = `INFLIGHT_${key}`;
          // Do not overwrite a claim made by another trigger invocation.
          if (all[claimKey]) return;
          props.setProperty(claimKey, JSON.stringify({
            queueKey: key,
            item,
            claimedAt: now
          }));
          props.deleteProperty(key);
          claims.push({ claimKey, queueKey: key, item });
        });
    } finally {
      try { lock.releaseLock(); } catch (e) {}
    }

    const settings = SettingsService.getMap();
    let processed = 0;
    claims.forEach(claim => {
      try {
        const item = claim.item || {};
        if (claim.queueKey.indexOf('CHANNEL_NOTIFICATION_QUEUE_') === 0) {
          const channelResult = NotificationQueue._sendQueuedChannel(item, settings);
          if (!channelResult || !channelResult.ok) throw new Error(channelResult && channelResult.error || 'Queued channel notification failed');
        } else if (claim.queueKey.indexOf('ASSIGNMENT_QUEUE_') === 0) {
          // sendDriverAssignment already returns per-channel results. Retrying
          // the whole operation can duplicate a successful WhatsApp message
          // when Telegram failed on the same attempt.
          const assignRes = NotificationService.sendDriverAssignment(item.driver, item.order, settings);
          if (!assignRes || !assignRes.ok) throw new Error(assignRes?.error || 'Assignment notification failed');
          try { NotificationService.sendOrderTakenInGroup(item.driver, item.order, settings); } catch (e) {}
        } else if (claim.queueKey.indexOf('PAYMENT_DRIVER_QUEUE_') === 0) {
          const driver = item.driver || {};
          const driverNotice = NotificationService.sendPaymentApproved(item.order || {}, driver, settings);
          if (!driverNotice || !driverNotice.ok) throw new Error(driverNotice?.error || 'Payment driver notification failed');
        } else if (claim.queueKey.indexOf('PAYMENT_CUSTOMER_QUEUE_') === 0) {
          const customerResult = NotificationService.sendToCustomer(item.order || {}, item.driver || {}, settings);
          if (!customerResult || !customerResult.ok) throw new Error(customerResult?.error || 'Payment customer notification failed');
        } else if (claim.queueKey.indexOf('COMPLETION_DRIVER_QUEUE_') === 0) {
          const driver = item.driver || { driver_name: item.order?.driver_name, phone: item.inputPhone };
          const driverNotice = NotificationService.sendRideCompleted(item.order || {}, driver, settings);
          if (!driverNotice || !driverNotice.ok) throw new Error(driverNotice?.error || 'Completion driver notification failed');
        } else if (claim.queueKey.indexOf('COMPLETION_CUSTOMER_QUEUE_') === 0) {
          const driver = item.driver || { driver_name: item.order?.driver_name, phone: item.inputPhone };
          const passengerOrder = Object.assign({}, item.order || {}, { rating_token: item.ratingToken || '' });
          const passengerResult = NotificationService.sendRideCompletedToCustomer(passengerOrder, driver, settings);
          if (!passengerResult || !passengerResult.ok) throw new Error(passengerResult?.error || 'Completion customer notification failed');
        } else {
          const pickupDate = item.pickupDate ? new Date(item.pickupDate) : null;
          OrderService._executePostCreateActions(
            item.orderId, item.payload || {}, pickupDate, item.priceVal,
            item.pricingRes || null, settings
          );
        }
        props.deleteProperty(claim.claimKey);
        processed++;
      } catch (e) {
        const previous = claim.item || {};
        const attempts = Number(previous.attempts || 0) + 1;
        const retryItem = Object.assign({}, previous, {
          attempts,
          lastError: e.toString(),
          lastAttemptAt: Date.now(),
          // Back off up to 15 minutes while keeping the item durable.
          nextAttemptAt: Date.now() + Math.min(15 * 60 * 1000, 30 * 1000 * Math.pow(2, Math.min(attempts - 1, 5)))
        });
        props.setProperty(claim.queueKey, JSON.stringify(retryItem));
        props.deleteProperty(claim.claimKey);
        Utils.log('ERROR', 'Queued order notification failed; scheduled retry', {
          key: claim.queueKey, attempts, error: e.toString()
        });
      }
    });
    return { ok: true, processed, claimed: claims.length };
  },

  _getOrderNotificationChannels: (order) => {
    let channels = order && (order.notification_channels || order.notificationChannels || '');
    if (typeof channels === 'string') {
      try { channels = JSON.parse(channels); } catch (_) { channels = []; }
    }
    return OrderService._normalizeNotificationChannels(channels);
  },

  _executePostCreateActions: (orderId, payload, pickupDate, price, pricingRes, settings) => {
    const notificationOrder = {
       order_id: orderId,
       customer_name: payload.customer_name || payload.customerName,
       customer_phone: Utils.normalizePhone(payload.customer_phone || payload.customerPhone),
       pickup_address: payload.pickup_address || payload.pickupAddress,
       pickup_exact_address: payload.pickup_exact_address || payload.pickupExactAddress || '',
       pickup_notes: payload.pickup_notes || payload.pickupNotes || '',
       destination_address: payload.destination_address || payload.destinationAddress,
       destination_exact_address: payload.destination_exact_address || payload.destinationExactAddress || '',
       destination_notes: payload.destination_notes || payload.destinationNotes || '',
       pickup_datetime: pickupDate,
       price: price,
       notes: payload.notes || '',
       passengers: String(payload.passengers || '1'),
        luggage: payload.luggage || 0,
       flight_number: payload.flight_number || payload.flightNumber || '',
       payment_method: payload.payment_method || payload.paymentMethod || 'cash',
       pickup_lat: payload.pickup_lat || payload.pickupLat,
       pickup_lng: payload.pickup_lng || payload.pickupLng,
       destination_lat: payload.destination_lat || payload.destinationLat || payload.destLat,
       destination_lng: payload.destination_lng || payload.destinationLng || payload.destLng
    };

    // 1. Send Notifications
    // [DEBUG] Log what we're about to send
    Utils.log('DEBUG', 'OrderService._executePostCreateActions: Calling sendNewOrder', {
      orderId,
      notificationChannels: payload.notificationChannels,
      payloadKeys: Object.keys(payload)
    });
    
    const notificationChannels = OrderService._normalizeNotificationChannels(payload.notificationChannels || payload.notification_channels);
    const notificationRes = NotificationService.sendNewOrder(notificationOrder, settings, notificationChannels);

    // 2. Transition to BROADCASTED
    const broadcastIds = {};
    let whatsappMsgId = '';
    let isSuccess = false;
    let errors = [];

    if (notificationRes) {
      if (notificationRes.whatsapp) {
          if (notificationRes.whatsapp.ok) {
              whatsappMsgId = notificationRes.whatsapp.bridgeMessageId || 'sent';
              broadcastIds.whatsapp = whatsappMsgId;
              isSuccess = true;
          } else {
              errors.push(`WhatsApp: ${notificationRes.whatsapp.error || 'Failed'}`);
          }
      } else if (notificationRes.whatsapp === null) {
          // Null response means the channel wasn't in activeChannels; treat as skipped not error
          Utils.log('DEBUG', 'WhatsApp notification skipped (not in active channels)', { orderId });
      } else {
          errors.push('WhatsApp: No response');
      }
      
      if (notificationRes.telegram) {
          if (notificationRes.telegram.ok && notificationRes.telegram.messageId) {
              broadcastIds.telegram = notificationRes.telegram.messageId;
              isSuccess = true;
          } else if (!notificationRes.telegram.ok) {
              errors.push(`Telegram: ${notificationRes.telegram.error || 'Failed'}`);
          }
      } else if (notificationRes.telegram === null) {
          // Null response means the channel wasn't in activeChannels; treat as skipped not error
          Utils.log('DEBUG', 'Telegram notification skipped (not in active channels)', { orderId });
      } else {
          errors.push('Telegram: No response');
      }
    }

    if (!isSuccess) {
        const failureDetails = errors.join(' | ');
        Utils.log('ERROR', 'CRITICAL: All notification channels failed', {
          orderId,
          failureDetails,
          notificationRes
        });

        // [BUG-003 FIX] Add retry_count to enable automatic retry of failed notifications
        OrderService.update({
          orderId,
          updates: {
            status: 'NOTIFICATION_FAILED',
            retry_count: 1,
            error_log: failureDetails
          },
          skipFirebase: false,
          skipAuth: true
        }, settings);

        try {
            NotificationService.sendAdminAlert(`⚠️ Order ${orderId} failed to broadcast: ${failureDetails}`, settings);
        } catch (e) {
            Utils.log('ERROR', 'Admin alert also failed', { error: e.toString() });
        }
        return { ok: false, error: failureDetails || 'All notification channels failed' };
    }

    OrderService.update({
      orderId,
      updates: {
        status: OrderStatus.BROADCASTED,
        broadcast_msg_id: JSON.stringify(broadcastIds),
        whatsapp_msg_id: whatsappMsgId
      },
      skipFirebase: true,
      skipAuth: true
    }, settings);

    // 3. Stats & CRM
    DashboardService.updateStatsIncremental({ ordersToday: 1, pendingCount: 1, pending: price });
    CustomerService.updateProfile({ ...payload, price, customerPhone: notificationOrder.customer_phone });

    // 4. Firebase Sync
    if (Firebase.isEnabled()) {
      const firebaseSync = Firebase.set(Utils.getFirebaseOrderPath(orderId), {
        ...Utils.toSnakeCase(notificationOrder),
        status: OrderStatus.BROADCASTED,
        timestamp: Date.now()
      });
      if (!firebaseSync.ok) {
        Utils.log('WARN', 'OrderProjectionSyncFailed', { orderId, error: firebaseSync.error });
        Firebase.enqueueOrderSync(orderId, 'upsert', firebaseSync.error);
      }
    }
    return { ok: true, broadcastIds };
  },

  getOrderDetails: (payload, settings) => {
    const { phone } = payload;
    const lookupId = String(payload.order_id || payload.orderId || '').replace(/^null$/i, '').trim();
    if (!lookupId) return Utils.error('Order not found', 404);
    let order = null;

    // [OPTIMIZATION REMOVED] Sheets-First enforced for stability
    // try { const fbOrder = Firebase.get(...) } catch ...

    // Fallback: Use LiteData for ultra-fast lookup from Sheets
    const liteOrders = SheetRepository.getLite('Orders', Schema.Columns.Orders);
    let orderIdx = liteOrders.findIndex(o => Utils.compareIds(o.order_id, lookupId));

    // [FIX] Robust ID fallback: if frontend sends "1092" without "TAXI-" prefix, retry with prefix
    if (orderIdx === -1 && !lookupId.includes('-')) {
        orderIdx = liteOrders.findIndex(o => Utils.compareIds(o.order_id, `TAXI-${lookupId}`));
    }
    
    if (orderIdx === -1) return Utils.error('Order not found', 404);
    order = liteOrders[orderIdx];
    const rowIndex = orderIdx + 2;

    // Robust Driver Phone Lookup
    // Ensure empty fallback when neither header form exists.
    let driverPhone = Utils.normalizePhone(order.driver_phone || order.driverphone || '');
    const driverId = order.driver_id || order.driverid;

    // Fetch Driver Details (for Car Info & Phone Fallback)
    let driverObj = null;
    if (driverId) {
        const driversMap = Utils.getDataMap('Drivers', 'driver_id');
        driverObj = driversMap.get(String(driverId).trim());
        if (driverObj && !driverPhone) {
             driverPhone = Utils.normalizePhone(driverObj.phone);
        }
    }

    const inputPhone = Utils.normalizePhone(phone);
    
    let isAuthorized = false;
    // 1. Check Auth Token (Highest Priority for WebApp)
    const token = payload.authToken || (payload.request && payload.request.authToken);
    if (token && Utils.checkAuth(token, 'admin', settings)) {
        isAuthorized = true;
    } else if (token && Utils.checkAuth(token, 'driver', settings)) {
        // Valid driver token - does it match this order?
        const driverIdFromToken = String(token).split('_')[1];
        if (Utils.compareIds(driverIdFromToken, driverId)) {
            isAuthorized = true;
        }
    }

    // 2. Phone-based Check (e.g. from WhatsApp Redirect URL)
    // [FIX] Normalize both sides before comparing — avoids false negatives from format differences (e.g. 0533... vs 972533...)
    if (!isAuthorized && !token && inputPhone) {
        const normalizedDriverPhone = Utils.normalizePhone(driverPhone || '');

        if (normalizedDriverPhone && normalizedDriverPhone === inputPhone) {
            // Primary: verify phone belongs to an ACTIVE driver via phone-keyed map
            const driversMapByPhone = Utils.getDataMap(Schema.Sheets.DRIVERS, 'phone', { transformKey: k => Utils.normalizePhone(k) });
            const driverByPhone = driversMapByPhone.get(inputPhone);

            if (driverByPhone && driverByPhone.status === DriverStatus.ACTIVE) {
                isAuthorized = true;
            } else if (driverId && !isAuthorized) {
                // [FIX] Fallback: newly registered driver may have stale cache showing pending_approval.
                // Re-lookup by driverId (different cache key) to get fresh status.
                const driversMapById = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id');
                const driverById = driversMapById.get(String(driverId).trim());
                const freshPhone = driverById ? Utils.normalizePhone(driverById.phone) : '';
                if (freshPhone && freshPhone === inputPhone && driverById.status !== DriverStatus.DELETED && driverById.status !== DriverStatus.BLOCKED) {
                    isAuthorized = true;
                    Utils.log("DEBUG", "getOrderDetails: authorized via driverId fallback", { driverId, freshStatus: driverById.status });
                }
            }
        }
    }

    if (!isAuthorized) {
        // [FIX] Log driverPhone normalized to help diagnose future mismatches
        Utils.log("WARN", "Unauthorized getOrderDetails Attempt", {
            orderId: lookupId,
            phoneEntered: inputPhone,
            assignedPhoneRaw: driverPhone,
            assignedPhoneNorm: Utils.normalizePhone(driverPhone || ''),
            assignedId: driverId,
            hasToken: !!token
        });
        return Utils.error('Unauthorized - Access Denied', 403);
    }

    const isPaid = String(order.payment_completed || order.paymentcompleted || '').toLowerCase() === 'true';
    const commPct = getCommissionPct(settings);
    const commission = Utils.parsePrice(order.commission) > 0
        ? Utils.parsePrice(order.commission)
        : calculateCommissionAmount(order.price, settings);
    const driverProfit = order.driver_profit !== '' && order.driver_profit !== null && order.driver_profit !== undefined
        ? Utils.parsePrice(order.driver_profit)
        : Utils.parsePrice(order.price) - commission;
    const driverTotals = Utils.normalizeStatus(order.status) === OrderStatus.COMPLETED
      ? Utils.getLiteData(Schema.Sheets.ORDERS, [
          'driver_id', 'status', 'price', 'commission', 'driver_profit', 'payment_completed'
        ]).filter(item => Utils.compareIds(item.driver_id, driverId) &&
            Utils.normalizeStatus(item.status) === OrderStatus.COMPLETED)
          .reduce((totals, item) => {
            const gross = Utils.parsePrice(item.price);
            const fee = Utils.parsePrice(item.commission);
            const paid = ['true', '1', 'yes'].includes(String(item.payment_completed || '').toLowerCase().trim());
            const profit = item.driver_profit !== '' && item.driver_profit !== null && item.driver_profit !== undefined
              ? Utils.parsePrice(item.driver_profit) : gross - fee;
            totals.totalRides += 1;
            if (paid) totals.totalCommission += fee;
            totals.grossRevenue += gross;
            totals.totalRevenue += profit;
            return totals;
          }, { totalRides: 0, totalCommission: 0, grossRevenue: 0, totalRevenue: 0 })
      : { totalRides: 0, totalCommission: 0, grossRevenue: 0, totalRevenue: 0 };

    return Utils.json({
        ok: true,
        data: {
            order_id: order.order_id || order.orderId || order.orderid,
            driver_id: order.driver_id ||  order.driverid,
            status: order.status,
            price: order.price,
            commission: commission,
            driver_profit: driverProfit,
            total_rides: driverTotals.totalRides,
            total_revenue: driverTotals.totalRevenue,
            total_commission: driverTotals.totalCommission,
            gross_revenue: driverTotals.grossRevenue,
            pickup_datetime: order.pickup_datetime,
            pickup_address: order.pickup_address,
            destination_address: order.destination_address,
            payment_completed: isPaid,
            customer_name: isPaid ? order.customer_name : 'הושלם תשלום לחשיפה',
            customer_phone: isPaid ? (order.customer_phone || order.customerPhone) : null,
            pickup_notes: isPaid ? order.pickup_notes : null,
            destination_notes: isPaid ? order.destination_notes : null,
            pickup_exact_address: isPaid ? order.pickup_exact_address : null,
            destination_exact_address: isPaid ? order.destination_exact_address : null,
            updated_at: order.updated_at || order.updatedat || order.created_at || order.createdat,
            server_time: new Date().getTime(),
            google_maps_api_key: settings['GOOGLE_MAPS_API_KEY'] || '',
            payment_phone: settings['STATION_PAYMENT_PHONE'] || '',
            paypal_email: settings['STATION_PAYPAL_EMAIL'] || '',
            distanceKm: order.distance_km || order.distancekm,
            duration: order.duration,
            pickupLat: order.pickup_lat || order.pickuplat,
            pickupLng: order.pickup_lng || order.pickuplng,
            destinationLat: order.destination_lat || order.destinationlat,
            destinationLng: order.destination_lng || order.destinationlng,
            passengers: order.passengers,
            luggage: order.luggage,
            flight_number: order.flight_number || order.flightnumber,
            payment_method: order.payment_method || order.paymentmethod,
            driver: driverObj ? {
                name: driverObj.driver_name,
                phone: driverObj.phone,
                carModel: driverObj.car_model || driverObj.carmodel,
                carColor: driverObj.car_color || driverObj.carcolor,
                plateNumber: driverObj.taxi_plate_number || driverObj.taxiplatenumber
            } : null
        }
    });
  },

  getOfferDetails: (payload, settings) => {
      // Public/Semi-public endpoint for drivers to view offer before accepting
      const orderId = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim();
      const phone = payload.phone;
      
      if (!orderId) return Utils.error('Order not found', 404);

      // If phone is provided, check if driver is blocked
      if (phone) {
          const normalizedPhone = Utils.normalizePhone(phone);
          const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'phone', { transformKey: k => Utils.normalizePhone(k) });
          const driver = driversMap.get(normalizedPhone);
          if (driver && driver.status === DriverStatus.BLOCKED) {
              return Utils.error('Unauthorized: Driver blocked', 403);
          }
      }

      const ordersMap = Utils.getDataMap(Schema.Sheets.ORDERS, 'order_id');
      let order = ordersMap.get(orderId);
      if (!order && !orderId.includes('-')) {
          order = ordersMap.get(`TAXI-${orderId}`);
      }
      
      if (!order) return Utils.error('Order not found', 404);

      const offerStatus = Utils.normalizeStatus(order.status);
      const offerableStatuses = [OrderStatus.PENDING, OrderStatus.BROADCASTED, OrderStatus.NOTIFICATION_FAILED];
      if (!offerableStatuses.includes(offerStatus)) {
          return Utils.error('Ride offer is no longer available.', 409);
      }
      const pickupDate = Utils.parseDate(order.pickup_datetime || order.pickupdatetime);
      if (pickupDate && Number.isFinite(pickupDate.getTime()) && Date.now() > pickupDate.getTime() + NotificationService._inviteGraceAfterPickupMs) {
          return Utils.error('Ride offer has expired.', 410);
      }
      
      // Mask Sensitive Info? Maybe not necessary for Offer, but good practice.
      // We send coordinates for the Map.
      return Utils.json({
          ok: true,
          data: {
             orderId: order.order_id || order.orderId || order.orderid,
             price: order.price,
             pickup_address: order.pickup_address,
             destination_address: order.destination_address,
             pickupLat: order.pickup_lat || order.pickuplat,
             pickupLng: order.pickup_lng || order.pickuplng,
             destLat: order.destination_lat || order.destinationlat || order.dest_lat || order.destlat,
             destLng: order.destination_lng || order.destinationlng || order.dest_lng || order.destlng,
             google_maps_api_key: settings['GOOGLE_MAPS_API_KEY'] || '',
             passengers: order.passengers,
             luggage: order.luggage,
             payment_method: order.payment_method || order.paymentmethod
          }
      });
  },

  getPaymentInfo: (payload, settings) => {
    const oid = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim();
    if (!oid) return Utils.error('Invalid Order ID');

    const ordersMap = Utils.getDataMap('Orders', 'order_id');
    let order = ordersMap.get(String(oid).trim());
    
    // [FIX] Robust Lookup for Payment
    if (!order && !String(oid).includes('-')) {
        order = ordersMap.get(`TAXI-${oid}`);
    }

    if (!order) {
        Utils.log("ERROR", "Order not found", { requestOrderId: oid });
        return Utils.error('הזמנה לא נמצאה', 404);
    }
    
    const token = payload.authToken || '';
    const authSettings = settings || SettingsService.getMap();
    const isAdmin = Utils.checkAuth(token, 'admin', authSettings);
    const isAssignedDriver = Utils.checkAuth(token, 'driver', authSettings) &&
      Utils.compareIds(String(token).split('_')[1], order.driver_id || order.driverid);
    const isOwningPassenger = Utils.checkAuth(token, 'passenger', authSettings) &&
      Utils.normalizePhone(String(token).split('_')[1] || '') === Utils.normalizePhone(order.customer_phone || order.customerphone || '');
    if (!isAdmin && !isAssignedDriver && !isOwningPassenger) return Utils.error('Unauthorized order payment lookup', 403);

    // Check Status for fail-fast
    const isPaid = String(order.payment_completed || '').toLowerCase() === 'true';

    const fullPrice = parseFloat(String(order.price || "0").replace(/[₪,]/g, '').trim()) || 0;
    const commPct = getCommissionPct(settings);
    const commission = Number(order.commission) || Math.round(fullPrice * (commPct / 100));
    
    // [FIX] Return CamelCase for React Frontend
    return Utils.json({
      ok: true,
      data: {
        price: fullPrice,
        commission: commission,
        paymentPhone: settings['STATION_PAYMENT_PHONE'],
        paypalEmail: settings['STATION_PAYPAL_EMAIL'],
        orderId: order.order_id,
        status: order.status,
        paymentCompleted: isPaid,
        createdAt: order.created_at,
        serverTime: Date.now()
      }
    });
  },

  /**
   * Increment total_rides for a driver
   */
  incrementRides: (driverId) => {
      // Use direct sheet access for write consistency
      const sheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
      const data = sheet.getDataRange().getValues();
      const canonicalMap = Utils.getCanonicalMap();
      const headers = data[0].map(h => {
        const norm = Utils.normalizeHeader(h);
        return canonicalMap[norm] || norm;
      });
      const idIdx = headers.indexOf('driver_id');
      const ridesIdx = headers.indexOf('total_rides');
      
      if (idIdx === -1 || ridesIdx === -1) return false;
      
      const rowIndex = data.findIndex(row => Utils.compareIds(row[idIdx], driverId)) + 1;
      if (rowIndex <= 1) return false;
      
      const current = parseInt(data[rowIndex-1][ridesIdx]) || 0;
      Utils.queueFirebaseRowSync(sheet, rowIndex);
      sheet.getRange(rowIndex, ridesIdx + 1).setValue(current + 1);
      
      Utils.clearCache('Drivers');
      Utils.syncFirebaseRow(sheet, rowIndex);
      
      return true;
  },

  getAll: (payload) => {
    const page = parseInt(payload.page) || 1;
    const pageSize = Math.min(Math.max(parseInt(payload.pageSize) || 20, 1), 100);
    
    // OPTIMIZATION: If page 1, strictly fetch only needed rows + buffer (e.g. 50) from Sheets
    // This avoids reading 1000s of rows for the default view.
    const limit = page === 1 ? Math.max(pageSize, 50) : 0; 
    const data = Utils.getData('Orders', false, limit);
    const statusFilter = String(payload.status || '').trim();
    const activeStatuses = new Set([
      OrderStatus.PENDING, OrderStatus.BROADCASTED, OrderStatus.ASSIGNED,
      OrderStatus.CONFIRMED, OrderStatus.ARRIVED, OrderStatus.ON_ROUTE,
      OrderStatus.IN_PROGRESS, OrderStatus.WAITING_APPROVAL, OrderStatus.PAID
    ].map(Utils.normalizeStatus));
    const filtered = statusFilter
      ? data.filter(order => statusFilter.toLowerCase() === 'active'
          ? activeStatuses.has(Utils.normalizeStatus(order.status))
          : Utils.normalizeStatus(order.status) === Utils.normalizeStatus(statusFilter))
      : data;
    const settings = SettingsService.getMap();
    
    // Sorting by created_at desc (efficient)
    const sorted = filtered.slice().sort((a, b) => {
        const tA = Utils.parseDate(a.created_at)?.getTime() || 0;
        const tB = Utils.parseDate(b.created_at)?.getTime() || 0;
        return tB - tA;
    });
    
    const startIdx = (page - 1) * pageSize;
    const paginated = sorted.slice(startIdx, startIdx + pageSize).map(order => {
      const fullPrice = Utils.parsePrice(order.price);
      const commission = Utils.parsePrice(order.commission) > 0
        ? Utils.parsePrice(order.commission)
        : calculateCommissionAmount(fullPrice, settings);
      return {
        ...order,
        commission,
        driver_profit: order.driver_profit !== '' && order.driver_profit !== null && order.driver_profit !== undefined
          ? Utils.parsePrice(order.driver_profit)
          : fullPrice - commission
      };
    });
    
    return Utils.json({ 
      ok: true, 
      data: { 
        items: paginated, 
        total: filtered.length,
        timestamp: Utils.now()
      } 
    });
  },

  /**
   * Alias for getStatus - used by ActionHandlers and Dashboard
   */
  getOne: (orderId, phone, authToken, settings) => OrderService.getStatus(orderId, phone, authToken, settings),

  getStatus: (orderId, phone, authToken, settings) => {
    if (!orderId) return Utils.error('Invalid ID');
    const lookupId = String(orderId).trim();
    
    // Audit Fix #20: Use Map for O(1) lookup instead of find()
    const ordersMap = Utils.getDataMap(Schema.Sheets.ORDERS, 'order_id');
    const order = ordersMap.get(lookupId);
    
    // [COMPAT] Try without DASH if first lookup falls
    if (!order && !lookupId.includes('-')) {
        const withDash = ordersMap.get(`TAXI-${lookupId}`);
        if (withDash) return OrderService.getStatus(`TAXI-${lookupId}`, phone, authToken, settings);
    }

    if (!order) {
        Utils.log("ERROR", "Order search failed", { lookupId, keysInMap: Array.from(ordersMap.keys()).slice(0, 10) });
        return Utils.error('הזמנה לא נמצאה', 404);
    }

    const token = authToken || '';
    const authSettings = settings || SettingsService.getMap();
    const isAdmin = token && Utils.checkAuth(token, 'admin', authSettings);
    const inputPhone = Utils.normalizePhone(phone || '');
    const customerPhone = Utils.normalizePhone(order.customer_phone || order.customerphone || '');
    const driverPhone = Utils.normalizePhone(order.driver_phone || order.driverphone || '');
    const isPassenger = token && Utils.checkAuth(token, 'passenger', authSettings) &&
      Utils.normalizePhone(String(token).split('_')[1] || '') === customerPhone && (!inputPhone || inputPhone === customerPhone);
    const tokenDriverId = token && Utils.checkAuth(token, 'driver', authSettings) ? String(token).split('_')[1] : '';
    const isDriver = !!tokenDriverId && Utils.compareIds(tokenDriverId, order.driver_id || order.driverid) &&
      (!inputPhone || !driverPhone || inputPhone === driverPhone);
    const isOrderParty = isPassenger || isDriver;
    if (!isAdmin && !isOrderParty) return Utils.error('Unauthorized order lookup', 403);

    // Preserve the full dashboard record for authenticated admins.
    if (isAdmin) return Utils.json({ ok: true, data: order });

    // Public tracking endpoint: expose ride progress without direct contact details.
    const driver = order.driver_id
      ? Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id').get(order.driver_id)
      : null;
    let driverLocation = null;
    if (order.driver_id && ['assigned', 'confirmed', 'arrived', 'on_route', 'in_progress', 'waiting_approval'].includes(String(order.status || '').toLowerCase())) {
      const locationResult = Firebase.get(`${Utils.getFirebaseOrderPath(order.order_id || order.orderId || order.orderid)}/driver_location`);
      if (locationResult && locationResult.ok) driverLocation = locationResult.data;
    }
    const safeOrder = {
      order_id: order.order_id || order.orderid,
      status: order.status,
      updated_at: order.updated_at || order.updatedat || order.created_at || order.createdat,
      pickup_datetime: order.pickup_datetime || order.pickupdatetime,
      pickup_address: order.pickup_address || order.pickupaddress,
      destination_address: order.destination_address || order.destinationaddress,
      pickup_lat: order.pickup_lat || order.pickuplat,
      pickup_lng: order.pickup_lng || order.pickuplng,
      destination_lat: order.destination_lat || order.destinationlat,
      destination_lng: order.destination_lng || order.destinationlng,
      driver_location: driverLocation,
      price: order.price,
      payment_method: order.payment_method || order.paymentmethod,
      payment_completed: String(order.payment_completed || order.paymentcompleted || '').toLowerCase() === 'true',
      driver: driver ? {
        name: driver.driver_name,
        carModel: driver.car_model || driver.carmodel,
        plateNumber: driver.taxi_plate_number || driver.taxiplatenumber,
        phone: inputPhone === customerPhone ? driver.phone : undefined,
        averageRating: Number(driver.average_rating || driver.averagerating || 5)
      } : null
    };
    return Utils.json({ ok: true, data: safeOrder });
  },

  update: (payload, settings) => {
    // [FIX] BUG #2: Accept settings from ActionHandler to enable admin auth checks
    if (!settings) settings = SettingsService.getMap();
    const sheet = Utils.getSS().getSheetByName(Schema.Sheets.ORDERS);
    payload.orderId = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim(); // Normalize key
    
    // [FIX] Robust ID Lookup (Standardized) for Edit/Update
    // Instead of textFinder(exact), we iterate to find the ID even if formatted differently
    const data = sheet.getDataRange().getValues();
    const headersRaw = data[0];
    const canonicalMap = Utils.getCanonicalMap();
    const headers = headersRaw.map(h => {
        const norm = Utils.normalizeHeader(h);
        return canonicalMap[norm] || norm;
    });

    const idColIdx = headers.indexOf('order_id');
    if (idColIdx === -1) return Utils.error('System Data Error: Missing order_id');

    let rowIndex = -1;
    // Iterate to find
    for (let i = 1; i < data.length; i++) {
        if (Utils.compareIds(data[i][idColIdx], payload.orderId)) {
            rowIndex = i + 1;
            break;
        }
    }
    
    if (rowIndex === -1) {
        Utils.log("ERROR", "Update Failed: Order Not Found", { id: payload.orderId });
        return Utils.error('הזמנה לא נמצאה', 404);
    }

    const orderRow = Utils.getRowMap(sheet.getRange(rowIndex, 1, 1, sheet.getLastColumn()).getValues()[0], headers);
    const orderData = {
        order_id: orderRow.order_id,
        driver_id: orderRow.driver_id,
        driver_phone: orderRow.driver_phone,
        status: orderRow.status
    };

    // [FIX] BUG #1: Read currentStatus BEFORE the auth check where it's logged
    const statusIdx = headers.indexOf('status');
    const currentStatus = sheet.getRange(rowIndex, statusIdx + 1).getValue();

    // [AUTH] Security Check - Skip if internal system call with skipAuth flag
    let isAuthorized = false;
    const adminToken = payload.authToken || (payload.request && payload.request.authToken);

    if (payload.skipAuth) {
        isAuthorized = true; // Internal system calls can bypass auth
    } else {
        // 1. Check Admin Auth
        if (adminToken && Utils.checkAuth(adminToken, 'admin', settings)) {
            isAuthorized = true;
        } else if (adminToken && Utils.checkAuth(adminToken, 'driver', settings)) {
            // Driver Token Check
            const driverIdFromToken = String(adminToken).split('_')[1];
            if (Utils.compareIds(driverIdFromToken, orderRow.driver_id)) {
                isAuthorized = true;
            }
        } else if (adminToken && Utils.checkAuth(adminToken, 'passenger', settings)) {
            const passengerPhone = Utils.normalizePhone(String(adminToken).split('_')[1] || '');
            const orderCustomerPhone = Utils.normalizePhone(orderRow.customer_phone || orderRow.customerphone || '');
            if (passengerPhone && passengerPhone === orderCustomerPhone) isAuthorized = true;
        }

        // 2. Phone-based Check (from App URL)
        if (!isAuthorized && !adminToken && (payload.phone || payload.driverPhone)) {
            let inputPhone = String(payload.phone || payload.driverPhone || '').trim();
            // Defensive check for common frontend-to-backend "null" strings
            if (inputPhone === 'null' || inputPhone === 'undefined' || inputPhone === 'NONE') {
                inputPhone = '';
            }
            
            if (inputPhone) {
                const normalizedInput = Utils.normalizePhone(inputPhone);
                const storedDriverPhone = Utils.normalizePhone(orderRow.driver_phone || orderRow.driverphone || '');
                
                if (storedDriverPhone && storedDriverPhone === normalizedInput) {
                    isAuthorized = true;
                } else if (orderRow.driver_id) {
                    // Check via driver_id if phone on order row is empty/stale
                    const driversMap = Utils.getDataMap('Drivers', 'driver_id');
                    const driver = driversMap.get(orderRow.driver_id);
                    if (driver && Utils.normalizePhone(driver.phone) === normalizedInput) {
                        isAuthorized = true;
                    }
                }
            }
        }
    }

    if (!isAuthorized) {
        Utils.log("WARN", "Unauthorized Update Attempt", { 
            orderId: payload.orderId, 
            phone: payload.phone || 'NONE',
            hasToken: !!adminToken,
            currentStatus: currentStatus,
            storedDriverPhone: orderRow.driver_phone
        });
        return Utils.error('Unauthorized', 403);
    }

    // RESTRICTION: Non-Admin can ONLY update specific fields
    const sensitiveFields = [
        'price', 'commission', 'driver_profit', 'customer_phone', 'customer_name',
        'payment_completed', 'paymentcompleted', 'paymentCompleted',
        'payment_status', 'paymentstatus', 'paymentStatus'
    ];
    const hasSensitiveUpdates = sensitiveFields.some(f => payload.updates[f] !== undefined);
    const isAdmin = adminToken && Utils.checkAuth(adminToken, 'admin', settings);

    if (!isAdmin && adminToken && Utils.checkAuth(adminToken, 'passenger', settings)) {
        const onlyCancellation = Object.keys(payload.updates || {}).every(key => key === 'status') &&
          Utils.normalizeStatus(payload.updates.status) === OrderStatus.CANCELLED;
        if (!onlyCancellation) return Utils.error('Passengers may only cancel their own order.', 403);
    }
    if (!isAdmin && adminToken && Utils.checkAuth(adminToken, 'driver', settings)) {
        const allowedDriverStatuses = [OrderStatus.ARRIVED, OrderStatus.ON_ROUTE, OrderStatus.IN_PROGRESS];
        const onlyDriverProgress = Object.keys(payload.updates || {}).every(key => key === 'status' || key === 'arrived_at') &&
          allowedDriverStatuses.includes(Utils.normalizeStatus(payload.updates.status));
        if (!onlyDriverProgress) return Utils.error('Driver session may only update ride progress.', 403);
    }

    if (hasSensitiveUpdates && !isAdmin) {
        return Utils.error('Unauthorized: Sensitive field update restricted to admin.', 403);
    }
    // [FIX] BUG #1: statusIdx and currentStatus are now declared earlier (before auth check)

    // Guard: State Machine Check
    if (payload.updates.status) {
        if (Utils.normalizeStatus(payload.updates.status) === OrderStatus.PAID &&
            !Utils.checkAuth(adminToken, 'admin', settings)) {
            return Utils.error('Unauthorized: Only an administrator can approve payment.', 403);
        }
        if (!StateMachine.canTransition(currentStatus, payload.updates.status)) {
             return Utils.error(`מעבר סטטוס לא חוקי: ${currentStatus} -> ${payload.updates.status}`);
        }
        
        // Auto-Clear Driver on Cancel
        if (payload.updates.status === OrderStatus.CANCELLED) {
            payload.updates.driver_id = '';
            payload.updates.driver_name = '';
            payload.updates.driver_phone = '';
        }

        // Audit Trail
        Utils.log("AUDIT", "OrderStatusChange", { 
            orderId: payload.orderId, 
            from: currentStatus, 
            to: payload.updates.status 
        });

        // [NEW] Track assignment and arrival times for metrics
        const nowTime = Utils.now();
        if ((payload.updates.status === OrderStatus.ASSIGNED || payload.updates.status === OrderStatus.CONFIRMED) && !orderRow.assigned_at) {
             payload.updates.assigned_at = nowTime;
        }
        if (payload.updates.status === OrderStatus.ARRIVED && !orderRow.arrived_at) {
             payload.updates.arrived_at = nowTime;
        }

        // [NEW] Handle Stats & Firebase Sync per Status Transition
        const oldStatusNorm = Utils.normalizeStatus(currentStatus);
        const newStatusNorm = Utils.normalizeStatus(payload.updates.status);

        if (oldStatusNorm !== newStatusNorm) {
            const price = Utils.parsePrice(data[rowIndex-1][headers.indexOf('price')]);
            const statsUpdate = {};
            
            // Re-mapping status for decrement/increment
            const statusKeyMap = {
                [OrderStatus.PENDING]: 'pendingCount',
                [OrderStatus.BROADCASTED]: 'pendingCount', // Treat broadcasted as pending
                [OrderStatus.CONFIRMED]: 'activeCount',
                [OrderStatus.ASSIGNED]: 'activeCount',
                [OrderStatus.ARRIVED]: 'activeCount',
                [OrderStatus.IN_PROGRESS]: 'activeCount',
                [OrderStatus.COMPLETED]: 'completedCount',
                [OrderStatus.CANCELLED]: 'cancelledCount'
            };

            if (statusKeyMap[oldStatusNorm]) statsUpdate[statusKeyMap[oldStatusNorm]] = -1;
            if (statusKeyMap[newStatusNorm]) statsUpdate[statusKeyMap[newStatusNorm]] = 1;

            // Revenue shift
            const revKeyMap = {
                [OrderStatus.PENDING]: 'pending',
                [OrderStatus.BROADCASTED]: 'pending',
                [OrderStatus.CONFIRMED]: 'confirmed',
                [OrderStatus.ASSIGNED]: 'confirmed',
                [OrderStatus.ARRIVED]: 'confirmed',
                [OrderStatus.IN_PROGRESS]: 'confirmed',
                [OrderStatus.COMPLETED]: 'completed',
                [OrderStatus.CANCELLED]: 'cancelled'
            };
            if (revKeyMap[oldStatusNorm]) statsUpdate[revKeyMap[oldStatusNorm]] = -price;
            if (revKeyMap[newStatusNorm]) statsUpdate[revKeyMap[newStatusNorm]] = price;

            // Global revenue only on completion
            if (newStatusNorm === OrderStatus.COMPLETED) {
                statsUpdate.totalRevenue = price;
                const settings = SettingsService.getMap();
                const commPct = getCommissionPct(settings);
                statsUpdate.stationCommission = price * (commPct / 100);
            }

            DashboardService.updateStatsIncremental(statsUpdate);
        }

        // Firebase Sync - FOR ANY UPDATE (status, notes, coords, etc.)
        if (!payload.skipFirebase) {
            try {
                if (newStatusNorm === OrderStatus.CANCELLED) {
                    const firebaseSync = Firebase.remove(Utils.getFirebaseOrderPath(payload.orderId));
                    if (!firebaseSync.ok) {
                        Utils.log('WARN', 'OrderProjectionSyncFailed', { orderId: payload.orderId, operation: 'delete', error: firebaseSync.error });
                        Firebase.enqueueOrderSync(payload.orderId, 'delete', firebaseSync.error);
                    }
                } else {
                    // Sync EVERYTHING to Firebase to ensure real-time UI consistency
                    const fbPayload = { 
                        ...Utils.toSnakeCase(payload.updates),
                        updated_at: new Date().toISOString(),
                        order_id: payload.orderId
                    };
                    
                    // [SYNC FIX] Ensure coordinates are included if they're being updated
                    if (payload.updates.pickup_lat || payload.updates.pickupLat) fbPayload.pickup_lat = payload.updates.pickup_lat || payload.updates.pickupLat;
                    if (payload.updates.pickup_lng || payload.updates.pickupLng) fbPayload.pickup_lng = payload.updates.pickup_lng || payload.updates.pickupLng;
                    if (payload.updates.destination_lat || payload.updates.destinationLat) fbPayload.destination_lat = payload.updates.destination_lat || payload.updates.destinationLat;
                    if (payload.updates.destination_lng || payload.updates.destinationLng) fbPayload.destination_lng = payload.updates.destination_lng || payload.updates.destinationLng;

                    const firebaseSync = Firebase.update(Utils.getFirebaseOrderPath(payload.orderId), fbPayload);
                    if (!firebaseSync.ok) {
                        Utils.log('WARN', 'OrderProjectionSyncFailed', { orderId: payload.orderId, error: firebaseSync.error });
                        Firebase.enqueueOrderSync(payload.orderId, newStatusNorm === OrderStatus.CANCELLED ? 'delete' : 'upsert', firebaseSync.error);
                    }
                }
            } catch (e) { Utils.log("WARN", "Firebase Sync Failed", e.toString()); }
        }

        // NOTIFY CUSTOMER ON ARRIVED
        if (payload.updates.status === OrderStatus.ARRIVED && currentStatus !== OrderStatus.ARRIVED) {
             try {
                const dIdIdx = headers.indexOf('driver_id') > -1 ? headers.indexOf('driver_id') : headers.indexOf('driverid');
                // Use rowIndex (calculated earlier) to look up data
                if (rowIndex > 0 && dIdIdx > -1) {
                    const rowData = data[rowIndex - 1];
                    const rowDriverId = rowData[dIdIdx];
                    
                    if (rowDriverId) {
                        const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id');
                        const driverObj = driversMap.get(rowDriverId);
                        
                        if (driverObj) {
                            // Construct order object for notification
                            const orderData = {};
                            headers.forEach((h, i) => orderData[h] = rowData[i]);
                            orderData.order_id = payload.orderId;
                            // Ensure key consistency for notification template - Preserve "customer_phone" fix
                            orderData.customer_phone = orderData.customer_phone || orderData.customerphone || '';
                            orderData.customer_name = orderData.customer_name || orderData.customer_phone || '';
                            
                            const arrivalResult = NotificationService._sendWithRetry(
                              'sendDriverArrived',
                              () => NotificationService.sendDriverArrived(orderData, driverObj, SettingsService.getMap()),
                              3,
                              400
                            );
                            if (!arrivalResult.ok) Utils.log('ERROR', 'Passenger arrival notification failed', { orderId: payload.orderId, error: arrivalResult.error });
                        }
                    }
                }
             } catch(e) {
                 Utils.log("WARN", "ArrivedNotificationError", { error: e.toString() });
             }
        }

        // [FIX] BUG #10: Removed duplicate incrementRides from update().
        // Ride counter is already incremented in complete() when order is finalized.
    }
    
    // Queue the canonical row before mutation so the timed GAS trigger can
    // recover if the following Firebase projection fails or execution stops.
    Utils.queueFirebaseRowSync(sheet, rowIndex);

    // Use mapped headers for updating too
    Object.keys(payload.updates).forEach(key => {
      const colIdx = headers.indexOf(key);
      if (colIdx > -1) {
        let val = payload.updates[key];
        // If updating phone columns in Orders, ensure display format with leading 0
        if (key === 'customer_phone' || key === 'customerphone' || key === 'driver_phone' || key === 'driverphone') {
          val = Utils.formatPhoneForSheet(payload.updates[key]);
        }
        const cell = sheet.getRange(rowIndex, colIdx + 1);
        cell.setValue(val);
        if (key === 'customer_phone' || key === 'customerphone' || key === 'driver_phone' || key === 'driverphone') {
            try { cell.setNumberFormat('@'); } catch (e) { /* ignore */ }
        }
      }
    });
    
    const updatedIdx = headers.indexOf('updatedat');
    if (updatedIdx > -1) sheet.getRange(rowIndex, updatedIdx + 1).setValue(Utils.now());

    // SpreadsheetApp.flush(); // REMOVED: Performance Optimization
    Utils.clearCache('Orders');
    Utils.syncFirebaseRow(sheet, rowIndex);
    return Utils.json({ ok: true });
  },

  // === CORE ASSIGNMENT LOGIC (INTERNAL) ===
  assignDriverToOrder: (orderId, driver, settings) => {
    const lock = LockService.getScriptLock();
    try {
      // Concurrency Fix: Wait up to 30s for lock, fail if busy
      const WAIT_MS = 30000; 
      if (!lock.tryLock(WAIT_MS)) {
        Utils.log("ERROR", "assignDriverToOrder: Lock Failed", { orderId });
        return Utils.error('System Busy - try again');
      }
      
      // [SECURITY] Ensure we have the absolute latest data after locking
      SpreadsheetApp.flush(); 
      
      const ss = Utils.getSS();
      const sheet = ss.getSheetByName(Schema.Sheets.ORDERS);
      const data = sheet.getDataRange().getValues();
      const canonicalMap = Utils.getCanonicalMap();
      const headers = data[0].map(h => {
        const norm = Utils.normalizeHeader(h);
        return canonicalMap[norm] || norm;
      });
      const idIdx = headers.indexOf('order_id');
      const statusIdx = headers.indexOf('status');
      
      if (idIdx === -1 || statusIdx === -1) return Utils.error('System Data Error');

      let rowIndex = -1;
      let currentStatus = '';

      for (let i = 1; i < data.length; i++) {
        if (Utils.compareIds(data[i][idIdx], orderId)) {
          rowIndex = i + 1;
          currentStatus = String(data[i][statusIdx] || '').toLowerCase(); // Normalize
          break;
        }
      }
    
      if (rowIndex === -1) return Utils.error('ORDER_NOT_FOUND', 404);
      
      // [ATOMIC CHECK] Final verification of status from a fresh cell read
      // This protects against any potential caching issues with getValues()
      const atomicStatus = String(sheet.getRange(rowIndex, statusIdx + 1).getValue() || '').toLowerCase();
      if (atomicStatus !== currentStatus) {
           Utils.log("WARN", "Race condition detected - atomic status differs from range status", { orderId, range: currentStatus, atomic: atomicStatus });
           currentStatus = atomicStatus;
      }

      // CRITICAL GUARD: Check if already taken
      const normStatus = Utils.normalizeStatus(currentStatus);
      const driverIdIdx = headers.indexOf('driver_id');
      const currentDriverId = (driverIdIdx > -1) ? data[rowIndex-1][driverIdIdx] : '';
      
      const allowedStatuses = [OrderStatus.PENDING, OrderStatus.BROADCASTED, OrderStatus.NOTIFICATION_FAILED];
      
      if (!allowedStatuses.includes(normStatus)) {
           // Idempotency: If already assigned to ME, return success
           if (Utils.compareIds(currentDriverId, driver.driver_id)) {
               NotificationService.clearDriverInviteToken(orderId);
               return Utils.json({ ok: true, driverPhone: driver.phone, message: 'Already assigned to you' });
           }

          const driverNameIdx = headers.indexOf('drivername');
          const takenBy = (driverNameIdx > -1 && data[rowIndex-1][driverNameIdx]) ? data[rowIndex-1][driverNameIdx] : 'Someone';
          
          // [FIX ISSUE #4] Better error messages based on actual status
          let errorMessage = `סטטוס לא מאפשר קבלה: ${normStatus}`;
          
          if (normStatus === OrderStatus.WAITING_APPROVAL || normStatus === OrderStatus.ASSIGNED || normStatus === OrderStatus.CONFIRMED) {
               errorMessage = `🚖 הנסיעה כבר תפוסה על ידי ${takenBy}`;
          } else if (normStatus === OrderStatus.PAID || normStatus === OrderStatus.WAITING_APPROVAL) {
               errorMessage = `💳 תשלום נדרש לפני קבלת הנסיעה`;
          } else if (normStatus === OrderStatus.COMPLETED) {
               errorMessage = `✅ הנסיעה כבר הושלמה`;
          } else if (normStatus === OrderStatus.CANCELLED) {
               errorMessage = `❌ הנסיעה בוטלה`;
          }
          
          return Utils.error(errorMessage);
      }
      
      // [FIX A4] Before writing, do a final atomic cell read to ensure no concurrent
      // execution modified the status between our lock acquisition and now.
      // LockService is global per-script (not per-key), so a second concurrent
      // assignDriverToOrder for a different order could hold the same lock.
      // This check guarantees our specific order is still free.
      const preWriteStatus = String(sheet.getRange(rowIndex, statusIdx + 1).getValue() || '').toLowerCase();
      if (preWriteStatus !== 'pending' && preWriteStatus !== 'broadcasted') {
        Utils.log("WARN", "Atomic pre-write check failed — order taken by concurrent request", { orderId, status: preWriteStatus });
        const preDriverId = (driverIdIdx > -1) ? sheet.getRange(rowIndex, driverIdIdx + 1).getValue() : '';
        if (Utils.compareIds(preDriverId, driver.driver_id)) {
          NotificationService.clearDriverInviteToken(orderId);
          return Utils.json({ ok: true, driverPhone: driver.phone, message: 'Already assigned to you' });
        }
        return Utils.error('TAKEN');
      }

      // DIRECT UPDATE (No heavy OrderService.update recursion inside Lock)
        const set = (col, val) => {
          // Support both normalized header formats: underscored and compact.
          // This ensures driver/customer fields are written to either column variant.
          const aliasMap = {
            driverphone: 'driver_phone',
            driver_phone: 'driverphone',
            driverid: 'driver_id',
            driver_id: 'driverid',
            drivername: 'driver_name',
            driver_name: 'drivername',
            customerphone: 'customer_phone',
            customer_phone: 'customerphone'
          };

          const colsToSet = [col];
          if (aliasMap[col]) colsToSet.push(aliasMap[col]);

          colsToSet.forEach(c => {
            const cIdx = headers.indexOf(c);
            if (cIdx > -1) {
              const cell = sheet.getRange(rowIndex, cIdx + 1);
              cell.setValue(val);
              // If this is a phone column, enforce TEXT format
              if (c === 'driverphone' || c === 'driver_phone' || c === 'customerphone' || c === 'customer_phone') {
                try { cell.setNumberFormat('@'); } catch (e) { /* ignore */ }
              }
            }
          });
        };

      const commissionIdx = headers.indexOf('commission');
      const driverProfitIdx = headers.indexOf('driver_profit');
      const priceIdx = headers.indexOf('price');
      const assignedPrice = priceIdx > -1 ? Utils.parsePrice(sheet.getRange(rowIndex, priceIdx + 1).getValue()) : 0;
      const existingCommission = commissionIdx > -1 ? sheet.getRange(rowIndex, commissionIdx + 1).getValue() : '';
      const assignedCommission = Utils.parsePrice(existingCommission) > 0
        ? Utils.parsePrice(existingCommission)
        : calculateCommissionAmount(assignedPrice, SettingsService.getMap());
      Utils.queueFirebaseRowSync(sheet, rowIndex);
      set('status', OrderStatus.ASSIGNED);
      set('drivername', driver.driver_name || driver.driverName);
      set('driverid', driver.driver_id || driver.driverId);
      set('driverphone', Utils.formatPhoneForSheet(driver.phone));
      if (commissionIdx > -1) set('commission', assignedCommission);
      if (driverProfitIdx > -1) set('driver_profit', Math.max(0, assignedPrice - assignedCommission));
      set('updatedat', new Date());
      
      // Force commit before reading back to ensure we get the latest state including any potentially triggered formulas (though we shouldn't rely on them)
      SpreadsheetApp.flush(); // RESTORED: Critical for data integrity to prevent race conditions
      // Once the order is atomically assigned, invalidate the shared bearer link
      // so other recipients cannot continue using the invitation.
      NotificationService.clearDriverInviteToken(orderId);

      // [SYNC FIX] Ensure Firebase is updated immediately upon assignment
      try {
          if (Firebase.isEnabled()) {
              const firebaseSync = Firebase.update(Utils.getFirebaseOrderPath(orderId), {
                  status: OrderStatus.ASSIGNED,
                  driver_id: driver.driver_id,
                  driver_name: driver.driver_name,
                  driver_phone: driver.phone,
                  commission: assignedCommission,
                  driver_profit: Math.max(0, assignedPrice - assignedCommission),
                  updated_at: new Date().toISOString()
              });
              if (!firebaseSync.ok) {
                  Utils.log('WARN', 'OrderProjectionSyncFailed', { orderId, operation: 'assign', error: firebaseSync.error });
                  Firebase.enqueueOrderSync(orderId, 'upsert', firebaseSync.error);
              }
          }
      } catch (e) { Utils.log("WARN", "Firebase Sync Failed in Assign", e.toString()); }

      // Capture state for post-lock actions
      const freshRow = sheet.getRange(rowIndex, 1, 1, sheet.getLastColumn()).getValues()[0];
      const freshOrderData = {};
      headers.forEach((h, i) => freshOrderData[h] = freshRow[i]);
      
      const mappedOrder = {
           // Use both normalized and raw header keys so order data is valid regardless of underscore format.
           order_id: freshOrderData['order_id'] || freshOrderData['orderid'],
           customer_name: freshOrderData['customer_name'] || freshOrderData['customername'],
           customer_phone: freshOrderData['customer_phone'] || freshOrderData['customerphone'],
           pickup_address: freshOrderData['pickup_address'] || freshOrderData['pickupaddress'],
           destination_address: freshOrderData['destination_address'] || freshOrderData['destinationaddress'],
           price: freshOrderData['price'],
           commission: freshOrderData['commission'],
           driver_profit: freshOrderData['driver_profit'],
           pickup_notes: freshOrderData['pickup_notes'] || freshOrderData['pickupnotes'],
           destination_notes: freshOrderData['destination_notes'] || freshOrderData['destinationnotes'],
           pickup_datetime: freshOrderData['pickup_datetime'] || freshOrderData['pickupdatetime'],
           pickup_exact_address: freshOrderData['pickup_exact_address'] || freshOrderData['pickupexactaddress'] || '',
           destination_exact_address: freshOrderData['destination_exact_address'] || freshOrderData['destinationexactaddress'] || '',
           broadcast_msg_id: freshOrderData['broadcast_msg_id'] || freshOrderData['broadcastmsgid']
      };
      
      let freshDriver = driver;
      try {
        const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id', { transformKey: k => String(k || '').trim() });
        const ref = driversMap.get(String(driver.driver_id || '').trim());
        if (ref) freshDriver = ref;
      } catch (e) { /* use passed driver */ }

      // [FLOW-03 / BUG-01 FIX] Release database lock BEFORE slow network notification calls
      try { lock.releaseLock(); } catch (e) { /* ignore */ }

      // The assignment is already committed. Keep the driver response fast
      // and let the queue worker deliver notifications with retry.
      if (OrderService._asyncNotificationsEnabled(settings)) {
        let queueResult;
        try { queueResult = OrderService._enqueueAssignmentNotification({ orderId, driver: freshDriver, order: mappedOrder }); }
        catch (queueError) {
          Utils.log('ERROR', 'Assignment committed but notification could not be queued', { orderId, error: queueError.toString() });
          queueResult = { backend: 'failed', error: queueError.toString() };
        }
        const notificationStatus = queueResult.backend === 'failed' ? 'queue_failed' : queueResult.backend === 'sheet' ? 'queued_fallback' : 'queued';
        Utils.log("AUDIT", "DriverAssignedToOrder", { action: 'DriverAssignedToOrder', orderId, driverId: driver.driver_id, notificationStatus });
        return Utils.json({ ok: true, driverPhone: driver.phone, notificationStatus, notificationError: queueResult.error || undefined });
      }

      try {
          // 1. Notify Driver (Private)
          let assignRes;
          try {
              assignRes = NotificationService._sendWithRetry(
                  'sendDriverAssignment',
                  () => NotificationService.sendDriverAssignment(freshDriver, mappedOrder, settings),
                  3,
                  400
              );
          } catch (notifErr) {
              assignRes = { ok: false, error: notifErr.toString() };
          }
          
          if (!assignRes || !assignRes.ok) {
              const errDetail = (assignRes && assignRes.error) ? assignRes.error : 'Unknown error';
              Utils.log("ERROR", "Driver Assignment Notification Failed - QUEUING ORDER RETRY", { orderId, error: errDetail });
              
               // REVERT (Requires NEW LOCK)
               const revertLock = LockService.getScriptLock();
               try {
                   if (revertLock.tryLock(10000)) {
                       // [FIX H03 / BUG-03] Double-check order hasn't been reassigned since we released the main lock
                       const currentOrder = Utils.getDataMap(Schema.Sheets.ORDERS, 'order_id').get(orderId);
                       const stillOurs = currentOrder &&
                           String(currentOrder.driver_id || '') === String(driver.driver_id || '') &&
                           String(currentOrder.status || '') === String(OrderStatus.ASSIGNED);

                       if (stillOurs) {
                           set('status', OrderStatus.NOTIFICATION_FAILED);
                           set('drivername', '');
                           set('driverid', '');
                           set('driverphone', '');
                           SpreadsheetApp.flush();

                           if (Firebase.isEnabled()) {
                               const retrySync = Firebase.update(Utils.getFirebaseOrderPath(orderId), {
                                   status: OrderStatus.NOTIFICATION_FAILED,
                                   driver_id: null,
                                   driver_name: null,
                                   driver_phone: null,
                                   updated_at: new Date().toISOString()
                               });
                               if (!retrySync.ok) Firebase.enqueueOrderSync(orderId, 'upsert', retrySync.error);
                           }
                           Utils.clearCache('Orders');
                           Utils.log("AUDIT", "AssignNotificationFailedAndQueued", { orderId, driverId: driver.driver_id });
                       } else {
                           Utils.log("WARN", "AssignRevertSkipped", {
                               orderId,
                               reason: 'Order already reassigned or status changed — zombie prevented',
                               currentStatus: currentOrder?.status,
                               currentDriver: currentOrder?.driver_id
                           });
                       }
                   }
               } catch (revertErr) {
                  Utils.log("ERROR", "Revert Failed", revertErr.toString());
              } finally {
                  try { revertLock.releaseLock(); } catch (e) { /* ignore */ }
              }
              
              return Utils.error('Driver notification failed. Order queued for retry.');
          }
          
          // 2. Secondary Notifications
          try { NotificationService.sendOrderTakenInGroup(freshDriver, mappedOrder, settings); } catch (e) {}
          // Customer receives the driver's identity and full ride details only
          // after payment has been approved (markPaymentCompleted).

          Utils.log("AUDIT", "DriverAssignedToOrder", { action: 'DriverAssignedToOrder', orderId, driverId: driver.driver_id });
          return Utils.json({ ok: true, driverPhone: driver.phone, notificationStatus: 'ok' });

      } catch (e) {
          Utils.log("ERROR", "Notification Logic Failed", e.toString());
          return Utils.error('שגיאה בשליחת הודעה לנהג: ' + e.toString());
      }

    } catch (e) {
        Utils.log("ERROR", "AssignDriver Critical Fail", { error: e.toString() });
        return Utils.error(e.toString());
    } finally {
      try { lock.releaseLock(); } catch (e) { /* ignore if already released */ }
    }
  },

  unassignDriver: (orderId, settings) => {
    // ISSUE-001 FIX: Require Admin auth for unassigning drivers
    if (!settings) settings = SettingsService.getMap();
    const adminToken = (settings._authToken) || '';
    if (adminToken && !Utils.checkAuth(adminToken, 'admin', settings)) {
      return Utils.error('Unauthorized: Only admin can unassign a driver', 403);
    }
    // SpreadsheetApp.flush(); // REMOVED: Performance Optimization
    const ordersMap = Utils.getDataMap(Schema.Sheets.ORDERS, 'order_id');
    const order = ordersMap.get(orderId);

    if (!order) return Utils.error('הזמנה לא נמצאה', 404);

// 1. Update Order: Reset status to PENDING, remove driver info
     OrderService.update({
         orderId,
         updates: {
             status: OrderStatus.PENDING,
             driver_name: '',
             driver_id: '',
             driver_phone: ''
         }
     }, settings);

    // 2. Notify Groups Again (Re-broadcast)
    // We reconstruct the notification payload
    const notificationOrder = {
        order_id: order.order_id,
        pickup_address: order.pickup_address,
        destination_address: order.destination_address,
        price: order.price,
        pickup_datetime: order.pickup_datetime, // Ensure this format handles strings correctly
        pickup_notes: order.pickup_notes,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone
    };

    NotificationService.sendNewOrder(notificationOrder, settings, OrderService._getOrderNotificationChannels(order));
    
    // Notify old driver if they exist
    if (order.driver_id) {
        const driversMap = Utils.getDataMap('Drivers', 'driver_id');
          const oldDriver = driversMap.get(order.driver_id);
          if (oldDriver && oldDriver.telegram_id) {
            NotificationService._broadcast('telegram', 'נסיעה בוטלה', [{ chatId: oldDriver.telegram_id }], settings);
          }
    }
    
    Utils.log("AUDIT", "DriverUnassignedFromOrder", { orderId });
    
    // [HYBRID] Sync Unassign to Firebase
    try {
        Firebase.update(Utils.getFirebaseOrderPath(orderId), {
            status: OrderStatus.PENDING,
            driver_id: null,
            driver_name: null,
            driver_phone: null,
            driver_location: null,
            updated_at: new Date().toISOString()
        });
    } catch (e) { Utils.log("WARN", "Firebase Unassign Sync Failed", e.toString()); }

    return Utils.json({ ok: true });
  },



  resendDetails: (orderId, settings, isRenewed = false) => {
    // Admin Only likely, but we will allow it.
    const ordersMap = Utils.getDataMap('Orders', 'order_id');
    const order = ordersMap.get(orderId);
    if (!order) return Utils.error('Order not found');

    const notificationOrder = {
        order_id: order.order_id,
        pickup_address: order.pickup_address,
        destination_address: order.destination_address,
        price: order.price,
        pickup_datetime: order.pickup_datetime,
        pickup_notes: order.pickup_notes,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        pickup_exact_address: order.pickup_exact_address,
        destination_exact_address: order.destination_exact_address
    };
    
    // Broadcast again (with Renewed prefix if applicable)
    const prefix = isRenewed ? "♻️ *הזמנה מחודשת!*" : "";
    
    // Timer Reset: Update updated_at if renewed
    if (isRenewed) {
        const ss = Utils.getSS();
        const sheet = ss.getSheetByName('Orders');
        const data = sheet.getDataRange().getValues();
        const headers = data[0].map(Utils.normalizeHeader);
        const headerIndex = (field) => {
            const idx = headers.indexOf(field);
            return idx > -1 ? idx : headers.indexOf(field.replace(/_/g, ''));
        };
        const idIdx = headerIndex('order_id');
        const updatedIdx = headerIndex('updated_at'); // or created_at if simpler, but updated_at is safer
        
        // Find row manually (since we have the map object but not the row index handy, though we could pass it)
        // Optimization: We could use order.row_index if available, but safe lookup is better
        for(let i=1; i<data.length; i++) {
            if(Utils.compareIds(data[i][idIdx], orderId)) {
                Utils.queueFirebaseRowSync(sheet, i + 1);
                if(updatedIdx > -1) sheet.getRange(i+1, updatedIdx+1).setValue(new Date());
                Utils.syncFirebaseRow(sheet, i + 1);
                break;
            }
        }
    }

    NotificationService.sendNewOrder(notificationOrder, settings, OrderService._getOrderNotificationChannels(order), prefix);
    return Utils.json({ ok: true });
  },

  checkPaymentTimeouts: (settings) => {
      // Logic: If assigned, payment not declared, and updated_at > 15 mins ago -> Unassign and revert to pending
      const lock = LockService.getScriptLock();
      try {
          // Short lock just to prevent overlap
          if (!lock.tryLock(5000)) {
              Utils.log("WARN", "checkPaymentTimeouts: Lock busy - skipping this run", {});
              return Utils.json({ ok: false, error: 'Busy' });
          }

          const now = new Date();
          // Optimization: Use LiteData fetch
          const data = Utils.getLiteData('Orders', ['orderid', 'status', 'updatedat', 'paymentcompleted', 'driverphone', 'driverid', 'drivername']);
          
          if (data.length === 0) return Utils.json({ ok: true, count: 0 });
          
          const updates = [];
          
          for (let i = 0; i < data.length; i++) {
              const row = data[i];
              const status = String(row.status || '').toLowerCase();
              
              // [FIX H01] Check assigned orders for payment timeout
              if (status === 'assigned') {
                  // [FIX H01] Guard: if status is waiting_approval OR payment was already declared, skip
                  const paymentStatus = String(row.paymentcompleted || '').toUpperCase();
                  const isPaymentDeclared = (paymentStatus === 'TRUE' || paymentStatus === 'WAITING_APPROVAL');
                  
                  // Also guard by checking the status field itself (belt-and-suspenders)
                  if (isPaymentDeclared) continue;
                  
                  const updatedAt = Utils.parseDate(row.updatedat);
                  if (updatedAt) {
                      const diffMins = (now.getTime() - updatedAt.getTime()) / 60000;
                      // [FIX H01] Increased from 5 → 15 minutes to give admin time to approve payment
                      if (diffMins >= 15) {
                          const cleanOrderId = String(row.orderid || row.order_id || '').trim();
                          updates.push({ rowIndex: row._rowIndex, orderId: cleanOrderId, driverPhone: row.driverphone || row.driver_phone });
                      }
                  }
              }
          }
          
          if (updates.length > 0) {
              // OPTIMIZATION: Get headers ONCE outside the loop
              // OPTIMIZATION: Batch Writes using getRangeList
              const sheet = Utils.getSS().getSheetByName('Orders');
              const canonicalMap = Utils.getCanonicalMap();
              const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => {
                const norm = Utils.normalizeHeader(h);
                return canonicalMap[norm] || norm;
              });
              
              const statusIdx = headers.indexOf('status');
              const updateIdx = headers.indexOf('updated_at');
              const driverNameIdx = headers.indexOf('driver_name');
              const driverIdIdx = headers.indexOf('driver_id');
              const driverPhoneIdx = headers.indexOf('driver_phone');

              const statusRanges = [];
              const clearRanges = []; // For name, id, phone
              const dateRanges = [];

              updates.forEach(u => {
                  const r = u.rowIndex;
                  Utils.queueFirebaseRowSync(sheet, r);
                  if (statusIdx > -1) statusRanges.push(sheet.getRange(r, statusIdx + 1).getA1Notation());
                  if (updateIdx > -1) dateRanges.push(sheet.getRange(r, updateIdx + 1).getA1Notation());
                  
                  // Drivers fields can be cleared together? No, separate columns.
                  // Actually, getRangeList takes A1 notations, so we can pass multiple cells.
                  if (driverNameIdx > -1) clearRanges.push(sheet.getRange(r, driverNameIdx + 1).getA1Notation());
                  if (driverIdIdx > -1) clearRanges.push(sheet.getRange(r, driverIdIdx + 1).getA1Notation());
                  if (driverPhoneIdx > -1) clearRanges.push(sheet.getRange(r, driverPhoneIdx + 1).getA1Notation());
                  
                  Utils.log("AUDIT", "OrderPaymentTimeout", { orderId: u.orderId, action: 'ResetToPending_Unassigned' });
              });

              // Execute Batches
              if (statusRanges.length > 0) sheet.getRangeList(statusRanges).setValue(OrderStatus.PENDING);
              if (clearRanges.length > 0) sheet.getRangeList(clearRanges).setValue('');
              if (dateRanges.length > 0) sheet.getRangeList(dateRanges).setValue(new Date());
              
              // [FIX H01] Notify timed-out driver via Telegram before resetting
              updates.forEach(u => {
                  try {
                      if (u.driverPhone && settings['ENABLE_TELEGRAM'] === 'TRUE') {
                          const driversMap = Utils.getDataMap('Drivers', 'phone', { transformKey: k => Utils.normalizePhone(k) });
                          const timedOutDriver = driversMap.get(Utils.normalizePhone(u.driverPhone));
                          if (timedOutDriver && timedOutDriver.telegram_id) {
                              NotificationService._broadcast(
                                  'telegram',
                                  `⏰ פג תוקף הזמנה ${u.orderId} — לא בוצע תשלום עמלה תוך 15 דקות. ההזמנה חזרה לתור.`,
                                  [{ chatId: timedOutDriver.telegram_id }],
                                  settings
                              );
                          }
                      }
                  } catch(e) { Utils.log('WARN', 'Timeout driver notify failed', e.toString()); }
              });

              // ISSUE-008 FIX: Sync reset to Firebase immediately so the live map is updated
              updates.forEach(u => {
                  try {
                      Utils.syncFirebaseRow(sheet, u.rowIndex);
                      Firebase.update(Utils.getFirebaseOrderPath(u.orderId), {
                          status: OrderStatus.PENDING,
                          driver_id: null,
                          driver_name: null,
                          driver_phone: null,
                          updated_at: new Date().toISOString()
                      });
                  } catch (fe) { Utils.log('WARN', 'Firebase sync failed on payment timeout reset', fe.toString()); }
              });
              // Auto-resend as "Renewed Order"
              updates.forEach(u => {
                 try { OrderService.resendDetails(u.orderId, settings, true); } catch(e){
                     Utils.log("WARN", "Failed to resend renewed order", e.toString());
                 }
              });
          }
          
          return Utils.json({ ok: true, count: updates.length });
      } catch (e) {
          Utils.log("ERROR", "checkPaymentTimeouts", e.toString());
          return Utils.error(e.toString());
      } finally {
          lock.releaseLock();
      }
  },



  acceptByPhone: (payload, settings) => {
    const orderId = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim();
    // Spreadsheet values can be numeric and would otherwise fail the strict
    // string guard, especially when a leading zero was stripped by Sheets.
    const phone = String(payload.phone || '').trim();
    
    Utils.log('INFO', 'acceptByPhone START', { 
      receivedOrderId: payload.orderId || payload.order_id,
      receivedPhone: phone,
      normalizedOrderId: orderId
    });
    
    // Hardened Input Validation
    if (!orderId || typeof orderId !== 'string') {
      const errMsg = 'Invalid Order ID';
      Utils.log('ERROR', 'acceptByPhone: ' + errMsg, { orderId, type: typeof orderId });
      return Utils.error(errMsg);
    }
    if (!phone || typeof phone !== 'string') {
      const errMsg = 'Invalid Phone Number';
      Utils.log('ERROR', 'acceptByPhone: ' + errMsg, { phone, type: typeof phone });
      return Utils.error(errMsg);
    }
    
    // Smart Normalization
    const digits = Utils.normalizePhone(phone);
    Utils.log('INFO', 'acceptByPhone NORMALIZE', { originalPhone: phone, normalizedPhone: digits, length: digits.length });
    
    if (digits.length < 9) {
      const errMsg = 'מספר טלפון לא תקין';
      Utils.log('ERROR', 'acceptByPhone: Phone too short', { normalizedPhone: digits, length: digits.length });
      return Utils.error(errMsg);
    }
    
    // Look up driver
    // Acceptance is an authorization decision; bypass the sheet cache so a
    // registered driver is recognized immediately after a profile update.
    const allDrivers = Utils.getData(Schema.Sheets.DRIVERS, true);
    const driver = allDrivers.find(item =>
      Utils.normalizePhone(item.phone) === digits
    );
    
    Utils.log('INFO', 'acceptByPhone DRIVER_LOOKUP', { 
      searchPhone: digits, 
      driverFound: !!driver,
      driverName: driver ? driver.driver_name : 'N/A',
      driverStatus: driver ? driver.status : 'N/A',
      totalDriversInMap: allDrivers.length
    });
    
    if (!driver) {
      Utils.log('ERROR', 'acceptByPhone: Driver not found', { phone: digits });
      return Utils.error('NOT_REGISTERED');
    }
    
    // Check driver status
    if (String(driver.status || '').trim().toLowerCase() !== String(DriverStatus.ACTIVE).toLowerCase()) {
      Utils.log('ERROR', 'acceptByPhone: Driver not active', { 
        driverId: driver.driver_id, 
        status: driver.status,
        expectedStatus: DriverStatus.ACTIVE
      });
      return Utils.error('DRIVER_NOT_ACTIVE');
    }

    Utils.log('INFO', 'acceptByPhone OK_TO_ASSIGN', { orderId, driverId: driver.driver_id, driverName: driver.driver_name });
    
    // Proceed with assignment
    try {
      const result = OrderService.assignDriverToOrder(orderId, driver, settings);
      Utils.log('INFO', 'acceptByPhone RESULT', { orderId, driverId: driver.driver_id, resultOk: result.ok });
      return result;
    } catch (e) {
      Utils.log('ERROR', 'acceptByPhone ASSIGN_EXCEPTION', { orderId, error: e.toString() });
      throw e;
    }
  },

  acceptByTelegramWebApp: (payload, settings) => {
    const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'telegram_id', { transformKey: k => String(k).trim() });
    const driver = driversMap.get(String(payload.telegramId || '').trim());
    
    if (!driver) return Utils.error('NOT_REGISTERED');
    
    // Guard: Check driver status
    if (driver.status !== DriverStatus.ACTIVE) {
         return Utils.error('DRIVER_NOT_ACTIVE');
    }
    
    const orderId = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim();
    return OrderService.assignDriverToOrder(orderId, driver, settings);
  },

  markPaymentCompleted: (payload, settings, t) => {
    // [FIX] BUG: Robust settings loading
    if (!settings) settings = SettingsService.getMap();
    
    const orderId = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim();
    
    const lock = LockService.getScriptLock();
    try {
      if (!lock.tryLock(CONSTANTS.LOCK_MEDIUM)) {
        return Utils.error('המערכת עמוסה, נסה שוב בעוד רגע', 503);
      }
      
      const { phone, authToken } = payload;
      
      // OPTIMIZATION: Use getLiteData for ultra-fast lookup
      const liteData = SheetRepository.getLite('Orders', Schema.Columns.Orders); // Use full schema for consistency
      const orderIdx = liteData.findIndex(o => Utils.compareIds(o.order_id, orderId));
      
      if (orderIdx === -1) return Utils.error('הזמנה לא נמצאה', 404);
      const order = liteData[orderIdx];

      // Security: Only the assigned driver can mark payment
      const storedDriverPhone = Utils.normalizePhone(order.driver_phone || order.driverphone || '');
      const inputPhone = Utils.normalizePhone(phone);
      
      let authorized = false;
      const tokenToCheck = authToken || t;

      // Only a valid admin session can approve a payment. A phone number or
      // trusted-driver flag may report payment, but can never approve it.
      const isAdminByToken = tokenToCheck && Utils.checkAuth(tokenToCheck, 'admin', settings);
      if (isAdminByToken) {
          authorized = true;
          Utils.log("INFO", "Admin Payment Approved", { orderId, method: 'token' });
      }
      
      // 2. Driver Auth (via token)
      if (!authorized && tokenToCheck && String(tokenToCheck).startsWith('drv_')) {
          const parts = String(tokenToCheck).split('_');
          if (parts.length >= 2) {
              const driverIdFromToken = parts[1];
              const orderDriverId = order.driver_id || order.driverid;
              if (Utils.compareIds(driverIdFromToken, orderDriverId)) {
                  authorized = true;
                  Utils.log("INFO", "Driver Payment Authorized via Token", { orderId, driverId: driverIdFromToken });
              }
          }
      }
      
      if (!authorized) {
          Utils.log("WARN", "Unauthorized Payment Attempt", { 
              orderId, 
              inputPhone, 
              hasToken: !!tokenToCheck,
              tokenPrefix: tokenToCheck ? String(tokenToCheck).substring(0, 10) : 'NONE',
              hasAdminPass: !!settings['ADMIN_PASSWORD']
          });
          return Utils.error('חוסר הרשאה - רק הנהג המשויך או המנהל יכולים לסמן תשלום');
      }

      // Check if payment already marked
      const ss = Utils.getSS();
      const sheet = ss.getSheetByName(Schema.Sheets.ORDERS);
      
      // rowIndex is already available from liteData
      const rowIndex = orderIdx + 2; // +1 for header, +1 for 0-index -> +2 total
      
      if (rowIndex <= 1) return Utils.json({ ok: false, error: 'לא ניתן לעדכן שורה זו (הזמנה לא נמצאה)' });
      
      // Get headers from the sheet for column index lookup
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      const resolveHeaderIndex = (field) => {
          const idx = headers.indexOf(field);
          return idx > -1 ? idx : headers.indexOf(field.replace(/_/g, ''));
      };
      const paymentCompletedColIndex = resolveHeaderIndex('payment_completed') + 1;
      
      if (paymentCompletedColIndex <= 0) {
          return Utils.error('System Error: Missing Payment Column');
      }
      
      // Retrieve Driver for Trusted Check
      const driverId = order.driver_id || order.driverid;
      const driversMap = Utils.getDataMap('Drivers', 'driver_id');
      const driverObj = driversMap.get(driverId);
      const targetValue = isAdminByToken ? 'TRUE' : 'WAITING_APPROVAL';

      // Check currentValue without full read
      const currentVal = String(sheet.getRange(rowIndex, paymentCompletedColIndex).getValue() || '').toLowerCase();
      let alreadyPaid = (currentVal === 'true' || currentVal === 'yes' || currentVal === '1');

      if (!alreadyPaid) {
          Utils.queueFirebaseRowSync(sheet, rowIndex);
          sheet.getRange(rowIndex, paymentCompletedColIndex).setValue(targetValue);
          
          // [NEW] Also update the MAIN status column to stay in sync with the 7-step flow
          const statusColIdx = headers.indexOf('status');
          if (statusColIdx > -1) {
              const newStatus = (targetValue === 'TRUE') ? OrderStatus.PAID : OrderStatus.WAITING_APPROVAL;
              sheet.getRange(rowIndex, statusColIdx + 1).setValue(newStatus);
          }

          // Invalidate cache immediately after write
          Utils.clearCache('Orders');
      }

       // [NEW] Sync to Firebase for real-time dashboard update
       try {
           if (Firebase.isEnabled()) {
               const firebaseSync = Firebase.update(Utils.getFirebaseOrderPath(orderId), {
                   order_id: orderId,
                   payment_completed: targetValue === 'TRUE',
                   payment_status: targetValue.toLowerCase(),
                   payment_reported: true,
                   updated_at: new Date().toISOString(),
                   status: (targetValue === 'TRUE') ? OrderStatus.PAID : OrderStatus.WAITING_APPROVAL,
                   // Include data for real-time notification toasts:
                   driver_name: driverObj?.name || order.driver_name || 'נהג',
                   price: order.price || order.price_val || 'לא ידוע'
               });
               if (!firebaseSync.ok) {
                   Utils.log('WARN', 'OrderProjectionSyncFailed', { orderId, operation: 'payment', error: firebaseSync.error });
                   Firebase.enqueueOrderSync(orderId, 'upsert', firebaseSync.error);
               }
           }
       } catch (e) { Utils.log("WARN", "Firebase Payment Sync Failed", e.toString()); }

      // [CRITICAL FIX]: If payment was already marked, skip sending duplicate notifications
      if (alreadyPaid) {
          Utils.log("INFO", "Payment Already Marked - Skipping duplicate notifications", { orderId });
          return Utils.json({ ok: true, message: 'תשלום כבר אושר בעבר' });
      }

      // -------- LOCK RELEASE --------
      // [FIX C-04] Release lock BEFORE external HTTP notification calls
      // to prevent blocking the entire script for 5-10s per payment.
      try { lock.releaseLock(); } catch (e) { /* already released */ }

      Utils.log("AUDIT", "PaymentMarked", { action: 'PaymentMarked', orderId, status: targetValue, driver: order.driver_name });

      // Notifications are durable background jobs. The payment status is
      // already committed, so the caller should not wait for external APIs.
      if (targetValue === 'TRUE' && driverObj) {
           let queueResult;
           try { queueResult = OrderService._enqueuePaymentNotification({ orderId, order, driver: driverObj }); }
           catch (queueError) {
             Utils.log('ERROR', 'Payment committed but notification could not be queued', { orderId, error: queueError.toString() });
             queueResult = { backend: 'failed', error: queueError.toString() };
           }
           const notificationStatus = queueResult.backend === 'failed' ? 'queue_failed' : queueResult.backend === 'sheet' ? 'queued_fallback' : 'queued';
           return Utils.json({ ok: true, message: 'תשלום אושר בהצלחה', notificationStatus, notificationError: queueResult.error || undefined });
      } else {
          return Utils.json({ ok: true, message: 'בקשת תשלום נשלחה לאישור המנהל' });
      }
    } catch (e) {
      return Utils.json({ ok: false, error: 'שגיאה בסימון תשלום: ' + e.toString() });
    } finally {
      // Safety check in case of unexpected errors before early release
      try { lock.releaseLock(); } catch (e) { }
    }
  },

  complete: (payload) => {
    // [FIX] BUG #4: Removed validatePayload for pickup_address/destination_address/price.
    // These fields exist in the spreadsheet row, NOT in the frontend payload.
    // The frontend only sends orderId + phone.
    // Validate only the required frontend field:
    if (!payload.orderId && !payload.order_id) return Utils.error('שגיאה: חוסר בערכים - orderId');

    const lock = LockService.getScriptLock();
    try {
      if(!lock.tryLock(CONSTANTS.LOCK_MEDIUM)) return Utils.error('System Busy');
      
      // [FIX] BUG #3: Accept both 'phone' and 'driverPhone' from frontend
      const orderId = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim();
      const phone = payload.phone || payload.driverPhone || '';
      const settings = SettingsService.getMap();
      const commPct = (settings['STATION_COMMISSION_PCT'] !== undefined) ? parseFloat(settings['STATION_COMMISSION_PCT']) : CONSTANTS.COMMISSION_PCT;
      
      const ss = Utils.getSS();
      const sheet = ss.getSheetByName(Schema.Sheets.ORDERS);
      
      // OPTIMIZATION: Use getLiteData for ultra-fast lookup
      const liteData = Utils.getLiteData(Schema.Sheets.ORDERS, Schema.Columns.Orders);
      const orderIdx = liteData.findIndex(o => Utils.compareIds(o.order_id, orderId));
      
      if (orderIdx === -1) return Utils.error(`הזמנה ${orderId} לא נמצאה בסיסטם. אנא וודא שהמספר תקין.`, 404);
      const order = liteData[orderIdx];
      const sessionToken = payload.authToken || '';
      const adminSession = Utils.checkAuth(sessionToken, 'admin', settings);
      const driverSession = Utils.checkAuth(sessionToken, 'driver', settings);
      const sessionDriverId = driverSession ? String(sessionToken).split('_')[1] : '';
      if (!adminSession && (!driverSession || !Utils.compareIds(sessionDriverId, order.driver_id || order.driverid))) {
          return Utils.error('Unauthorized: active driver session for this ride required', 403);
      }
      const rowIndex = orderIdx + 2; // +1 header, +1 0-index

      const getDriverCompletionTotals = (targetDriverId) => {
          const completed = Utils.getLiteData(Schema.Sheets.ORDERS, [
              'driver_id', 'status', 'price', 'commission', 'driver_profit', 'payment_completed'
          ]).filter(item => Utils.compareIds(item.driver_id, targetDriverId) &&
              Utils.normalizeStatus(item.status) === OrderStatus.COMPLETED);
          return completed.reduce((totals, item) => {
              const gross = Utils.parsePrice(item.price);
              const commissionValue = Utils.parsePrice(item.commission);
              const paid = ['true', '1', 'yes'].includes(String(item.payment_completed || '').toLowerCase().trim());
              const profit = item.driver_profit !== '' && item.driver_profit !== null && item.driver_profit !== undefined
                  ? Utils.parsePrice(item.driver_profit)
                  : gross - commissionValue;
              totals.totalRides += 1;
              totals.grossRevenue += gross;
              if (paid) totals.totalCommission += commissionValue;
              totals.totalRevenue += profit;
              return totals;
          }, { totalRides: 0, grossRevenue: 0, totalCommission: 0, totalRevenue: 0 });
      };

      // Get headers from the sheet for column index lookup
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);

      // Check if already completed
      if (Utils.normalizeStatus(order.status) === OrderStatus.COMPLETED) {
          const completedDriverId = order.driver_id || order.driverid || '';
          const retryPhone = Utils.normalizePhone(phone);
          const savedPhone = Utils.normalizePhone(order.driver_phone || order.driverphone || '');
          let retryAuthorized = adminSession || (!!retryPhone && retryPhone === savedPhone && driverSession && Utils.compareIds(sessionDriverId, completedDriverId));
          if (!retryAuthorized && retryPhone && completedDriverId) {
              const retryDriver = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id').get(String(completedDriverId).trim());
              retryAuthorized = !!retryDriver && Utils.normalizePhone(retryDriver.phone) === retryPhone;
          }
          if (!retryAuthorized) return Utils.error('Unauthorized: driver identity could not be verified.', 403);

          const fullPrice = parseFloat(order.price) || 0;
          const commission = order.commission !== '' && order.commission !== null && order.commission !== undefined
              ? Utils.parsePrice(order.commission) : fullPrice * (commPct / 100);
          const driverProfit = order.driver_profit !== '' && order.driver_profit !== null && order.driver_profit !== undefined
              ? Utils.parsePrice(order.driver_profit) : fullPrice - commission;
          const totals = getDriverCompletionTotals(order.driver_id || order.driverid);
          return Utils.json({ 
              ok: true, 
              message: 'הזמנה זו כבר הושלמה בעבר',
              data: {
                  orderId,
                  fullPrice,
                  commission,
                  driverProfit,
                  totalRides: totals.totalRides,
                  totalRevenue: totals.totalRevenue,
                  totalCommission: totals.totalCommission,
                  grossRevenue: totals.grossRevenue,
                  paymentPhone: settings['STATION_PAYMENT_PHONE'],
                  paypalEmail: settings['STATION_PAYPAL_EMAIL']
              }
          });
      }

      // FORCE FRESH READ for Payment Status to avoid race conditions
      const resolveHeaderIndex = (field) => {
          const idx = headers.indexOf(field);
          return idx > -1 ? idx : headers.indexOf(field.replace(/_/g, ''));
      };
      const paymentColIndex = resolveHeaderIndex('payment_completed') + 1;
      let livePaymentStatus = String(order.payment_completed || order.paymentcompleted || '');
      
      if (paymentColIndex > 0) {
          livePaymentStatus = String(sheet.getRange(rowIndex, paymentColIndex).getValue());
      }
      
      const paymentCompleted = livePaymentStatus.toLowerCase().trim();
      Utils.log("INFO", "PaymentCheckDebug", { orderId, livePaymentStatus, paymentCompleted });

      // [FIX] Strict linear flow: Only allow completing if IN_PROGRESS, ON_ROUTE, or PAID
      const normStatus = Utils.normalizeStatus(order.status);
      if (normStatus !== OrderStatus.IN_PROGRESS && normStatus !== OrderStatus.ON_ROUTE && normStatus !== OrderStatus.PAID) {
          // Allow internal override or simple error
          return Utils.error(`לא ניתן לסיים נסיעה בסטטוס: ${order.status}. הסטטוס חייב להיות בתהליך (in_progress) או שולם (paid).`);
      }

      // [FIX ISSUE #10] Better payment status clarity
      if (paymentCompleted !== 'true' && paymentCompleted !== '1' && paymentCompleted !== 'yes') {
          // Distinguish between paying and not paying states
          if (paymentCompleted === 'waiting_approval') {
               return Utils.error('⏳ התשלום בטיפול בידי מנהל המערכת. אנא המתן 30 שניות ואז נסה שוב.');
          } else if (paymentCompleted === 'waiting' || paymentCompleted === 'pending') {
               return Utils.error('⏳ הבקשת תשלום בהמתנה. אנא המתן לאישור מנהל או בדוק את המצב.');
          } else {
               return Utils.error('💳 לא ניתן לסיים נסיעה לפני תשלום העמלה. אנא שלם את העמלה קודם.');
          }
      }

      // Security Check: Verify Driver Identity
      // 1. Check against `driver_phone` stored on the Order
      // 2. If mismatch or missing, check against `driver_id` stored on the Order -> Look up current phone in Drivers sheet
      
      const storedDriverPhone = Utils.normalizePhone(order.driverphone || order.driver_phone || '');
      const inputPhone = Utils.normalizePhone(phone);
      const driverId = order.driver_id || order.driverid;
      
      Utils.log("INFO", "CompleteOrderAuthCheck", { 
          orderId, 
          inputPhone, 
          storedDriverPhone,
          driverId
      });
      
      let authorized = false;

      // Primary Check: Direct Phone Match
      if (storedDriverPhone && storedDriverPhone === inputPhone) {
          authorized = true;
      } 
      
      // Secondary Check: Driver ID Lookup (Fallback)
      if (!authorized && driverId) {
          const driversMap = Utils.getDataMap('Drivers', 'driver_id');
          const driver = driversMap.get(driverId);
          if (driver) {
               const currentDriverPhone = Utils.normalizePhone(driver.phone);
               if (currentDriverPhone === inputPhone) {
                   authorized = true;
                   Utils.log("INFO", "CompleteOrderAuthSuccess_ViaDriverId", { orderId, driverId });
               } else {
                   Utils.log("WARN", "CompleteOrderAuthFail_PhoneMismatch", { orderId, inputPhone, currentDriverPhone });
               }
          } else {
               Utils.log("WARN", "CompleteOrderAuthFail_DriverNotFound", { orderId, driverId });
          }
      }

      if (!authorized) {
          // Final Admin Override Check
          const adminPhone = Utils.normalizePhone(settings['STATION_PAYMENT_PHONE'] || '');
          if (adminPhone && inputPhone === adminPhone) {
              authorized = true;
              Utils.log("INFO", "CompleteOrderAuthSuccess_AdminOverride", { orderId });
          } else if (String(order.driver_id || '').trim() === '') {
              // [NEW] Allow unassigned order key if payment verified (implicit assignment)
              // Only if we trust the caller (i.e. payment verified). 
              // But complete() is called AFTER payment.
              // So if order has no driver, should we allow?
              // YES, if payment was successful and verified.
              // We assume payment verification happened before call or is checked in paymentCompleted var.
              if (paymentCompleted === 'true' || paymentCompleted === 'yes') {
                   authorized = true;
                   Utils.log("INFO", "CompleteOrderAuthSuccess_UnassignedButPaid", { orderId });
              }
          }
      }

      if (!authorized) {
          return Utils.error(`שגיאת הרשאה: הטלפון שלך (${phone}) אינו תואם לנהג המשויך להזמנה.`);
      }

      // Financial Calculation & Validation
      const fullPrice = parseFloat(order.price) || 0;
      if (fullPrice <= 0) {
          return Utils.error('מחיר נסיעה לא תקין או חסר');
      }

      if (commPct < 0 || commPct > 50) {
          return Utils.error('אחוז עמלת תחנה לא תקין במערכת');
      }

      const commission = fullPrice * (commPct / 100);
      const driverProfit = fullPrice - commission;

      if (driverProfit < 0) {
          return Utils.error('חישוב רווח נהג שגוי - מחיר נמוך מדי');
      }

      const statusColIndex = resolveHeaderIndex('status') + 1;
      const updatedAtColIndex = resolveHeaderIndex('updated_at') + 1;
      const commissionColIndex = resolveHeaderIndex('commission') + 1;
      const profitColIndex = resolveHeaderIndex('driver_profit') + 1;

      // [FIX ISSUE #11] Write critical fields atomically in sequence with flush
      // This ensures all fields are updated together
      const updates = [];
      if (statusColIndex > 0) updates.push({ col: statusColIndex, val: OrderStatus.COMPLETED });
      if (updatedAtColIndex > 0) updates.push({ col: updatedAtColIndex, val: Utils.now() });
      if (commissionColIndex > 0) updates.push({ col: commissionColIndex, val: commission });
      if (profitColIndex > 0) updates.push({ col: profitColIndex, val: driverProfit });

      Utils.queueFirebaseRowSync(sheet, rowIndex);
      
      // Execute all updates in batch, then flush
      updates.forEach(({ col, val }) => {
        sheet.getRange(rowIndex, col).setValue(val);
      });
      
      // CRITICAL: Flush to disk immediately to ensure atomicity
      SpreadsheetApp.flush();
      Utils.clearCache('Orders');

      Utils.log("AUDIT", "OrderCompletedByDriver", { action: 'OrderCompletedByDriver', orderId, driver: order.driver_name, commission });
      
// Update Driver Stats (Protected by Lock)
       let driverTotalRides = 0;
       let driverTotalRevenue = 0;
       let completionTotals = { totalRides: 0, grossRevenue: 0, totalCommission: 0, totalRevenue: 0 };
       
       try {
           completionTotals = getDriverCompletionTotals(order.driver_id || order.driverid);
           driverTotalRides = completionTotals.totalRides;
           driverTotalRevenue = completionTotals.totalRevenue;
           const driversSheet = ss.getSheetByName(Schema.Sheets.DRIVERS);
           const driversData = driversSheet.getDataRange().getValues();
           const dHeaders = driversData[0].map(Utils.normalizeHeader);
           const resolveDriverHeaderIndex = (field) => {
               const idx = dHeaders.indexOf(field);
               return idx > -1 ? idx : dHeaders.indexOf(field.replace(/_/g, ''));
           };
           const dIdIdx = resolveDriverHeaderIndex('driver_id');
           const ridesIdx = resolveDriverHeaderIndex('total_rides');
           const revIdx = resolveDriverHeaderIndex('total_revenue');
           
           if (dIdIdx > -1) {
               const dRowIndex = driversData.findIndex(r => Utils.compareIds(r[dIdIdx], order.driver_id));
               if (dRowIndex > 0) {
                   const currentRow = dRowIndex + 1;
                   Utils.queueFirebaseRowSync(driversSheet, currentRow);
                   if (ridesIdx > -1) driversSheet.getRange(currentRow, ridesIdx + 1).setValue(driverTotalRides);
                   if (revIdx > -1) driversSheet.getRange(currentRow, revIdx + 1).setValue(driverTotalRevenue);
                   Utils.clearCache('Drivers');
                   Utils.syncFirebaseRow(driversSheet, currentRow);
               }
           }
       } catch (e) {
            Utils.log("WARN", "Failed to update driver stats in complete()", e.toString());
       }

// [FIX C-04] RELEASE LOCK BEFORE EXTERNAL CALLS
        // lock.releaseLock(); // REMOVED - Will be released in finally block to avoid double release

        // --- EXTERNAL CALLS (NON-BLOCKING) ---
       try {
          // Get current payment status from sheet to preserve it
          const paymentStatusColIndex = resolveHeaderIndex('payment_completed') + 1;
          let currentPaymentStatus = 'false';
          if (paymentStatusColIndex > 0) {
              currentPaymentStatus = String(sheet.getRange(rowIndex, paymentStatusColIndex).getValue() || 'false');
          }
          
          const finalPayload = {
              ...Utils.toSnakeCase(order),
              status: OrderStatus.COMPLETED,
              // Preserve existing payment status - DON'T auto-approve on completion
              payment_completed: currentPaymentStatus.toLowerCase().trim(),
              paymentCompleted: currentPaymentStatus.toLowerCase().trim(),
              payment_status: currentPaymentStatus.toLowerCase().trim(),
              completed_at: Utils.now(),
              driver_id: order.driver_id,
              driver_name: order.driver_name,
              commission: commission,
              driver_profit: driverProfit,
              total_rides: driverTotalRides,
              total_revenue: driverTotalRevenue,
              total_commission: completionTotals.totalCommission,
              gross_revenue: completionTotals.grossRevenue,
              payment_phone: settings['STATION_PAYMENT_PHONE']
          };
          const firebaseSync = Firebase.set(Utils.getFirebaseOrderPath(orderId), finalPayload);
          if (!firebaseSync.ok) {
              Utils.log('WARN', 'OrderProjectionSyncFailed', { orderId, operation: 'complete', error: firebaseSync.error });
              Firebase.enqueueOrderSync(orderId, 'upsert', firebaseSync.error);
          }
      } catch (e) { 
          Utils.log("WARN", "Firebase Cleanup Failed", e.toString()); 
      }
      
       // Completion is committed above; notifications are delivered by the
       // background worker so the driver does not wait for WhatsApp APIs.
       const driversMap = Utils.getDataMap('Drivers', 'driver_id');
       const driverObj = driversMap.get(order.driver_id) || { driver_name: order.driver_name, phone: inputPhone };
       const ratingToken = RideRatingService.issueToken(orderId);
        let queueResult;
        try {
          queueResult = OrderService._enqueueCompletionNotification({ orderId, order, driver: driverObj, ratingToken, inputPhone });
        } catch (queueError) {
          Utils.log('ERROR', 'Ride completed but notifications could not be queued', { orderId, error: queueError.toString() });
          queueResult = { backend: 'failed', error: queueError.toString() };
        }

        return Utils.json({
            ok: true,
            data: {
                orderId,
                fullPrice,
                commission,
                driverProfit,
                totalRides: driverTotalRides,
                totalRevenue: driverTotalRevenue,
                totalCommission: completionTotals.totalCommission,
                grossRevenue: completionTotals.grossRevenue,
                paymentPhone: settings['STATION_PAYMENT_PHONE'],
                paypalEmail: settings['STATION_PAYPAL_EMAIL'],
                notificationStatus: queueResult.backend === 'failed' ? 'queue_failed' : queueResult.backend === 'sheet' ? 'queued_fallback' : 'queued',
                notificationError: queueResult.error || undefined
            }
        });
    } catch (e) {
      return Utils.json({ ok: false, error: 'שגיאה בסגירת הזמנה: ' + e.toString() });
    } finally {
      lock.releaseLock();
    }
  },

  /**
   * Cancel an order with state machine validation and cleanup.
   * QA Fix BUG-001: This method was referenced but missing.
   */
  cancel: (payload, settings) => {
    const orderId = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim();
    if (!orderId) return Utils.error('מזהה הזמנה חסר');

    // Delegate to update with CANCELLED status
    // update() handles auth, state machine, Firebase sync, stats, and driver cleanup
    const cancelPayload = {
      orderId: orderId,
      order_id: orderId,
      updates: { status: OrderStatus.CANCELLED },
      authToken: payload.authToken,
      phone: payload.phone,
      driverPhone: payload.driverPhone,
      request: payload.request
    };

    Utils.log('AUDIT', 'OrderCancelRequested', { orderId });
    return OrderService.update(cancelPayload, settings);
  },
  /**
   * Physically removes completed orders older than 20 minutes from Firebase
   * to keep the live map and RTDB tidy.
   */
  cleanupOldFirebaseOrders: () => {
    if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
    if (!Firebase.isEnabled()) return;
    
    const orders = Firebase.get('active_orders');
    if (!orders.ok || !orders.data) return;
    
    const now = Date.now();
    const CUTOFF_MS = 5 * 60 * 1000; // 5 minutes (User requested)
    const removedIds = [];
    
    Object.keys(orders.data).forEach(id => {
      const o = orders.data[id];
      const status = Utils.normalizeStatus(o.status);
      
      if (status === OrderStatus.COMPLETED || status === OrderStatus.CANCELLED) {
        const updated = Utils.parseDate(o.updated_at || o.created_at);
        if (updated && (now - updated.getTime() > CUTOFF_MS)) {
          Firebase.remove(Utils.getFirebaseOrderPath(id));
          removedIds.push(id);
        }
      }
    });
    
    if (removedIds.length > 0) {
      Utils.log("AUDIT", `Cleanup: Removed ${removedIds.length} old orders from Firebase`, { ids: removedIds });
    }
  },

  /**
   * Retry notifications for orders stuck in NOTIFICATION_FAILED status.
   * Called every 10 minutes by trigger.
   * Tracks retry count via ScriptProperties to escalate orders that won't recover.
   */
  retryFailedNotifications: () => {
    if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
    const lock = LockService.getScriptLock();
    try {
      if (!lock.tryLock(CONSTANTS.LOCK_SHORT)) {
        return Utils.json({ ok: false, error: 'Busy' });
      }
      try {
        const sheet = Utils.getSS().getSheetByName(Schema.Sheets.ORDERS);
        if (!sheet || sheet.getLastRow() < 2) return Utils.json({ ok: true, count: 0 });

        const data = sheet.getDataRange().getValues();
        const headers = data[0].map(h => Utils.normalizeHeader(h).toLowerCase());
        const statusIdx = headers.findIndex(h => h.includes('status'));
        const idIdx = headers.findIndex(h => h.includes('order_id') || h.includes('orderid'));

        if (statusIdx < 0 || idIdx < 0) return Utils.json({ ok: true, count: 0 });

        const toRetry = [];
        const now = Date.now();
        for (let i = 1; i < data.length; i++) {
          const status = String(data[i][statusIdx] || '').toLowerCase();
          if (status === 'notification_failed') {
            toRetry.push({ rowIndex: i + 1, orderId: data[i][idIdx] });
          }
        }

        let recovered = 0;
        let escalated = 0;
        const settings = SettingsService.getMap();
        const props = PropertiesService.getScriptProperties();

        toRetry.forEach(({ rowIndex, orderId }) => {
          try {
            // Track retry attempts per order in ScriptProperties
            const retryKey = `retry_${orderId}`;
            let retryCount = parseInt(props.getProperty(retryKey) || '0', 10);
            retryCount++;
            props.setProperty(retryKey, String(retryCount));

            // Check if order has been stuck too long (> 30 min = 3 retries at 10-min intervals)
            if (retryCount > 3) {
              Utils.log("WARN", "retryFailedNotifications: Escalating order", { orderId, retryCount });
              // Don't keep retrying — escalate to admin and mark as escalated
              try {
                NotificationService.sendAdminAlert(
                  `🚨 *ESCALATION: Order ${orderId} stuck in NOTIFICATION_FAILED*\n\n` +
                  `ההזמנה תקועה במצב כשל התראה כבר ${retryCount} ניסיונות.\n` +
                  `יש לבדוק ידנית את תקינות ה-Bridge (WhatsApp/Telegram).`,
                  settings
                );
              } catch (e) { /* ignore */ }
              
              // Update status to indicate escalation happened
              OrderService.update({
                orderId,
                updates: { 
                  status: 'NOTIFICATION_FAILED',
                  error_log: 'Escalated to admin after ' + retryCount + ' retries'
                },
                skipAuth: true,
                skipFirebase: false
              }, settings);
              
              // Reset retry counter to avoid infinite escalation
              props.deleteProperty(retryKey);
              escalated++;
              return;
            }

            const ordersMap = Utils.getDataMap(Schema.Sheets.ORDERS, 'order_id');
            const order = ordersMap.get(orderId);
            if (!order) return;

            const notificationOrder = {
              order_id: order.order_id || order.orderId,
              customer_name: order.customer_name || order.customerName,
              customer_phone: order.customer_phone || order.customerPhone,
              pickup_address: order.pickup_address || order.pickupAddress,
              pickup_exact_address: order.pickup_exact_address || order.pickupExactAddress || '',
              pickup_notes: order.pickup_notes || order.pickupNotes || '',
              destination_address: order.destination_address || order.destinationAddress,
              destination_exact_address: order.destination_exact_address || order.destinationExactAddress || '',
              destination_notes: order.destination_notes || order.destinationNotes || '',
              pickup_datetime: order.pickup_datetime || order.pickupDateTime,
              price: order.price,
              passengers: order.passengers || '1',
              luggage: order.luggage || '0',
              flight_number: order.flight_number || order.flightNumber || '',
              payment_method: order.payment_method || order.paymentMethod || 'cash'
            };

              const result = NotificationService.sendNewOrder(
                notificationOrder,
                settings,
                OrderService._getOrderNotificationChannels(order)
              );

            if (result && result.ok) {
              // Success — clear retry counter
              props.deleteProperty(retryKey);
              OrderService.update({
                orderId: order.order_id || order.orderId,
                updates: { status: OrderStatus.BROADCASTED },
                skipAuth: true,
                skipFirebase: true
              }, settings);
              recovered++;
              Utils.log("INFO", "retryFailedNotifications: Recovered", { orderId });
            } else {
              Utils.log("WARN", "retryFailedNotifications: Still failing", {
                orderId,
                retryCount,
                error: result?.error
              });
            }
          } catch (e) {
            Utils.log("ERROR", "retryFailedNotifications: Exception", { orderId, error: e.toString() });
          }
        });

        return Utils.json({ ok: true, checked: toRetry.length, recovered, escalated });
      } finally {
        try { lock.releaseLock(); } catch (e) { /* ignore */ }
      }
    } catch (e) {
      return Utils.json({ ok: false, error: e.toString() });
    }
  },

  /**
   * Archive old completed orders > 7 days to reduce sheet size
   * Called by runDailyArchive trigger
   */
  archiveOldOrders: () => {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(CONSTANTS.LOCK_MEDIUM)) {
      Utils.log("WARN", "archiveOldOrders: Lock busy - skipping run", {});
      return { ok: false, error: 'Busy' };
    }
    try {
      const ss = Utils.getSS();
      const ordersSheet = ss.getSheetByName('Orders');
      if (!ordersSheet || ordersSheet.getLastRow() < 2) return;

      const data = ordersSheet.getDataRange().getValues();
      const headers = data[0].map(h => Utils.normalizeHeader(h).toLowerCase());
      const statusIdx = headers.findIndex(h => h.includes('status'));
      const updatedIdx = headers.findIndex(h => h.includes('updated_at') || h.includes('completed_at') || h.includes('created_at'));

      if (statusIdx === -1 || updatedIdx === -1) return;

      const CUTOFF = Date.now() - (7 * 24 * 60 * 60 * 1000);
      const rowsToArchive = [];
      const rowsToKeep = [data[0]];

      for (let i = 1; i < data.length; i++) {
        const status = String(data[i][statusIdx] || '').toLowerCase();
        const updated = Utils.parseDate(data[i][updatedIdx]);
        if ((status === 'completed' || status === 'cancelled') && updated && updated.getTime() < CUTOFF) {
          rowsToArchive.push(data[i]);
        } else {
          rowsToKeep.push(data[i]);
        }
      }

      if (rowsToArchive.length > 0) {
        const archiveName = 'Archived_Orders';
        let archiveSheet = ss.getSheetByName(archiveName) || ss.insertSheet(archiveName);
        if (archiveSheet.getLastRow() === 0) {
          archiveSheet.appendRow(data[0]);
        }
        const startRow = archiveSheet.getLastRow() + 1;
        archiveSheet.getRange(startRow, 1, rowsToArchive.length, rowsToArchive[0].length).setValues(rowsToArchive);

        ordersSheet.clearContents();
        ordersSheet.getRange(1, 1, rowsToKeep.length, rowsToKeep[0].length).setValues(rowsToKeep);

        Utils.log("ARCHIVE", `archiveOldOrders: Moved ${rowsToArchive.length} orders to ${archiveName}, ${rowsToKeep.length - 1} remain in Orders`);
      }
    } catch (e) {
      Utils.log("ERROR", "archiveOldOrders failed", e.toString());
    } finally {
      try { lock.releaseLock(); } catch (e) { /* ignore */ }
    }
  },

  handleDriverMessage: (jid, message, settings) => {
    const text = String(message || '').trim();
    const phone = String(jid || '').split('@')[0];
    Utils.log('INFO', 'WhatsApp driver message received', { phone, text: text.substring(0, 80) });
    return Utils.json({ ok: true, message: 'Driver message logged' });
  },

  handlePassengerMessage: (jid, message, settings) => {
    const text = String(message || '').trim();
    const phone = String(jid || '').split('@')[0];
    Utils.log('INFO', 'WhatsApp passenger message received', { phone, text: text.substring(0, 80) });
    return Utils.json({ ok: true, message: 'Passenger message logged' });
  }
};
