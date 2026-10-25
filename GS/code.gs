/**
 * TAXI DISPATCH SYSTEM - MAIN ENTRY POINT
 * 
 * This file serves as the router and bootstrapper.
 * Core logic has been moved to the GS/ directory.
 * 
 * Modules:
 * - GS/Config.gs
 * - GS/Utils.gs
 * - GS/Settings.gs
 * - GS/News.gs
 * - GS/Auth.gs
 * - GS/Customer.gs
 * - GS/Pricing.gs
 * - GS/Order.gs
 * - GS/Driver.gs
 * - GS/Notification.gs
 * - GS/Dashboard.gs
 * - GS/Billing.gs
 * - GS/Archiver.gs
 * - GS/BotService.gs
 * - GS/Firebase.gs
 * - GS/StatsService.gs
 * - GS/Triggers.gs
 */

// --- MENU & INITIALIZATION ---

/**
 * Add custom menu when spreadsheet opens
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  
  ui.createMenu('🚖 TAXI SYSTEM')
    .addSubMenu(ui.createMenu('🔐 Security & Auth')
      .addItem('Setup Firebase Credentials', 'setupFirebaseCredentials')
      .addItem('Diagnose Firebase Tokens', 'diagnoseFirebaseTokenGeneration')
      .addSeparator()
      .addItem('Sync Bridge API Key', 'syncBridgeKey')
      .addItem('Debug Bridge Auth', 'debugBridgeAuth')
      .addItem('Save Google Maps Key', 'saveGoogleMapsKey'))
    .addSubMenu(ui.createMenu('⚙️ System')
      .addItem('Setup System (Init)', 'setupSystem')
      .addItem('Run System Diagnostics', 'getSystemDiagnostics')
      .addItem('Run Sync Audit', 'runSyncAudit')
      .addSeparator()
      .addItem('Preview / Reset Production Data', 'showProductionDataResetDialog'))
    .addToUi();
}

// --- INITIALIZATION ---

function setupSystem() {
  const ss = Utils.getSS();
  const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (activeSpreadsheet && activeSpreadsheet.getId() !== ss.getId()) {
    const message = 'Setup stopped: TARGET_SPREADSHEET_ID points to a different spreadsheet than the one currently open.';
    try { SpreadsheetApp.getUi().alert(message); } catch (e) {}
    return Utils.error(message, 409);
  }
  const msgs = [];
  
  // 1. Rename Hebrew Sheets if they exist to match internal English logic
  const hebrewMap = {
    'הזמנות': 'Orders',
    'נהגים': 'Drivers',
    'לקוחות': 'Customers',
    'הגדרות': 'Settings',
    'לוגים': 'Logs',
    'דירוגים': 'Ratings'
  };
  
  Object.keys(hebrewMap).forEach(hebrewName => {
    const sheet = ss.getSheetByName(hebrewName);
    const targetName = hebrewMap[hebrewName];
    if (sheet && !ss.getSheetByName(targetName)) {
      sheet.setName(targetName);
      msgs.push(`Renamed Hebrew sheet "${hebrewName}" to "${targetName}"`);
    }
  });

  // 2. Ensure every canonical sheet and header exists. Existing data and
  //    existing column order are preserved; only missing headers are appended.
  Object.keys(Schema.Columns).forEach(sheetName => {
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
        sheet = ss.insertSheet(sheetName);
        msgs.push(`Created Sheet: ${sheetName}`);
    }
    const wasEmpty = sheet.getLastRow() === 0;
    if (wasEmpty) {
      const headers = Schema.Columns[sheetName];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      msgs.push(`Initialized Headers: ${sheetName}`);
    } else {
      const before = sheet.getLastColumn();
      Utils.ensureHeaders(sheetName, Schema.Columns[sheetName]);
      if (sheet.getLastColumn() > before) msgs.push(`Added missing headers: ${sheetName}`);
    }
    const headerWidth = sheet.getLastColumn();
    if (headerWidth > 0) {
      sheet.getRange(1, 1, 1, headerWidth).setFontWeight('bold').setBackground('#f3f3f3');
      sheet.setFrozenRows(1);
    }
  });

  // 3. Add missing settings only. Never replace or delete user-entered values.
  SettingsService.ensureDefaults(ss);
  msgs.push('Settings preserved; missing defaults added');
  const effectiveSettings = SettingsService.getMap(true);
  const missingSetupConfig = [];
  ['ADMIN_PASSWORD', 'ADMIN_SALT', 'BRIDGE_API_KEY', 'FIREBASE_AUTH_SECRET', 'FIREBASE_API_KEY', 'TELEGRAM_BOT_TOKEN'].forEach(key => {
    if (!Utils.isValidSecret(Utils.getSecret(key) || effectiveSettings[key])) missingSetupConfig.push(key);
  });
  if (!Utils.getSecret('FIREBASE_CLIENT_EMAIL') || !Utils.getSecret('FIREBASE_PRIVATE_KEY')) {
    missingSetupConfig.push('FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY (Firebase custom-token login)');
  }
  if (!Utils.getSecret('GOOGLE_MAPS_API_KEY') && !Utils.getSecret('GH_API_KEY')) {
    missingSetupConfig.push('GOOGLE_MAPS_API_KEY or GH_API_KEY (route calculation)');
  }
  if (!effectiveSettings.TARGET_GROUP_JID || !effectiveSettings.WHATSAPP_RENDER_URL) {
    missingSetupConfig.push('TARGET_GROUP_JID/WHATSAPP_RENDER_URL (WhatsApp group dispatch)');
  }
  if (String(effectiveSettings.ENABLE_TELEGRAM).toUpperCase() === 'TRUE' &&
      (!Utils.getSecret('TELEGRAM_BOT_TOKEN') || !effectiveSettings.TELEGRAM_CHAT_ID)) {
    missingSetupConfig.push('TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID (outgoing Telegram)');
  }
  if (String(effectiveSettings.ENABLE_TELEGRAM).toUpperCase() === 'TRUE' && !Utils.isValidSecret(effectiveSettings.TELEGRAM_WEBHOOK_TOKEN)) {
    missingSetupConfig.push('TELEGRAM_WEBHOOK_TOKEN (incoming Telegram webhook)');
  }
  if (missingSetupConfig.length) msgs.push(`Configuration needs review (values not logged): ${missingSetupConfig.join(', ')}`);
  msgs.push('Render environment variables and connected WhatsApp sessions must be verified in Render');
  
  // 4. Reconcile the sequential order counter without ever decreasing it.
  const currentSettings = SettingsService.getMap(true);
  // OrderService allocates IDs from ScriptProperties, so reconcile it with
  // the station setting and the highest ID already stored before accepting work.
  try {
    const props = PropertiesService.getScriptProperties();
    const orderSheet = ss.getSheetByName(Schema.Sheets.ORDERS);
    const orderHeaders = orderSheet.getRange(1, 1, 1, orderSheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
    const idCol = orderHeaders.indexOf('order_id');
    let highestStoredId = 0;
    if (idCol > -1 && orderSheet.getLastRow() > 1) {
      orderSheet.getRange(2, idCol + 1, orderSheet.getLastRow() - 1, 1).getValues().forEach(([value]) => {
        const rawId = String(value || '').trim();
        const match = rawId.match(/^TAXI-(\d+)$/i) || rawId.match(/^(\d+)$/);
        if (match) highestStoredId = Math.max(highestStoredId, Number(match[1]) || 0);
      });
    }
    const configuredId = Number.parseInt(currentSettings.LAST_ORDER_ID, 10) || 0;
    const propertyId = Number.parseInt(props.getProperty('LAST_ORDER_ID'), 10) || 0;
    const reconciledId = Math.max(configuredId, propertyId, highestStoredId);
    if (reconciledId > 0) {
      props.setProperty('LAST_ORDER_ID', String(reconciledId));
      if (configuredId !== reconciledId) SettingsService.save({ LAST_ORDER_ID: reconciledId });
      msgs.push(`LAST_ORDER_ID reconciled to ${reconciledId}`);
    }
  } catch (e) {
    msgs.push('LAST_ORDER_ID reconciliation failed; inspect order ID settings');
    Utils.log('ERROR', 'Setup order ID reconciliation failed', e.toString());
  }

  // 5. Standardize all headers (Enforce snake_case)
  Utils.standardizeHeaders();

  // 6. Apply Schema Validation Rules (Dropdowns, Formats)
  SchemaEnforcerService.enforceAll();
  msgs.push("Applied Schema Validation Rules");

  // 7. Initialize Automation (Triggers)
  TriggersService.setupAutomation();
  msgs.push("Installed/Reset All Triggers");

  // 8. Create operational/support sheets used by logs, queues and maintenance.
  const supportSheets = [
    { name: 'DailyStats', headers: ['date', 'orders', 'revenue', 'commission'] },
    { name: 'NotificationQueue', headers: ['created_at', 'order_id', 'channel', 'target', 'message', 'retry_count', 'last_error'] },
    { name: 'SYSTEM_HEALTH', headers: ['timestamp', 'service', 'status', 'latency_ms', 'error', 'last_success', 'last_failure', 'failure_count', 'details'] },
    { name: 'STRUCTURED_LOGS', headers: ['timestamp', 'level', 'action', 'service', 'success', 'error_message', 'latency_ms', 'request_id', 'user_id', 'payload'] },
    { name: 'PublishedPosts', headers: ['title', 'content', 'image_url', 'published_at', 'results'] },
    { name: 'Archived_Orders', headers: Schema.Columns.Orders },
    { name: 'AuditLogs', headers: ['timestamp', 'key', 'status'] },
    { name: 'Audit_Log', headers: ['timestamp', 'action', 'user_id', 'details'] },
    { name: 'Firebase_Backup_Orders', headers: ['backup_date', 'order_id', 'status', 'pickup_address', 'destination_address', 'driver_id', 'raw_json'] },
    { name: 'Firebase_Backup_Drivers', headers: ['backup_date', 'driver_id', 'driver_name', 'lat', 'lng', 'last_heartbeat', 'raw_json'] },
    { name: 'Firebase_Orders_Backup', headers: ['firebase_key', 'raw_json', 'backup_date'] }
  ];
  supportSheets.forEach(({ name, headers }) => {
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    if (sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    else Utils.ensureHeaders(name, headers);
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight('bold').setBackground('#f3f3f3');
    sheet.setFrozenRows(1);
    msgs.push(`Ensured support sheet: ${name}`);
  });

  // Stats is a derived sheet; rebuild it from the canonical Orders schema.
  if (typeof StatsService !== 'undefined') StatsService.setupFormulas();

  // Firebase synchronization is intentionally not run as part of setup because
  // it can overwrite remote data. Use the dedicated sync/audit action instead.
  msgs.push('No bootstrap data added; Firebase data was not overwritten');

  Utils.log("AUDIT", "System Setup Completed", { messages: msgs });
  
  try {
    const ui = SpreadsheetApp.getUi();
    if (ui) ui.alert('✅ המערכת הוגדרה בהצלחה!\n\n' + msgs.join('\n'));
  } catch(e) {}

  return Utils.json({ ok: true, messages: msgs });
}

/**
 * Legacy compatibility function. Settings defaults are now additive so this
 * cannot silently replace station-specific values in the Settings sheet.
 */
function forceUpdateSettings() {
  const ss = Utils.getSS();
  const sheet = ss.getSheetByName('Settings');
  if (!sheet) return;
  const before = sheet.getLastRow();
  SettingsService.ensureDefaults(sheet);
  const addedCount = Math.max(0, sheet.getLastRow() - before);
  if (typeof SettingsService !== 'undefined') {
      SettingsService._cache = null;
      CacheService.getScriptCache().remove('tx_v4_app_settings_v4');
  }
  Utils.log('AUDIT', 'Additive Settings Defaults Completed', { addedCount });
  return `Settings checked. Added ${addedCount} missing defaults; existing values were preserved.`;
}

/**
 * Hourly Maintenance Trigger
 * Runs periodically to keep system healthy
 */
function hourlyMaintenance() {
  if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
  TriggersService.ensureTriggersAlive();
  NotificationService.cleanupExpiredDriverInviteTokens();
  IdempotencyService.cleanup();
  SchemaEnforcerService.enforceAll();
  MaintenanceService.rollUpDailyStats();
  DashboardService.syncStats();
  OrderService.cleanupOldFirebaseOrders();
  if (Firebase.isEnabled()) {
    try { forceSync(); } catch (e) { Utils.log("WARN", "Hourly forceSync failed", e.toString()); }
  }
}

/**
 * Legacy support for manual trigger creation/deletion
 */
function createTriggers() {
    return TriggersService.setupAutomation();
}

function deleteTriggers() {
    TriggersService.clearAll();
    return "🗑️ Triggers Deleted!";
}

function processQueuedPostCreateActions() {
  return OrderService.processQueuedPostCreateActions();
}

function processNotificationQueue() {
  return NotificationQueue.flushQueue();
}

function backupSystem() {
    if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
    // Basic backup implementation - create a copy of the spreadsheet
    try {
        const ss = SpreadsheetApp.getActiveSpreadsheet();
        const date = Utilities.formatDate(new Date(), "Asia/Jerusalem", "yyyy-MM-dd");
        const name = `Backup_${ss.getName()}_${date}`;
        
        // Check if backup already exists for today to avoid spam (optional, but good practice)
        // For simplicity, we just create it. Google Drive handles duplicates by name fine (unique IDs).
        
        const destFolder = DriveApp.getFileById(ss.getId()).getParents().next(); // Same folder
        DriveApp.getFileById(ss.getId()).makeCopy(name, destFolder);
        
        Utils.log("AUDIT", "SystemBackupCreated", { name });
    } catch (e) {
        Utils.log("ERROR", "Backup Failed", e.toString());
    }
}

/**
 * Backup Firebase Realtime Database data to a local Sheet.
 * Recommended: Add this to a daily trigger at 4 AM.
 */
function backupFirebaseData() {
    if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
    try {
        if (!Firebase.isEnabled()) {
            Utils.log("INFO", "Firebase Backup Skipped", "Firebase not enabled");
            return;
        }
        
        const ss = Utils.getSS();
        const date = Utilities.formatDate(new Date(), "Asia/Jerusalem", "yyyy-MM-dd HH:mm");
        
        // 1. Backup Active Orders
        const ordersRes = Firebase.get('active_orders');
        if (ordersRes.ok && ordersRes.data) {
            let sheet = ss.getSheetByName('Firebase_Backup_Orders');
            if (!sheet) {
                sheet = ss.insertSheet('Firebase_Backup_Orders');
                sheet.appendRow(['backup_date', 'order_id', 'status', 'pickup_address', 'destination_address', 'driver_id', 'raw_json']);
                sheet.getRange(1, 1, 1, 7).setFontWeight('bold');
                sheet.setFrozenRows(1); // [FIX] Improve readability
            } else {
                // [FIX] Prevent unbounded growth: Clear old backup before writing new snapshot
                if (sheet.getLastRow() > 1) {
                    sheet.getRange(2, 1, sheet.getLastRow()-1, sheet.getLastColumn()).clearContent();
                }
            }
            
            // Limit to recent 1000 to prevent timeout
            const keys = Object.keys(ordersRes.data);
            const recentKeys = keys.slice(-1000); 
            
            recentKeys.forEach(key => {
                const o = ordersRes.data[key];
                sheet.appendRow([date, key, o.status, o.pickup_address, o.destination_address, o.driver_id, JSON.stringify(o)]);
            });
        }
        
        // 2. Backup Driver Locations
        const driversRes = Firebase.get('drivers');
        if (driversRes.ok && driversRes.data) {
            let sheet = ss.getSheetByName('Firebase_Backup_Drivers');
            if (!sheet) {
                sheet = ss.insertSheet('Firebase_Backup_Drivers');
                sheet.appendRow(['backup_date', 'driver_id', 'driver_name', 'lat', 'lng', 'last_heartbeat', 'raw_json']);
                sheet.getRange(1, 1, 1, 7).setFontWeight('bold');
            } else {
                // [QA FIX DATA-004] Prevent unbounded growth: Clear old backup before writing new snapshot
                if (sheet.getLastRow() > 1) {
                    sheet.getRange(2, 1, sheet.getLastRow()-1, sheet.getLastColumn()).clearContent();
                }
            }
            
            Object.keys(driversRes.data).forEach(key => {
                const d = driversRes.data[key];
                sheet.appendRow([date, key, d.driver_name, d.lat, d.lng, d.last_heartbeat, JSON.stringify(d)]);
            });
        }
        
        Utils.log("AUDIT", "FirebaseBackupCompleted", { date });
        return Utils.json({ ok: true, message: 'Firebase Backup Completed' });
    } catch (e) {
        Utils.log("ERROR", "Firebase Backup Failed", e.toString());
        return Utils.json({ ok: false, error: e.toString() });
    }
}

function repairAuth() {
    try {
        const key = 'BRIDGE_API_KEY';
        // [SECURE] Only generate new random secret if it's MISSING or DEFAULT
        const existing = Utils.getSecret(key);
        
        if (existing && existing.length > 10 && 
            existing !== '[HIDDEN]' && 
            existing !== 'secret-bridge-key' && 
            existing !== '[SECURELY_STORED_IN_PROPS]') {
            Utils.log("INFO", "repairAuth: BRIDGE_API_KEY already looks valid. Skipping regeneration.");
            return "✅ BRIDGE_API_KEY is already configured. No changes made.";
        }

        const val = Utils.generateSalt(32);
        
        // 1. Set Property
        Utils.setSecret(key, val);
        
        // 2. Set Sheet
        const sheet = Utils.getSS().getSheetByName('Settings');
        if (sheet) {
            const data = sheet.getDataRange().getValues();
            let found = false;
            for (let i = 1; i < data.length; i++) {
                if (data[i][0] === key) {
                    sheet.getRange(i + 1, 2).setValue('[SECURELY_STORED_IN_PROPS]');
                    found = true;
                    break;
                }
            }
            if (!found) sheet.appendRow([key, '[SECURELY_STORED_IN_PROPS]']);
        }
        
        // 3. Clear Cache
        SettingsService.getMap(true);
        
        Utils.log("AUDIT", "repairAuth: Regenerated BRIDGE_API_KEY");
        return "✅ BRIDGE_API_KEY has been reset to a new random value. Please update your bridge .env accordingly.";
    } catch (e) {
        Utils.log("ERROR", "repairAuth Failed", e.toString());
        return "❌ Repair Failed: " + e.toString();
    }
}


// --- HTTP ROUTER (doGet) ---

function doGet(e) {
  try {
    const params = e.parameter;
    const action = params.action;
    
    // CORS wrappers handled by Utils.json (ContentService)
    
    if (action === 'test') {
        return Utils.json({ status: 'ok', time: new Date().toISOString() });
    }

    // [SECURITY] Guard GET routes unless explicitly public
    if (ActionHandlers[action]) {
        const settings = SettingsService.getMap();
        const authToken = params.authToken || params.token || '';
        const isAdmin = Utils.checkAuth(authToken, 'admin', settings);
        const publicGetActions = ['test', 'testConnection', 'getTaxiNews', 'getNews', 'getOfferDetails'];
        if (!publicGetActions.includes(action) && !isAdmin) {
            return Utils.error('Unauthorized', 401, null);
        }
        // For GET, the payload is the query parameters
        return ActionHandlers[action](params, settings, authToken);
    }

    // Legacy/Simple Endpoints
    return Utils.json({ error: 'Unknown Action', action });
  } catch (e) {
    Utils.log("ERROR", "doGet Error", e.toString());
    return Utils.error(e.toString());
  } finally {
    if (Utils) {
      if (Utils.flushLogs) Utils.flushLogs();
      if (Utils.flushNotificationLogs) Utils.flushNotificationLogs();
    }
  }
}

// --- CORS PREFLIGHT (doOptions) ---
function doOptions(e) {
  // Apps Script handles CORS automatically for Web Apps.
  // We just return empty success 200.
  return ContentService.createTextOutput("");
}

// --- HTTP ROUTER (doPost) ---

// Actions defined in GS/Config.gs

function getBridgeProxyHostname(url) {
  const value = String(url || '').trim();
  const urlMatch = /^(https?):\/\/([^/?#]+)(?:[/?#]|$)/i.exec(value);
  if (!urlMatch || urlMatch[2].indexOf('@') !== -1) return '';

  const authorityMatch = /^([a-z0-9.-]+)(?::([0-9]{1,5}))?$/i.exec(urlMatch[2]);
  if (!authorityMatch) return '';
  if (authorityMatch[2] && (Number(authorityMatch[2]) < 1 || Number(authorityMatch[2]) > 65535)) return '';

  const hostname = authorityMatch[1].toLowerCase().replace(/\.$/, '');
  const labels = hostname.split('.');
  if (hostname.length > 253 || labels.some(label =>
    !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)
  )) return '';

  return hostname;
}

function isAllowedBridgeProxyHostname(hostname) {
  const allowedDomains = ['render.com', 'onrender.com', 'ngrok.io', 'trycloudflare.com', 'localhost'];
  return allowedDomains.some(domain => hostname === domain || hostname.endsWith('.' + domain));
}

function getBridgeSessionResetError(body) {
  if (!body || body.success !== true) {
    return body && body.error ? String(body.error) : 'Bridge did not confirm the session reset';
  }
  if (body.storage !== 'mongodb' && body.storage !== 'filesystem') {
    return 'Bridge server is outdated. Deploy the latest bridge version to enable session reset.';
  }
  return '';
}

const ActionHandlers = {
  // Auth
  'loginAdmin': (p, s) => AuthService.loginAdmin(p, SettingsService.getMap(true)),
  'adminLogin': (p, s) => AuthService.loginAdmin(p, s), // @deprecated alias: use loginAdmin
  'logoutAdmin': (p, s) => Utils.json({ ok: true, message: 'Logged out' }),
  'checkAuth': (p, s, t) => AuthService.checkAuthStatus ? AuthService.checkAuthStatus(p, s, t) : Utils.json({ok:false, error:'checkAuthStatus missing'}),
  'driverLoginWithToken': (p, s) => AuthService.loginWithFirebaseToken(p, s), // @deprecated alias: use loginWithToken
  'requestOTP': (p, s, t) => AuthService.requestOTP(p, s, t),
  'verifyOTP': (p, s, t) => AuthService.verifyOTP(p, s, t),
  'driverLogin': (p, s) => DriverService.login(p.phone || p.phoneNumber),
  'loginDriver': (p, s) => DriverService.login(p.phone || p.phoneNumber),
  'loginWithToken': (p, s, t) => AuthService.loginWithToken(p, s, t),
  'verifyPassengerToken': (p, s, t) => {
    const token = t || p.token || '';
    const tokenPhone = String(token).startsWith('pas_') ? Utils.normalizePhone(String(token).split('_')[1]) : '';
    const requestedPhone = Utils.normalizePhone(p.phone || '');
    if (!Utils.checkAuth(token, 'passenger', s) || !tokenPhone || tokenPhone !== requestedPhone) {
      return Utils.error('Unauthorized', 401);
    }
    return Utils.json({ ok: true, data: { valid: true, phone: tokenPhone } });
  },
  'loginWithFirebaseToken': (p, s) => AuthService.loginWithFirebaseToken(p, s),
  'loginWithGoogle': (p, s, t) => AuthService.loginWithGoogle(p, s, t),
  'resetPassengerPassword': (p, s, t) => AuthService.resetPassengerPassword(p, s, t),
  'doDailyMaintenance': (p, s, t) => MaintenanceService.runDaily(),
  'testBridgeConnection': (p, s) => AuthService.testBridgeConnection(p, s),
  'proxyBridgeStatus': (p, s, t) => {
    try {
      // [FIX H-03] Defense-in-depth: Explicit admin check
      if (!Utils.checkAuth(t, 'admin', s)) {
          return Utils.error('Unauthorized: Admin access required', 401);
      }
      
      const url = p.bridgeUrl;
      const key = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
      if (!url) return Utils.json({ ok: false, error: 'No Bridge URL provided' });
      
      // Google Apps Script does not provide the standard URL constructor.
      const domain = getBridgeProxyHostname(url);
      if (!domain) {
        return Utils.json({ ok: false, error: 'Invalid URL format' });
      }
      if (!isAllowedBridgeProxyHostname(domain)) {
        Utils.log("SECURITY", "Blocked unauthorized bridge status proxy attempt", { url, domain });
        return Utils.json({ ok: false, error: 'Domain not authorized for proxy' });
      }

      const resp = UrlFetchApp.fetch(`${url}/status`, {
        method: 'get',
        headers: { 'x-api-key': key },
        muteHttpExceptions: true,
          timeout: 10000
      });
      
      if (resp.getResponseCode() === 200) {
        return Utils.json({ ok: true, data: JSON.parse(resp.getContentText()) });
      } else {
        return Utils.json({ ok: false, error: `Bridge error: ${resp.getResponseCode()}` });
      }
    } catch (e) {
      return Utils.json({ ok: false, error: e.toString() });
    }
  },
  'resetBridgeSession': (p, s, t) => {
    try {
      if (!Utils.checkAuth(t, 'admin', s)) return Utils.error('Unauthorized: Admin access required', 401);
      const url = String(p.bridgeUrl || '').replace(/\/$/, '');
      const role = String(p.role || '').trim().toLowerCase();
      const key = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
      if (!url || !['dispatcher', 'driver', 'passenger'].includes(role)) return Utils.error('Bridge URL and valid role are required', 400);
      const domain = getBridgeProxyHostname(url);
      if (!domain) return Utils.error('Invalid URL format', 400);
      if (!isAllowedBridgeProxyHostname(domain)) return Utils.error('Domain not authorized for proxy', 403);
      const resp = UrlFetchApp.fetch(`${url}/reset-session`, {
        method: 'post', contentType: 'application/json', payload: JSON.stringify({ role }),
        headers: { 'x-api-key': key }, muteHttpExceptions: true, timeout: 10000
      });
      const body = JSON.parse(resp.getContentText() || '{}');
      const statusCode = resp.getResponseCode();
      if (statusCode < 200 || statusCode >= 300) {
        return Utils.error(body.error || `Bridge reset failed (HTTP ${statusCode})`, 502);
      }
      const resetError = getBridgeSessionResetError(body);
      if (resetError) return Utils.error(resetError, 502);
      return Utils.json({ ok: true, data: body, status_code: statusCode });
    } catch (e) { return Utils.error('Bridge session reset failed: ' + e.toString(), 502); }
  },

  // Orders
  'createOrder': (p, s, t) => {
    if (!Utils.checkAuth(t, 'admin', s)) {
      const sessionPhone = String(t || '').startsWith('pas_') ? Utils.normalizePhone(String(t).split('_')[1]) : '';
      const orderPhone = Utils.normalizePhone(p.customerPhone || p.customer_phone || '');
      if (!Utils.checkAuth(t, 'passenger', s) || !sessionPhone || sessionPhone !== orderPhone) return Utils.error('Unauthorized', 401);
    }
    return OrderService.create(p, s);
  },
  'getOrders': (p, s) => OrderService.getAll(p),
  'getOrder': (p, s, t) => OrderService.getOne(p.orderId || p.order_id, p.phone, t, s),
  'getOrderStatus': (p, s, t) => OrderService.getOne(p.orderId || p.order_id, p.phone, t, s), // @deprecated alias: use getOrder
  'updateOrder': (p, s, t) => OrderService.update({ ...p, authToken: t, skipAuth: false }, s),
  'cancelOrder': (p, s, t) => OrderService.cancel({ ...p, authToken: t }, s),
  'acceptOrder': (p, s, t) => {
    const driverId = Utils.checkAuth(t, 'driver', s) ? String(t).split('_')[1] : '';
    const driver = driverId ? Utils.getDataMap('Drivers', 'driver_id').get(driverId) : null;
    if (!driver) return Utils.error('Unauthorized', 401);
    return OrderService.acceptByPhone({ ...p, phone: Utils.normalizePhone(String(driver.phone || '')) }, s);
  },   // @deprecated alias: use acceptRideByPhone
  'acceptRideByPhone': (p, s, t) => {
    const driverId = Utils.checkAuth(t, 'driver', s) ? String(t).split('_')[1] : '';
    const driver = driverId ? Utils.getDataMap('Drivers', 'driver_id').get(driverId) : null;
    if (!driver) return Utils.error('Unauthorized', 401);
    return OrderService.acceptByPhone({ ...p, phone: Utils.normalizePhone(String(driver.phone || '')) }, s);
  },
  'acceptByTelegramWebApp': (p, s, t) => {
    const driverId = Utils.checkAuth(t, 'driver', s) ? String(t).split('_')[1] : '';
    const driver = driverId ? Utils.getDataMap('Drivers', 'driver_id').get(driverId) : null;
    if (!driver) return Utils.error('Unauthorized', 401);
    return OrderService.acceptByPhone({ ...p, phone: Utils.normalizePhone(String(driver.phone || '')) }, s);
  },
  'completeOrder': (p, s, t) => OrderService.complete({ ...p, authToken: t }),
  'assignDriver': (p, s) => DriverService.registerAndAssign(p, s),
  'unassignDriver': (p, s) => OrderService.unassignDriver(p.orderId || p.order_id, s),
  'markPayment': (p, s, t) => OrderService.markPaymentCompleted(p, s, t),   // @deprecated alias: use markPaymentCompleted
  'markPaymentCompleted': (p, s, t) => OrderService.markPaymentCompleted(p, s, t),
  'getPaymentInfo': (p, s, t) => OrderService.getPaymentInfo({ ...p, authToken: t }, s),
  'getOrderDetails': (p, s, t) => OrderService.getOrderDetails({ ...p, authToken: t }, s),
  'getOfferDetails': (p, s, t) => {
    if (!Utils.checkAuth(t, 'admin', s) && !Utils.checkAuth(t, 'driver', s)) {
      const orderId = String(p.orderId || p.order_id || '').trim();
      const expected = orderId ? NotificationService.getDriverInviteToken(orderId) : '';
      if (!expected || !p.inviteToken || expected !== String(p.inviteToken)) {
        Utils.log('WARN', 'DriverInvitationRejected', { orderId, hasExpected: !!expected, hasSupplied: !!p.inviteToken });
        return Utils.error('Invitation expired or invalid.', 401);
      }
    }
    return OrderService.getOfferDetails(p, s);
  },
  'resendOrderDetails': (p, s) => {
       // A4 FIX: Don't parse raw GAS TextOutput inside the handler.
       // Delegate to OrderService which returns plain objects internally.
       const orderId = String(p.orderId || p.order_id || '').trim();
       if (!orderId) return Utils.error('Missing orderId');

       try {
           const ordersMap = Utils.getDataMap('Orders', 'order_id');
           const order = ordersMap.get(orderId) || Utils.getLiteData('Orders', Schema.Columns.Orders).find(o => Utils.compareIds(o.order_id, orderId));
           if (!order) return Utils.error('Order not found');

           const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id');
           const driver = driversMap.get(order.driver_id || order.driverid);

           if (!driver) return Utils.error('Driver not found for this order');

           NotificationService.sendDriverAssignment(driver, order, s);
           return Utils.json({ ok: true, message: 'Order details resent to driver' });
       } catch (e) {
           Utils.log('ERROR', 'resendOrderDetails failed', e.toString());
           return Utils.error('Failed to resend: ' + e.toString());
       }
  },

  'getDrivers': (p, s) => DriverService.getAll(p),
  'getDriver': (p, s) => DriverService.getOne(p.driverId || p.driver_id),
  'registerDriver': (p, s, t) => {
    const isAdmin = Utils.checkAuth(t, 'admin', s);
    return DriverService.register(p, isAdmin ? DriverStatus.ACTIVE : DriverStatus.PENDING);
  },
  'registerDriverSelf': (p, s, t) => DriverService.register(p, DriverStatus.PENDING), // @deprecated alias: use registerDriver
  'registerDriverAndAssignOrder': (p, s, t) => {
    if (!Utils.checkAuth(t, 'admin', s)) {
      const orderId = String(p.orderId || p.order_id || '').trim();
      const supplied = String(p.inviteToken || '');
      const expected = orderId ? NotificationService.getDriverInviteToken(orderId) : '';
      if (!expected || !supplied || expected !== supplied) {
        Utils.log('WARN', 'DriverInvitationRejected', { orderId, hasExpected: !!expected, hasSupplied: !!supplied });
        return Utils.error('Invitation expired or invalid. Open the latest group invitation.', 401);
      }
    }
    const result = DriverService.registerAndAssign(p, s);
    if (!Utils.checkAuth(t, 'admin', s)) {
      try {
        const parsed = JSON.parse(result.getContent());
        if (parsed && parsed.ok) NotificationService.clearDriverInviteToken(String(p.orderId || p.order_id).trim());
      } catch (e) { /* Keep the invitation available if registration/assignment needs a retry. */ }
    }
    return result;
  },
  'getDriverPortalData': (p, s, t) => DriverService.getPortalData(t || p.token, p),
  'getAvailableRides': (p, s, t) => DriverService.getAvailableRides(t || p.token),
  'updateLocation': (p, s, t) => {
    const ownDriverId = Utils.checkAuth(t, 'driver', s) ? String(t).split('_')[1] : '';
    if (!ownDriverId || !Utils.compareIds(ownDriverId, p.driverId || p.driver_id)) return Utils.error('Unauthorized', 401);
    return DriverService.updateLocation(p);
  },
  'updateDriverLocation': (p, s, t) => {
    const ownDriverId = Utils.checkAuth(t, 'driver', s) ? String(t).split('_')[1] : '';
    if (!ownDriverId || !Utils.compareIds(ownDriverId, p.driverId || p.driver_id)) return Utils.error('Unauthorized', 401);
    return DriverService.updateLocation(p);
  }, // @deprecated alias: use updateLocation
  'linkTelegram': (p, s, t) => {
    const ownDriverId = Utils.checkAuth(t, 'driver', s) ? String(t).split('_')[1] : '';
    const driver = ownDriverId ? Utils.getDataMap('Drivers', 'driver_id').get(ownDriverId) : null;
    if (!driver || Utils.normalizePhone(driver.phone) !== Utils.normalizePhone(p.phone)) return Utils.error('Unauthorized', 401);
    return DriverService.linkTelegram(p.phone, p.telegramData);
  },
  'updateDriverProfile': (p, s, t) => {
    const ownDriverId = Utils.checkAuth(t, 'driver', s) ? String(t).split('_')[1] : '';
    if (!ownDriverId) return Utils.error('Unauthorized', 401);
    return DriverService.updateProfile({ ...p, driverId: ownDriverId });
  },
  'driverStatus': (p, s, t) => {
    if (!Utils.checkAuth(t, 'admin', s)) return Utils.error('Unauthorized', 401);
    return DriverService.updateStatus(p.driverId || p.driver_id, p.status);
  },
  'updateDriverStatus': (p, s, t) => ActionHandlers.updateStatus(p, s, t),
  'deleteDriver': (p, s) => DriverService.softDelete(p.driverId || p.driver_id),
'blockUser': (p, s, t) => {
     const isAdmin = Utils.checkAuth(t, 'admin', s);
     if (!isAdmin) return Utils.error('Unauthorized', 401);
     
     const driverId = p.driverId || p.driver_id;
     if (!driverId) return Utils.error('Missing driverId');
     
     // Toggle status: if blocked, make active; otherwise make blocked
     const driversMap = Utils.getDataMap('Drivers', 'driver_id');
     const driver = driversMap.get(driverId);
     if (!driver) return Utils.error('Driver not found');
     
     const newStatus = (driver.status || '').toLowerCase() === 'blocked' ? 'active' : 'blocked';
     return DriverService.updateStatus(driverId, newStatus);
   },
  // MISSING-006: Admin approval flow for pending drivers
  'getPendingDrivers': (p, s) => DriverService.getPending(),
  'approveDriver': (p, s) => DriverService.approve(p.driverId || p.driver_id),
  'rejectDriver': (p, s) => DriverService.reject(p.driverId || p.driver_id, p.reason),
  // SEC-001: Migrate admin password out of Settings Sheet into Script Properties
  'secureAdminPassword': (p, s) => {
    try {
      const current = s['ADMIN_PASSWORD'];
      if (!current || current === '[SECURELY_STORED_IN_PROPS]') {
        return Utils.json({ ok: true, message: 'ADMIN_PASSWORD already secured' });
      }
      // Move to Script Properties
      PropertiesService.getScriptProperties().setProperty('ADMIN_PASSWORD', current);
      // Mask in Settings Sheet
      SettingsService.save({ ADMIN_PASSWORD: '[SECURELY_STORED_IN_PROPS]' });
      Utils.log('AUDIT', 'SEC-001: ADMIN_PASSWORD migrated to Script Properties and masked in Settings Sheet');
      return Utils.json({ ok: true, message: 'ADMIN_PASSWORD secured in Script Properties. Sheet value masked.' });
    } catch (e) {
      return Utils.error('Failed to secure admin password: ' + e.toString());
    }
  },

  // Config & Dash
  'getSettings': (p) => SettingsService.getAdminClientSettings(p),
  'getSystemSettings': (p, s, t) => {
    // Public pages need non-secret settings such as maps/pricing/site config.
    // Bridge credentials remain server-side even for authenticated admin clients.
    if (Utils.checkAuth(t, 'admin', s)) return SettingsService.getAdminClientSettings(p);
    return SettingsService.getPublicSettings(p);
  },
  'saveSettings': (p, s) => SettingsService.save(p.settings || p),
  'getDashboardStats': (p, s) => DashboardService.getStats(p), // Pass params for force refresh
  'getNotificationQueueStatus': (p, s, t) => {
    if (!Utils.checkAuth(t, 'admin', s)) return Utils.error('Unauthorized', 401);
    return OrderService.getNotificationQueueStatus();
  },
  'getStats': (p, s) => DashboardService.getStats(p), // Alias for frontend compatibility
  'getMarketingStats': (p, s) => AnalyticsService.getMarketingStats(p),
  'fetchFacebookAdsData': (p, s) => AnalyticsService.fetchFacebookAdsData(p, s),
  'exportCampaignStats': (p, s) => AnalyticsService.exportCampaignStats(p, s),
  'getMapData': (p, s) => DashboardService.getMapData(),
  'getNews': (p, s) => NewsService.getTaxiNews(),
  'getTaxiNews': (p, s) => NewsService.getTaxiNews(), // Alias
  'getBillingReport': (p, s, t) => BillingService.generateMonthlyReport(p.driverId || p.driver_id, p.month, p.year, s, t),
  'generateMonthlyReport': (p, s, t) => BillingService.generateMonthlyReport(p.driverId || p.driver_id, p.month, p.year, s, t), // Alias; BillingService scopes drivers to their token
  'getDailyReport': (p, s, t) => BillingService.getDailyReport(s, t),
  'getDriverDailyReport': (p, s, t) => BillingService.getDriverDailyReport(s, t, p.date),
  'getDailyFinanceReport': (p, s, t) => BillingService.getDailyReport(s, t), // Alias
  'calculatePrice': (p, s) => PricingService.calculate(p, s),
  
  // Analytics & Fleet Management
  'getRevenueStats': (p, s) => StatsService.getRevenueStats(p, s),
  'getDemandHeatmap': (p, s) => StatsService.getDemandHeatmap(p, s),
  'getHeatmapData': (p, s) => StatsService.getDemandHeatmap(p, s), // Frontend alias
  'getDriverLeaderboard': (p, s) => StatsService.getDriverLeaderboard(p, s),
  'checkDocumentExpiry': (p, s) => DriverService.checkDocumentExpiry(s),
  'generateCommissionReport': (p, s) => BillingService.generateCommissionReport(p, s),
  'getSystemHealth': (p, s) => {
    // Return bridge and system connectivity status
    const bridgeUrls = Utils.getWhatsAppUrls(s);
    const renderUrl = s['WHATSAPP_RENDER_URL'] || s['WHATSAPPRENDERURL'] || bridgeUrls.find(u => String(u).includes('onrender.com')) || '';
    const bridgeKey = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
    let bridgeStatus = {
      connected: false,
      qr: null,
      lastUpdate: new Date().toISOString(),
      userData: { name: 'WhatsApp Bridge', roles: {} },
      error: bridgeUrls.length ? 'Bridge status was not checked' : 'No bridge URL configured'
    };

    if (bridgeUrls.length && bridgeKey && bridgeKey !== '[HIDDEN]' && bridgeKey !== '[SECURELY_STORED_IN_PROPS]') {
      for (const bridgeUrl of bridgeUrls) {
        try {
          const cleanUrl = String(bridgeUrl).replace(/\/$/, '');
          const resp = UrlFetchApp.fetch(`${cleanUrl}/status`, {
            method: 'get',
            headers: { 'x-api-key': bridgeKey },
            muteHttpExceptions: true,
          timeout: 10000
        });
          const statusCode = resp.getResponseCode();
          const body = resp.getContentText() || '{}';

          if (statusCode === 200) {
            const parsed = JSON.parse(body);
            const data = parsed.data || parsed;
            bridgeStatus = {
              connected: !!data.connected,
              qr: data.qr || null,
              lastUpdate: data.lastUpdate || data.last_update || new Date().toISOString(),
              userData: data.userData || data.user_data || { name: cleanUrl, roles: {} },
              bridgeUrl: cleanUrl,
              statusCode
            };
            break;
          }

          bridgeStatus = {
            connected: false,
            qr: null,
            lastUpdate: new Date().toISOString(),
            userData: { name: cleanUrl, roles: {} },
            bridgeUrl: cleanUrl,
            statusCode,
            error: `Bridge returned HTTP ${statusCode}`
          };
        } catch (e) {
          bridgeStatus = {
            connected: false,
            qr: null,
            lastUpdate: new Date().toISOString(),
            userData: { name: String(bridgeUrl), roles: {} },
            bridgeUrl: String(bridgeUrl),
            error: e.toString()
          };
        }
      }
    } else if (bridgeUrls.length && !bridgeKey) {
      bridgeStatus.error = 'Bridge API key not configured';
    }

    // Check GraphHopper circuit breaker state
    const ghCircuitBreakerOpen = typeof GraphHopperService !== 'undefined' && GraphHopperService._isGHCircuitBreakerOpen();
    const ghApiKeyConfigured = !!(s['GH_API_KEY'] && s['GH_API_KEY'] !== '[HIDDEN]' && s['GH_API_KEY'].length > 10);

    const health = {
      connected: bridgeStatus.connected,
      qr: bridgeStatus.qr,
      last_update: bridgeStatus.lastUpdate,
      user_data: bridgeStatus.userData,
      bridge_status: bridgeStatus,
      bridge_url: s['WHATSAPP_BRIDGE_URL'] || '',
      render_url: renderUrl,
      fallback_url: s['WHATSAPP_FALLBACK_URL'] || '',
      bridge_mode: s['BRIDGE_MODE'] || 'AUTO',
      has_telegram_token: !!(s['TELEGRAM_BOT_TOKEN'] && s['TELEGRAM_BOT_TOKEN'] !== '[HIDDEN]'),
      has_bridge_key: !!bridgeKey,
      has_firebase: !!(s['FIREBASE_DB_URL'] && s['FIREBASE_AUTH_SECRET']),
      has_google_maps: !!(s['GOOGLE_MAPS_API_KEY'] && s['GOOGLE_MAPS_API_KEY'] !== '[HIDDEN]'),
      graphhopper: {
        configured: ghApiKeyConfigured,
        circuit_breaker_open: ghCircuitBreakerOpen,
        note: ghCircuitBreakerOpen ? 'GH skipped (auth errors) — price calcs use Google Maps instead. Call resetGHCircuitBreaker after fixing API key.' : ghApiKeyConfigured ? 'GH active' : 'GH not configured'
      },
      timestamp: new Date().toISOString()
    };
    return Utils.json({ ok: true, data: health });
  },
  
  // [QA FIX BUG-006] Removed duplicate getDashboardBundle (inline version at L459 is kept)

  // Maintenance (Admin Only)
  'setupSystem': (p, s) => setupSystem(),
  'forceSync': (p, s) => Utils.json({ ok: true, message: forceSync() }),
  'resetFirebase': () => Utils.error('Deprecated partial reset blocked. Use the guarded Production Data Reset flow.'),
  'previewProductionDataReset': (p, s) => Utils.json({ ok: true, data: previewProductionDataReset() }),
  'executeProductionDataReset': (p, s) => Utils.json(executeProductionDataReset(p)),
  // MISSING-002: Passenger ride history endpoint
  'getPassengerHistory': (p, s, t) => CustomerService.getHistory(p, s, t),
  'getPassengerProfile': (p, s, t) => CustomerService.getProfile(p, s, t),
  'updatePassengerProfile': (p, s, t) => CustomerService.updateOwnProfile(p, s, t),

  'getLatestLogs': (p, s) => {
      try {
          const sheet = Utils.getSS().getSheetByName('Logs');
          if (!sheet) return Utils.json({ ok: false, error: 'Logs sheet not found' });
          const lastRow = sheet.getLastRow();
          if (lastRow <= 1) return Utils.json({ ok: true, logs: [] });
          const startRow = Math.max(2, lastRow - 50);
          const numRows = lastRow - startRow + 1;
          const range = sheet.getRange(startRow, 1, numRows, 5);
          return Utils.json({ ok: true, logs: range.getValues() });
      } catch (e) { return Utils.error(e.toString()); }
  },

  'testConnection': (p, s) => Utils.json({ ok: true, data: { message: 'Connected to GAS ✅', version: '2.0' } }),
  'runSystemTest': (p, s) => SystemTest.run(),
  
  // [FIX IMP-002] Expose backupFirebaseData so admins can trigger it from the Dashboard
  'backupFirebaseData': (p, s) => backupFirebaseData(),
  
  // Customers
  'getCustomers': (p, s) => CustomerService.getAll ? CustomerService.getAll(p) : Utils.error('Not implemented'),
  'getCustomer': (p, s) => CustomerService.getOne ? CustomerService.getOne(p.id) : Utils.error('Not implemented'),
  'updateCustomer': (p, s) => CustomerService.update ? CustomerService.update(p) : Utils.error('Not implemented'),
  // --- FIREBASE CUSTOM AUTH ---
  'getFirebaseToken': (p, s, t) => {
      if (!t) return Utils.error('Unauthorized', 401);
      
      let claims = {};
      let uid = '';

      if (Utils.checkAuth(t, 'admin', s)) {
         uid = 'admin_' + Date.now();
         claims = { admin: true };
      } else if (Utils.checkAuth(t, 'driver', s)) {
         const parts = t.split('_');
         uid = parts[1];
         claims = { driver_id: uid };
      } else if (Utils.checkAuth(t, 'passenger', s)) {
         const parts = t.split('_');
         uid = parts[1];
         claims = { passenger_phone: uid };
      } else {
         return Utils.error('Invalid session token', 401);
      }

      try {
         const token = Utils.createFirebaseCustomToken(uid, claims);
         return Utils.json({ ok: true, data: { token } });
      } catch (e) {
         Utils.log('ERROR', 'getFirebaseToken failed', e.toString());
         return Utils.error('Firebase Auth not configured on server (Missing Service Account)');
      }
  },

  // Utils / Bridge
  /**
   * Reset GraphHopper circuit breaker (admin only).
   * Used when the GH_API_KEY has been fixed in Settings and the system should
   * retry GraphHopper instead of skipping it for the 1-hour cooldown.
   */
  'resetGHCircuitBreaker': (p, s, t) => {
    if (!Utils.checkAuth(t, 'admin', s)) {
      return Utils.error('Unauthorized: Admin access required', 401);
    }
    GraphHopperService._closeGHCircuitBreaker();
    GraphHopperService.clearCache();
    Utils.log('AUDIT', 'GH circuit breaker manually reset by admin');
    return Utils.json({ ok: true, message: 'GraphHopper circuit breaker reset. Next geocode/route call will retry GH.' });
  },

  /**
   * Allows the local bridge (cloudflared/ngrok) to update its public URL automatically.
   * Auth: requires authToken === BRIDGE_API_KEY (ScriptProperties preferred).
   */
  'updateBridgeUrl': (p, s, t) => {
    try {
      const bridgeKey = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
      if (!bridgeKey || String(t || '').trim() !== String(bridgeKey).trim()) return Utils.error('Unauthorized', 401, null);

      const url = String(p && (p.url || p.bridgeUrl || p.bridge_url) || '').trim().replace(/\/$/, '');
      if (!url || !/^https:\/\//.test(url)) return Utils.error('Invalid URL');

      const meta = {
        bridgeHostname: String(p && (p.hostname || p.host || p.bridgeHost || p.bridge_host) || '').trim(),
        tunnelType: String(p && (p.tunnelType || p.tunnel_type) || 'cloudflared').trim(),
        updatedAt: new Date().toISOString()
      };

      // Persist in Settings (and ScriptProperties via SettingsService.save)
      SettingsService.save({
        'WHATSAPP_BRIDGE_URL': url,
        'WHATSAPP_BRIDGE_URL_UPDATED_AT': meta.updatedAt,
        'WHATSAPP_BRIDGE_URL_UPDATED_BY': meta.bridgeHostname || 'unknown',
        'WHATSAPP_BRIDGE_TUNNEL_TYPE': meta.tunnelType
      });

      // Save() returns TextOutput; we still return ok json for callers
      try { SettingsService.getMap(true); } catch (e) { Utils.log('DEBUG', 'Settings cache refresh failed', e.toString()); }
      return Utils.json({ ok: true, data: { url, meta } });
    } catch (e) {
      Utils.log('ERROR', 'updateBridgeUrl failed', e.toString());
      return Utils.error('Failed to update bridge url');
    }
  },
  'openBridgeFolder': (p, s) => { // Alias for triggerFolderOpen
      return ActionHandlers.triggerFolderOpen(p, s);
  },
  'triggerFolderOpen': (p, s) => {
    try {
      const url = s['WHATSAPP_BRIDGE_URL'];
      // Fix: Consistent Key Retrieval
      const key = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
      
      if (!url) return Utils.json({ ok: false, error: 'Bridge URL not configured' });
      
      const payload = {};
      if (p && p.path) payload.path = p.path;

      const resp = Utils.fetchWithRetry(`${url}/open-folder`, {
        method: 'POST',
        headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
      return Utils.json({ ok: resp.getResponseCode() === 200 });
    } catch (e) { return Utils.json({ ok: false, error: 'Failed to trigger folder open' }); }
  },
  'pickBridgeFolder': (p, s) => {
    try {
      const url = s['WHATSAPP_BRIDGE_URL'];
      // Fix: Consistent Key Retrieval
      const key = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
      
      if (!url) return Utils.json({ ok: false, error: 'Bridge URL not configured' });
      
      const resp = Utils.fetchWithRetry(`${url}/pick-folder`, {
        method: 'POST',
        headers: { 'x-api-key': key },
        muteHttpExceptions: true
      });
      
      if (resp.getResponseCode() === 200) {
          const json = JSON.parse(resp.getContentText());
          return Utils.json(json); // { success: true, path: "..." }
      }
      return Utils.json({ success: false, error: `Bridge Error (${resp.getResponseCode()})` });
    } catch (e) { return Utils.json({ success: false, error: 'Failed to communicate with bridge' }); }
  },
  'getNotifications': (p, s) => {
    // Admin-only action
    const sheet = Utils.getSS().getSheetByName('Notifications');
    if (!sheet) return Utils.json({ ok: true, data: [] });
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return Utils.json({ ok: true, data: [] });
    // Assuming simple structure for now, can delegate to NotificationService later if needed
    const rows = data.slice(1).map(r => ({
      timestamp: r[0], requestId: r[1], bridgeMessageId: r[2], method: r[3], jid: r[4], targetGroupJid: r[5], driverId: r[6], orderId: r[7], text: r[8], status: r[9], rawResponse: r[10]
    }));
    const filters = p || {};
    const filtered = rows.filter(r => {
      if (filters.requestId && String(r.requestId) !== String(filters.requestId)) return false;
      if (filters.orderId && String(r.orderId) !== String(filters.orderId)) return false;
      if (filters.status && String(r.status) !== String(filters.status)) return false;
      return true;
    });
    return Utils.json({ ok: true, data: filtered.slice(0, 200) });
  },
  // [QA FIX CODE-004] NotificationService.replay does not exist; return informative error
  'replayNotification': (p, s) => Utils.error('replayNotification is not implemented yet'),
  'setTelegramWebhook': (p, s) => NotificationService.setWebhook(p.url, s),
  'deleteTelegramWebhook': (p, s) => NotificationService.deleteWebhook(s),
  'sendSystemTelegramAlert': (p, s) => NotificationService.sendSystemTelegramAlert(p.message, s),
  'submitRating': (p, s) => RideRatingService.submit(p),
  'searchAddress': (p, s) => PricingService.searchAddress(p, s),
  'standardizeHeaders': (p, s) => Utils.standardizeHeaders(),
  'repairPhoneNumbers': (p, s) => { Utils.repairPhoneNumberFormats(); return Utils.json({ok:true}); },

  'saveFcmToken': (p, s, t) => {
    try {
      const driverId = String(p.driverId || p.driver_id || '').trim();
      const fcmToken = String(p.fcmToken || p.fcm_token || '').trim();
      if (!driverId || !fcmToken) return Utils.error('Missing driverId or fcmToken');

      // Require valid driver auth token and ensure token owner matches target driver
      if (!t || !Utils.checkAuth(t, 'driver', s)) return Utils.error('Unauthorized', 401, null);
      const tokenParts = String(t).split('_');
      const tokenDriverId = tokenParts.length >= 3 ? String(tokenParts[1] || '').trim() : '';
      if (!tokenDriverId || !Utils.compareIds(tokenDriverId, driverId)) return Utils.error('Forbidden', 403, null);

      const driversSheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
      if (!driversSheet) return Utils.error('Drivers sheet not found');

      Utils.ensureHeaders(Schema.Sheets.DRIVERS, ['fcm_token', 'fcm_updated_at']);
      const data = driversSheet.getDataRange().getValues();
      if (!data || data.length < 2) return Utils.error('Driver not found');
      const canonicalMap = Utils.getCanonicalMap();
      const headers = data[0].map(h => {
        const norm = Utils.normalizeHeader(h);
        return canonicalMap[norm] || norm;
      });
      const idIdx = headers.indexOf('driver_id');
      const fcmIdx = headers.indexOf('fcm_token');
      const fcmUpdatedIdx = headers.indexOf('fcm_updated_at');
      if (idIdx === -1 || fcmIdx === -1 || fcmUpdatedIdx === -1) return Utils.error('FCM columns missing');

      let rowIndex = -1;
      for (let i = 1; i < data.length; i++) {
        if (Utils.compareIds(data[i][idIdx], driverId)) { rowIndex = i + 1; break; }
      }
      if (rowIndex === -1) return Utils.error('Driver not found');

      driversSheet.getRange(rowIndex, fcmIdx + 1).setValue(fcmToken);
      driversSheet.getRange(rowIndex, fcmUpdatedIdx + 1).setValue(new Date().toISOString());
      Utils.clearCache(Schema.Sheets.DRIVERS);

      // Optional push mirror for realtime workers
      try { Firebase.set(`driver_tokens/${driverId}`, { token: fcmToken, updated_at: new Date().toISOString() }); } catch (e) { Utils.log('WARN', 'Firebase FCM token mirror failed', e.toString()); }

      return Utils.json({ ok: true, data: { driverId } });
    } catch (e) {
      Utils.log('ERROR', 'saveFcmToken failed', e.toString());
      return Utils.error('Failed saving token');
    }
  },
  'getSystemDiagnostics': (p, s) => getSystemDiagnostics(),
  'whatsappWebhook': (p, s, t) => {
    const bridgeKey = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
    if (!bridgeKey || String(t || '').trim() !== String(bridgeKey).trim()) {
      Utils.log("SECURITY", "Unauthorized whatsappWebhook access attempt", { hasAuthToken: !!t });
      return Utils.error('Unauthorized', 401);
    }
    if (p.payload?.lat && p.payload?.lng) {
      return BotService.handleWhatsAppLocation(p.payload, s);
    }
    if (p.payload?.message) {
      return BotService.handleWhatsAppMessage(p.payload, s);
    }
    return Utils.json({ ok: true, message: 'Empty payload ignored' });
  },
  
  /**
   * [PERFORMANCE] Batch API - Returns all dashboard data in one request
   * Reduces 4 separate requests to 1, improving load time by ~75%
   */
  'getDashboardBundle': (p, s) => {
    try {
      const limit = p?.limit || 30;
      
      // Helper to parse TextOutput if needed
      const parse = (res) => {
          if (res && typeof res.getContent === 'function') {
              try { return JSON.parse(res.getContent()); } catch(e) { return { ok: false }; }
          }
          return res;
      };
      
      const ordersRes = parse(OrderService.getAll({ page: 1, pageSize: limit, status: p?.status }));
      const statsRes = parse(DashboardService.getStats());
      const driversRes = parse(DriverService.getAll({ limit: 100 }));
      const settingsRes = parse(SettingsService.getAll());
      
      return Utils.json({
        ok: true,
        data: {
          orders: (ordersRes && ordersRes.data) ? (ordersRes.data.items || ordersRes.data) : [],
          stats: (statsRes && statsRes.data) ? statsRes.data : {},
          drivers: (driversRes && driversRes.data) ? (driversRes.data.items || driversRes.data) : [],
          settings: (settingsRes && settingsRes.data) ? settingsRes.data : {},
          fetchedAt: new Date().toISOString()
        }
      });
    } catch (e) {
      Utils.log('ERROR', 'getDashboardBundle failed', e.toString());
      return Utils.json({ ok: false, error: e.toString() });
    }
  },
  
  /**
   * [PERFORMANCE] Incremental Sync - Returns only orders modified since lastSync timestamp
   * Reduces data transfer by ~90% on repeat visits
   */
  'getOrdersDelta': (p, s) => {
    try {
      const lastSync = p?.lastSync ? new Date(p.lastSync).getTime() : 0;
      const limit = p?.limit || 50;
      
      // [QA FIX PERF-001] Use limitLast to avoid reading all rows
      const allOrders = Utils.getData('Orders', false, Math.max(limit * 2, 200));
      const now = Date.now();
      
      const deltaOrders = allOrders.filter(order => {
        // [FIX IMPROVEMENT-004] Include created_at in delta check so new orders
        // (with no updated_at) are always included in incremental sync
        const updatedAt = order.updated_at ? new Date(order.updated_at).getTime() : 0;
        const completedAt = order.completed_at ? new Date(order.completed_at).getTime() : 0;
        const createdAt = order.created_at ? new Date(order.created_at).getTime() : 0;
        const rowTime = Math.max(updatedAt, completedAt, createdAt);
        
        return rowTime > lastSync;
      }).slice(0, limit);
      
      return Utils.json({
        ok: true,
        data: {
          orders: deltaOrders.map(Utils.toSnakeCase),
          syncedAt: new Date().toISOString(),
          totalDelta: deltaOrders.length
        }
      });
    } catch (e) {
      Utils.log('ERROR', 'getOrdersDelta failed', e.toString());
      return Utils.json({ ok: false, error: e.toString() });
    }
  },
  
  // [FIX D4] Missing GAS actions from audit
  
  'refreshAdminToken': (p, s, t) => {
    // Validate existing token, issue a fresh one
    const isAdmin = Utils.checkAuth(t, 'admin', s);
    if (!isAdmin) return Utils.error('Unauthorized', 401);
    
    const newToken = Utils.generateSalt(32);
    const payload = {
      token: newToken,
      refreshed_at: new Date().toISOString()
    };
    
    // Store in Script Properties for persistence
    PropertiesService.getScriptProperties().setProperty('ADMIN_TOKEN', newToken);
    return Utils.json({ ok: true, data: payload });
  },
  
  'updateStatus': (p, s, t) => {
    const isAdmin = Utils.checkAuth(t, 'admin', s);
    const isDriver = Utils.checkAuth(t, 'driver', s);
    if (!isAdmin && !isDriver) return Utils.error('Unauthorized', 401);

    const driverId = isDriver && !isAdmin ? String(t).split('_')[1] : (p.driverId || p.driver_id);
    const status = String(p.status || '').toLowerCase().trim();
    if (!driverId || !status) return Utils.error('Missing driverId or status');

    const allowedStatuses = isAdmin
      ? ['active', 'pending_approval', 'blocked', 'deleted', 'online', 'offline', 'busy']
      : ['online', 'offline', 'busy'];
    if (!allowedStatuses.includes(status)) return Utils.error('Invalid status value');
    const location = p.location || (p.lat !== undefined && p.lng !== undefined
      ? { lat: p.lat, lng: p.lng }
      : null);
    return DriverService.updateStatus(driverId, status, location);
  },
  
  'publishPost': (p, s, t) => {
    const isAdmin = Utils.checkAuth(t, 'admin', s);
    if (!isAdmin) return Utils.error('Unauthorized', 401);
    
    // Publish to connected channels (Telegram channel, Facebook page, Blogger)
    const { title, content, imageUrl } = p;
    if (!title || !content) return Utils.error('Missing title or content');
    
    const results = {};
    
    // 1. Telegram channel
    if (s['PUBLISH_TELEGRAM_BOT_TOKEN'] && s['PUBLISH_TELEGRAM_CHANNEL_ID']) {
      try {
        const tgPayload = { chat_id: s['PUBLISH_TELEGRAM_CHANNEL_ID'], text: `*${title}*\n\n${content}`, parse_mode: 'Markdown' };
        const resp = UrlFetchApp.fetch(`https://api.telegram.org/bot${s['PUBLISH_TELEGRAM_BOT_TOKEN']}/sendMessage`, {
          method: 'post', contentType: 'application/json', payload: JSON.stringify(tgPayload), muteHttpExceptions: true
        });
        results.telegram = resp.getResponseCode() === 200;
      } catch (e) { results.telegram = false; }
    }
    
    // 2. Log the post in a Posts sheet for record
    const sheet = Utils.getSS().getSheetByName('PublishedPosts');
    if (!sheet) {
      const newSheet = Utils.getSS().insertSheet('PublishedPosts');
      newSheet.appendRow(['title', 'content', 'image_url', 'published_at', 'results']);
    }
    Utils.getSS().getSheetByName('PublishedPosts').appendRow([title, content, imageUrl || '', new Date().toISOString(), JSON.stringify(results)]);
    
    return Utils.json({ ok: true, data: results });
  },
  

  
  'clearDriverDebt': (p, s, t) => {
    const isAdmin = Utils.checkAuth(t, 'admin', s);
    if (!isAdmin) return Utils.error('Unauthorized', 401);
    
    const { driverId } = p;
    if (!driverId) return Utils.error('Missing driverId');
    
    // Clear driver debt by setting total_revenue/commission_owed to 0
    const sheet = Utils.getSS().getSheetByName('Drivers');
    if (!sheet) return Utils.error('Drivers sheet not found');
    
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map(h => Utils.normalizeHeader(h));
    const idIdx = headers.indexOf('driver_id');
    const debtIdx = headers.indexOf('total_revenue');
    
    if (idIdx === -1) return Utils.error('Driver ID column not found');
    
    for (let i = 1; i < data.length; i++) {
      if (Utils.compareIds(data[i][idIdx], driverId)) {
        Utils.queueFirebaseRowSync(sheet, i + 1);
        if (debtIdx !== -1) sheet.getRange(i + 1, debtIdx + 1).setValue(0);
        Utils.clearCache('Drivers');
        Utils.syncFirebaseRow(sheet, i + 1);
        Utils.log('AUDIT', 'clearDriverDebt', { driverId });
        return Utils.json({ ok: true, message: 'Driver debt cleared successfully' });
      }
    }
    
    return Utils.error('Driver not found');
  },
  
  'getCustomerOrders': (p, s, t) => CustomerService.getHistory(p, s, t),
  
  'testWhatsApp': (p, s) => {
    const testMessage = p.message || '🧪 הודעת בדיקה מהמערכת';
    const target = p.target || s['TARGET_GROUP_JID'];
    
    if (!target) return Utils.error('No WhatsApp target configured');
    
    const result = WhatsAppService.sendMessage(target, testMessage, s, {
      context: { action: 'test', role: 'system' }
    });
    
    return Utils.json({ ok: result.ok, messageId: result.messageId, error: result.error });
  },
  
  // [FIX AI1] Gemini API Proxy - route AI calls through backend to protect API key
  'proxyGeminiAI': (p, s, t) => {
    try {
      const isAdmin = Utils.checkAuth(t, 'admin', s);
      if (!isAdmin) return Utils.error('Unauthorized: Admin access required', 401);
      
      const geminiKey = Utils.getSecret('GEMINI_API_KEY') || s['GEMINI_API_KEY'];
      if (!geminiKey) return Utils.error('GEMINI_API_KEY not configured in backend settings');
      
      const endpoint = p.endpoint || 'generateContent';
      const model = p.model || 'gemini-1.5-flash';
      const contents = p.contents || [];
      
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:${endpoint}?key=${geminiKey}`;
      
      const resp = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ contents }),
        muteHttpExceptions: true
      });
      
      const responseCode = resp.getResponseCode();
      if (responseCode === 200) {
        const data = JSON.parse(resp.getContentText());
        return Utils.json({ ok: true, data });
      } else {
        return Utils.json({ ok: false, error: `Gemini API error: ${responseCode}`, details: resp.getContentText() });
      }
    } catch (e) {
      Utils.log('ERROR', 'proxyGeminiAI failed', e.toString());
      return Utils.error('Gemini proxy error: ' + e.toString());
    }
  }
};

function forceSync() {
    try {
        if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return '⏸️ System data reset in progress';
        if (!Firebase.isEnabled()) return "❌ Firebase Not Configured (Check URL/Secret)";
        
        // [FIX] Flush and clear cache to ensure we read LATEST data from Sheet
        SpreadsheetApp.flush();
        Utils.clearCache('Orders');
        Utils.clearCache('Drivers');

        // 1. Sync Active Orders
        const activeOrders = Utils.getLiteData('Orders', ['order_id', 'status', 'customer_phone', 'pickup_address', 'price', 'created_at', 'updated_at', 'timestamp']).filter(o => {
            const status = Utils.normalizeStatus(o.status);
            if (status === OrderStatus.CANCELLED) return false;
            if (status === OrderStatus.COMPLETED) {
                 // Keep COMPLETED orders for 5 minutes for the map "stay" logic
                 const updatedAt = o.updated_at ? new Date(o.updated_at).getTime() : 0;
                 const now = Date.now();
                 return (now - updatedAt) < (5 * 60 * 1000);
            }
            return true;
        });
        
        const ordersPayload = {};
        activeOrders.forEach(o => {
            if (o.order_id) {
                // [FIX] Use consistent numeric keys for Firebase
                const fbKey = Utils.getFirebaseOrderKey(o.order_id);
                ordersPayload[fbKey] = {
                    ...Utils.toSnakeCase(o),
                    timestamp: Date.now()
                };
            }
        });
        
        // Overwrite active_orders node with fresh state
        Firebase.set('active_orders', ordersPayload);

        // [FIX] Prevent unbounded growth: Clear old backup before writing new snapshot
        const ordersSheet = Utils.getSS().getSheetByName('Firebase_Orders_Backup');
        if (ordersSheet) {
            if (ordersSheet.getLastRow() > 1) {
                ordersSheet.getRange(2, 1, ordersSheet.getLastRow()-1, ordersSheet.getLastColumn()).clearContent();
            }
            
            const orderRows = [];
            Object.keys(ordersPayload || {}).forEach(k => {
              const o = ordersPayload[k];
              orderRows.push([k, JSON.stringify(o), new Date()]);
            });
            
            if (orderRows.length > 0) {
                ordersSheet.getRange(2, 1, orderRows.length, 3).setValues(orderRows);
            }
        }
        
        // 2. Sync Active Drivers
        const activeDrivers = Utils.getData('Drivers').filter(d => 
            String(d.status).toLowerCase() === 'active'
        );
        
        const driversPayload = {};
        activeDrivers.forEach(d => {
            if (d.driver_id) {
                driversPayload[d.driver_id] = {
                    ...Utils.toSnakeCase(d),
                    location: {
                        lat: d.lat,
                        lng: d.lng,
                        driver_name: d.driver_name,
                        updated_at: d.updated_at
                    }
                };
            }
        });
        
        Firebase.update('drivers', driversPayload);
        
        // 3. Sync Dashboard Stats (Fix stale data issues)
        DashboardService.syncStats();
        
        Utils.log("AUDIT", "ForceSync Executed", { orders: activeOrders.length, drivers: activeDrivers.length });
        return `✅ Synced ${activeOrders.length} orders, ${activeDrivers.length} drivers, and Dashboard Stats to Firebase.`;
        
    } catch (e) {
        return "❌ Sync Failed: " + e.toString();
    }
}

function resetFirebase() {
    return 'Deprecated partial reset blocked. Use the guarded Production Data Reset flow.';
}

function doPost(e) {
  try {
    if (!e || !e.postData) return Utils.error("No payload");

    if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) {
      return Utils.error('System data reset is in progress. Retry shortly.', 503);
    }
    
    const request = JSON.parse(e.postData.contents);
    const settings = SettingsService.getMap(); 

    // --- TELEGRAM WEBHOOK HANDLER ---
    if (request.message || request.callback_query) {
        // [QA FIX SEC-007] Require a real webhook token; no more 'default_secret' or 'valid_token' fallback
        const telegramToken = settings['TELEGRAM_WEBHOOK_TOKEN'];
        if (!telegramToken) {
            Utils.log('ERROR', 'TELEGRAM_WEBHOOK_TOKEN not configured in Settings');
            return Utils.error('WEBHOOK_NOT_CONFIGURED');
        }
        if (e.parameter.token !== telegramToken) {
             Utils.log('SECURITY', 'Telegram Webhook Token Mismatch', { params: e.parameter });
             return Utils.error('UNAUTHORIZED_WEBHOOK');
        }
        
        if (request.callback_query) {
            NotificationService.handleTelegramCallback(request.callback_query, settings);
            return Utils.json({ ok: true });
        }
        
        if (request.message) {
            NotificationService.handleTelegramMessage(request.message, settings);
            return Utils.json({ ok: true });
        }
    }

    const { action, authToken } = request; 
    const payload = Utils.toCamelCase(request.payload || {});

    // [FIX] Ignore empty heartbeats/pings without logging error
    if (!action && Object.keys(payload).length === 0) {
        return Utils.json({ ok: true, message: 'Pong' });
    }

    // --- BRIDGE ACK endpoint ---
    if (action === 'ackNotification') {
      try {
        const bridgeKey = Utils.getSecret('BRIDGE_API_KEY');
        if (request.authToken !== bridgeKey) return Utils.error('UNAUTHORIZED');
        const ack = payload || {};
        if (!ack.requestId) return Utils.error('MISSING_REQUEST_ID');
        Utils.updateNotificationStatus(ack.requestId, ack.status || 'delivered', ack.bridgeMessageId || null, ack.rawResponse || null);
        return Utils.json({ ok: true });
      } catch (e) {
        return Utils.error('ACK_PROCESSING_FAILED: ' + e.toString());
      }
    }
    
    // --- AUTH CHECK (Moved BEFORE handler execution - FIX A2) ---
    const isAdmin = Utils.checkAuth(authToken, 'admin', settings);
    
    // Public actions that don't require admin auth
    const publicActions = [
        'driverLogin', 'registerDriver', 'registerDriverSelf', 'registerDriverAndAssignOrder',
        'createOrder', 'searchAddress', 'calculatePrice', 'getSystemSettings',
        'adminLogin', 'ackNotification', 'checkAuth', 'refreshAdminToken',
        'requestOTP', 'verifyOTP', 'loginWithGoogle',
        'updateLocation', 'acceptOrder', 'acceptRideByPhone', 'acceptByTelegramWebApp',
        'completeOrder', 'submitRating', 'updateOrder',
        'getPaymentInfo', 'getOrderDetails', 'getOfferDetails', 'markPayment', 'markPaymentCompleted', 
        'getDriverPortalData', 'getAvailableRides', 'getDriverDailyReport', 'generateMonthlyReport', 'updateDriverStatus', 'updateStatus', 'updateDriverProfile',
        'linkTelegram', 'getNews', 'whatsappWebhook',
        'testConnection', 'loginAdmin', 'loginDriver', 'getOrderStatus',
        'loginWithToken', 'driverLoginWithToken', 'verifyPassengerToken',
        'getPassengerHistory', 'getCustomerOrders', 'getPassengerProfile',
        'updatePassengerProfile', 'cancelOrder'
    ];

    // [FIX A2] Auth check BEFORE handler execution - no dead code after return
    if (!publicActions.includes(action) && !isAdmin) {
        // Utils.log currently persists only its documented levels; use WARN so
        // rejected requests retain the requested action in diagnostic logs.
        Utils.log("WARN", "Unauthorized access attempt", { action, hasAuthToken: !!authToken });
        return Utils.error("Unauthorized", 401, null);
    }

    // Public transport endpoints still require the correct signed account session.
    // Admin sessions may access every action; driver and passenger sessions are scoped here.
    const isDriver = Utils.checkAuth(authToken, 'driver', settings);
    const isPassenger = Utils.checkAuth(authToken, 'passenger', settings);
    const passengerActions = [
      'verifyPassengerToken', 'createOrder', 'getPassengerHistory', 'getCustomerOrders',
      'getPassengerProfile', 'updatePassengerProfile',
      'getOrder', 'getOrderStatus', 'cancelOrder'
    ];
    const driverActions = [
      'getDriverPortalData', 'getAvailableRides', 'getDriverDailyReport', 'generateMonthlyReport', 'updateLocation', 'updateDriverLocation', 'updateDriverStatus', 'updateStatus',
      'updateDriverProfile', 'linkTelegram', 'getOrderDetails', 'completeOrder',
      'markPayment', 'markPaymentCompleted', 'acceptOrder', 'acceptRideByPhone',
      'acceptByTelegramWebApp'
    ];
    const sharedPartyActions = ['getPaymentInfo', 'updateOrder'];

    if (!isAdmin && passengerActions.includes(action) && !isPassenger) return Utils.error('Passenger session required', 401);
    if (!isAdmin && driverActions.includes(action) && !isDriver) return Utils.error('Driver session required', 401);
    if (!isAdmin && sharedPartyActions.includes(action) && !isDriver && !isPassenger) return Utils.error('Account session required', 401);
    
    // Handle Invalid Action
    if (!ActionHandlers[action]) {
        const payloadStr = JSON.stringify(payload).substring(0, 500);
        Utils.log("ERROR", "Invalid Action Received", {
            action: action || 'MISSING',
            payloadKeys: Object.keys(payload),
            hasAuthToken: !!authToken,
            payloadSnippet: payloadStr,
            fullUrl: e.queryString ? `?${e.queryString}` : 'none'
        });
        return Utils.error(`Invalid Action: ${action || 'undefined'}. Keys: ${Object.keys(payload).join(',')}`, 400);
    }

    // --- Rate Limiting (non-admin only) ---
    if (!isAdmin) {
        if (action === Actions.CREATE_ORDER) {
            const identifier = payload.customer_phone || payload.customerPhone || 'unknown_order';
            if (!RateLimiter.check(`order_${identifier}`, 1, CONSTANTS.ORDER_RATE_LIMIT_SEC)) {
                return Utils.error("Rate limit exceeded. Please wait 5 minutes between orders.", 429);
            }
        }
        if (action === Actions.REGISTER_DRIVER_SELF) {
            const identifier = payload.phone || 'unknown_reg';
            if (!RateLimiter.check(`reg_${identifier}`, 1, 900)) {
                return Utils.error("Registration rate limit exceeded. Please wait 15 minutes.", 429);
            }
        }
        if (action === Actions.UPDATE_ORDER) {
            const identifier = authToken || 'anonymous';
            if (!RateLimiter.check(`update_${identifier}`, 60, 60)) {
                return Utils.error("API rate limit exceeded.", 429);
            }
        }
    }

    // Login rate limiting (admin login)
    if (action === Actions.LOGIN_ADMIN || action === 'adminLogin') {
        const configuredMaxAttempts = Number.parseInt(settings['LOGIN_MAX_ATTEMPTS'], 10);
        const maxAttempts = Number.isFinite(configuredMaxAttempts) && configuredMaxAttempts > 0
          ? configuredMaxAttempts
          : (CONSTANTS.MAX_LOGIN_ATTEMPTS || 5);
        const configuredLockoutMinutes = Number.parseInt(settings['LOGIN_LOCKOUT_MINUTES'], 10);
        const lockoutMinutes = Number.isFinite(configuredLockoutMinutes) && configuredLockoutMinutes >= 0
          ? configuredLockoutMinutes
          : 15;
        if (lockoutMinutes > 0 && !RateLimiter.check('login_admin_attempts_global', maxAttempts, lockoutMinutes * 60)) {
            return Utils.error(`Too many login attempts. Please wait ${lockoutMinutes} minutes.`, 429);
        }
    }

    // --- Execution ---
    // Mutating clients send an idempotency key. A repeated mobile/browser
    // request receives the original response and cannot repeat the business
    // operation (assign, payment, completion, cancellation, etc.).
    const requestId = payload.idempotencyKey || payload.requestId || '';
    return IdempotencyService.execute(action, requestId, () =>
      ActionHandlers[action](payload, settings, authToken)
    );

  } catch (e) {
    if (Utils && Utils.log) Utils.log("FATAL", "doPost Error", { error: e.toString(), stack: e.stack });
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: e.toString() })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    if (Utils) {
        if (Utils.flushLogs) Utils.flushLogs();
        if (Utils.flushNotificationLogs) Utils.flushNotificationLogs();
    }
  }
}

/**
 * --- MIGRATION UTILITIES ---
 * Run these functions once to update the system schema.
 */

function runMigration_AddBroadcastColumn() {
  const result = Utils.ensureBroadcastColumn();
  Logger.log(result);
  return result;
}

/**
 * Emergency Password Reset
 * Run this function from the Apps Script Editor to reset the admin password.
 */
/**
 * Emergency Password Reset
 * Run this function from the Apps Script Editor to reset the admin password.
 * [QA FIX SEC-001] No longer returns password in output. Removed fixLogin() entirely.
 */
function resetAdminPassword(newPassword) {
    if (!newPassword) {
        return "❌ Error: Please provide a password. Usage: resetAdminPassword('myNewPassword')";
    }
    
    try {
        const salt = Utils.generateSalt(16);
        const hash = Utils.hashPassword(newPassword, salt);
        
        // Update Script Properties (Secure Storage)
        const props = PropertiesService.getScriptProperties();
        props.setProperty('ADMIN_SALT', salt);
        props.setProperty('ADMIN_PASSWORD', hash);
        
        // Also update Settings sheet if keys exist there (to avoid confusion)
        const sheet = Utils.getSS().getSheetByName('Settings');
        if (sheet) {
            const data = sheet.getDataRange().getValues();
            for (let i = 1; i < data.length; i++) {
                if (data[i][0] === 'ADMIN_SALT') sheet.getRange(i + 1, 2).setValue(salt);
                if (data[i][0] === 'ADMIN_PASSWORD') sheet.getRange(i + 1, 2).setValue(hash);
            }
        }
        
        Utils.log("AUDIT", "Manual Password Reset Performed", { success: true });
        return '✅ Password successfully reset. Please test login now.';
    } catch (e) {
        return "❌ Reset Failed: " + e.toString();
    }
}

// [QA FIX SEC-001] fixLogin() removed — contained hardcoded password

/**
 * DEBUG FUNCTION
 * Run this to verify what the system sees as the password and clear any stale cache.
 * [QA FIX SEC-001] Removed hardcoded password comparison from debug output.
 */
function debugAuthSettings() {
  // 1. Clear Cache
  const cache = CacheService.getScriptCache();
  cache.remove('tx_v4_app_settings_v4');
  SettingsService._cache = null;

  // 2. Read Fresh
  const settings = SettingsService.getMap(true);
  const storedPass = settings['ADMIN_PASSWORD'];
  const salt = Utils.getSecret('ADMIN_SALT');
  
  // 3. Log results (no password values exposed)
  Logger.log('--- DEBUG AUTH ---');
  Logger.log('1. Cache Cleared');
  Logger.log('2. Password hash present: ' + (storedPass ? 'YES (length=' + storedPass.length + ')' : 'MISSING ❌'));
  Logger.log('3. Salt present: ' + (salt ? 'YES' : 'MISSING ❌'));
  Logger.log('4. Password looks hashed: ' + (storedPass && storedPass.length > 30 ? 'YES ✅' : 'NO — may be plaintext ⚠️'));
  
  return 'Done. Check Logs (View > Execution Transcript)';
}

/**
 * DEBUG FUNCTION
 * Run this to verify Firebase Connectivity
 */
function testFirebaseConnection() {
    Utils.log("AUDIT", "TESTING FIREBASE CONNECTION...");
    
    // 1. Check Configuration
    const settings = SettingsService.getMap(true); // Force refresh
    const dbUrl = settings['FIREBASE_DB_URL'];
    const secret = settings['FIREBASE_AUTH_SECRET'];
    
    Logger.log("1. Config Check:");
    Logger.log("   URL: " + (dbUrl ? dbUrl : "MISSING ❌"));
    Logger.log("   SECRET: " + (secret ? "FOUND (Length: " + secret.length + ")" : "MISSING ❌"));
    
    if (!dbUrl || !secret) {
        return "❌ Missing Configuration. Please check Settings sheet.";
    }
    
    // 2. Test Write
    const testPath = 'system_test/connection_check';
    const testData = { timestamp: Date.now(), status: 'TEST_OK' };
    
    Logger.log("2. Attempting WRITE to: " + testPath);
    const writeRes = Firebase.set(testPath, testData);
    
    if (!writeRes.ok) {
        Logger.log("❌ WRITE FAILED: " + writeRes.error);
        return "❌ Write Failed. Check logs.";
    }
    Logger.log("✅ WRITE SUCCESS");
    
    // 3. Test Read
    Logger.log("3. Attempting READ from: " + testPath);
    const readRes = Firebase.get(testPath);
    
    if (!readRes.ok) {
        Logger.log("❌ READ FAILED: " + readRes.error);
        return "❌ Read Failed. Check logs.";
    }
    
    Logger.log("✅ READ SUCCESS: " + JSON.stringify(readRes.data));
    
    // 4. Force Sync Check
    Logger.log("4. Running Force Sync...");
    const syncRes = forceSync();
    Logger.log("   Sync Result: " + syncRes);
    
    return "✅ Firebase Connection Verified!";
}

// [QA FIX CODE-002] fixAuthProperty() removed — dangerous debug function that deletes password properties

/**
 * Migration: Ensure API Keys are in ScriptProperties
 * Run this once after deployment.
 */
function runKeyMigration() {
    const keys = ['GOOGLE_MAPS_API_KEY', 'GH_API_KEY', 'BRIDGE_API_KEY', 'TELEGRAM_BOT_TOKEN', 'FIREBASE_AUTH_SECRET'];
    
    const sheet = Utils.getSS().getSheetByName('Settings');
    const props = PropertiesService.getScriptProperties();
    const data = sheet.getDataRange().getValues();
    
    let migrated = 0;
    
    // Skip header row
    for (let i = 1; i < data.length; i++) {
        const row = data[i];
        const key = row[0];
        const val = row[1];
        
        if (keys.includes(key)) {
             // Only migrate if value exists and is NOT already masked
             if (val && val !== '[SECURELY_STORED_IN_PROPS]') {
                 props.setProperty(key, val);
                 Logger.log(`Migrated: ${key}`);
                 migrated++;
             }
        }
    }
    
    return `Migrated ${migrated} keys to ScriptProperties.`;
}

/**
 * DEBUG: Check Google Maps API Key Status
 * Run this to see where the key is and why it's not working
 */
function debugGoogleMapsKey() {
    const sheet = Utils.getSS().getSheetByName('Settings');
    const props = PropertiesService.getScriptProperties();
    
    // 1. Check Sheet
    const data = sheet.getDataRange().getValues();
    let sheetValue = null;
    for (let i = 1; i < data.length; i++) {
        if (data[i][0] === 'GOOGLE_MAPS_API_KEY') {
            sheetValue = data[i][1];
            break;
        }
    }
    
    // 2. Check ScriptProperties
    const propsValue = props.getProperty('GOOGLE_MAPS_API_KEY');
    
    // 3. Check what SettingsService returns
    const settings = SettingsService.getMap();
    const settingsValue = settings['GOOGLE_MAPS_API_KEY'];
    
    Logger.log('=== GOOGLE MAPS API KEY DEBUG ===');
    Logger.log('1. Settings Sheet: ' + (sheetValue || 'NOT FOUND'));
    Logger.log('2. ScriptProperties: ' + (propsValue || 'NOT FOUND'));
    Logger.log('3. SettingsService.getMap(): ' + (settingsValue || 'NOT FOUND'));
    Logger.log('================================');
    
    return {
        sheet: sheetValue || 'NOT FOUND',
        props: propsValue || 'NOT FOUND',
        service: settingsValue || 'NOT FOUND'
    };
}
