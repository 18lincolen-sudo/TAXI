/**
 * Triggers Service
 * Automated task management and self-healing triggers
 */
const TriggersService = {
  // Only these handler names belong to this subsystem. Setup must not delete
  // unrelated user/project triggers.
  MANAGED_HANDLERS: [
    'hourlyMaintenance', 'doDailyMaintenance', 'checkBridgeHeartbeat',
    'checkPaymentTimeouts', 'generateDailyFinanceReport', 'backupSystem',
    'onEditInstallable', 'runDailyArchive', 'retryFailedNotifications', 'processQueuedPostCreateActions', 'processNotificationQueue',
    'retryFirebaseOrderSyncQueue', 'checkAndEscalateFailedNotifications',
    'backupFirebaseData', 'runDailyRetention', 'cleanupOldFirebaseOrders',
    'checkRetentionFrequent', 'runSystemHeartbeat'
  ],

  /**
   * Main entry point for setting up all system triggers.
   * Can be called manually or during system setup.
   */
  setupAutomation: () => {
    const lock = LockService.getScriptLock();
    try {
      if (!lock.tryLock(30000)) return Utils.json({ ok: false, error: 'Could not acquire lock for trigger setup' });

      TriggersService.clearManaged();
      
      const ss = Utils.getSS();
      const settings = SettingsService.getMap();

      // 1. Hourly Maintenance (Archiving & Stats Sync)
      ScriptApp.newTrigger('hourlyMaintenance')
        .timeBased()
        .everyHours(1)
        .create();

      // 1b. Daily Maintenance (ריצה מלאה)
      ScriptApp.newTrigger('doDailyMaintenance')
        .timeBased()
        .atHour(3)
        .nearMinute(0)
        .everyDays(1)
        .create();

      // 2. WhatsApp Bridge Heartbeat (Every 15 mins)
      ScriptApp.newTrigger('checkBridgeHeartbeat')
        .timeBased()
        .everyMinutes(15)
        .create();

      // 3. Payment Timeouts (Every 5 mins)
      ScriptApp.newTrigger('checkPaymentTimeouts')
        .timeBased()
        .everyMinutes(5)
        .create();

      // 4. Daily Report (Every morning at 8:00)
      ScriptApp.newTrigger('generateDailyFinanceReport')
        .timeBased()
        .atHour(8)
        .nearMinute(0)
        .everyDays(1)
        .create();

      // 5. Daily Backup (Midnight)
      ScriptApp.newTrigger('backupSystem')
        .timeBased()
        .atHour(0)
        .nearMinute(0)
        .everyDays(1)
        .create();

      // 6. [NEW] Real-time Manual Edit Sync (Installable)
      ScriptApp.newTrigger('onEditInstallable')
        .forSpreadsheet(ss)
        .onEdit()
        .create();

      // 7. [NEW] Daily Archive (Nightly 04:00)
      ScriptApp.newTrigger('runDailyArchive')
        .timeBased()
        .atHour(4)
        .nearMinute(0)
        .everyDays(1)
        .create();

      // 7b. Retry failed WhatsApp notifications (Every 10 mins, not just nightly)
      ScriptApp.newTrigger('retryFailedNotifications')
        .timeBased()
        .everyMinutes(10)
        .create();

      ScriptApp.newTrigger('processQueuedPostCreateActions')
        .timeBased()
        .everyMinutes(1)
        .create();

      // Flush per-channel retries and sheet-backed fallback actions.
      ScriptApp.newTrigger('processNotificationQueue')
        .timeBased()
        .everyMinutes(5)
        .create();

      // Retry Firebase order projections that failed after the Sheets commit.
      ScriptApp.newTrigger('retryFirebaseOrderSyncQueue')
        .timeBased()
        .everyMinutes(5)
        .create();

      // 7c. Check and escalate failed notifications (Every 5 mins)
      ScriptApp.newTrigger('checkAndEscalateFailedNotifications')
        .timeBased()
        .everyMinutes(5)
        .create();

      // [NEW] Firebase Backup (Nightly 04:30)
      ScriptApp.newTrigger('backupFirebaseData')
        .timeBased()
        .atHour(4)
        .nearMinute(30)
        .everyDays(1)
        .create();

      // System health monitoring (used to be installed separately and was
      // accidentally removed by setupSystem's previous clear-all behavior).
      ScriptApp.newTrigger('runSystemHeartbeat')
        .timeBased()
        .everyMinutes(30)
        .create();

      // 8. [PERFORMANCE] Warm-Up Trigger (Every 30 minutes to prevent cold starts)
      // [FIX A4] warmUp function removed - using SystemMonitor.checkBridge instead
      // ScriptApp.newTrigger('warmUp')
      //   .timeBased()
      //   .everyMinutes(30)
      //   .create();

      // Remove old completed Firebase map entries (every 10 minutes).
      ScriptApp.newTrigger('cleanupOldFirebaseOrders')
        .timeBased()
        .everyMinutes(10)
        .create();

      const configuredHandlers = ScriptApp.getProjectTriggers().map(trigger => trigger.getHandlerFunction());
      const requiredQueueHandlers = [
        'processQueuedPostCreateActions', 'processNotificationQueue',
        'retryFailedNotifications', 'retryFirebaseOrderSyncQueue',
        'checkAndEscalateFailedNotifications'
      ];
      const missingQueueHandlers = requiredQueueHandlers.filter(handler => configuredHandlers.indexOf(handler) < 0);
      Utils.log("AUDIT", "Automation Setup Completed", {
        triggersCount: configuredHandlers.length,
        queueHandlers: requiredQueueHandlers.filter(handler => configuredHandlers.indexOf(handler) >= 0),
        missingQueueHandlers
      });
      if (missingQueueHandlers.length) {
        return Utils.json({ ok: false, error: 'Queue triggers are incomplete', missing: missingQueueHandlers });
      }
      return Utils.json({ ok: true, message: 'Automation triggers configured and queue handlers verified', queueHandlers: requiredQueueHandlers });
    } catch (e) {
      Utils.log("ERROR", "setupAutomation failed", e.toString());
      return Utils.error(e.toString());
    } finally {
      lock.releaseLock();
    }
  },

  /**
   * Safely clear all triggers to prevent duplicates
   */
  clearAll: () => {
    const triggers = ScriptApp.getProjectTriggers();
    triggers.forEach(t => {
      try {
        ScriptApp.deleteTrigger(t);
      } catch (e) {
        Utils.log("WARN", "Failed to delete trigger", { functionName: t.getHandlerFunction(), error: e.toString() });
      }
    });
  },

  /** Replace this subsystem's triggers while preserving unrelated triggers. */
  clearManaged: () => {
    const managed = new Set(TriggersService.MANAGED_HANDLERS);
    ScriptApp.getProjectTriggers().forEach(trigger => {
      if (!managed.has(trigger.getHandlerFunction())) return;
      try {
        ScriptApp.deleteTrigger(trigger);
      } catch (e) {
        Utils.log('WARN', 'Failed to replace managed trigger', {
          functionName: trigger.getHandlerFunction(), error: e.toString()
        });
      }
    });
  },

  /**
   * Self-healing check: Run periodically to ensure triggers are still there
   */
  ensureTriggersAlive: () => {
    const triggers = ScriptApp.getProjectTriggers();
    const handlers = triggers.map(t => t.getHandlerFunction());
    
    const required = [
      'hourlyMaintenance', 'checkBridgeHeartbeat', 'checkPaymentTimeouts', 'onEditInstallable',
      'doDailyMaintenance', 'retryFirebaseOrderSyncQueue', 'processQueuedPostCreateActions',
      'processNotificationQueue', 'retryFailedNotifications', 'checkAndEscalateFailedNotifications'
    ];
    const missing = required.filter(r => !handlers.includes(r));

    if (missing.length > 0) {
      Utils.log("WARN", "Missing critical triggers, re-initializing...", { missing });
      TriggersService.setupAutomation();
    }
  }
};

/**
 * Trigger Handler Wrapper for Payment Timeouts
 */
function checkPaymentTimeouts() {
  if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
  const settings = SettingsService.getMap();
  OrderService.checkPaymentTimeouts(settings);
}

/**
 * Trigger Handler Wrapper for Bridge Heartbeat
 */
function checkBridgeHeartbeat() {
  if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
  // [FIX A4/O3] Use SystemMonitor instead of missing Heartbeat service
  SystemMonitor.checkBridge();
}

/**
 * Trigger Handler Wrapper for Daily Report
 */
function generateDailyFinanceReport() {
  if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
  const report = BillingService.getDailyReport();
  const settings = SettingsService.getMap();
  
  const reportData = JSON.parse(report.getContent()).data;
  const msg = `📊 *דוח סיכום יומי (${reportData.date})*\n\n` +
              `📦 סה"כ נסיעות: ${reportData.orders_count || reportData.orderCount || 0}\n` +
              `💰 כסף שנכנס: ${reportData.total_revenue || reportData.totalRevenue || 0} ₪\n` +
              `📈 עמלת תחנה: ${reportData.total_commission || reportData.totalCommission || reportData.commission || 0} ₪\n\n` +
              `*הדוח נשלח אוטומטית*`;

  // Send to Admin Group Telegram/WhatsApp if configured
  if (settings['TELEGRAM_CHAT_ID']) {
    NotificationService._sendToTelegramGroup(msg, settings);
  }
}

/**
 * [NEW] Handler for Manual Edits (Installable Trigger)
 * Syncs specific row changes to Firebase
 */
function onEditInstallable(e) {
    if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
    if (!e || !e.range) return;
    
    // [RELIABILITY] Throttle sync to prevent API exhaustion during bulk edits
    const editKey = 'edit_sync_' + e.range.getSheet().getName();
    if (!Utils.checkRateLimit(editKey, 10, 60)) {
        Utils.log("DEBUG", "Edit sync throttled", { sheet: e.range.getSheet().getName() });
        return;
    }

    try {
        const sheet = e.range.getSheet();
        const sheetName = sheet.getName();
        const row = e.range.getRow();
        if (row <= 1) return; // Header

        // 1. Sync Orders
        if (sheetName === 'Orders') {
            const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
            const idIdx = headers.indexOf('order_id');
            if (idIdx === -1) return;
            
            const orderId = sheet.getRange(row, idIdx + 1).getValue();
            if (!orderId) return;

            // Fetch full row object
            const orderObj = Utils.getRowObject(sheet, row);
            const status = String(orderObj.status || '').toLowerCase();
            
            // If cancelled, remove. If completed, keep for 5 mins (handled by forceSync/expiry)
            if (status === 'cancelled') {
                 Firebase.remove(Utils.getFirebaseOrderPath(orderId));
            } else {
                 Utils.syncFirebaseRow(sheet, row);
            }
        }
        
        // 2. Sync Drivers
        if (sheetName === 'Drivers') {
            const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
            const idIdx = headers.indexOf('driver_id');
            if (idIdx === -1) return;
             
            const driverId = sheet.getRange(row, idIdx + 1).getValue();
            if (!driverId) return;

            Utils.syncFirebaseRow(sheet, row);
        }

        // 3. Sync manually edited customer profiles to the read projection.
        if (sheetName === 'Customers') {
            Utils.syncFirebaseRow(sheet, row);
        }


    } catch (err) {
        Utils.log("WARN", "onEditSyncFailed", err.toString());
    }
}

/**
 * [NEW] Daily Archive Trigger Handler
 */
function runDailyArchive() {
    if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
    OrderService.archiveOldOrders();
}

function runDailyRetention() {
      if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
      MaintenanceService.runRetention();
  }

/** Trigger entry points must be top-level Apps Script functions. */
function retryFailedNotifications() {
  if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
  return OrderService.retryFailedNotifications();
}

function cleanupOldFirebaseOrders() {
  if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
  return OrderService.cleanupOldFirebaseOrders();
}

/**
 * Global wrapper to be visible in the Apps Script Run dropdown
 */
function runSetupAutomation() {
  return TriggersService.setupAutomation();
}
