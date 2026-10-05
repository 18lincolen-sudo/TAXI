/**
 * Guarded production data reset.
 * Keeps every sheet and its first row, and preserves the Settings sheet in full.
 * This module only runs after an explicit, target-bound confirmation.
 */
const SystemResetService = {
  CONFIRM_PREFIX: 'RESET TAXI DATA',
  RESET_FLAG: 'SYSTEM_DATA_RESET_IN_PROGRESS',
  RESET_STARTED_AT: 'SYSTEM_DATA_RESET_STARTED_AT',
  STALE_RESET_MS: 10 * 60 * 1000,
  _resetExecutionActive: false,
  FIREBASE_PATHS: [
    'active_orders',
    'orders',
    'drivers',
    'customers',
    'settings',
    'notifications',
    'order_messages',
    'passenger_locations',
    'dashboard_stats',
    'system/stats',
    'system/health',
    'admin_config',
    'driver_tokens',
    'system_test'
  ],

  preview: () => {
    const ss = Utils.getSS();
    const settingsSheet = ss.getSheetByName(Schema.Sheets.SETTINGS);
    if (!settingsSheet) throw new Error('Settings sheet is missing; reset refused.');
    if (!Firebase.isEnabled()) throw new Error('Firebase is not configured; reset refused.');

    const sheets = ss.getSheets().map(sheet => ({
      name: sheet.getName(),
      dataRowsToClear: sheet.getName() === Schema.Sheets.SETTINGS
        ? 0
        : Math.max(0, sheet.getLastRow() - 1),
      preserved: sheet.getName() === Schema.Sheets.SETTINGS ? 'all content and formatting' : 'sheet and first row'
    }));

    return {
      spreadsheetId: ss.getId(),
      firebaseDatabaseUrl: Firebase.getBaseUrl().replace(/\/$/, ''),
      settingsRowsPreserved: settingsSheet.getLastRow(),
      sheets,
      firebasePathsToClear: SystemResetService.FIREBASE_PATHS.slice()
    };
  },

  confirmationText: spreadsheetId => `${SystemResetService.CONFIRM_PREFIX} ${spreadsheetId}`,

  isRunning: () => {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(SystemResetService.RESET_FLAG) !== 'true') return false;
    const startedAt = Number(props.getProperty(SystemResetService.RESET_STARTED_AT) || 0);
    if (startedAt && Date.now() - startedAt > SystemResetService.STALE_RESET_MS) {
      props.deleteProperty(SystemResetService.RESET_FLAG);
      props.deleteProperty(SystemResetService.RESET_STARTED_AT);
      Logger.log('Expired data reset flag cleared; inspect execution history for a partial reset.');
      return false;
    }
    return true;
  },

  shouldBlockExternalWrites: () => SystemResetService.isRunning() && !SystemResetService._resetExecutionActive,

  execute: (request) => {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) throw new Error('Another system operation is in progress.');
    try {
      const plan = SystemResetService.preview();
      const input = request || {};
      if (String(input.confirmation || '') !== SystemResetService.confirmationText(plan.spreadsheetId)) {
        throw new Error('Confirmation phrase does not match this spreadsheet.');
      }
      if (String(input.spreadsheetId || '') !== plan.spreadsheetId) {
        throw new Error('Spreadsheet ID mismatch; reset refused.');
      }
      if (String(input.firebaseDatabaseUrl || '').replace(/\/$/, '') !== plan.firebaseDatabaseUrl) {
        throw new Error('Firebase database URL mismatch; reset refused.');
      }

      PropertiesService.getScriptProperties().setProperty(SystemResetService.RESET_FLAG, 'true');
      PropertiesService.getScriptProperties().setProperty(SystemResetService.RESET_STARTED_AT, String(Date.now()));
      SystemResetService._resetExecutionActive = true;

      // Clear Firebase first. A rejected path stops the operation before Sheets are changed.
      const clearedPaths = [];
      for (const path of SystemResetService.FIREBASE_PATHS) {
        const result = Firebase.remove(path);
        if (!result || !result.ok) {
          throw new Error(`Firebase rejected deletion at ${path}: ${result && result.error || 'unknown error'}`);
        }
        clearedPaths.push(path);
      }

      const ss = Utils.getSS();
      const clearedSheets = [];
      ss.getSheets().forEach(sheet => {
        const name = sheet.getName();
        if (name === Schema.Sheets.SETTINGS) return;
        const lastRow = sheet.getLastRow();
        const lastColumn = sheet.getLastColumn();
        if (lastRow > 1 && lastColumn > 0) {
          sheet.getRange(2, 1, lastRow - 1, lastColumn).clearContent();
        }
        clearedSheets.push(name);
        try { Utils.clearCache(name); } catch (e) {}
      });

      // Remove only transient counters associated with old orders. Keep settings,
      // credentials, spreadsheet targeting, and sequential ID counters intact.
      const props = PropertiesService.getScriptProperties();
      const allProperties = props.getProperties();
      Object.keys(allProperties).forEach(key => {
        if (key === Utils.STATS_KEY || key === 'escalation_cooldown' ||
            key.startsWith('NOTIFICATION_FAILED_') || key.startsWith('retry_')) {
          props.deleteProperty(key);
        }
      });

      const cache = CacheService.getScriptCache();
      cache.remove(SettingsService.SCRIPT_CACHE_KEY);
      try { SettingsService._cache = null; } catch (e) {}

      Logger.log('Production data reset completed: %s', JSON.stringify({
        spreadsheetId: ss.getId(),
        firebasePathsCleared: clearedPaths,
        sheetsCleared: clearedSheets,
        settingsPreserved: true
      }));
      return {
        ok: true,
        firebasePathsCleared: clearedPaths,
        sheetsCleared: clearedSheets,
        settingsPreserved: true,
        orderAndDriverCountersPreserved: true
      };
    } finally {
      SystemResetService._resetExecutionActive = false;
      try {
        PropertiesService.getScriptProperties().deleteProperty(SystemResetService.RESET_FLAG);
        PropertiesService.getScriptProperties().deleteProperty(SystemResetService.RESET_STARTED_AT);
      }
      finally { lock.releaseLock(); }
    }
  }
};

/** Admin-only API actions; the router rejects non-admin sessions before dispatch. */
function previewProductionDataReset() {
  return SystemResetService.preview();
}

function executeProductionDataReset(payload) {
  return SystemResetService.execute(payload);
}

/** Opens a guarded, two-confirmation flow from the spreadsheet menu. */
function showProductionDataResetDialog() {
  const ui = SpreadsheetApp.getUi();
  try {
    const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const targetSpreadsheet = Utils.getSS();
    if (activeSpreadsheet && activeSpreadsheet.getId() !== targetSpreadsheet.getId()) {
      throw new Error('Reset stopped: TARGET_SPREADSHEET_ID points to a different spreadsheet than the one currently open.');
    }
    const plan = SystemResetService.preview();
    const rowSummary = plan.sheets
      .filter(sheet => sheet.dataRowsToClear > 0)
      .map(sheet => `${sheet.name}: ${sheet.dataRowsToClear} data rows`)
      .join('\n') || 'No sheet data rows to clear';
    const previewText = [
      `Spreadsheet ID: ${plan.spreadsheetId}`,
      `Firebase database: ${plan.firebaseDatabaseUrl}`,
      `Settings rows preserved: ${plan.settingsRowsPreserved}`,
      '',
      'Sheets to clear (header rows remain):',
      rowSummary,
      '',
      `Firebase paths to clear: ${plan.firebasePathsToClear.join(', ')}`
    ].join('\n');
    ui.alert('Production data reset preview', previewText, ui.ButtonSet.OK);

    const confirmation = ui.prompt(
      'Confirm spreadsheet target',
      `To continue, type exactly:\n${SystemResetService.confirmationText(plan.spreadsheetId)}`,
      ui.ButtonSet.OK_CANCEL
    );
    if (confirmation.getSelectedButton() !== ui.Button.OK) return;

    const databaseConfirmation = ui.prompt(
      'Confirm Firebase target',
      `Type the exact Firebase database URL shown in the preview:\n${plan.firebaseDatabaseUrl}`,
      ui.ButtonSet.OK_CANCEL
    );
    if (databaseConfirmation.getSelectedButton() !== ui.Button.OK) return;

    const result = SystemResetService.execute({
      confirmation: confirmation.getResponseText().trim(),
      spreadsheetId: plan.spreadsheetId,
      firebaseDatabaseUrl: databaseConfirmation.getResponseText().trim()
    });
    ui.alert('Reset completed', JSON.stringify(result, null, 2), ui.ButtonSet.OK);
  } catch (error) {
    ui.alert('Reset stopped', String(error && error.message || error), ui.ButtonSet.OK);
  }
}
