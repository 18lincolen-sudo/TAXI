/**
 * SYSTEM SETUP & MAINTENANCE SERVICE
 * Consolidated core setup, security hardening, and schema enforcement.
 */

/**
 * 🔒 SECURITY HELPERS
 */
function saveGoogleMapsKey() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt('Save Google Maps Key', 'Paste your Google Maps API key:', ui.ButtonSet.OK_CANCEL);
  if (response.getSelectedButton() == ui.Button.OK) {
    const key = response.getResponseText().trim();
    if (!key || key.length < 10) return ui.alert('Error: Key too short or empty.');
    PropertiesService.getScriptProperties().setProperty('GOOGLE_MAPS_API_KEY', key);
    try { SettingsService.maskSecrets(); } catch (e) {}
    ui.alert('GOOGLE_MAPS_API_KEY saved successfully.');
  }
 }

function syncBridgeKey() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt('Sync Bridge Key', 'Please paste the BRIDGE_API_KEY from your bridge .env:', ui.ButtonSet.OK_CANCEL);
  if (response.getSelectedButton() == ui.Button.OK) {
    const key = response.getResponseText().trim();
    if (key.length < 10) return ui.alert('❌ Error: Key too short.');
    Utils.setSecret('BRIDGE_API_KEY', key);
    SettingsService.save({ 'BRIDGE_API_KEY': '[SECURELY_STORED_IN_PROPS]' });
    SettingsService.getMap(true);
    ui.alert('✅ Bridge API Key synchronized successfully!');
  }
}

function debugBridgeAuth() {
  const props = PropertiesService.getScriptProperties();
  const scriptKey = props.getProperty('BRIDGE_API_KEY');
  const map = SettingsService.getMap(true);
  const sheetKey = map['BRIDGE_API_KEY'];
  Logger.log('--- Bridge Auth Diagnostics ---');
  Logger.log('Key in ScriptProperties: ' + (scriptKey ? scriptKey.substring(0, 5) + '...' : 'MISSING'));
  Logger.log('Key in Settings Sheet:  ' + (sheetKey ? sheetKey.substring(0, 5) + '...' : 'MISSING'));
}

/**
 * 🔐 Firebase Credentials Setup & Diagnostic
 * Helps set and verify Firebase Service Account credentials for Custom Token generation
 */
function setupFirebaseCredentials() {
  const ui = SpreadsheetApp.getUi();
  
  // Prompt for client email
  const emailPrompt = ui.prompt(
    'Firebase Setup - Step 1',
    'Paste your Firebase Service Account EMAIL\n(example: firebase-adminsdk-xxx@project.iam.gserviceaccount.com)',
    ui.ButtonSet.OK_CANCEL
  );
  
  if (emailPrompt.getSelectedButton() !== ui.Button.OK) return;
  const clientEmail = emailPrompt.getResponseText().trim();
  
  if (!clientEmail || !clientEmail.includes('@') || !clientEmail.includes('gserviceaccount.com')) {
    return ui.alert('❌ Invalid email format. Must be a Firebase service account email.');
  }
  
  // Prompt for private key
  const keyPrompt = ui.prompt(
    'Firebase Setup - Step 2',
    'Paste your Firebase Service Account PRIVATE KEY\n(starts with -----BEGIN PRIVATE KEY-----)',
    ui.ButtonSet.OK_CANCEL
  );
  
  if (keyPrompt.getSelectedButton() !== ui.Button.OK) return;
  const privateKey = keyPrompt.getResponseText().trim();
  
  if (!privateKey.includes('-----BEGIN PRIVATE KEY-----') || !privateKey.includes('-----END PRIVATE KEY-----')) {
    return ui.alert('❌ Invalid private key format. Must contain BEGIN and END markers.');
  }
  
  try {
    // Save to Script Properties
    const props = PropertiesService.getScriptProperties();
    props.setProperty('FIREBASE_CLIENT_EMAIL', clientEmail);
    props.setProperty('FIREBASE_PRIVATE_KEY', privateKey);
    
    // Also save to Settings sheet for reference (masked)
    SettingsService.save({
      'FIREBASE_CLIENT_EMAIL': '[SECURELY_STORED_IN_PROPS]',
      'FIREBASE_PRIVATE_KEY': '[SECURELY_STORED_IN_PROPS]'
    });
    
    ui.alert('✅ Firebase credentials saved successfully!\n\nThe backend can now generate authentication tokens for drivers.');
  } catch (e) {
    ui.alert('❌ Error saving credentials: ' + e.toString());
  }
}

/**
 * Diagnose Firebase Token Generation
 */
function diagnoseFirebaseTokenGeneration() {
  const props = PropertiesService.getScriptProperties();
  const email = props.getProperty('FIREBASE_CLIENT_EMAIL');
  const key = props.getProperty('FIREBASE_PRIVATE_KEY');
  
  const results = [];
  results.push('=== Firebase Token Generation Diagnostics ===\n');
  
  results.push('✓ Client Email: ' + (email ? '✅ SET' : '❌ MISSING'));
  results.push('✓ Private Key: ' + (key ? '✅ SET (' + key.length + ' chars)' : '❌ MISSING'));
  
  if (email && key) {
    // Try generating a test token
    try {
      const testToken = Utils.createFirebaseCustomToken('test_uid', { admin: true });
      results.push('\n✅ Test Token Generation: SUCCESS');
      results.push('Token preview: ' + testToken.substring(0, 50) + '...');
    } catch (e) {
      results.push('\n❌ Test Token Generation: FAILED');
      results.push('Error: ' + e.toString());
    }
  }
  
  const msg = results.join('\n');
  Logger.log(msg);
  
  // Show in UI
  const sheet = Utils.getSS().getSheetByName('Settings') || Utils.getSS().getActiveSheet();
  const ui = SpreadsheetApp.getUi();
  ui.alert(msg);
}

/**
 * 📊 AUDIT & DIAGNOSTICS
 */
function runSyncAudit() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const settings = SettingsService.getMap();
  const results = [];
  const criticalKeys = ['GOOGLE_MAPS_API_KEY', 'GH_API_KEY', 'TELEGRAM_BOT_TOKEN', 'BRIDGE_API_KEY', 'FIREBASE_AUTH_SECRET', 'JWT_SECRET', 'ADMIN_PASSWORD'];

  criticalKeys.forEach(k => {
    const sheetVal = settings[k];
    const propVal = props[k];
    const isSheetMasked = sheetVal === '[HIDDEN]' || sheetVal === '[SECURELY_STORED_IN_PROPS]';
    const isPropReal = propVal && propVal.length > 5;
    let status = isSheetMasked && isPropReal ? "🔒 SECURE" : (isSheetMasked ? "❌ DEADLOCK" : "⚠️ SYNC PENDING");
    results.push({ key: k, status });
  });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let auditSheet = ss.getSheetByName("AuditLogs") || ss.insertSheet("AuditLogs");
  auditSheet.clearContents();
  auditSheet.getRange(1, 1, 1, 3).setValues([['timestamp', 'key', 'status']]);
  if (results.length) {
    auditSheet.getRange(2, 1, results.length, 3).setValues(results.map(r => [new Date(), r.key, r.status]));
  }
  auditSheet.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#f3f3f3');
  auditSheet.setFrozenRows(1);
  return { ok: true, summary: results.map(r => `${r.key}: ${r.status}`).join("\n") };
}

/**
 * 🗄️ SCHEMA ENFORCER SERVICE
 */
const SchemaEnforcerService = {
     enforceAll: () => {
         const ss = Utils.getSS();
         SchemaEnforcerService.applyRules(ss, 'Orders', {
             'customer_phone': '@', 'driver_phone': '@', 'pickup_datetime': 'dd/MM/yyyy HH:mm',
             'created_at': 'dd/MM/yyyy HH:mm:ss', 'price': '#,##0.00', 'commission': '#,##0.00',
             'pickup_lat': '0.0000000', 'pickup_lng': '0.0000000', 'order_id': '@'
         });
         SchemaEnforcerService.applyRules(ss, 'Drivers', {
             'phone': '@', 'driver_id': '@', 'total_rides': '0', 'average_rating': '0.00', 'updated_at': 'dd/MM/yyyy HH:mm:ss'
         });
         SchemaEnforcerService.applyRules(ss, 'Customers', {
             'customer_phone': '@', 'total_rides': '0', 'total_spent': '#,##0.00'
         });
         Utils.log("INFO", "Schema Enforcement Completed");
     },
applyRules: (ss, sheetName, rules) => {
          const sheet = ss.getSheetByName(sheetName);
          if (!sheet) return;
          const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
          const lastRow = sheet.getMaxRows();
          Object.keys(rules).forEach(colName => {
              const colIdx = headers.indexOf(colName);
              if (colIdx !== -1 && lastRow > 1) {
                  sheet.getRange(2, colIdx + 1, lastRow - 1).setNumberFormat(rules[colName]);
              }
          });
      }
  };

/**
 * System Diagnostics - returns key system health metrics
 */
function getSystemDiagnostics() {
  try {
    const ss = Utils.getSS();
    const settings = SettingsService.getMap();
    
    const diagnostics = {
      version: SCRIPT_VERSION,
      spreadsheet: {
        id: ss.getId(),
        name: ss.getName(),
        url: ss.getUrl()
      },
      sheets: {
        orders: ss.getSheetByName('Orders')?.getLastRow() || 0,
        drivers: ss.getSheetByName('Drivers')?.getLastRow() || 0,
        customers: ss.getSheetByName('Customers')?.getLastRow() || 0
      },
      firebase: {
        enabled: Firebase.isEnabled(),
        url: settings['FIREBASE_DB_URL'] || null
      },
      bridge: {
        configured: (Utils.getSecret('BRIDGE_API_KEY') || settings['BRIDGE_API_KEY']) ? true : false,
        mode: settings['BRIDGE_MODE'] || 'AUTO'
      },
      telegram: {
        configured: (Utils.getSecret('TELEGRAM_BOT_TOKEN') || settings['TELEGRAM_BOT_TOKEN']) ? true : false
      },
      maps: {
        configured: (Utils.getSecret('GOOGLE_MAPS_API_KEY') || settings['GOOGLE_MAPS_API_KEY']) ? true : false
      }
    };
    
    return Utils.json({ ok: true, data: diagnostics });
  } catch (e) {
    Utils.log("ERROR", "getSystemDiagnostics failed", e.toString());
    return Utils.error("Failed to get diagnostics: " + e.toString());
  }
}

/**
 * 🛡️ PRODUCTION HARDENING
 */
function runHardeningProduction() {
  const settings = SettingsService.getMap();
  const results = [];
  const RENDER_URL = 'https://taxi-jer8.onrender.com';
  SettingsService.save({ 'WHATSAPP_RENDER_URL': RENDER_URL, 'BRIDGE_MODE': 'AUTO' });
  results.push("✅ WhatsApp Render URL set to: " + RENDER_URL);
  
  const test = Firebase.get('system/health');
  results.push(test.ok ? "✅ Firebase Connectivity: SUCCESS" : "❌ Firebase Connectivity: FAILED");
  results.push("ℹ️ Current Script Version: " + SCRIPT_VERSION);
  
  const summary = results.join("\n");
  Utils.log("AUDIT", "Production Hardening Run", { results });
  return summary;
}
