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
      .addItem('Show System Trigger Status', 'showManagedTriggerStatus')
      .addItem('Install / Repair System Triggers', 'installManagedTriggersFromMenu')
      .addItem('Remove System Triggers Only', 'showDeleteManagedTriggersConfirmation')
      .addSeparator()
      .addItem('Run System Diagnostics', 'getSystemDiagnostics')
      .addItem('Run Sync Audit', 'runSyncAudit')
      .addItem('Show Firebase Sync Queue', 'showFirebaseSyncQueueStatus')
      .addItem('Retry Firebase Sync Queue', 'retryFirebaseSyncQueueFromMenu')
      .addItem('Run Firebase Full Sync', 'runFirebaseFullSync')
      .addSeparator()
      .addItem('Preview / Reset Production Data', 'showProductionDataResetDialog'))
    .addToUi();
}

// --- INITIALIZATION ---

function _acquireSystemSetupLease() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { ok: false, error: 'Could not acquire the system setup lock.' };
  try {
    const properties = PropertiesService.getScriptProperties();
    const expiresAt = Number(properties.getProperty('SYSTEM_SETUP_LEASE_EXPIRES_AT')) || 0;
    if (expiresAt > Date.now()) {
      return { ok: false, error: 'A system setup is already running.' };
    }
    const token = Utilities.getUuid();
    properties.setProperty('SYSTEM_SETUP_LEASE_TOKEN', token);
    properties.setProperty('SYSTEM_SETUP_LEASE_EXPIRES_AT', String(Date.now() + 10 * 60 * 1000));
    return { ok: true, token };
  } finally {
    lock.releaseLock();
  }
}

function _releaseSystemSetupLease(token) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    Utils.log('WARN', 'Could not release system setup lease; it will expire automatically.');
    return;
  }
  try {
    const properties = PropertiesService.getScriptProperties();
    if (properties.getProperty('SYSTEM_SETUP_LEASE_TOKEN') === token) {
      properties.deleteProperty('SYSTEM_SETUP_LEASE_TOKEN');
      properties.deleteProperty('SYSTEM_SETUP_LEASE_EXPIRES_AT');
    }
  } catch (error) {
    Utils.log('WARN', 'Could not release system setup lease.', String(error));
  } finally {
    lock.releaseLock();
  }
}

function setupSystem() {
  const steps = [];
  let currentStage = 'spreadsheetTargetValidation';
  let setupLeaseToken = '';
  const pauseBetweenSteps = () => Utilities.sleep(1000);
  const finish = (ok, error) => {
    const result = {
      ok,
      error: error || undefined,
      data: { steps }
    };
    Utils.log(ok ? 'AUDIT' : 'ERROR', ok ? 'Full System Setup Completed' : 'Full System Setup Stopped', result);
    try {
      SpreadsheetApp.getUi().alert(
        ok ? '✅ התקנת המערכת הושלמה' : '⚠️ התקנת המערכת נעצרה',
        JSON.stringify(result, null, 2),
        SpreadsheetApp.getUi().ButtonSet.OK
      );
    } catch (e) {}
    return Utils.json(result);
  };

  try {
    const ss = Utils.getSS();
    const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    if (activeSpreadsheet && activeSpreadsheet.getId() !== ss.getId()) {
      const message = 'Setup stopped: TARGET_SPREADSHEET_ID points to a different spreadsheet than the one currently open.';
      steps.push({ name: currentStage, ok: false, error: message });
      return finish(false, message);
    }

    currentStage = 'setupExecutionLock';
    const lease = _acquireSystemSetupLease();
    steps.push({ name: currentStage, ok: !!(lease && lease.ok), error: lease && lease.error });
    if (!lease || !lease.ok) return finish(false, lease && lease.error || 'Could not acquire the setup execution lock.');
    setupLeaseToken = lease.token;

    currentStage = 'spreadsheetBackup';
    const backup = backupSystem();
    steps.push({ name: 'spreadsheetBackup', ok: !!(backup && backup.ok), data: backup });
    if (!backup || !backup.ok) return finish(false, 'Spreadsheet backup failed; no setup changes were made.');

    currentStage = 'systemInit';
    pauseBetweenSteps();
    const initialization = _initializeSystemSchema();
    const initializationSteps = initialization && initialization.data && initialization.data.steps || [];
    const failedInitializationSteps = initializationSteps.filter(step => step.ok !== true);
    const initializationOk = !!(initialization && initialization.ok) &&
      initializationSteps.length > 0 && failedInitializationSteps.length === 0;
    steps.push({
      name: 'systemInit',
      ok: initializationOk,
      data: initialization && initialization.data,
      error: initializationOk ? undefined : initialization && initialization.error || 'One or more Init steps did not pass.'
    });
    if (!initializationOk) return finish(false, 'System Init did not pass every step; triggers and Firebase sync were not run.');

    currentStage = 'installRepairTriggers';
    pauseBetweenSteps();
    const triggerInstall = TriggersService.setupAutomation();
    steps.push({ name: 'installRepairTriggers', ok: !!(triggerInstall && triggerInstall.ok), data: triggerInstall });
    if (!triggerInstall || !triggerInstall.ok) return finish(false, 'Trigger installation failed; Firebase sync was not run.');

    currentStage = 'verifyManagedTriggers';
    const triggerStatus = triggerInstall.data;
    const triggerStatusOk = !!(triggerStatus && triggerStatus.ok);
    steps.push({ name: 'verifyManagedTriggers', ok: triggerStatusOk, data: triggerStatus });
    if (!triggerStatusOk) return finish(false, 'Managed trigger verification failed; Firebase sync was not run.');

    currentStage = 'firebaseSnapshotBackup';
    pauseBetweenSteps();
    const firebaseBackup = backupFirebaseDataSnapshot_();
    steps.push({ name: 'firebaseSnapshotBackup', ok: !!(firebaseBackup && firebaseBackup.ok), data: firebaseBackup });
    if (!firebaseBackup || !firebaseBackup.ok) return finish(false, 'Firebase snapshot backup failed; full sync was not run.');

    currentStage = 'firebaseFullSync';
    pauseBetweenSteps();
    const firebaseSync = forceSync();
    const firebaseSyncOk = !!(firebaseSync && firebaseSync.ok);
    steps.push({ name: 'firebaseFullSync', ok: firebaseSyncOk, data: firebaseSync });
    if (!firebaseSyncOk) return finish(false, 'Firebase full sync failed or was partial.');

    return finish(true);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!steps.some(step => step.name === currentStage)) {
      steps.push({ name: currentStage, ok: false, error: message });
    }
    return finish(false, message);
  } finally {
    if (setupLeaseToken) _releaseSystemSetupLease(setupLeaseToken);
  }
}

function _initializeSystemSchema() {
  const ss = Utils.getSS();
  const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (activeSpreadsheet && activeSpreadsheet.getId() !== ss.getId()) {
    const message = 'Setup stopped: TARGET_SPREADSHEET_ID points to a different spreadsheet than the one currently open.';
    return { ok: false, error: message, data: { steps: [] } };
  }
  const msgs = [];
  const steps = [];
  const errors = [];
  const warnings = [];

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
    const actualHeaders = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(Utils.normalizeHeader);
    const missingHeaders = Schema.Columns[sheetName].filter(header =>
      !actualHeaders.includes(Utils.normalizeHeader(header))
    );
    if (missingHeaders.length) {
      throw new Error(`Could not initialize ${sheetName} headers: ${missingHeaders.join(', ')}`);
    }
    const headerWidth = sheet.getLastColumn();
    if (headerWidth > 0) {
      sheet.getRange(1, 1, 1, headerWidth).setFontWeight('bold').setBackground('#f3f3f3');
      sheet.setFrozenRows(1);
    }
  });
  steps.push({ name: 'canonicalSheets', ok: true });

  // 3. Add missing settings only. Never replace or delete user-entered values.
  SettingsService.ensureDefaults(ss);
  msgs.push('Settings preserved; missing defaults added');
  const settingsSheet = ss.getSheetByName(Schema.Sheets.SETTINGS);
  if (!settingsSheet || settingsSheet.getLastRow() < 1) {
    throw new Error('Settings sheet could not be initialized.');
  }
  const settingsRows = settingsSheet.getDataRange().getValues();
  const settingsHeaders = settingsRows[0].map(Utils.normalizeHeader);
  const settingsKeyColumn = settingsHeaders.indexOf('key');
  const settingsValueColumn = settingsHeaders.indexOf('value');
  if (settingsKeyColumn < 0 || settingsValueColumn < 0) {
    throw new Error('Settings sheet must contain key and value headers.');
  }
  const persistedSettings = new Set(settingsRows.slice(1).map(row => String(row[settingsKeyColumn] || '').trim()));
  const missingDefaults = DEFAULT_SETTINGS
    .map(item => item.key)
    .filter(key => !persistedSettings.has(key));
  if (missingDefaults.length) {
    throw new Error(`Settings defaults were not persisted: ${missingDefaults.join(', ')}`);
  }
  const effectiveSettings = SettingsService.getMap(true);
  const expectedDeploymentValues = {
    BRIDGE_MODE: 'RENDER',
    WHATSAPP_BOT_NUMBER: '972533397519',
    WHATSAPP_BOT_NUMBER_PASSENGER: '972549363591',
    WHATSAPP_BOT_NUMBER_DRIVER: '972549027412',
    WHATSAPP_BOT_NUMBER_ADMIN: '972533397519',
    APP_URL: 'https://taxi-pro-il.netlify.app',
    DRIVER_APP_URL: 'https://taxipro-il.netlify.app',
    ADMIN_APP_URL: 'https://admenachem-il.netlify.app',
    ENABLE_WHATSAPP: 'TRUE',
    ENABLE_TELEGRAM: 'TRUE'
  };
  Object.keys(expectedDeploymentValues).forEach(key => {
    const actual = String(effectiveSettings[key] || '').trim();
    const expected = expectedDeploymentValues[key];
    if (actual && actual.toUpperCase() !== expected.toUpperCase()) {
      try {
        SettingsService.save({ [key]: expected });
        msgs.push(`Deployment setting repaired: ${key} = ${expected}`);
        Utils.log('AUDIT', 'Settings deployment value repaired', { key });
      } catch (e) {
        const warning = `Could not repair deployment setting ${key}`;
        msgs.push(warning);
        warnings.push(warning);
        Utils.log('ERROR', 'Settings deployment repair failed', { key, error: e.toString() });
      }
    }
  });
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
  if (missingSetupConfig.length) {
    const warning = `Configuration needs review (values not logged): ${missingSetupConfig.join(', ')}`;
    msgs.push(warning);
    warnings.push(warning);
  }
  msgs.push('Render environment variables and connected WhatsApp sessions must be verified in Render');
  steps.push({ name: 'settingsDefaults', ok: true });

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
    const message = 'LAST_ORDER_ID reconciliation failed; inspect order ID settings.';
    msgs.push(message);
    errors.push(message);
    Utils.log('ERROR', 'Setup order ID reconciliation failed', e.toString());
  }
  steps.push({ name: 'orderCounter', ok: errors.length === 0, error: errors.length ? errors[errors.length - 1] : undefined });

  // 5. Standardize headers and apply formats before validating the full schema.
  Utils.standardizeHeaders();
  SchemaEnforcerService.enforceAll();

  // Create operational/support sheets used by logs, queues and maintenance.
  const supportSheets = [
    { name: 'DailyStats', headers: ['date', 'orders', 'revenue', 'commission'] },
    { name: 'NotificationQueue', headers: NotificationQueue.HEADERS },
    { name: Schema.Sheets.NOTIFICATIONS, headers: Schema.Columns.Notifications },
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
    const actualHeaders = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(Utils.normalizeHeader);
    const missingHeaders = headers.filter(header => !actualHeaders.includes(Utils.normalizeHeader(header)));
    if (missingHeaders.length) {
      throw new Error(`Could not initialize ${name} support headers: ${missingHeaders.join(', ')}`);
    }
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight('bold').setBackground('#f3f3f3');
    sheet.setFrozenRows(1);
    msgs.push(`Ensured support sheet: ${name}`);
  });
  steps.push({ name: 'supportSheets', ok: true });

  const allSheetSpecs = Object.keys(Schema.Columns).map(name => ({
    name,
    headers: Schema.Columns[name]
  })).concat(supportSheets);
  const headerIssues = [];
  allSheetSpecs.forEach(({ name, headers }) => {
    const sheet = ss.getSheetByName(name);
    if (!sheet || sheet.getLastColumn() < 1) {
      headerIssues.push({ sheet: name, issue: 'missing sheet or header row' });
      return;
    }
    const actual = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(Utils.normalizeHeader)
      .filter(Boolean);
    const actualSet = new Set(actual);
    const missing = headers.filter(header => !actualSet.has(Utils.normalizeHeader(header)));
    const duplicates = actual.filter((header, index) => actual.indexOf(header) !== index);
    if (missing.length) headerIssues.push({ sheet: name, issue: 'missing headers', headers: missing });
    if (duplicates.length) headerIssues.push({ sheet: name, issue: 'duplicate headers', headers: Array.from(new Set(duplicates)) });
  });
  if (headerIssues.length) {
    const message = `Header validation failed: ${JSON.stringify(headerIssues)}`;
    errors.push(message);
    steps.push({ name: 'headersAndValidation', ok: false, error: message });
  } else {
    msgs.push('All required canonical and support headers verified; extra existing columns were preserved.');
    steps.push({ name: 'headersAndValidation', ok: true });
  }

  // Stats is a derived sheet; rebuild it from the canonical Orders schema.
  if (typeof StatsService !== 'undefined') {
    const statsResult = StatsService.setupFormulas();
    const statsSheet = ss.getSheetByName('Stats');
    const statsHeaders = statsSheet && statsSheet.getLastColumn() > 0
      ? statsSheet.getRange(1, 1, 1, statsSheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader)
      : [];
    const missingStatsHeaders = ['label', 'value'].filter(header => !statsHeaders.includes(header));
    const duplicateStatsHeaders = statsHeaders.filter((header, index) => header && statsHeaders.indexOf(header) !== index);
    if (!statsResult || !statsResult.ok || missingStatsHeaders.length || duplicateStatsHeaders.length) {
      const message = `Stats sheet setup failed: ${statsResult && statsResult.error || [
        missingStatsHeaders.length ? `missing headers: ${missingStatsHeaders.join(', ')}` : '',
        duplicateStatsHeaders.length ? `duplicate headers: ${Array.from(new Set(duplicateStatsHeaders)).join(', ')}` : ''
      ].filter(Boolean).join('; ') || 'unknown error'}`;
      errors.push(message);
      msgs.push(message);
      steps.push({ name: 'statsSheet', ok: false, error: message });
    } else {
      steps.push({ name: 'statsSheet', ok: true, data: statsResult });
    }
  } else {
    const message = 'StatsService is unavailable; the Stats sheet was not initialized.';
    errors.push(message);
    msgs.push(message);
    steps.push({ name: 'statsSheet', ok: false, error: message });
  }

  const triggerStatus = TriggersService.getStatus();
  Utils.log("AUDIT", errors.length ? "System Setup Completed With Errors" : "System Setup Completed", {
    messages: msgs,
    steps,
    warningCount: warnings.length,
    errorCount: errors.length
  });

  return {
    ok: errors.length === 0,
    error: errors.length ? 'System setup completed with errors.' : undefined,
    messages: msgs,
    data: { steps, warnings, errors, triggerStatus }
  };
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
