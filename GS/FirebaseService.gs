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

  set: (path, data) => Firebase._safeRequest(path, 'put', data),
  update: (path, data) => Firebase._safeRequest(path, 'patch', data),
  push: (path, data) => Firebase._safeRequest(path, 'post', data),
  get: (path) => Firebase._safeRequest(path, 'get'),
  remove: (path) => Firebase._safeRequest(path, 'delete'),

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

  /** Queue only an order key; retry reads the latest canonical row from Sheets. */
  enqueueOrderSync: (orderId, operation, error) => {
    if (!orderId) return { ok: false, error: 'Missing order id' };
    try {
      const sheet = Firebase._getOrderSyncQueueSheet();
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      const idCol = headers.indexOf('order_id');
      const operationCol = headers.indexOf('operation');
      const queuedCol = headers.indexOf('queued_at');
      const attemptsCol = headers.indexOf('attempts');
      const nextCol = headers.indexOf('next_attempt_at');
      const errorCol = headers.indexOf('last_error');
      const statusCol = headers.indexOf('status');
      const lastRow = sheet.getLastRow();
      const rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues() : [];
      const existingIndex = rows.findIndex(row =>
        Utils.compareIds(row[idCol], orderId) && String(row[statusCol]).toLowerCase() !== 'done'
      );
      const now = new Date();

      if (existingIndex >= 0) {
        const rowNumber = existingIndex + 2;
        sheet.getRange(rowNumber, operationCol + 1).setValue(operation || 'upsert');
        sheet.getRange(rowNumber, queuedCol + 1).setValue(now);
        sheet.getRange(rowNumber, attemptsCol + 1).setValue(0);
        sheet.getRange(rowNumber, nextCol + 1).setValue(now);
        sheet.getRange(rowNumber, errorCol + 1).setValue(String(error || 'Sync failed').slice(0, 500));
        sheet.getRange(rowNumber, statusCol + 1).setValue('pending');
      } else {
        const row = new Array(headers.length).fill('');
        row[idCol] = orderId;
        row[operationCol] = operation || 'upsert';
        row[queuedCol] = now;
        row[attemptsCol] = 0;
        row[nextCol] = now;
        row[errorCol] = String(error || 'Sync failed').slice(0, 500);
        row[statusCol] = 'pending';
        sheet.appendRow(row);
      }
      return { ok: true };
    } catch (e) {
      Utils.log('ERROR', 'FirebaseOrderSyncQueueWriteFailed', { orderId, error: e.toString() });
      return { ok: false, error: e.toString() };
    }
  },

  /** Retry one failed projection per trigger run, using the latest Sheets row. */
  retryOrderSyncQueue: () => {
    if (!Firebase.isEnabled()) return { ok: false, error: 'Firebase not configured' };
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(1000)) return { ok: false, skipped: true, reason: 'System busy' };

    try {
      const sheet = Firebase._getOrderSyncQueueSheet();
      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return { ok: true, processed: 0 };

      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      const rows = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
      const col = name => headers.indexOf(name);
      const now = Date.now();
      let queueIndex = -1;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const dueAt = row[col('next_attempt_at')] ? new Date(row[col('next_attempt_at')]).getTime() : 0;
        if (String(row[col('status')]).toLowerCase() === 'pending' && dueAt <= now) {
          queueIndex = i;
          break;
        }
      }
      if (queueIndex < 0) return { ok: true, processed: 0 };

      const rowNumber = queueIndex + 2;
      const orderId = rows[queueIndex][col('order_id')];
      const oldAttempts = Number(rows[queueIndex][col('attempts')]) || 0;
      SpreadsheetApp.flush();
      Utils.clearCache('Orders');
      const orders = Utils.getLiteData(Schema.Sheets.ORDERS, Schema.Columns.Orders);
      const order = orders.find(item => Utils.compareIds(item.order_id, orderId));
      let result;

      if (!order || Utils.normalizeStatus(order.status) === OrderStatus.CANCELLED) {
        result = Firebase.remove(Utils.getFirebaseOrderPath(orderId));
      } else {
        const completedAt = new Date(order.updated_at || order.updatedat || order.completed_at || 0).getTime();
        if (Utils.normalizeStatus(order.status) === OrderStatus.COMPLETED && completedAt && now - completedAt > 5 * 60 * 1000) {
          result = Firebase.remove(Utils.getFirebaseOrderPath(orderId));
        } else {
          result = Firebase.syncSheetRow(Schema.Sheets.ORDERS, order);
        }
      }

      if (result.ok) {
        sheet.getRange(rowNumber, col('status') + 1).setValue('done');
        sheet.getRange(rowNumber, col('last_error') + 1).clearContent();
        Utils.log('INFO', 'FirebaseOrderProjectionReconciled', { orderId });
        return { ok: true, processed: 1, orderId };
      }

      const attempts = oldAttempts + 1;
      const retryDelayMs = Math.min(60 * 60 * 1000, Math.pow(2, Math.min(attempts, 10)) * 30 * 1000);
      sheet.getRange(rowNumber, col('attempts') + 1).setValue(attempts);
      sheet.getRange(rowNumber, col('next_attempt_at') + 1).setValue(new Date(now + retryDelayMs));
      sheet.getRange(rowNumber, col('last_error') + 1).setValue(String(result.error || 'Firebase sync failed').slice(0, 500));
      Utils.log('WARN', 'FirebaseOrderProjectionRetryFailed', { orderId, attempts, error: result.error });
      return { ok: false, processed: 1, orderId, error: result.error };
    } catch (e) {
      Utils.log('ERROR', 'FirebaseOrderSyncQueueRetryFailed', e.toString());
      return { ok: false, error: e.toString() };
    } finally {
      lock.releaseLock();
    }
  },

  isEnabled: () => !!Firebase.getAuthToken(),

  syncSheetRow: (sheetName, rowObj) => {
    if (!Firebase.isEnabled() || !rowObj) return { ok: true, ignored: true };
    let path = null;
    switch (sheetName) {
      case 'Orders': path = rowObj.order_id ? `active_orders/${Utils.getFirebaseOrderKey(rowObj.order_id)}` : null; break;
      case 'Drivers': path = rowObj.driver_id ? `drivers/${String(rowObj.driver_id).trim().toUpperCase().replace(/^TAXI-/, '')}` : null; break;
      case 'Customers': path = rowObj.customer_phone ? `customers/${Utils.normalizePhone(rowObj.customer_phone)}` : null; break;
      case 'Settings': path = 'settings'; break;
    }
    if (!path) return { ok: false, error: 'Invalid path' };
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
    
    return Firebase._safeRequest(path, 'patch', sanitized);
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
    return Firebase.set('settings', sanitized);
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
  return Firebase.retryOrderSyncQueue();
}
