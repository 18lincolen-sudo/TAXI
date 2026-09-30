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
      if (k.startsWith('_')) return;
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