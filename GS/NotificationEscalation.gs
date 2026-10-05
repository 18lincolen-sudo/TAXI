/**
 * FIX: NOTIFICATION_FAILED Escalation & Countdown
 * Add to Triggers.gs or as separate file in GAS project
 * 
 * This addresses BUGREPORT issue: ב-A1
 */

// --- CONFIG ---
const NOTIFICATION_FAILED_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
const ESCALATION_COOLDOWN_KEY = 'escalation_cooldown';

// --- TRACKING ---
function trackFailedNotification(orderId, status = 'NOTIFICATION_FAILED') {
  try {
    const scriptProps = PropertiesService.getScriptProperties();
    scriptProps.setProperty(`NOTIFICATION_FAILED_${orderId}`, JSON.stringify({
      orderId: orderId,
      failedAt: Date.now(),
      status: status,
      retryCount: 0
    }));
    
    // Also write to Orders sheet for visibility
    OrderService.updateOrderStatus(orderId, status);
  } catch (e) {
    console.error('Failed to track notification failure:', e);
  }
}

function clearFailedNotification(orderId) {
  try {
    PropertiesService.getScriptProperties().deleteProperty(`NOTIFICATION_FAILED_${orderId}`);
  } catch (e) {
    console.error('Failed to clear notification tracking:', e);
  }
}

// --- ESCALATION CHECK ---
function checkAndEscalateFailedNotifications() {
  if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(15000)) return;
    
    const scriptProps = PropertiesService.getScriptProperties();
    const allProps = scriptProps.getProperties();
    const now = Date.now();
    
    // Check cooldown
    const lastEscalation = parseInt(scriptProps.getProperty(ESCALATION_COOLDOWN_KEY) || '0', 10);
    if (now - lastEscalation < 60000) return; // 1 min cooldown between escalations
    
    let escalated = false;
    const adminChatId = SettingsService.getMap()['TELEGRAM_CHAT_ID'];
    
    for (const [key, value] of Object.entries(allProps)) {
      if (!key.startsWith('NOTIFICATION_FAILED_')) continue;
      
      const data = JSON.parse(value);
      const elapsed = now - (data.failedAt || now);
      
      if (elapsed > NOTIFICATION_FAILED_THRESHOLD_MS) {
        // ESCALATE - send urgent alert
        const orderId = data.orderId;
        const errorMsg = `URGENT: Order ${orderId} stuck in NOTIFICATION_FAILED for ${Math.floor(elapsed/60000)} minutes`;
        
        if (adminChatId) {
          NotificationService.sendSystemTelegramAlert(`🚨 ${errorMsg}`, SettingsService.getMap());
        }
        
        // Clear from tracking
        scriptProps.deleteProperty(key);
        escalated = true;
        
        console.log('ESCALATED:', orderId);
      }
    }
    
    if (escalated) {
      scriptProps.setProperty(ESCALATION_COOLDOWN_KEY, String(now));
    }
    
  } finally {
    lock.releaseLock();
  }
}

// --- TRIGGER SETUP ADDITION ---
// Add to TriggersService.setupAutomation():
/*
// [FIX A1] NOTIFICATION_FAILED Escalation (Every minute)
ScriptApp.newTrigger('checkAndEscalateFailedNotifications')
  .timeBased()
  .everyMinutes(1)
  .create();
*/

// --- EXPORTED FUNCTION FOR TRIGGER ---
function runNotificationEscalationCheck() {
  checkAndEscalateFailedNotifications();
}
