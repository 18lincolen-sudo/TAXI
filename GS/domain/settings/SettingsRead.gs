function _getSettingsReadMembers() {
  const paymentRequestsMigrationMarker = 'PAYMENT_REQUESTS_ENABLED_DEFAULT_OFF_V1';
  const migratePaymentRequestsDefaultOffOnce = () => {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(paymentRequestsMigrationMarker)) return;

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return;
    try {
      if (props.getProperty(paymentRequestsMigrationMarker)) return;
      const sheet = Utils.getSS().getSheetByName(Schema.Sheets.SETTINGS);
      if (!sheet) return;

      const rows = sheet.getDataRange().getValues();
      let updatedRows = 0;
      for (let i = rows.length - 1; i >= 1; i--) {
        const rawKey = String(rows[i][0] || '').trim();
        if (SettingsService._canonicalizeSettingKey(rawKey) !== 'PAYMENT_REQUESTS_ENABLED') continue;
        if (String(rows[i][1] || '').trim().toUpperCase() !== 'FALSE') {
          sheet.getRange(i + 1, 2).setValue('FALSE');
          updatedRows++;
        }
      }

      SpreadsheetApp.flush();
      props.setProperty(paymentRequestsMigrationMarker, new Date().toISOString());
      SettingsService._cache = null;
      SettingsService._cacheTime = 0;
      CacheService.getScriptCache().remove(SettingsService.SCRIPT_CACHE_KEY);
      Utils.log('AUDIT', 'Settings: Disabled payment requests once for rollout', { updatedRows });
    } catch (error) {
      Utils.log('ERROR', 'Settings: Payment request rollout migration failed', String(error));
    } finally {
      lock.releaseLock();
    }
  };

  return {
  getMap: (force = false) => {
    migratePaymentRequestsDefaultOffOnce();
    const now = Date.now();
    // 1. In-memory check (Skip if forced)
    if (!force && SettingsService._cache && (now - SettingsService._cacheTime) < SettingsService.CACHE_TTL) {
      SettingsService._stripInternalKeys(SettingsService._cache);
      return SettingsService._cache;
    }

    // 2. ScriptCache check (Skip if forced)
    const scriptCache = CacheService.getScriptCache();
    if (!force) {
        const cached = scriptCache.get(SettingsService.SCRIPT_CACHE_KEY);
        if (cached) {
            try {
                const parsed = JSON.parse(cached);
                // Integrity check: ADMIN_PASSWORD must be present and not a masked placeholder
                const pw = parsed['ADMIN_PASSWORD'];
                const isCorrupt = !pw || pw === '[HIDDEN]' || pw === '[SECURELY_STORED_IN_PROPS]' || String(pw).trim().length < 3;
                if (isCorrupt) {
                    Utils.log("WARN", "SettingsService: Cached settings corrupt or masked - invalidating");
                    scriptCache.remove(SettingsService.SCRIPT_CACHE_KEY);
                } else {
                    SettingsService._stripInternalKeys(parsed);
                    SettingsService._cache = parsed;
                    SettingsService._cacheTime = now;
                    return parsed;
                }
            } catch (e) { /* fallback */ }
        }
    }

    // 3. Sheet fallback
    let sheet = Utils.getSS().getSheetByName(Schema.Sheets.SETTINGS);
    if (!sheet) {
        sheet = Utils.getSS().insertSheet(Schema.Sheets.SETTINGS);
    }

    const data = sheet.getDataRange().getValues();
    const map = {};
    for (let i = 1; i < data.length; i++) {
        const rawKey = data[i][0];
        if (rawKey) {
            const key = String(rawKey).trim();
            // FILTER: Skip internal JSON dumps or temp keys
            if (SettingsService._isInternalKey(key)) continue;

            const rawVal = data[i][1];
            if (rawVal instanceof Date) {
                // Heuristic: If year is 1899, it's a Time value in Google Sheets
                if (rawVal.getFullYear() < 1910) {
                    map[key] = Utilities.formatDate(rawVal, "Asia/Jerusalem", "HH:mm");
                } else {
                    // It's a real date
                    map[key] = Utilities.formatDate(rawVal, "Asia/Jerusalem", "yyyy-MM-dd");
                }
            } else {
                map[key] = String(rawVal);
            }
        }
    }

    // OVERLAY: Prioritize ScriptProperties for secrets and dynamic URLs
    try {
        const scriptProps = PropertiesService.getScriptProperties();
        const props = scriptProps.getProperties();

        Object.keys(props).forEach(k => {
            if (SettingsService._isInternalKey(k)) return;
            const propVal = props[k];
            if (propVal && String(propVal).trim() !== '' && !String(propVal).includes('[HIDDEN]')) {
                // Script Properties are authoritative for secrets, even when a
                // stale or legacy sheet value remains in the Settings tab.
                if (
                  ['ADMIN_PASSWORD','ADMIN_SALT','JWT_SECRET','BRIDGE_API_KEY',
                   'FIREBASE_AUTH_SECRET','TELEGRAM_BOT_TOKEN','GOOGLE_MAPS_API_KEY',
                   'GH_API_KEY'].includes(k) ||
                  map[k] === '[SECURELY_STORED_IN_PROPS]' ||
                  map[k] === '[HIDDEN]' ||
                  !map[k] ||
                  map[k] === 'AIzaSy...'
                ) {
                    map[k] = propVal;
                }
            }
        });

        // [FIX] Explicit Sync: If key is in map (Sheet) but NOT in Props, sync it to Props for security and persistence
        const criticalKeys = ['GOOGLE_MAPS_API_KEY', 'GH_API_KEY', 'TELEGRAM_BOT_TOKEN', 'BRIDGE_API_KEY', 'FIREBASE_AUTH_SECRET', 'JWT_SECRET', 'ADMIN_PASSWORD'];
        criticalKeys.forEach(k => {
            const val = map[k];
            const inProps = props[k];
            const isPropsReal = inProps && inProps !== '[HIDDEN]' && inProps !== '[SECURELY_STORED_IN_PROPS]' && String(inProps).trim().length > 3;

            // Safety check: If value is a placeholder but Props has no REAL value → Deadlock
            if ((val === '[SECURELY_STORED_IN_PROPS]' || val === '[HIDDEN]') && !isPropsReal) {
                Utils.log("ERROR", `Settings Deadlock: ${k} is masked in Sheet and Props has no real value (Props="${inProps || 'EMPTY'}"). System will fail for this service.`);
                map[k] = ""; // Clear the placeholder so we don't send literal "[HIDDEN]" to APIs
                // Also purge the bad value from Props if it's [HIDDEN]
                if (inProps === '[HIDDEN]' || inProps === '[SECURELY_STORED_IN_PROPS]') {
                    try { scriptProps.deleteProperty(k); } catch(de) {}
                }
            }

            // Auto-sync real values to props
            if (val && val.length > 5 && val !== '[SECURELY_STORED_IN_PROPS]' && val !== '[HIDDEN]' && !isPropsReal) {
                scriptProps.setProperty(k, val);
                Utils.log("AUDIT", `Settings: Auto-synced ${k} to ScriptProperties`);
            }
        });

    } catch (e) { Utils.log("ERROR", "Settings: Props retrieval failed", e.toString()); }

    // MERGE: Ensure all DEFAULT_SETTINGS exist in the map
    let dirty = false;
    DEFAULT_SETTINGS.forEach(item => {
         const key = item.key;
         const val = item.value;
         if (!map.hasOwnProperty(key)) {
             map[key] = val;
             dirty = true;
         }
    });

    SettingsService.applyLegacyAliases(map);

    SettingsService._stripInternalKeys(map);
    SettingsService._cache = map;
    SettingsService._cacheTime = now;
    scriptCache.put(SettingsService.SCRIPT_CACHE_KEY, JSON.stringify(map), 1800); // 30 mins
    return map;
  },
  applyLegacyAliases: (map) => {
       const aliases = {
         WHATSAPP_RENDER_URL: ['WHATSAPPRENDERURL'],
         WHATSAPP_BRIDGE_URL: ['WHATSAPPBRIDGEURL'],
         WHATSAPP_FALLBACK_URL: ['WHATSAPPFALLBACKURL'],
         BRIDGE_MODE: ['BRIDGEMODE'],
         BRIDGE_API_KEY: ['BRIDGEAPIKEY'],
         FIREBASE_DB_URL: ['FIREBASEDBURL'],
         FIREBASE_PROJECT_ID: ['FIREBASEPROJECTID'],
         FIREBASE_AUTH_SECRET: ['FIREBASEAUTHSECRET'],
         GOOGLE_MAPS_API_KEY: ['GOOGLEMAPSAPIKEY', 'googleMapsApiKey'],
         SCRIPTS_URL: ['SCRIPTSURL'],
         TELEGRAM_BOT_TOKEN: ['TELEGRAMBOTTOKEN'],
         TELEGRAM_CHAT_ID: ['TELEGRAMCHATID'],
         ENABLE_WHATSAPP: ['ENABLEWHATSAPP'],
         ENABLE_TELEGRAM: ['ENABLETELEGRAM'],
         ENABLE_AUTO_BOT: ['ENABLEAUTOBOT'],
         MAINTENANCE_MODE: ['MAINTENANCEMODE'],
         DEFAULT_RADIUS_KM: ['DEFAULTRADIUSKM'],
         BASE_PRICE: ['BASEPRICE'],
         PRICE_PER_KM: ['PRICEPERKM'],
         STATION_COMMISSION_PCT: ['STATIONCOMMISSIONPCT'],
         STATION_PAYMENT_PHONE: ['STATIONPAYMENTPHONE'],
         STATION_PAYPAL_EMAIL: ['STATIONPAYPALEMAIL'],
         COMPANY_NAME: ['COMPANYNAME'],
         ADMIN_EMAIL: ['ADMINEMAIL'],
         ADMIN_PASSWORD: ['ADMINPASSWORD'],
         SERVER_SPOT: ['SERVERSPOT'],
         TARGET_GROUP_JID: ['TARGETGROUPJID'],
         TELEGRAM_WEBHOOK_SECRET: ['TELEGRAMWEBHOOKSECRET'],
         TELEGRAM_WEBHOOK_TOKEN: ['TELEGRAMWEBHOOKTOKEN'],
         GH_API_KEY: ['GHAPIKEY'],
         BRIDGE_HEARTBEAT_INTERVAL_MINUTES: ['BRIDGEHEARTBEATINTERVALMINUTES'],
         WHATSAPP_BOT_NUMBER: ['WHATSAPPBOTNUMBER'],
         WHATSAPP_BOT_NUMBER_PASSENGER: ['WHATSAPPBOTNUMBERPASSENGER'],
         WHATSAPP_BOT_NUMBER_DRIVER: ['WHATSAPPBOTNUMBERDRIVER'],
         WHATSAPP_BOT_NUMBER_ADMIN: ['WHATSAPPBOTNUMBERADMIN'],
         APP_URL: ['APPURL'],
         DRIVER_APP_URL: ['DRIVERAPPURL'],
         ADMIN_APP_URL: ['ADMINAPPURL'],
         JWT_SECRET: ['JWTSECRET'],
         PEAK_MORNING_START: ['PEAKMORNINGSTART'],
         PEAK_MORNING_END: ['PEAKMORNINGEND'],
         PEAK_MORNING_MULTIPLIER: ['PEAKMORNINGMULTIPLIER'],
         PEAK_EVENING_START: ['PEAKEVENINGSTART'],
         PEAK_EVENING_END: ['PEAKEVENINGEND'],
         PEAK_EVENING_MULTIPLIER: ['PEAKEVENINGMULTIPLIER'],
         PEAK_NIGHT_START: ['PEAKNIGHTSTART'],
         PEAK_NIGHT_END: ['PEAKNIGHTEND'],
         PEAK_NIGHT_MULTIPLIER: ['PEAKNIGHTMULTIPLIER'],
         LOGIN_MAX_ATTEMPTS: ['LOGINMAXATTEMPTS'],
         LOGIN_LOCKOUT_MINUTES: ['LOGINLOCKOUTMINUTES'],
         MARKETING_BUDGET_GOOGLE: ['MARKETINGBUDGETGOOGLE'],
         MARKETING_BUDGET_FACEBOOK: ['MARKETINGBUDGETFACEBOOK'],
         MARKETING_BUDGET_INSTAGRAM: ['MARKETINGBUDGETINSTAGRAM'],
         FACEBOOK_ADS_ACCOUNT_ID: ['FACEBOOKADSACCOUNTID'],
         FACEBOOK_ADS_ACCESS_TOKEN: ['FACEBOOKADSACCESSTOKEN'],
         GOOGLE_ADS_EXTERNAL_SHEET_URL: ['GOOGLEADSEXTERNALSHEETURL'],
         PUBLISH_TELEGRAM_BOT_TOKEN: ['PUBLISHTELEGRAMBOTTOKEN'],
         PUBLISH_TELEGRAM_CHANNEL_ID: ['PUBLISHTELEGRAMCHANNELID'],
         PUBLISH_FACEBOOK_PAGE_ID: ['PUBLISHFACEBOOKPAGEID'],
         PUBLISH_FACEBOOK_PAGE_TOKEN: ['PUBLISHFACEBOOKPAGETOKEN'],
         PUBLISH_BLOGGER_BLOG_ID: ['PUBLISHBLOGGERBLOGID'],
         PUBLISH_GBUSINESS_LOCATION_NAME: ['PUBLISHGBUSINESSLOCATIONNAME'],
         FIREBASE_CLIENT_EMAIL: ['FIREBASECLIENTEMAIL'],
         FIREBASE_PRIVATE_KEY: ['FIREBASEPRIVATEKEY'],
         LAST_ORDER_ID: ['LASTORDERID'],
         LAST_DRIVER_ID: ['LASTDRIVERID'],
         ADMIN_SALT: ['ADMINSALT'],
         FIREBASE_API_KEY: ['FIREBASEAPIKEY'],
         WEBAPP_URL: ['WEBAPPURL', 'APPURL'],
         WHATSAPP_BRIDGE_URL_UPDATED_AT: ['WHATSAPPBRIDGEURLUPDATEDAT'],
         WHATSAPP_BRIDGE_URL_UPDATED_BY: ['WHATSAPPBRIDGEURLUPDATEDBY'],
         WHATSAPP_BRIDGE_TUNNEL_TYPE: ['WHATSAPPBRIDGETUNNELTYPE']
       };

      Object.keys(aliases).forEach(canonical => {
        const canonicalValue = map[canonical];
        const hasCanonical = canonicalValue && String(canonicalValue).trim() !== '';
        if (hasCanonical) return;

        const legacyKey = aliases[canonical].find(k => map[k] && String(map[k]).trim() !== '');
        if (legacyKey) map[canonical] = map[legacyKey];
      });
      Object.keys(aliases).forEach(canonical => {
        aliases[canonical].forEach(legacyKey => {
          if (legacyKey !== canonical) delete map[legacyKey];
        });
      });
      return map;
  },
  ensureDefaults: (context) => {
      let sheet = context;
      // Handle case where Spreadsheet is passed instead of specific Sheet
      if (context && context.getSheetByName) {
          sheet = context.getSheetByName(Schema.Sheets.SETTINGS);
          if (!sheet) sheet = context.insertSheet(Schema.Sheets.SETTINGS);
      }

      if (sheet.getLastRow() === 0 || Utils.normalizeHeader(sheet.getRange(1, 1).getValue()) !== 'key') {
          if (sheet.getLastRow() > 0) sheet.insertRowBefore(1);
          sheet.getRange(1, 1, 1, 2).setValues([['key', 'value']]).setFontWeight("bold").setBackground("#f3f3f3");
      }

      const data = sheet.getDataRange().getValues();
      const existingCanonicalKeys = new Set();
      const aliasRows = [];

      // First pass: preserve every existing canonical value and identify aliases/runtime rows.
      for (let i = 1; i < data.length; i++) {
          const rawKey = String(data[i][0] || '').trim();
          if (!rawKey) continue;
          if (SettingsService._isInternalKey(rawKey)) {
              aliasRows.push(i + 1);
              continue;
          }
          const canonical = SettingsService._canonicalizeSettingKey(rawKey);
          if (!SettingsService._isConfigKey(canonical)) {
              aliasRows.push(i + 1);
              continue;
          }
          if (rawKey === canonical) {
              existingCanonicalKeys.add(canonical);
          } else {
              aliasRows.push(i + 1);
          }
      }

      // Second pass: migrate an alias only if its canonical key is completely missing.
      for (let i = 1; i < data.length; i++) {
          const rawKey = String(data[i][0] || '').trim();
          if (!rawKey) continue;
          const canonical = SettingsService._canonicalizeSettingKey(rawKey);
          if (
              rawKey !== canonical &&
              SettingsService._isConfigKey(canonical) &&
              !existingCanonicalKeys.has(canonical)
          ) {
              sheet.appendRow([canonical, data[i][1]]);
              existingCanonicalKeys.add(canonical);
          }
      }

      // Third pass: append only defaults whose canonical key is absent.
      const newRows = [];
      DEFAULT_SETTINGS.forEach(item => {
          if (!existingCanonicalKeys.has(item.key)) {
              newRows.push([item.key, item.value]);
              existingCanonicalKeys.add(item.key);
          }
      });
      if (newRows.length) {
          sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, 2).setValues(newRows);
      }

      // Remove aliases/runtime rows after migration, never replacing canonical values.
      aliasRows.sort((a, b) => b - a).forEach(row => sheet.deleteRow(row));
      sheet.setFrozenRows(1);

      CacheService.getScriptCache().remove(SettingsService.SCRIPT_CACHE_KEY);
      SettingsService._cache = null;
      SettingsService._cacheTime = 0;
      Utils.log("AUDIT", "Settings: Added missing canonical defaults only", {
          added: newRows.length,
          aliasesOrRuntimeRowsRemoved: aliasRows.length
      });
      return newRows.length;
  },
  };
}
