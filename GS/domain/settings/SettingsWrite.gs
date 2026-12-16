function _getSettingsWriteMembers() {
  return {
  save: (newSettings, options) => {
    options = options || {};
    const saveMode = options.mode === 'full' ? 'full' : 'patch';
    // [HARDENING] Lock to prevent race conditions on Settings Save
    const lock = LockService.getScriptLock();
    try {
        if (!lock.tryLock(5000)) return Utils.error('System busy, try again.');

        let sheet = Utils.getSS().getSheetByName(Schema.Sheets.SETTINGS);
        if (!sheet) {
            sheet = Utils.getSS().insertSheet(Schema.Sheets.SETTINGS);
            // Add headers if new
            sheet.appendRow(['key', 'value']);
        }

        // Keep Settings limited to canonical configuration keys. Remove legacy
        // aliases and runtime counters written by older clients.
        let removedInternalRows = 0;
        for (let row = sheet.getLastRow(); row >= 2; row--) {
          const existingKey = String(sheet.getRange(row, 1).getValue() || '').trim();
          const canonicalKey = SettingsService._canonicalizeSettingKey(existingKey);
          if (
            SettingsService._isInternalKey(existingKey) ||
            !SettingsService._isConfigKey(canonicalKey) ||
            existingKey !== canonicalKey
          ) {
            sheet.deleteRow(row);
            removedInternalRows++;
          }
        }
        if (removedInternalRows) {
          Utils.log('AUDIT', 'Settings: Removed internal runtime rows', { count: removedInternalRows });
        }

        // Refresh data inside lock
        const currentData = sheet.getDataRange().getValues();
        const keys = currentData.map(r => r[0]);

        const props = PropertiesService.getScriptProperties();
        const changes = [];
        const submittedCanonicalKeys = new Set();

        Object.keys(newSettings).forEach(k => {
          const rawKey = String(k || '').trim();
          const canonicalKey = SettingsService._canonicalizeSettingKey(rawKey);
          if (SettingsService._isInternalKey(rawKey) || canonicalKey === 'LAST_ORDER_ID' || canonicalKey === 'LAST_DRIVER_ID') {
            if (canonicalKey === 'LAST_ORDER_ID' || canonicalKey === 'LAST_DRIVER_ID') {
              const runtimeValue = newSettings[k];
              if (runtimeValue !== undefined && runtimeValue !== null) {
                props.setProperty(canonicalKey, String(runtimeValue));
              }
            } else {
              Utils.log('WARN', 'Settings: Ignored internal runtime key submitted by client', { key: rawKey });
            }
            return;
          }
          if (!SettingsService._isConfigKey(canonicalKey)) {
            Utils.log('WARN', 'Settings: Ignored internal runtime key submitted by client', { key: k });
            return;
          }
          k = canonicalKey;
          submittedCanonicalKeys.add(k);
          let val = newSettings[k] !== undefined ? newSettings[k] : newSettings[rawKey];

          if (typeof val === 'object' && val !== null) {
              if (k === 'settings' || k === 'payload') return;
              val = JSON.stringify(val);
          }

          val = String(val);
          const idx = keys.indexOf(k);
          const oldVal = idx > -1 ? String(currentData[idx][1]) : null;

          if (val === oldVal) return; // No change

          if (idx > -1) {
            Utils.log("DEBUG", "Settings: Updating existing key", { key: k, row: idx + 1 });
            sheet.getRange(idx + 1, 2).setValue(val);
          } else {
            Utils.log("DEBUG", "Settings: Appending new key", { key: k });
            sheet.appendRow([k, val]);
            keys.push(k);
          }

          changes.push({ key: k, from: (k.includes('PASS') || k.includes('TOKEN') || k.includes('SECRET')) ? '***' : oldVal, to: (k.includes('PASS') || k.includes('TOKEN') || k.includes('SECRET')) ? '***' : val });

          if (['WHATSAPP_BRIDGE_URL', 'BRIDGE_API_KEY', 'TELEGRAM_BOT_TOKEN',
               'LAST_ORDER_ID', 'FIREBASE_AUTH_SECRET', 'TARGET_GROUP_JID', 'FIREBASE_PROJECT_ID',
               'FIREBASE_DB_URL', 'TELEGRAM_CHAT_ID', 'GOOGLE_MAPS_API_KEY', 'GH_API_KEY'].includes(k) || props.getProperty(k)) {

              // [FIX] Prevent overwriting real secrets with masking placeholders
              if (val !== '[SECURELY_STORED_IN_PROPS]' && val !== '[HIDDEN]' && val !== '***') {
                  props.setProperty(k, val);
              }
          }
        });

        const requestedDeletes = Array.isArray(options.deleteKeys) ? options.deleteKeys : [];
        requestedDeletes.forEach(rawKey => {
          const canonicalKey = SettingsService._canonicalizeSettingKey(String(rawKey || '').trim());
          if (!SettingsService._isConfigKey(canonicalKey) || submittedCanonicalKeys.has(canonicalKey)) return;
          const rows = sheet.getDataRange().getValues();
          for (let i = rows.length - 1; i >= 1; i--) {
            const existingRaw = String(rows[i][0] || '').trim();
            if (SettingsService._canonicalizeSettingKey(existingRaw) !== canonicalKey) continue;
            sheet.deleteRow(i + 1);
            changes.push({ key: canonicalKey, deleted: true });
          }
        });

        // Reconciliation is opt-in. Patch saves must never remove settings
        // omitted from the submitted section, regardless of patch size.
        if (saveMode === 'full') {
          const reconciledData = sheet.getDataRange().getValues();
          let removedObsoleteRows = 0;
          for (let i = reconciledData.length - 1; i >= 1; i--) {
            const existingRaw = String(reconciledData[i][0] || '').trim();
            if (!existingRaw) continue;
            const existingCanonical = SettingsService._canonicalizeSettingKey(existingRaw);
            if (
              SettingsService._isConfigKey(existingCanonical) &&
              existingRaw === existingCanonical &&
              !submittedCanonicalKeys.has(existingCanonical)
            ) {
              sheet.deleteRow(i + 1);
              removedObsoleteRows++;
            }
          }
          if (removedObsoleteRows) {
            changes.push({ key: '__REMOVED_OBSOLETE_SETTINGS__', count: removedObsoleteRows });
            Utils.log('AUDIT', 'Settings: Removed keys absent from full admin settings save', {
              count: removedObsoleteRows
            });
          }
        }

        SpreadsheetApp.flush(); // Ensure updates are committed

        if (changes.length > 0) {
            Utils.log("AUDIT", "Settings Updated", { count: changes.length, changes });
        }

        // INTEGRATION AUDIT FIX: Ensure essential headers exist
        try {
            Utils.ensureHeaders('Orders', [
                'Order ID', 'Customer Name', 'Customer Phone', 'Pickup Address', 'Destination Address',
                'Pickup DateTime', 'Price', 'Status', 'Driver Name', 'Driver ID',
                'Created At', 'Updated At', 'Pickup Notes', 'Destination Notes',
                'Pickup Exact Address', 'Destination Exact Address', 'Commission', 'Profit',
                'Idempotency Key', 'Pickup Lat', 'Pickup Lng', 'Destination Lat', 'Destination Lng'
            ]);
            // ... (Other EnsureHeaders calls if needed)
        } catch (e) {
            Utils.log("ERROR", "Failed to ensure headers during settings save", e.toString());
        }

        // Invalidate caches after save
        SettingsService._cache = null;
        SettingsService._cacheTime = 0;
        CacheService.getScriptCache().remove(SettingsService.SCRIPT_CACHE_KEY);

        let syncMessage = changes.length
          ? 'ההגדרות נשמרו; עדכון Firebase נכנס לתור לסנכרון ברקע.'
          : 'ההגדרות נשמרו ללא שינויים.';
        if (changes.length && typeof Firebase === 'undefined') {
          syncMessage = 'ההגדרות נשמרו, אך שירות Firebase אינו זמין ולכן עדכונו לא נכנס לתור.';
          Utils.log('ERROR', 'SettingsFirebaseSyncQueueFailed', { error: 'Firebase service unavailable' });
        } else if (changes.length) {
          try {
            const queueResult = Firebase.enqueueEntitySync('Settings', 'settings', 'upsert');
            if (!queueResult || !queueResult.ok) {
              syncMessage = 'ההגדרות נשמרו, אך עדכון Firebase לא נכנס לתור. יש לבדוק את תור הסנכרון.';
              Utils.log('ERROR', 'SettingsFirebaseSyncQueueFailed', {
                error: queueResult && queueResult.error || 'Unknown queue error'
              });
            } else if (queueResult.ignored) {
              syncMessage = 'ההגדרות נשמרו; Firebase אינו פעיל ולכן לא נדרש סנכרון.';
            } else {
              Utils.log('INFO', 'SettingsFirebaseSyncQueued', { row: queueResult.row });
            }
          } catch (queueError) {
            syncMessage = 'ההגדרות נשמרו, אך עדכון Firebase לא נכנס לתור. יש לבדוק את תור הסנכרון.';
            Utils.log('ERROR', 'SettingsFirebaseSyncQueueFailed', { error: queueError.toString() });
          }
        }

        return Utils.json({ ok: true, message: syncMessage });
    } catch (e) {
        Utils.log("ERROR", "Settings Save Failed", e.toString());
        return Utils.error("Settings save failed");
    } finally {
        lock.releaseLock();
    }
  },

  /**
   * Migrate sensitive keys from Settings sheet to Script Properties.
   * This copies keys but does not delete them from the sheet.
   */
  migrateSettingsToProperties: (keys) => {
    try {
      const defaults = ['GH_API_KEY','BRIDGE_API_KEY','TELEGRAM_BOT_TOKEN','JWT_SECRET','ADMIN_SALT','ADMIN_EMAIL', 'GOOGLE_MAPS_API_KEY'];
      keys = Array.isArray(keys) && keys.length ? keys : defaults;
      const map = SettingsService.getMap();
      const migrated = [];
      const failed = [];
      const props = PropertiesService.getScriptProperties();
      keys.forEach(k => {
        try {
          const val = map[k];
          const existing = props.getProperty(k);
          if (existing && String(existing).trim() !== '') {
            // already present in properties - skip
            return;
          }
          if (val && String(val).trim() !== '') {
            props.setProperty(k, String(val));
            migrated.push(k);
          }
        } catch (e) {
          failed.push({ key: k, err: e.toString() });
        }
      });
      Utils.log('AUDIT', 'Settings migrated to Properties', { migrated, failed });
      return Utils.json({ ok: true, migrated, failed });
    } catch (e) {
      Utils.log('ERROR', 'Migration to Properties failed', e.toString());
      return Utils.error('Migration failed: ' + e.toString());
    }
  },
  };
}
