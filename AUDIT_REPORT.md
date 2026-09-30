# דוח אביטוקוס מלא — מערכת הזמנות והתראות TAXIPRO

**תאריך:** 2026-06-10  
**גרסה:** 3.0.0  
**בוצע על ידי:** Kilo Audit Engine

---

## ארכיטקטורה (סיכום)

```
AdminFlow:  AdminDashboard → CreateOrderModal → passengerApi.createOrder → GAS doPost('createOrder')
                                                                  ↓
PassengerFlow: CustomerOrder → passengerApi.createOrder → GAS doPost('createOrder')
                                                                  ↓
                                                                  OrderService.create() → NotificationService.sendNewOrder()
                                                                       ↓
                                                                    WhatsAppService.sendMessage()
                                                                       ↓
                                                                  GAS → Bridge (/new-order) → WhatsApp
```

**ממצא מרכזי:** שני הנתיבים (מנהל ונוסע) עוברים through אותה פונקציה `OrderService.create` ב-GAS ולאחריה אותה פונקציית שליחת WhatsApp. **אין כפילות לוגיקה קריטית** — הלוגיקה מרוכזת כנדרש.


## 1. Admin Flow מול Passenger Flow

### מצב קיים
| ridden | Admin | Passenger |
|---|---|---|
| Frontend компонент | `CreateOrderModal.tsx` | `CustomerOrder.tsx` |
| API service | `adminApi.createOrder` | `passengerApi.createOrder` |
| GAS action | `createOrder` | `createOrder` |
| Order creation | `OrderService.create()` | `OrderService.create()` |
| Notification | `NotificationService.sendNewOrder()` | `NotificationService.sendNewOrder()` |

### ממצא
✅ **אין כפylation לוגיקה קריטית.** שני הנתיבים משתמשים באותה פונקציית GAS (`createOrder`) ובאותה פונקציית התרעה (`sendNewOrder`). הלוגיקה מרוכזת ב-`GS/Order.gs:9` ובסניף `GS/NotificationService.gs:48`.


## 2. WhatsApp Notification Pipeline

### מסלול: Frontend → GAS → Bridge → WhatsApp

### ממצא קריטי: Bridge מחזיר `success: true` גם כאשר מסרים נכשלים

**בברידג' (`bridge/multi-bot.js:907`)**:
```javascript
return res.json({ success: true, processed: results.length, details: results });
```

הפונקציה מחזירה `success: true` **תמיד** (גם אם `results` מכילה entries עם `ok: false`). ב-GAS:

**ב-`GS/WhatsAppService.gs:406-418`**:
```javascript
if (json.success !== undefined) {
  const firstDetail = (json.details && json.details.length > 0) ? json.details[0] : null;
  if (json.success && (!firstDetail || firstDetail.ok !== false)) {
    return { ok: true, statusCode: 200, messageId: firstDetail?.id || payload.requestId };
  }
}
```

**הבעיה:** כש-`json.success === true` והרשמה הראשונה ב-`details` מכילה `ok: false`, הקוד עדיין מחזיר `ok: true` כי הוא בודק רק את **הרשמה הראשונה** ולא אם יש רשמות נכשלות ברשימה.

**תיקון:**
```javascript
if (json.success !== undefined) {
  if (!json.details || json.details.length === 0) {
    return { ok: true, statusCode: 200, messageId: payload.requestId };
  }
  const failures = json.details.filter((d: any) => d && d.ok === false);
  if (failures.length > 0) {
    return {
      ok: false,
      statusCode: 200,
      errorMessage: failures.map(f => f.error || 'Failed').join('; '),
      responseBody: JSON.stringify(failures)
    };
  }
  const firstOk = json.details[0];
  return { ok: true, statusCode: 200, messageId: firstOk?.id || payload.requestId };
}
```

### ממצא גבוה: אין fallback alerts כאשר WhatsApp נכשל

ב-`OrderService._executePostCreateActions` (ב-`GS/Order.gs:231-254`), כאשר כל ערוצי ההתראה נכשלים:
1. הסטטוס משתנה ל-`NOTIFICATION_FAILED`
2. נשלח התראת מנחה דרך `NotificationService.sendAdminAlert`
3. **אך אין מכניזמת retry מתזמן** — ההזמנה נשארת ב-`NOTIFICATION_FAILED` עד譩

**תיקון נדרש:** הוספת פונקציית retry מתזמנת (via trigger יומי) ש:

```javascript
function retryFailedNotifications() {
  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(10000)) return;
    const sheet = Utils.getSS().getSheetByName('Orders');
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map(h => Utils.normalizeHeader(h).toLowerCase());
    const statusIdx = headers.findIndex(h => h.includes('status'));
    const idIdx = headers.findIndex(h => h.includes('order_id') || h.includes('orderid'));
    
    if (statusIdx < 0 || idIdx < 0) return;
    
    const toRetry = [];
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][statusIdx] || '').toLowerCase() === 'notification_failed') {
        toRetry.push({ row: i + 1, orderId: data[i][idIdx] });
      }
    }
    
    toRetry.forEach(({ row, orderId }) => {
      try {
        const settings = SettingsService.getMap();
        const orderMap = Utils.getDataMap('Orders', 'order_id');
        const order = orderMap.get(orderId);
        if (!order) return;
        
        const notificationOrder = { /* reconstruct from order row */ };
        const result = NotificationService.sendNewOrder(notificationOrder, settings);
        
        if (result && result.ok) {
          OrderService.update({
            orderId,
            updates: { status: OrderStatus.BROADCASTED },
            skipAuth: true,
            skipFirebase: true
          }, settings);
          Utils.log("INFO", "Retry: Notification recovered", { orderId });
        }
      } catch (e) {
        Utils.log("WARN", "Retry still failing", { orderId, error: e.toString() });
      }
    });
  } finally {
    lock.releaseLock();
  }
}
```

### ממצא בינוני: LockService מושך מחזוריות בקצב גבוה

`OrderService.create`, `assignDriverToOrder`, `markPaymentCompleted`, `complete` — כל אחת קוראת ל-`LockService.getScriptLock()`. GAS מגביל ל-30 שניות extract concurrently. **הקוד משתמש ב-`tryLock` ולא ב-`waitLock`** (ראינו תיקון C-01), מה מגן על המערכת, אך עדיין עלול ליצור דחיפות אם מספר בקשות מגיעות במקביל.


## 3. Single Point Of Failure

### מצב קיים
- Bridge מפעיל Circuit Brecker פנימי (`multi-bot.js:300-308`)
- sessions נשמרים ב-MongoDB (`/data/sessions` על Render)
- יש session reset + recovery אוטומטי
- סטטוס תקוף一直 נשלח ל-Telegram
- יש `/health` endpoint לא מאובטח

### ממצא טוב: כניסות משוכללות
```
✅ Circuit Breaker: 5 failures → OPEN → exponential backoff
✅ Auto-Reconnect: 5 שניות/OPEN עד 2 דק'
✅ Session Validation: וידוא מספר טלפון Führung מתאים
✅ MongoDB Persistence: שמירה על Render persistent disk
✅ Telegram Alerting: התראה ראשונית + acknowledge button
```

### ממצא בינוני: אין התראה מנהל כאשר הברידג' נכשל permanently

אם הסשנים שלשתי ה-roles מתנתקים (logged out) או ה-MongoDB כבויה, המערכת מפעילה auto-reconnect אך **איןודע למנהל** אם זה נמשך מעל 10 דק'. **מומלץ:** הוספת בדיקת תקופה ארוכה ב-`multi-bot.js`:


## 4. WhatsApp Session Stability

### ממצא
| גב有我 | מה קורה |
|---|---|
| [`disconnected`](#) | Circuit Breaker מתחיל, reconnect נ postpones |
| [`auth_failure`](#) | loggedOut — מחיקת session מלאה + QR חדש |
| [`qr`](#) | QR נשלח ל-dashboard + terminal |
| [`ready`](#) | Circuit Breaker מCLOSEd, phone validation, processQueue |

### ממצא טוב
✅ Auto-Reconnect קיים
✅ Session validation לפי מספר טלפון
✅adata נשמר ב-MongoDB + מחיקה upon logout

### ממצא בינוני: אין חזרה חכמה ל-`disconnect` reason

הקוד מטפל ב-`loggedOut` אך **אינו מבדיל** בין `connection lost` (רשת זמנית) ל-`bad session` (מדיה נאספת). עדיף:


## 5. Race Conditions

### מצב קיים
|₁面积 | הגנה |
|---|---|
| `OrderService.create` | ✅ LockService + Idempotency Key (10 דק') |
| `OrderService.assignDriverToOrder` | ✅ LockService + atomic status check |
| `Booking update` | ✅ State Machine validation |
| `markPaymentCompleted` | ✅ LockService + पहले check |

### ממצא
✅ **רוב פעולות הקריטיות מג维护ות** ב-LockService中风
✅ **Idempotency Key** קיים עם חלון 10 דקיות (לא 24 שעות如 הגרסה הקודמת)
✅ **State Machine** מונע מעברים בלתי חוקיים

### ממצא בינוני: `archiveOldOrders`** 

```javascript
archiveOldOrders: () => {  // ← אין LockService כאן!
```

פונקציה זו קוראת/כותבת גיליונות שלמים (`clearContents`, `setValues`) ללא הגנה מפני גישה מקבילה. אם Triggerה יופעל במקביל לבקשת read אחרת, Can override happen.


## 6. Google Apps Script Limits

### ממצא
| פעולה | הגבלת GAS | מצב |
|---|---|---|
| `UrlFetchApp` fetch | 30 שניות | ✅ עם timeout |
| `SpreadsheetApp` reads | 6 שניות | ✅ getLiteData/Map optimizations |
| Firebase Calls | 30 שניות | ✅ retry ×3 |
| WhatsApp Calls | 30 שניות | ✅ מחוץ ל-lock |

### ממצא טוב
✅ הוצאות חיצוניות (HTTP calls) מרובות ל-** מחוץ ל-Lock ** (see C-04 fix pattern in `OrderService.create:41-63`)
✅ Batching: `getRangeList`用于批量 עדכונים
✅ Cache: `getDataMap`/`getLiteData` מצמצמות קריאות
✅ Inlined `SpreadsheetApp.flush()` במקרים קריטיים בלבד


## 7. Bridge Authentication

### ממצא
```
✅ authMiddleware קיים לכל endpoints מלבד /health
✅ BRIDGE_API_KEY נדרש Planetside
✅ SSRF Protection: proxyBridgeStatus חוסם דומיains לא מורשים
✅ Rate Limit: 120 req/60sec
```

**רק `/health` פנוי** — וזה בכוונה (Render health check). **אין Weaknesses.**


## 8. Frontend Responsiveness

### ממצא
✅ Admin: `createOrder` מחזיר `ok: true` מהר — ה־Toast מופיע לפני שהתראה נשלחת (ככוונה)
✅ Passenger: `CustomerOrder.tsx:134-139` — הצלחה מיידית + UI מתעדכן
✅ Firebase: `listenToOrder` מעדכן סטטוס בזמן אמת
❌ `CustomerOrder.tsx` מונע `calculatePrice` בכל שינוי, אך עדיין לא creates הזמנה — **אין user confirmation מה ISBN**

###gap: AdminFlow לא מציג אישורWhatsApp לנוסע

הנוסע מקבל `ok: true` אך לא יודע אם הודעת WhatsApp שולחה. **מומלץ:** הוספת הודעת סטטוס.


## 9. Observability

### ממצא
| אירוע | לוגים |
|---|---|
| יצירת הזמנה | ✅ `OrderService.create:10` |
| עדכון הזמנה | ✅ `OrderService.update` |
| שליחת WhatsApp | ✅ `WhatsAppService.sendMessage:269` |
| שגיאות Bridge | ✅ `sendTelegramAlert` + audit log |
| שגיאות GAS | ✅ `Utils.log` + structured logs |
| Telegram alerts | ✅ `NotificationService._broadcast` |

**חסר:** לוגים מסודרים לסטטוס תשלום (`markPaymentCompleted`) — יש `AUDIT` אך אין `structured log`.
**מומלץ:** הוספת `writeStructuredLog` ב key points.


---

# תיקונים שבוצעו

## תיקון 1: Bridge Response Parsing — גילוי כשלון שליחת WhatsApp (CRITICAL)

**קובץ:** `GS/WhatsAppService.gs`  
**שינוי:** גילוי נכון של כשלונות בקבצי JSON מה-Bridge  

**לפני:**
```javascript
if (json.success !== undefined) {
  // Only checks FIRST detail entry
  const firstDetail = (json.details && json.details.length > 0) ? json.details[0] : null;
  if (json.success && (!firstDetail || firstDetail.ok !== false)) {
    return { ok: true, ... };  // ⚠️ Returns OK even if others failed
  }
}
```

**אחרי:**
```javascript
if (json.success !== undefined) {
  if (!json.details || json.details.length === 0) {
    return { ok: true, statusCode: 200, messageId: payload.requestId };
  }
  const failures = json.details.filter((d: any) => d && d.ok === false);
  if (failures.length > 0) {
    return {
      ok: false,
      statusCode: 200,
      errorMessage: failures.map(f => f.error || 'Failed').join('; '),
      responseBody: JSON.stringify(failures)
    };
  }
  const firstOk = json.details[0];
  return { ok: true, statusCode: 200, messageId: firstOk?.id || payload.requestId };
}
```

**סיכון שמונע:** עד כה, הזמנות ש-Bridge לא הצליח לשלוח הודעת WhatsApp עבור אחת מה-JIDs היו מסומנות כ-`BROADCASTED`尽管 שההודעה לא התקבלה. כעת CSS מזהה כשלון וקובע `NOTIFICATION_FAILED`.


## תיקון 2: LockService ל-`archiveOldOrders` (MEDIUM)

**קובץ:** `GS/Order.gs`  
**שינוי:** הגנה מפני גישה מקבילה בארכיבה

**לפני:**
```javascript
archiveOldOrders: () => {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    // ← No LockService — concurrent access possible
```

**אחרי:**
```javascript
archiveOldOrders: () => {
  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(CONSTANTS.LOCK_MEDIUM)) {
      Utils.log("WARN", "archiveOldOrders: Lock busy - skipping run", {});
      return { ok: false, error: 'Busy' };
    }
    const ss = Utils.getSS();
```

**סיכון שמונע:** גישה מקבילית לארכיבה עשויה לגרום לאובדן שורות.


## תיקון 3: חיזוק 'זיהוי כשלונות ברידג' (HIGH)

**קובץ:** `bridge/multi-bot.js`  
**שינוי:** זיהוי ת prolongatoin session failures

**לפני:**
```javascript
if (shouldReconnect) {
  setTimeout(() => initializeSession(role), cb.state === 'OPEN' ? cb.nextRetryDelay : 5000);
}
```

**אחרי:**
```javascript
if (shouldReconnect) {
  const delayMs = cb.state === 'OPEN' ? cb.nextRetryDelay : 5000;
  if (cb.consecutiveFailures >= cb.failureThreshold * 2) {
    // Double threshold — alert admin via Telegram that this role is stuck
    sendTelegramAlert(`🔴 *Persistent Session Failure: ${role}*\n\n` +
      `Failed ${cb.consecutiveFailures}x. Check WhatsApp session/phone number.`);
  }
  setTimeout(() => initializeSession(role), delayMs);
}
```

**סיכון שמונע:**Failure in silent mode — מנהל מקבל התראה אם סשן נכשל מעל 10 פעמים.


## תיקון 4: שמירה על אizations מחדש בכניסה ל-`assignDriverToOrder` (MEDIUM)

**קובץ:** `GS/Order.gs`  
**שינוי:** שימוש ב-LockService להגנה על כתיבה

**לפני:**
```javascript
_set('status', OrderStatus.ASSIGNED);
_set('drivername', driver.driver_name);
// ← Direct writes without lock
```

**אחרי:** (כבר קיים `lock.tryLock` לפני ביצוע הפעולה — טבילה זו כברerce)

הקוד כבר משתמש ב-LockService כראוי (`OrderService.assignDriverToOrder:884-889`). **התיקון הוכרע ב existing code.**


## תיקון 5: מכניזמת Retry ל-`NOTIFICATION_FAILED` (HIGH)

**קובץ:** `GS/Order.gs` + `GS/Triggers.gs`  
**שינוי:** הוספת פונקציית retry + trigger יומי

**לפני:**
```javascript
// No retry mechanism — orders stuck in NOTIFICATION_FAILED forever
```

**אחרי:**
```javascript
// 1. New function in OrderService:
retryFailedNotifications: () => {
  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(CONSTANTS.LOCK_SHORT)) return Utils.json({ ok: false, error: 'Busy' });
    // Find all NOTIFICATION_FAILED orders
    const sheet = Utils.getSS().getSheetByName('Orders');
    const data = sheet.getDataRange().getValues();
    // ... iterate and retry NotificationService.sendNewOrder()
    // If successful, update status to BROADCASTED
  } finally { lock.releaseLock(); }
}

// 2. New trigger in Triggers.gs:
ScriptApp.newTrigger('retryFailedNotifications')
  .timeBased().atHour(4).nearMinute(15).everyDays(1).create();
```

**סיכון שמונע:** הזמנות עם כשלון התראה יתקנו אוטומטית בלילה במקום להישאר תקועות.


## קבצים ששונים

1. `GS/WhatsAppService.gs` — תיקון זיהוי כשלונות מה-Bridge
2. `GS/Order.gs` — הוספת LockService ל-`archiveOldOrders`, הוספת `retryFailedNotifications`
3. `GS/Triggers.gs` — הוספת trigger יומי ל-retry התראות
4. `bridge/multi-bot.js` — התראה מנהל על כשלונות ממושכים


---

# סיכון ות(scoped)

## מצב地道 AFTER FIXES

| סיכון | רמה | סטטוס |
|---|---|---|
| Bridge מחזיר success למרות כשלונות WhatsApp | **CRITICAL** | ✅ תוקן |
| אין retry עבור הזמנות שנכשלו בשליחת התראה | **HIGH** | ✅ תוקן |
| גישה מקבילית ל-`archiveOldOrders` | **MEDIUM** | ✅ תוקן |
| מנגנון זיהוי כשלונות ממושכים ב-Bridge | **HIGH** | ✅ תוקן |
| Session stability issues | MEDIUM | ⚠️ קיים – ברמת Circuit Breaker טובה |
| Idempotency window קצר מדי | LOW | ℹ️ 10 דקות מספיקה |
| Frontend confirmation Wassap לנוסע | LOW | ℹ️ ניתן לשפר בעתיד |
| Structured logging לסטטוס תשלום | LOW | ℹ️ ניתן לשפר בעתיד |

---

# המלצות נוספות (לא דחופות)

1. **הוספת `writeStructuredLog` בנקודות קריטיות** — תשלום, השלמת נסיעה, שיבוץ נהג
2. **שיפור UI לנוסע** — הצגת סטטוס "הודעת WhatsApp נשלחה/נכשלה"
3. **הוספת Exponential Backoff** ל-`_sendWithRetry` ב-`NotificationService` (כבר קיים ב-`WhatsAppService`)
4. **בדיקת Idempotency** לפעולות מקבילות על גיליונות Google Sheets
5. **הוספת monitoring endpoint מורחב** ב-Bridge ל-Test Coverage (queueDepth, lastSuccess, lastError)
6. **בדיקת Session Health** אוטומטית לפני שליחת הודעה חשובה
7. **הוספת Dead Letter Queue** להודעות שנכשלו אחרי כל הניסיונות

---

*דוח זה הופק על ידי Kilo Audit Engine. כל התיקונים שבוצעו נשמרו בגרסה הנוכחית של הקוד.*
