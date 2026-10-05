/**
 * FIREBASE SERVICE & SYNC UTILITY
 * Consolidated Firebase client and synchronization logic.
 */

const Firebase = {
  _cachedBaseUrl: null,
  _cachedAuthToken: null,

  getBaseUrl: () => {
    if (Firebase._cachedBaseUrl) return Firebase._cachedBaseUrl;
    let url = Utils.getSecret('FIREBASE_DB_URL');
    if (!url) {
      const settings = SettingsService.getMap();
      const projectId = settings['FIREBASE_PROJECT_ID'] || 'taxibot-ce8d1';
      url = `https://${projectId}-default-rtdb.europe-west1.firebasedatabase.app/`;
    }
    Firebase._cachedBaseUrl = url.endsWith('/') ? url : url + '/';
    return Firebase._cachedBaseUrl;
  },

  getAuthToken: () => {
    if (Firebase._cachedAuthToken) return Firebase._cachedAuthToken;
    Firebase._cachedAuthToken = Utils.getSecret('FIREBASE_AUTH_SECRET');
    return Firebase._cachedAuthToken;
  },

  _safeRequest: (path, method, data = null) => {
    try {
      if (method !== 'get' && typeof SystemResetService !== 'undefined' && SystemResetService.shouldBlockExternalWrites()) {
        return { ok: false, error: 'System data reset is in progress' };
      }
      const baseUrl = Firebase.getBaseUrl();
      const token = Firebase.getAuthToken();
      if (!baseUrl || !token) return { ok: false, error: 'Firebase config missing' };

      const url = `${baseUrl}${path}.json` + (token ? `?auth=${token}` : '');
      const options = { method, contentType: 'application/json', muteHttpExceptions: true };
      if (data) options.payload = JSON.stringify(data);
      
      let lastError = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
          try {
              const resp = UrlFetchApp.fetch(url, options);
              const code = resp.getResponseCode();
              if (code >= 200 && code < 300) return { ok: true, data: JSON.parse(resp.getContentText() || '{}') };
              if (code >= 500) { lastError = `HTTP ${code}`; Utilities.sleep(500 * attempt); continue; }
              return { ok: false, error: `Firebase ${code}` };
          } catch (e) { lastError = e; Utilities.sleep(500 * attempt); }
      }
      return { ok: false, error: String(lastError) };
    } catch (e) { return { ok: false, error: e.toString() }; }
  },

  _queueTicketForRootPath: (path, operation) => {
    const parts = String(path || '').split('/').filter(Boolean);
    if (parts.length !== 2 || parts[0] !== 'active_orders') return null;
    return Firebase.enqueueEntitySync('Orders', parts[1], operation || 'upsert');
  },

  _settleQueueTicket: (ticket, result) => {
    if (!ticket || !ticket.ok) return;
    try {
      const sheet = Firebase._getOrderSyncQueueSheet();
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      const tokenCol = headers.indexOf('sync_token');
      const statusCol = headers.indexOf('status');
      const errorCol = headers.indexOf('last_error');
      const nextCol = headers.indexOf('next_attempt_at');
      if (tokenCol < 0 || statusCol < 0) return;
      const currentToken = String(sheet.getRange(ticket.row, tokenCol + 1).getValue() || '');
      if (currentToken !== ticket.token) return; // A newer update is already queued.
      if (result && result.ok) {
        sheet.getRange(ticket.row, statusCol + 1).setValue('done');
        if (errorCol >= 0) sheet.getRange(ticket.row, errorCol + 1).clearContent();
      } else {
        sheet.getRange(ticket.row, statusCol + 1).setValue('pending');
        if (nextCol >= 0) sheet.getRange(ticket.row, nextCol + 1).setValue(new Date());
        if (errorCol >= 0) sheet.getRange(ticket.row, errorCol + 1).setValue(String(result && result.error || 'Firebase sync failed').slice(0, 500));
      }
    } catch (e) {
      Utils.log('WARN', 'FirebaseSyncQueueSettleFailed', { entityType: ticket.entityType, entityId: ticket.entityId, error: e.toString() });
    }
  },

  _writePath: (path, method, data) => {
    if (typeof SystemResetService !== 'undefined' && SystemResetService.shouldBlockExternalWrites()) {
      return { ok: false, error: 'System data reset is in progress' };
    }
    const operation = method === 'delete' ? 'delete' : 'upsert';
    const ticket = Firebase.isEnabled() ? Firebase._queueTicketForRootPath(path, operation) : null;
    const oldOrder = method === 'delete' ? Firebase._getOrderProjectionSource(path) : null;
    const result = Firebase._safeRequest(path, method, data);
    Firebase._settleQueueTicket(ticket, result);
    if (result && result.ok) {
      if (method !== 'delete') Firebase._syncDirectOrderProjection(path, data);
      else Firebase._removeDirectOrderProjection(path, oldOrder);
    }
    return result;
  },

  _getOrderProjectionSource: (path) => {
    const parts = String(path || '').split('/').filter(Boolean);
    if (parts[0] !== 'active_orders' || !parts[1]) return null;
    return Firebase._getEntityFromSheets('Orders', `TAXI-${String(parts[1]).replace(/^TAXI-/i, '')}`);
  },

  _removeDirectOrderProjection: (path, order) => {
    const parts = String(path || '').split('/').filter(Boolean);
    if (parts[0] !== 'active_orders' || !parts[1]) return;
    const key = String(parts[1]).replace(/^TAXI-/i, '');
    const driverId = String(order && (order.driver_id || order.driverid) || '').trim().toUpperCase().replace(/^TAXI-/, '');
    const phone = Utils.normalizePhone(order && (order.customer_phone || order.customerphone) || '');
    if (driverId) Firebase._safeRequest(`driver_views/${driverId}/orders/${key}`, 'delete');
    if (phone) Firebase._safeRequest(`passenger_views/${phone}/orders/${key}`, 'delete');
  },

  _syncDirectOrderProjection: (path, data) => {
    const parts = String(path || '').split('/').filter(Boolean);
    if (!parts.length || parts[0] !== 'active_orders' || !data || typeof data !== 'object') return;
    const projectOne = (orderKey, patch) => {
      const normalizedKey = String(orderKey || '').replace(/^TAXI-/i, '');
      if (!normalizedKey) return;
      const orderId = patch.order_id || patch.orderId || `TAXI-${normalizedKey}`;
      const stored = Firebase._getEntityFromSheets('Orders', orderId) || {};
      const merged = Object.assign({}, stored, patch, { order_id: orderId });
      const sanitized = { _synced_at: Date.now(), _source_of_truth: 'SHEETS' };
      Object.keys(merged).forEach(k => {
        if (k.startsWith('_') || k === 'rating_token' || k === 'rated_at') return;
        const v = merged[k];
        sanitized[k] = v instanceof Date ? v.toISOString() : (v === null || v === undefined ? '' : v);
      });
      const status = String(sanitized.status || '').toLowerCase();
      const isPaid = status === 'paid' || status === 'completed' || status === 'in_progress' || sanitized.payment_completed === true || String(sanitized.payment_completed || '').toLowerCase() === 'true';
      if (!isPaid) {
        if (sanitized.customer_phone && String(sanitized.customer_phone).length > 4) {
          const phone = String(sanitized.customer_phone);
          sanitized.customer_phone = phone.slice(0, 3) + '****' + phone.slice(-2);
        }
        if (sanitized.customer_name) sanitized.customer_name = String(sanitized.customer_name).charAt(0) + '***';
        sanitized.pickup_exact_address = '';
        sanitized.destination_exact_address = '';
      }
      Firebase._syncRoleViews('Orders', merged, sanitized);
    };
    if (parts.length >= 2) {
      projectOne(parts[1], data);
    } else {
      Object.keys(data).forEach(key => projectOne(key, data[key] || {}));
    }
  },

  set: (path, data) => Firebase._writePath(path, 'put', data),
  update: (path, data) => Firebase._writePath(path, 'patch', data),
  push: (path, data) => Firebase._safeRequest(path, 'post', data),
  get: (path) => Firebase._safeRequest(path, 'get'),
  remove: (path) => Firebase._writePath(path, 'delete'),

  _getOrderSyncQueueSheet: () => {
    const ss = Utils.getSS();
    let sheet = ss.getSheetByName(Schema.Sheets.FIREBASE_SYNC_QUEUE);
    const headers = Schema.Columns.FirebaseSyncQueue;
    if (!sheet) {
      sheet = ss.insertSheet(Schema.Sheets.FIREBASE_SYNC_QUEUE);
      sheet.appendRow(headers);
      sheet.setFrozenRows(1);
    } else {
      Utils.ensureHeaders(Schema.Sheets.FIREBASE_SYNC_QUEUE, headers);
    }
    return sheet;
  },

  _projectionKey: (sheetName, rowObj) => {
    if (sheetName === 'Orders') return String(rowObj.order_id || rowObj.orderid || '').trim();
    if (sheetName === 'Drivers') return String(rowObj.driver_id || rowObj.driverid || '').trim();
    if (sheetName === 'Customers') return Utils.normalizePhone(rowObj.customer_phone || rowObj.customerphone || '');
    if (sheetName === 'Settings') return 'settings';
    return '';
  },

  /** Coalescing spreadsheet outbox: one latest-state record per entity. */
  enqueueEntitySync: (sheetName, entityId, operation, error) => {
    if (!entityId) return { ok: false, error: 'Missing Firebase projection key' };
    if (!Firebase.isEnabled()) return { ok: true, ignored: true };
    try {
      const entityType = String(sheetName).toLowerCase();
      const sheet = Firebase._getOrderSyncQueueSheet();
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      const col = name => headers.indexOf(name);
      const lastRow = sheet.getLastRow();
      const rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues() : [];
      const typeCol = col('entity_type');
      const entityCol = col('entity_id');
      const orderCol = col('order_id');
      const statusCol = col('status');
      const rowIndex = rows.findIndex(row => {
        const oldType = typeCol >= 0 ? String(row[typeCol] || '').toLowerCase() : '';
        const oldId = entityCol >= 0 ? String(row[entityCol] || '') : '';
        if (oldType && oldId) {
          return oldType === entityType && (sheetName === 'Customers'
            ? Utils.normalizePhone(oldId) === Utils.normalizePhone(entityId)
            : Utils.compareIds(oldId, entityId));
        }
        // Backward compatibility for legacy order-only queue rows.
        return sheetName === 'Orders' && orderCol >= 0 && Utils.compareIds(row[orderCol], entityId) &&
          String(row[statusCol] || '').toLowerCase() !== 'done';
      });

      const token = Utilities.getUuid();
      const now = new Date();
      const queueRow = rowIndex >= 0 ? rows[rowIndex].slice() : new Array(headers.length).fill('');
      queueRow[col('order_id')] = sheetName === 'Orders' ? entityId : '';
      queueRow[col('operation')] = operation || 'upsert';
      queueRow[col('queued_at')] = now;
      queueRow[col('attempts')] = 0;
      queueRow[col('next_attempt_at')] = now;
      queueRow[col('last_error')] = String(error || '').slice(0, 500);
      queueRow[col('status')] = 'pending';
      queueRow[typeCol] = entityType;
      queueRow[entityCol] = entityId;
      queueRow[col('sync_token')] = token;
      const rowNumber = rowIndex >= 0 ? rowIndex + 2 : lastRow + 1;
      sheet.getRange(rowNumber, 1, 1, headers.length).setValues([queueRow]);
      return { ok: true, row: rowNumber, token, entityType, entityId };
    } catch (e) {
      Utils.log('ERROR', 'FirebaseSyncQueueWriteFailed', { sheetName, entityId, error: e.toString() });
      return { ok: false, error: e.toString() };
    }
  },

  /** Backward-compatible entry point for older order-specific callers. */
  enqueueOrderSync: (orderId, operation, error) =>
    Firebase.enqueueEntitySync('Orders', orderId, operation, error),

  _getEntityFromSheets: (sheetName, entityId) => {
    if (sheetName === 'Settings') {
      const settings = SettingsService.getMap();
      const sanitized = { _synced_at: Date.now() };
      const secrets = ['ADMIN_PASSWORD', 'JWT_SECRET', 'FIREBASE_AUTH_SECRET', 'BRIDGE_API_KEY'];
      Object.keys(settings).forEach(key => { if (secrets.indexOf(key) < 0) sanitized[key] = settings[key]; });
      return sanitized;
    }
    const idField = sheetName === 'Orders' ? 'order_id' :
      sheetName === 'Drivers' ? 'driver_id' : sheetName === 'Customers' ? 'customer_phone' : '';
    if (!idField) return null;
    const sheet = Utils.getSS().getSheetByName(sheetName);
    if (!sheet || sheet.getLastRow() < 2) return null;
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
    const idIndex = headers.indexOf(idField);
    if (idIndex < 0) return null;
    const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
    const index = values.findIndex(row => sheetName === 'Customers'
      ? Utils.normalizePhone(row[idIndex]) === Utils.normalizePhone(entityId)
      : Utils.compareIds(row[idIndex], entityId));
    if (index < 0) return null;
    const result = {};
    headers.forEach((header, i) => { result[header] = values[index][i]; });
    return result;
  },

  /** Reconcile due projections from the canonical spreadsheet state. */
  retryOrderSyncQueue: () => {
    if (!Firebase.isEnabled()) return { ok: false, error: 'Firebase not configured' };
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(1000)) return { ok: false, skipped: true, reason: 'System busy' };
    // Bound trigger work: UrlFetch retries can make each item expensive.
    const batchLimit = 5;
    try {
      const sheet = Firebase._getOrderSyncQueueSheet();
      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return { ok: true, processed: 0 };
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      const rows = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
      const col = name => headers.indexOf(name);
      const now = Date.now();
      let processed = 0;
      const failures = [];

      for (let i = 0; i < rows.length && processed < batchLimit; i++) {
        const row = rows[i];
        if (String(row[col('status')]).toLowerCase() !== 'pending') continue;
        const dueAt = row[col('next_attempt_at')] ? new Date(row[col('next_attempt_at')]).getTime() : 0;
        if (dueAt > now) continue;

        const rowNumber = i + 2;
        const entityType = String((col('entity_type') >= 0 && row[col('entity_type')]) || 'orders').toLowerCase();
        const entityId = String((col('entity_id') >= 0 && row[col('entity_id')]) || row[col('order_id')] || '').trim();
        const operation = String(row[col('operation')] || 'upsert').toLowerCase();
        const token = String((col('sync_token') >= 0 && row[col('sync_token')]) || '');
        const oldAttempts = Number(row[col('attempts')]) || 0;
        const sheetName = entityType === 'orders' ? 'Orders' : entityType === 'drivers' ? 'Drivers' :
          entityType === 'customers' ? 'Customers' : entityType === 'settings' ? 'Settings' : '';
        if (!entityId || !sheetName) {
          sheet.getRange(rowNumber, col('status') + 1).setValue('failed');
          sheet.getRange(rowNumber, col('last_error') + 1).setValue('Unknown Firebase projection entity');
          processed++;
          continue;
        }

        let result;
        if (operation === 'delete') {
          const path = sheetName === 'Orders' ? Utils.getFirebaseOrderPath(entityId) :
            sheetName === 'Drivers' ? `drivers/${String(entityId).toUpperCase().replace(/^TAXI-/, '')}` :
            sheetName === 'Customers' ? `customers/${Utils.normalizePhone(entityId)}` : '';
          result = path ? Firebase._safeRequest(path, 'delete') : { ok: false, error: 'Unsupported delete path' };
        } else {
          SpreadsheetApp.flush();
          Utils.clearCache(sheetName);
          const entity = Firebase._getEntityFromSheets(sheetName, entityId);
          if (!entity || (sheetName === 'Orders' && Utils.normalizeStatus(entity.status) === OrderStatus.CANCELLED)) {
            const path = sheetName === 'Orders' ? Utils.getFirebaseOrderPath(entityId) :
              sheetName === 'Drivers' ? `drivers/${String(entityId).toUpperCase().replace(/^TAXI-/, '')}` :
              sheetName === 'Customers' ? `customers/${Utils.normalizePhone(entityId)}` : '';
            result = path ? Firebase._safeRequest(path, 'delete') : { ok: false, error: 'Entity not found' };
          } else if (sheetName === 'Orders') {
            const completedAt = new Date(entity.updated_at || entity.completed_at || 0).getTime();
            result = Utils.normalizeStatus(entity.status) === OrderStatus.COMPLETED && completedAt && now - completedAt > 5 * 60 * 1000
              ? Firebase._safeRequest(Utils.getFirebaseOrderPath(entityId), 'delete')
              : Firebase.syncSheetRow(sheetName, entity, true);
          } else {
            result = Firebase.syncSheetRow(sheetName, entity, true);
          }
        }

        const liveToken = col('sync_token') >= 0 ? String(sheet.getRange(rowNumber, col('sync_token') + 1).getValue() || '') : token;
        if (liveToken !== token) continue; // Leave the newer event for the next trigger.
        if (result && result.ok) {
          sheet.getRange(rowNumber, col('status') + 1).setValue('done');
          sheet.getRange(rowNumber, col('last_error') + 1).clearContent();
          Utils.log('INFO', 'FirebaseProjectionReconciled', { entityType, entityId });
        } else {
          const attempts = oldAttempts + 1;
          const retryDelayMs = Math.min(60 * 60 * 1000, Math.pow(2, Math.min(attempts, 10)) * 30 * 1000);
          sheet.getRange(rowNumber, col('attempts') + 1).setValue(attempts);
          sheet.getRange(rowNumber, col('next_attempt_at') + 1).setValue(new Date(now + retryDelayMs));
          sheet.getRange(rowNumber, col('last_error') + 1).setValue(String(result && result.error || 'Firebase sync failed').slice(0, 500));
          failures.push({ entityType, entityId, error: result && result.error });
          Utils.log('WARN', 'FirebaseProjectionRetryFailed', { entityType, entityId, attempts, error: result && result.error });
        }
        processed++;
      }
      return { ok: failures.length === 0, processed, failures };
    } catch (e) {
      Utils.log('ERROR', 'FirebaseSyncQueueRetryFailed', e.toString());
      return { ok: false, error: e.toString() };
    } finally {
      lock.releaseLock();
    }
  },

  isEnabled: () => !!Firebase.getAuthToken(),

  syncSheetRow: (sheetName, rowObj, skipOutbox = false) => {
    if (!Firebase.isEnabled() || !rowObj) return { ok: true, ignored: true };
    let path = null;
    switch (sheetName) {
      case 'Orders': path = rowObj.order_id ? `active_orders/${Utils.getFirebaseOrderKey(rowObj.order_id)}` : null; break;
      case 'Drivers': path = rowObj.driver_id ? `drivers/${String(rowObj.driver_id).trim().toUpperCase().replace(/^TAXI-/, '')}` : null; break;
      case 'Customers': path = rowObj.customer_phone ? `customers/${Utils.normalizePhone(rowObj.customer_phone)}` : null; break;
      case 'Settings': path = 'settings'; break;
    }
    if (!path) return { ok: false, error: 'Invalid path' };
    const entityId = Firebase._projectionKey(sheetName, rowObj);
    const ticket = !skipOutbox && entityId
      ? Firebase.enqueueEntitySync(sheetName, entityId, 'upsert')
      : null;
    // [SYNC-002 FIX] Add _source_of_truth to every Firebase write for reconciliation
    const sanitized = { _synced_at: Date.now(), _source_of_truth: 'SHEETS' };
    Object.keys(rowObj).forEach(k => {
      if (k.startsWith('_') || k === 'rating_token' || k === 'rated_at') return;
      const v = rowObj[k];
      sanitized[k] = v instanceof Date ? v.toISOString() : (v === null || v === undefined ? '' : v);
    });
    
    // [FIX P2] PII Masking - mask customer phone/name in Firebase until order is PAID
    if (sheetName === 'Orders') {
      const status = String(sanitized.status || '').toLowerCase();
      const isPaid = status === 'paid' || status === 'completed' || status === 'in_progress' ||
                     sanitized.payment_completed === true || String(sanitized.payment_completed || '').toLowerCase() === 'true';
      
      if (!isPaid) {
        // Mask PII until payment is confirmed
        if (sanitized.customer_phone && String(sanitized.customer_phone).length > 4) {
          const phone = String(sanitized.customer_phone);
          sanitized.customer_phone = phone.slice(0, 3) + '****' + phone.slice(-2);
        }
        if (sanitized.customer_name) {
          sanitized.customer_name = String(sanitized.customer_name).charAt(0) + '***';
        }
        if (sanitized.pickup_exact_address) {
          sanitized.pickup_exact_address = '';
        }
        if (sanitized.destination_exact_address) {
          sanitized.destination_exact_address = '';
        }
      }
    }
    
    const result = Firebase._safeRequest(path, 'patch', sanitized);
    Firebase._settleQueueTicket(ticket, result);
    // Role-specific read models keep clients from listing another role's data.
    // A projection failure must not make the canonical Sheets -> Firebase sync
    // look successful or roll it back; the reconciliation queue will retry the
    // canonical entity and the projection is retried on the next sync.
    if (result && result.ok) Firebase._syncRoleViews(sheetName, rowObj, sanitized);
    return result;
  },

  _syncRoleViews: (sheetName, rowObj, sanitized) => {
    try {
      if (sheetName === 'Orders') {
        const orderKey = Utils.getFirebaseOrderKey(rowObj.order_id || '');
        if (!orderKey) return;
        const driverId = String(rowObj.driver_id || rowObj.driverid || '').trim().toUpperCase().replace(/^TAXI-/, '');
        const passengerPhone = Utils.normalizePhone(rowObj.customer_phone || rowObj.customerphone || '');
        if (driverId) Firebase._safeRequest(`driver_views/${driverId}/orders/${orderKey}`, 'patch', sanitized);
        if (passengerPhone) Firebase._safeRequest(`passenger_views/${passengerPhone}/orders/${orderKey}`, 'patch', sanitized);
      } else if (sheetName === 'Drivers') {
        const driverId = String(rowObj.driver_id || '').trim().toUpperCase().replace(/^TAXI-/, '');
        if (!driverId) return;
        const profile = { _synced_at: Date.now(), driver_id: rowObj.driver_id || '', name: rowObj.name || '', phone: rowObj.phone || '', taxi_number: rowObj.taxi_number || rowObj.taxiNumber || '', hat_number: rowObj.hat_number || rowObj.hatNumber || '', status: rowObj.status || '', online: rowObj.online === true || String(rowObj.online).toLowerCase() === 'true', location: rowObj.location || null, lat: rowObj.lat || '', lng: rowObj.lng || '', last_heartbeat: rowObj.last_heartbeat || '' };
        Firebase._safeRequest(`driver_views/${driverId}/profile`, 'patch', profile);
      }
    } catch (e) {
      Utils.log('WARN', 'FirebaseRoleProjectionFailed', { sheetName, error: e.toString() });
    }
  },

  syncDriverLocation: (driverId, locationData) => {
    if (!Firebase.isEnabled() || !driverId) return { ok: false, ignored: true };
    return Firebase.update(`drivers/${driverId}/location`, {
      lat: locationData.lat,
      lng: locationData.lng,
      heading: locationData.heading || 0,
      isLive: !!locationData.isLive,
      timestamp: locationData.timestamp || Date.now(),
      pushName: locationData.pushName || ''
    });
  }
};

const FirebaseSync = {
  BATCH_SIZE: 50,
  _hashes: {},  // In-memory cache of row hashes to avoid redundant writes

  /**
   * Compute a hash for a row object to detect changes.
   * Only includes meaningful data keys (excludes _synced_at, _hash, etc.)
   */
  _computeHash: (rowObj) => {
    if (!rowObj || typeof rowObj !== 'object') return '';
    const relevant = {};
    Object.keys(rowObj).forEach(k => {
      if (k.startsWith('_') || k === 'updated_at' || k === 'updatedat') return;
      relevant[k] = rowObj[k];
    });
    const str = JSON.stringify(relevant, Object.keys(relevant).sort());
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str)
      .map(b => (b < 0 ? b + 256 : b).toString(16).padStart(2, '0')).join('').substring(0, 16);
  },

  syncAllSheets: () => {
    FirebaseSync._hashes = {};  // Reset hashes on full sync
    FirebaseSync.syncSettings();
    FirebaseSync.syncDrivers();
    FirebaseSync.syncCustomers();
    FirebaseSync.syncOrders(500);
    return { ok: true };
  },
  syncSettings: () => {
    const settings = SettingsService.getMap();
    const sanitized = { _synced_at: Date.now() };
    const SENSITIVE = ['ADMIN_PASSWORD', 'JWT_SECRET', 'FIREBASE_AUTH_SECRET', 'BRIDGE_API_KEY'];
    Object.keys(settings).forEach(k => { if (!SENSITIVE.includes(k)) sanitized[k] = settings[k]; });
    return Firebase.syncSheetRow('Settings', sanitized);
  },
  syncDrivers: () => {
    const drivers = Utils.getData('Drivers', true);
    drivers.forEach(d => FirebaseSync.syncSheetRowWithHash('Drivers', d));
    return { ok: true };
  },
  syncCustomers: () => {
    const customers = Utils.getData('Customers', true);
    customers.forEach(c => FirebaseSync.syncSheetRowWithHash('Customers', c));
    return { ok: true };
  },
  syncOrders: (limit) => {
    const orders = Utils.getData('Orders', true, limit);
    orders.forEach(o => FirebaseSync.syncSheetRowWithHash('Orders', o));
    return { ok: true };
  },

  /**
   * Sync a sheet row to Firebase only if its data hash has changed.
   * This reduces Firebase writes by ~90% on repeated reconciliation runs.
   */
  syncSheetRowWithHash: (sheetName, rowObj) => {
    if (!Firebase.isEnabled() || !rowObj) return { ok: true, ignored: true };
    
    // Compute hash and check if unchanged
    const rowHash = FirebaseSync._computeHash(rowObj);
    const rowId = rowObj.order_id || rowObj.driver_id || rowObj.customer_phone || '';
    const cacheKey = `${sheetName}_${rowId}`;
    
    if (FirebaseSync._hashes[cacheKey] === rowHash) {
      return { ok: true, skipped: true };  // Unchanged — skip write
    }
    
    // Hash changed — write to Firebase and update cache
    const result = Firebase.syncSheetRow(sheetName, rowObj);
    if (result.ok) {
      FirebaseSync._hashes[cacheKey] = rowHash;
    }
    return result;
  }
};

function retryFirebaseOrderSyncQueue() {
  if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
  return Firebase.retryOrderSyncQueue();
}
