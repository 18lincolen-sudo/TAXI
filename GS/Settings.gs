/**
 * Settings Service
 * Manages system configuration with multi-level caching
 * 
 * Dependencies: Utils.gs, Config.gs (Schema, DEFAULT_SETTINGS)
 */

const SettingsService = {
  _cache: null,
  _cacheTime: 0,
  CACHE_TTL: 10 * 60 * 1000, // 10 minutes in memory
  SCRIPT_CACHE_KEY: 'tx_v4_app_settings_v4',

  // ScriptProperties also stores queues, invite credentials and runtime state.
  // Those are implementation data and must never be merged into user settings.
  _isInternalKey: (key) => {
    const normalized = String(key || '').trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase();
    return normalized === 'dashboard_stats_counters_v1' ||
      normalized.startsWith('dashboard_') ||
      normalized.startsWith('active_') ||
      normalized.startsWith('driver_invite_') ||
      normalized.startsWith('post_create_queue_') ||
      normalized.startsWith('assignment_queue_') ||
      normalized.startsWith('payment_driver_queue_') ||
      normalized.startsWith('payment_customer_queue_') ||
      normalized.startsWith('completion_driver_queue_') ||
      normalized.startsWith('completion_customer_queue_') ||
      normalized.startsWith('channel_notification_queue_') ||
      normalized.startsWith('inflight_') ||
      normalized.startsWith('retry_');
  },

  _stripInternalKeys: (map) => {
    Object.keys(map || {}).forEach(key => {
      if (SettingsService._isInternalKey(key)) delete map[key];
    });
    return map || {};
  },
  
  getMap: (force = false) => {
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
                // Only overlay if the sheet has a placeholder or is missing/broken
                if (map[k] === '[SECURELY_STORED_IN_PROPS]' || map[k] === '[HIDDEN]' || !map[k] || map[k] === 'AIzaSy...') {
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

    // [DEBUG] Log API Key Presence (not the key itself)
    Utils.log("DEBUG", "Settings: API Keys connectivity", {
        hasGoogle: !!map['GOOGLE_MAPS_API_KEY'],
        googleLength: map['GOOGLE_MAPS_API_KEY'] ? map['GOOGLE_MAPS_API_KEY'].length : 0,
        hasGH: !!map['GH_API_KEY'],
        ghLength: map['GH_API_KEY'] ? map['GH_API_KEY'].length : 0
    });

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
      return map;
  },
  
  ensureDefaults: (context) => {
      let sheet = context;
      // Handle case where Spreadsheet is passed instead of specific Sheet
      if (context && context.getSheetByName) {
          sheet = context.getSheetByName(Schema.Sheets.SETTINGS);
          if (!sheet) sheet = context.insertSheet(Schema.Sheets.SETTINGS);
      }
      
      // Ensure Headers
      if (sheet.getLastRow() === 0 || Utils.normalizeHeader(sheet.getRange(1, 1).getValue()) !== 'key') {
          if (sheet.getLastRow() > 0) sheet.insertRowBefore(1);
          sheet.getRange(1, 1, 1, 2).setValues([['key', 'value']]).setFontWeight("bold").setBackground("#f3f3f3");
      }

      // 1. Load Existing Keys from Sheet (Critical Step!)
      const data = sheet.getDataRange().getValues();
      const existingKeys = new Set();
      // Start from row 1 (exclude header 0)
      for (let i = 1; i < data.length; i++) {
          if (data[i][0]) existingKeys.add(String(data[i][0]));
      }

      const newRows = [];
      let addedCount = 0;
      
      // 2. Check Defaults against Existing
      DEFAULT_SETTINGS.forEach(item => {
          const key = item.key;
          const val = item.value;
          
          if (!existingKeys.has(key)) {
              newRows.push([key, val]);
              existingKeys.add(key); // Mark as added to prevent internal dups
              addedCount++;
          }
      });

      // 3. Append Only Missing
      if (newRows.length > 0) {
          const startRow = sheet.getLastRow() + 1;
          const numRows = newRows.length;
          sheet.getRange(startRow, 1, numRows, 2).setValues(newRows);
          Utils.log("AUDIT", `Settings: Added ${numRows} missing keys`, { keys: newRows.map(r => r[0]) });
          
          // Invalidate cache force reload next time
          CacheService.getScriptCache().remove(SettingsService.SCRIPT_CACHE_KEY);
          SettingsService._cache = null;
      }
  },
  
  save: (newSettings) => {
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

        // Remove internal rows written by older clients that saved the entire
        // settings map, including invite tokens and runtime counters.
        let removedInternalRows = 0;
        for (let row = sheet.getLastRow(); row >= 2; row--) {
          const existingKey = sheet.getRange(row, 1).getValue();
          if (SettingsService._isInternalKey(existingKey)) {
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
        
        Object.keys(newSettings).forEach(k => {
          if (SettingsService._isInternalKey(k)) {
            Utils.log('WARN', 'Settings: Ignored internal runtime key submitted by client', { key: k });
            return;
          }
          let val = newSettings[k];
          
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

        // [FIREBASE SYNC] Sync updated settings to Firebase (sanitized)
        try {
          if (typeof FirebaseSync !== 'undefined') {
            FirebaseSync.syncSettings();
          }
        } catch(fe) {
          console.error('Settings Firebase sync failed:', fe);
        }
    
        return Utils.json({ ok: true });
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
  
  getAll: (params) => {
      // Wrapper for getMap but returns standard JSON structure
      const force = params && params.force === true;
      const map = SettingsService.getMap(force);
      return Utils.json({ ok: true, data: map });
  },

  getAdminClientSettings: (params) => {
      const force = params && params.force === true;
      const map = Object.assign({}, SettingsService.getMap(force));
      Object.keys(map).forEach(key => {
        if (SettingsService._isInternalKey(key)) delete map[key];
      });
      if (Utils.getSecret('BRIDGE_API_KEY') || map['BRIDGE_API_KEY']) {
          map['BRIDGE_API_KEY'] = '[SECURELY_STORED_IN_PROPS]';
      }
      return Utils.json({ ok: true, data: map });
  },

  getPublicSettings: (params) => {
      const force = params && params.force === true;
      const map = SettingsService.getMap(force);
      const publicKeys = [
        'COMPANY_NAME',
        'COMPANYNAME',
        'STATION_COMMISSION_PCT',
        'STATIONCOMMISSIONPCT',
        'BASE_PRICE',
        'BASEPRICE',
        'PRICE_PER_KM',
        'PRICEPERKM',
        'DEFAULT_RADIUS_KM',
        'DEFAULTRADIUSKM',
        'TIMEZONE',
        'ENABLE_WHATSAPP',
        'ENABLEWHATSAPP',
        'ENABLE_TELEGRAM',
        'ENABLETELEGRAM',
        'ENABLE_AUTOBOT',
        'ENABLEAUTOBOT',
        'MAINTENANCE_MODE',
        'MAINTENANCEMODE',
        'SCRIPTS_URL',
        'SCRIPTSURL',
        'WEBAPP_URL',
        'WHATSAPP_RENDER_URL',
        'WHATSAPPRENDERURL',
        'BRIDGE_MODE',
        'BRIDGEMODE',
        'STATION_PAYMENT_PHONE',
        'STATIONPAYMENTPHONE',
        'STATION_PAYPAL_EMAIL',
        'STATIONPAYPALEMAIL'
      ];
      const data = {};
      publicKeys.forEach(k => {
        if (Object.prototype.hasOwnProperty.call(map, k)) data[k] = map[k];
      });
      return Utils.json({ ok: true, data });
  },

  /**
   * Hardens security by masking values in the Sheet that are also in ScriptProperties
   */
  maskSecrets: () => {
    const sensitiveKeys = [
      // Core auth / crypto
      'ADMIN_SALT', 'FIREBASE_AUTH_SECRET', 'JWT_SECRET',
      // Messaging / bridges
      'TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET', 'TELEGRAM_WEBHOOK_TOKEN', 'PUBLISH_TELEGRAM_BOT_TOKEN',
      'BRIDGE_API_KEY',
      // External APIs
      'GOOGLE_MAPS_API_KEY', 'GH_API_KEY',
      'FACEBOOK_ADS_ACCESS_TOKEN', 'PUBLISH_FACEBOOK_PAGE_TOKEN'
    ];
    
    const props = PropertiesService.getScriptProperties();
    const sheet = Utils.getSS().getSheetByName(Schema.Sheets.SETTINGS);
    if (!sheet) return;

    const data = sheet.getDataRange().getValues();
    const updates = {};
    let maskedCount = 0;

    for (let i = 1; i < data.length; i++) {
        const key = String(data[i][0] || '').trim();
        const val = String(data[i][1] || '').trim();
        
        if (sensitiveKeys.includes(key)) {
            const inProps = props.getProperty(key);
            // If it's already in props and the sheet has a real value, mask it
            if (inProps && val !== '[SECURELY_STORED_IN_PROPS]' && val !== '') {
                updates[key] = '[SECURELY_STORED_IN_PROPS]';
                maskedCount++;
            }
        }
    }

    if (maskedCount > 0) {
        SettingsService.save(updates);
        Utils.log("AUDIT", `Masked ${maskedCount} secrets in Settings sheet`);
    }
  },

  /**
    * Legacy compatibility alias. Kept non-destructive so old setup callers
    * cannot erase user-entered settings or deployment-specific keys.
    */
   resetToDefaults: () => {
     const sheet = Utils.getSS().getSheetByName(Schema.Sheets.SETTINGS);
     if (!sheet) return 0;
     const before = sheet.getLastRow();
     SettingsService.ensureDefaults(sheet);
     const added = Math.max(0, sheet.getLastRow() - before);
     SettingsService._cache = null;
     CacheService.getScriptCache().remove(SettingsService.SCRIPT_CACHE_KEY);
     Utils.log('AUDIT', 'Settings: legacy resetToDefaults called as safe ensureDefaults', { added });
     return added;
   }
};
