/**
 * GAS Fix: NOTIFICATION_FAILED Escalation with Countdown
 * Add this to Triggers.gs or create as separate file
 */

// Status tracking for NOTIFICATION_FAILED escalation
const NOTIFICATION_FAILED_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

function trackFailedNotification(orderId, startTime = Date.now()) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const settingsSheet = ss.getSheetByName('Settings') || ss.getSheetByName('System');
    
    // Store failed notification with timestamp
    const failedKey = `NOTIFICATION_FAILED_${orderId}`;
    const scriptProps = PropertiesService.getScriptProperties();
    scriptProps.setProperty(failedKey, JSON.stringify({
      orderId: orderId,
      failedAt: startTime,
      retryCount: 0
    }));
    
  } finally {
    lock.releaseLock();
  }
}

function checkAndEscalateFailedNotifications() {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    
    const scriptProps = PropertiesService.getScriptProperties();
    const allProps = scriptProps.getProperties();
    const now = Date.now();
    
    for (const [key, value] of Object.entries(allProps)) {
      if (!key.startsWith('NOTIFICATION_FAILED_')) continue;
      
      const data = JSON.parse(value);
      const elapsed = now - data.failedAt;
      
      // If more than 5 minutes without recovery, escalate
      if (elapsed > NOTIFICATION_FAILED_TIMEOUT_MS) {
        const orderId = data.orderId;
        
        // Send urgent alert to admin Telegram
        const adminChatId = getAdminChatId(); // Implement this to get admin chat ID
        if (adminChatId) {
          sendTelegramMessage(adminChatId, 
            `🚨 URGENT: הזמנה ${orderId} נתקעה ב-NOTIFICATION_FAILED למעל 5 דקות. יש לבדוק ידנית.`);
        }
        
        // Clear from tracking to prevent spam
        scriptProps.deleteProperty(key);
      }
    }
    
  } finally {
    lock.releaseLock();
  }
}

function clearFailedNotification(orderId) {
  const scriptProps = PropertiesService.getScriptProperties();
  scriptProps.deleteProperty(`NOTIFICATION_FAILED_${orderId}`);
}

/**
 * GAS Fix: Race Condition in assignDriverToOrder
 * Use atomic check-and-set within lock
 */
function assignDriverToOrderSafe(orderId, driverPhone) {
  const lock = LockService.getScriptLock();
  lock.acquireLock(`${orderId}_${Date.now()}`, 10000); // Per-order lock with timeout
  
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const ordersSheet = ss.getSheetByName('Orders');
    const driversSheet = ss.getSheetByName('Drivers');
    
    // Find order by ID (normalized)
    const ordersData = ordersSheet.getDataRange().getValues();
    const orderHeaders = ordersData[0];
    const statusColIdx = orderHeaders.findIndex(h => 
      String(h).toLowerCase().includes('status'));
    
    let orderRow = -1;
    for (let i = 1; i < ordersData.length; i++) {
      const rowId = String(ordersData[i][0]).replace(/^TAXI-/i, '');
      if (rowId === String(orderId).replace(/^TAXI-/i, '')) {
        orderRow = i;
        break;
      }
    }
    
    if (orderRow === -1) {
      return { ok: false, error: 'ORDER_NOT_FOUND' };
    }
    
    // ATOMIC CHECK: Verify status is still available
    const currentStatus = String(ordersData[orderRow][statusColIdx] || '').toLowerCase();
    if (currentStatus !== 'pending' && currentStatus !== 'broadcasted') {
      return { ok: false, error: `TAKEN: Order already ${currentStatus}` };
    }
    
    // Update order atomically
    const orderSheetRow = orderRow + 1;
    ordersSheet.getRange(orderSheetRow, statusColIdx + 1).setValue('assigned');
    
    // Send notification AFTER status update
    sendNewOrderNotification(orderId, driverPhone);
    
    return { ok: true };
    
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Schedule trigger: Run checkAndEscalateFailedNotifications every minute
 * From GAS UI: Edit > Current project's triggers > Add Trigger
 * Function: checkAndEscalateFailedNotifications
 * Event: Time-driven > Minutes timer > Every minute
 */