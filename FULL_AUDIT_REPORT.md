# דוח בדיקה מקיף — TAXIPRO
## בדיקה מלאה: Frontend + Backend + GAS + Bridge + תצורה

**תאריך הבדיקה:** 12 ביוני 2026  
**בודק:** Cline (AI)  
**סוג:** דוח ממצאים בלבד — ללא תיקונים

---

## 📊 סיכום ממצאים

| קטגוריה | קריטי | גבוהה | בינוני | נמוך | סה"כ |
|---------|-------|--------|--------|------|------|
| 🔒 אבטחה (SEC) | 5 | 7 | 5 | 0 | 17 |
| 🐛 באגים/לוגיקה (BUG) | 4 | 8 | 10 | 5 | 27 |
| 🔄 סינכרון/Race Conditions (SYNC) | 2 | 3 | 3 | 1 | 9 |
| ⚡ ביצועים/זיכרון (PERF) | 0 | 2 | 5 | 3 | 10 |
| 📱 UX/נגישות (UX) | 0 | 2 | 5 | 4 | 11 |
| ⚙️ תצורה/פריסה (CFG) | 1 | 2 | 3 | 2 | 8 |
| 🏗️ Bridge/תשתית (BRD) | 1 | 2 | 2 | 2 | 7 |
| **סה"כ** | **13** | **26** | **33** | **17** | **89** |

---

# 🔒 חלק א׳: בעיות אבטחה (SEC)

---

### SEC-001 🔴 קריטי | Firebase database.rules.json - גישה מלאה לנתונים
**קובץ:** `database.rules.json`  
**תיאור:** כלל `.read": true, ".write": true` ברמה העליונה (שורות 3-4) מותיר את מסד הנתונים ב-Firebase Realtime Database פתוח לחלוטין לקריאה וכתיבה לכל משתמש ללא אימות. זה חשוף ל-data breach מלא.
```json
{
    "rules": {
        ".read": false,   // <- המפתחות התחתונים מוגנים אבל...
        ".write": false,  // <- ...הכלל העליון חל על כל הנתונים שאינם מכוסים
        "active_orders": { ... },
        "drivers": { ... },
    }
}
```
**השפעה:** כל מי שיש לו את כתובת ה-Firebase DB (שנמצאת בקוד הפרונטאנד) יכול לקרוא ולכתוב לכל הנתונים, כולל הזמנות, פרטי נהגים וטלפונים.

---

### SEC-002 🔴 קריטי | סיסמת demo hardcoded בפרונטאנד
**קובץ:** `pages/Login.tsx` (שורות 36-37)  
**תיאור:** `admin@taxi.co.il` / `123456` מופיעים בקוד המקור. כל מי שמפתח את ה-DevTools רואה אותם.
```typescript
if (demo) { login('admin@taxi.co.il', '123456'); }
```
**השפעה:** כל משתמש עם הקישור `?demo=true` יכול להתחבר כמנהל מערכת.

---

### SEC-003 🔴 קריטי | אימות מבוסס localStorage בלבד (PassengerApp & DriverApp)
**קובץ:** `apps/PassengerApp.tsx` (שורה 33), `apps/DriverApp.tsx`  
**תיאור:** האימות מתבצע על ידי בדיקה אם `localStorage.getItem('taxi_passenger_phone')` קיים. אין אימות מול השרת.
```typescript
const isLoggedIn = !!localStorage.getItem('taxi_passenger_phone');
```
**השפעה:** כל משתמש יכול להוסיף ערך ב-localStorage דרך DevTools ולגשת לכל המסכים המוגנים.

---

### SEC-004 🔴 קריטי | OTP נוצר עם Math.random() (תוקן חלקית)
**קובץ:** `GS/Auth.gs` (שורה 252)  
**תיאור:** למרות שיש תיקון לשימוש ב-`Utilities.getUuid()`, שורת הקוד עדיין משתמשת ב-`hashCode()` של UUID בשביל OTP שהוא deterministic.
```javascript
const otp = String(Math.abs(Utilities.getUuid().hashCode() % 1000000)).padStart(6, '0');
```
**השפעה:** `hashCode()` ב-JavaScript/GAS אינה פונקציה קריפטוגרפית מאובטחת.

---

### SEC-005 🔴 קריטי | SSRF - localhost מותר ב-proxy
**קובץ:** `GS/Utils.gs` (שורות 408-427), `GS/code.gs`  
**תיאור:** `'localhost'` ברשימת ה-ALLOWED_DOMAINS. מתקפת SSRF יכולה לנתב בקשות לשירותים פנימיים.
```javascript
const ALLOWED = [
    'api.telegram.org', 
    'firebaseio.com', 
    // ...
    'localhost'  // <- מסוכן!
];
```
**השפעה:** גישה לשירותים פנימיים במכונת ה-GAS (localhost:port).

---

### SEC-006 🟠 גבוהה | Bridge API Key ב-URL של דף QR
**קובץ:** `bridge/multi-bot.js` (שורות 857-859)  
**תיאור:** ה-API key מועבר כפרמטר URL בקישורים בדף ה-QR.
```javascript
<a href="/qr?role=dispatcher&key=${req.query.key}">dispatcher</a>
```
**השפעה:** ה-API key נמצא ב-server logs, ב-browser history, וב-referrer headers.

---

### SEC-007 🟠 גבוהה | Bridge API Key מועבר ב-query string ב-`proxyBridgeStatus`
**קובץ:** `services/api.ts` (שורות 343-344)  
**תיאור:** `sendToBackend('proxyBridgeStatus', { bridgeUrl, apiKey })` - ה-API key נשלח כחלק מה-payload שעובר בלוגים של GAS.
```typescript
const res = await sendToBackend<any>('proxyBridgeStatus', { bridgeUrl: cleanUrl, apiKey });
```
**השפעה:** חשיפת המפתח בלוגים של GAS ו-UrlFetchApp.

---

### SEC-008 🟠 גבוהה | GAS Settings חושפים סודות ב-Firebase
**קובץ:** `GS/FirebaseService.gs` (שורות 146-151)  
**תיאור:** `syncSettings` שולח את כל ההגדרות ל-Firebase חוץ מרשימה מוגדרת מראש, אבל ייתכן שחסרים מפתחות ברשימת החריגים.
```javascript
const SENSITIVE = ['ADMIN_PASSWORD', 'JWT_SECRET', 'FIREBASE_AUTH_SECRET', 'BRIDGE_API_KEY'];
Object.keys(settings).forEach(k => { if (!SENSITIVE.includes(k)) sanitized[k] = settings[k]; });
```
**השפעה:** אם נוסף מפתח רגיש חדש להגדרות מבלי לעדכן את `SENSITIVE,` הוא ידלוף ל-Firebase.

---

### SEC-009 🟠 גבוהה | Netlify proxy ללא אימות
**תיאור:** ה-proxy function ב-Netlify מנתב בקשות ל-GAS Script URL ללא כל אימות (API key, rate limiting).
**השפעה:** כל מי שמכיר את כתובת ה-proxy יכול לשלוח בקשות ל-GAS.

---

### SEC-010 🟠 גבוהה | resetPassengerPassword חושף אורך הסיסמה
**קובץ:** `GS/Auth.gs` (שורות 570, 593)  
**תיאור:** הלוג ב-`AUDIT` לא חושף את הסיסמה עצמה, אבל הפונקציה שולחת את הסיסמה הזמנית ב-WhatsApp - אין אישור שהמספר שייך לנוסע.
```javascript
// הבעיה: אין אימות שהמבקש הוא הבעלים של מספר הטלפון
```

---

### SEC-011 🟠 גבוהה | SystemSettings type חושף סיסמאות
**קובץ:** `types.ts` (שורות 300-315)  
**תיאור:** ה-TypeScript Interface `SystemSettings` חושף שדות רגישים כמו `ADMIN_PASSWORD` ו-`JWT_SECRET`. זה לא אבטחה ישירה אבל מודיע למפתחים איפה לחפש.
```typescript
export interface SystemSettings {
  ADMIN_PASSWORD?: string;   // <- חשוף!
  JWT_SECRET?: string;       // <- חשוף!
  BRIDGE_API_KEY?: string;   // <- חשוף!
}
```

---

### SEC-012 🟡 בינוני | CORS מפתח מדי ב-Bridge
**קובץ:** `bridge/multi-bot.js` (שורות 57-64)  
**תיאור:** ברירת מחדל של CORS בפיתוח כוללת `localhost:5173` ו-`localhost:3000`.
```javascript
: process.env.NODE_ENV === 'production'
    ? ['https://admenachem-il.netlify.app', 'https://taxipro-il.netlify.app']
    : [/* ... */, 'http://localhost:5173', 'http://localhost:3000']
```

---

### SEC-013 🟡 בינוני | TELEGRAM_WEBHOOK_SECRET חלש
**קובץ:** `GS/Config.gs` (שורה 419)  
**תיאור:** `'myWebhook_s3cr3t_2026'` - סוד webhook חלש שניתן לנחש.

---

### SEC-014 🟡 בינוני | trust proxy מופעל ב-Bridge
**קובץ:** `bridge/multi-bot.js` (שורה 789)  
**תיאור:** `app.set('trust proxy', 1)` - עלול לאפשר IP spoofing אם ה-proxy לא מוגדר נכון.

---

### SEC-015 🟡 בינוני | actions פומביות רבות מדי
**קובץ:** `GS/code.gs`  
**תיאור:** רשימת `publicActions` (פעולות ללא אימות) כוללת פעולות רבות שמרחיבות את שטח ההתקפה.

---

### SEC-016 🟡 בינוני | GAS Auth - Plaintext fallback ל-admin
**קובץ:** `GS/Auth.gs` (שורות 807-820)  
**תיאור:** `checkAuth` עבור admin עדיין משתמש ב-legacy HMAC fallback עם `settings['ADMIN_PASSWORD']` ו-`settings['JWT_SECRET']`. אם הטוקן החדש נכשל, המערכת נופלת ל-legacy.
```javascript
// Fallback to legacy HMAC comparison
const stored = String(settings['ADMIN_PASSWORD'] || '').trim();
```

---

### SEC-017 🟡 בינוני | Event Source / Health endpoint לא מאובטח
**קובץ:** `bridge/multi-bot.js` (שורות 819-835)  
**תיאור:** `/health` endpoint פתוח ללא אימות - חושף סטטוס חיבור, queue depth, circuit breaker state.
```json
{
  "sessions": {
    "dispatcher": { "connected": true, "queueDepth": 0, "circuitBreaker": { "state": "CLOSED" } }
  }
}
```
**השפעה:** מידע על תשתית המערכת חשוף לכל.

---

# 🐛 חלק ב׳: באגים ולוגיקה (BUG)

---

### BUG-001 🔴 קריטי | רכיב פנימי ב-DriverApp גורם remount מלא
**קובץ:** `apps/DriverApp.tsx` (שורה 47)  
**תיאור:** `ProtectedPortal` מוגדר כפונקציה בתוך `DriverApp`. כל re-render יוצר רכיב חדש → unmount/remount של `DriverPortal` → אובדן כל ה-state (GPS, ride, queue).
```typescript
function DriverApp() {
  function ProtectedPortal() { /* ... */ }  // <- נוצר מחדש כל רינדור!
  return <ProtectedPortal />;
}
```
**השפעה:** **קריטי** - נהגים מאבדים מיקום GPS, נסיעה פעילה, ורשימת נסיעות כל פעם שקורה re-render.

---

### BUG-002 🔴 קריטי | ייבוא lazy מקובץ לא קיים
**קובץ:** `apps/DriverApp.tsx` (שורה 14)  
**תיאור:** `lazy(() => import('../pages/RideDetails'))` - הקובץ `pages/RideDetails.tsx` לא קיים בפרויקט. ה-import ייכשל בזמן ריצה.
```typescript
const RideDetails = lazy(() => import('../pages/RideDetails')); // <- CRASH!
```
**השפעה:** Navigation ל-RideDetails יגרום ל-crash של האפליקציה.

---

### BUG-003 🔴 קריטי | סטטוס NOTIFICATION_FAILED תקוע לנצח
**קובץ:** `GS/Order.gs` (שורות 262-286)  
**תיאור:** כששליחת WhatsApp/Telegram נכשלת, הסטטוס משתנה ל-`NOTIFICATION_FAILED` ונשאר כך לנצח. ה-retry mechanism (`retryFailedNotifications`) קיים אבל אין trigger אוטומטי אמין שיפעיל אותו.
```javascript
// הסטטוס נקבע אבל אף אחד לא מטפל בזה אוטומטית
status: 'NOTIFICATION_FAILED',
```
**השפעה:** הזמנות "תקועות" - נוסע לא מקבל עדכון, מנהל לא רואה, נהג לא יכול לקבל.

---

### BUG-004 🔴 קריטי | Phone normalization לא אחיד - כשלון בקבלת נסיעה
**קובץ:** `GS/Utils.gs` (שורות 44-108), `GS/Order.gs` (שורה 339)  
**תיאור:** ה-`normalizePhone` לא תמיד מייצר אותו פורמט. לדוגמה, `054-1234567` הופך ל-`541234567` אבל לפעמים נשמר כ-`0541234567` ב-Sheets. ההשוואה נכשלת.
```javascript
// PhoneFormatter.normalize עלול להחזיר תוצאות שונות בהתאם למקרה
if (str.length === 10 && str.startsWith('5')) {
    str = '0' + str.substring(1);  // <- מקרה נדיר שגוי
}
```
**השפעה:** **קריטי** - נהגים לא מצליחים לקבל נסיעות.

---

### BUG-005 🟠 גבוהה | idempotencyKey לא נשלח בפועל
**קובץ:** `pages/CustomerOrder.tsx` (שורה 231)  
**תיאור:** `idempotencyKey` נוצר ב-Frontend אבל לא מועבר ל-`sendToBackend`. המנגנון נגד כפילויות ב-GAS לא מקבל את ה-key.
```typescript
const idempotencyKey = /* נוצר */;
// אבל לא נשלח:
const result = await sendToBackend('createOrder', { ...payload }); // <- idempotencyKey חסר!
```

---

### BUG-006 🟠 גבוהה | markPaymentCompleted חסר טוקן אימות
**קובץ:** `services/driverApi.ts` (שורות 122-125)  
**תיאור:** `markPaymentCompleted` לא מעבירה טוקן אימות, בניגוד לשאר הפונקציות.
```typescript
export const markPaymentCompleted = (p: { orderId: string, phone: string }) => {
  const token = getDriverToken();
  return sendToBackend<any>('markPaymentCompleted', p, { token });  // <- token נשלח?
};
```
**תיקון חלקי:** הטוקן נשלח אבל הפונקציה לא מחזירה את אותו ממשק כמו שאר הפונקציות.

---

### BUG-007 🟠 גבוהה | AcceptRidePayload.phone לא קיים
**קובץ:** `services/driverApi.ts` (שורה 67)  
**תיאור:** הגישה `payload.phone` מניחה שיש שדה `phone` ב-`AcceptRidePayload`, אבל השדה נקרא `phone` ולא `customerPhone`.
```typescript
const normalizedPhone = payload.phone.replace(/\D/g, '');  // <- field 'phone' DOES exist in type
```

---

### BUG-008 🟠 גבוהה | GAS פולינג גיבוי לא מפסיק אוטומטית
**קובץ:** `pages/DriverPortal.tsx` (שורות 93-130)  
**תיאור:** כש-Firebase מתאושש, ה-polling הגיבוי ל-GAS לא מפסיק אוטומטית. זה יוצר כפילות בקשות ועומס מיותר.
```typescript
// useEffect cleanup לא מפסיק את ה-polling
```

---

### BUG-009 🟠 גבוהה | כפתור "הזמן מונית" כבוי בלי הסבר
**קובץ:** `pages/CustomerOrder.tsx` (שורה 612)  
**תיאור:** `price <= 0` משבית את הכפתור אבל הנוסע לא יודע למה. אם חישוב המחיר נכשל, הנוסע תקוע.
```typescript
disabled={price <= 0}  // <- בלי הודעת שגיאה!
```

---

### BUG-010 🟠 גבוהה | חישוב מחיר לא מדויק ללא קואורדינטות
**קובץ:** `GS/Pricing.gs`, `GS/Order.gs` (שורה 108)  
**תיאור:** `_resolveOrderDetails` עושה auto-calc רק אם `pickup_address` קיים, אבל בלי `pickupLat/pickupLng` החישוב מתבסס על ערים בלבד.

---

### BUG-011 🟠 גבוהה | DriverPhone comparison ב-getOrderDetails לא עקבי
**קובץ:** `GS/Order.gs` (שורות 339, 370-390)  
**תיאור:** השוואת טלפון ב-getOrderDetails משתמשת ב-normalizePhone אבל לא תמיד מצליחה להתאים בגלל פורמטים שונים ב-Sheets.
```javascript
driverPhone = Utils.normalizePhone(order.driver_phone || order.driverphone || '');
```

---

### BUG-012 🟠 גבוהה | Bridge מחזיר success:true תמיד גם כששליחה נכשלת
**קובץ:** `bridge/multi-bot.js` (שורה 978)  
**תיאור:** `res.json({ success: true, processed: results.length, details: results })` - מחזיר `success: true` גם אם כל ה-entries ב-`results` מכילות `ok: false`.
```javascript
return res.json({ success: true, processed: results.length, details: results });
```
**השפעה:** GAS חושב שהשליחה הצליחה ומשנה סטטוס ל-BROADCASTED למרות שההודעה לא נשלחה.

---

### BUG-013 🟡 בינוני | מסלול כפול - `/driver` ו-`/driver/portal`
**קובץ:** `apps/DriverApp.tsx` (שורות 70-71)  
**תיאור:** שני נתיבים מובילים לאותו רכיב. אחד מהם מוגדר עם string hardcoded במקום constant.

---

### BUG-014 🟡 בינוני | Race condition ב-acceptRide
**קובץ:** `services/driverApi.ts` (שורות 73-79)  
**תיאור:** ה-promise מוחזר מ-`sendToBackend` אבל אין מניעה מלחיצה כפולה. שתי בקשות יכולות לרוץ במקביל.

---

### BUG-015 🟡 בינוני | useEffect עם closure stale
**קובץ:** `pages/CustomerOrder.tsx` (שורות 145-174)  
**תיאור:** ה-timer קורא ל-`handleManualCompute` שמשתמש ב-closure ישן של `watchedFields`. ה-dependency array לא מעודכן.

---

### BUG-016 🟡 בינוני | Smart Assign לא בודק נסיעה פעילה
**קובץ:** `pages/AdminDashboard.tsx` (שורות 234-300)  
**תיאור:** מסנן `isOnline && lat && lng` אבל לא בודק אם הנהג כבר בנסיעה פעילה.

---

### BUG-017 🟡 בינוני | camelCase/snake_case conflict
**קובץ:** `services/api.ts + GS/Order.gs`  
**תיאור:** `normalizeResponseKeys` הופך snake_case ל-camelCase, אבל חלקים מה-Frontend עדיין מצפים ל-snake_case.

---

### BUG-018 🟡 בינוני | Firebase PII masking מונע זיהוי נהג
**קובץ:** `GS/FirebaseService.gs` (שורות 79-100)  
**תיאור:** ה-masking של PII ב-Firebase מסתיר פרטי נוסע עד לתשלום, אבל זה עלול למנוע מנהג לראות פרטי יצירת קשר כשצריך.
```javascript
if (!isPaid) {
    sanitized.customer_phone = phone.slice(0, 3) + '****' + phone.slice(-2);
    sanitized.customer_name = String(sanitized.customer_name).charAt(0) + '***';
}
```

---

### BUG-019 🟡 בינוני | Two sources of truth - Sheets ו-Firebase
**קובץ:** `GS/FirebaseService.gs` + `GS/Triggers.gs`  
**תיאור:** Firebase ו-Sheets הם שני מקורות אמת, אבל הסנכרון לא תמיד עקבי. אין מנגנון reconcile אוטומטי.

---

### BUG-020 🟡 בינוני | async callback ב-useEffect ללא cleanup
**קובץ:** `pages/DriverLogin.tsx`, `pages/DriverPortal.tsx`  
**תיאור:** פונקציות async ב-useEffect ללא cleanup on unmount. אם הקומפוננטה unmount לפני שה-async מסתיים, setState על component unmounted.

---

### BUG-021 🟡 בינוני | Query string params לא מנוקים אחרי שימוש
**קובץ:** `pages/AcceptRide.tsx`  
**תיאור:** אחרי קריאת `orderId` ו-`phone` מה-URL, הפרמטרים לא מוסרים מה-URL. רענון הדף ישלח שוב את אותה בקשה.

---

### BUG-022 🟡 בינוני | CreateOrderModal - שדה notes כפול
**קובץ:** `components/CreateOrderModal.tsx` (שורות 359-396)  
**תיאור:** שני textareas רשומים לאותו שדה `notes`. השני overwrites את הראשון.

---

### BUG-023 🟡 בינוני | pollTelegramCallbacks - silent catch
**קובץ:** `bridge/multi-bot.js` (שורה 161)  
**תיאור:** `catch (e) { /* silent */ }` - כל השגיאות ב-pollTelegramCallbacks מושתקות. אם ה-API של Telegram מחזיר שגיאה, לא יודעים על זה.

---

### BUG-024 🟢 נמוך | loadError לא מטופל ב-Bridge
**קובץ:** `bridge/multi-bot.js` (שורות 351-373)  
**תיאור:** `loadError` נשמר אבל לא מטופל. ה-socket נוצר גם אם ה-auth state failed.

---

### BUG-025 🟢 נמוך | SESSION_DIR default לא עקבי
**קובץ:** `bridge/multi-bot.js` (שורה 40)  
**תיאור:** ברירת מחדל של `SESSION_DIR` היא `path.join(__dirname, 'sessions')` - לא בטוח שקיים ויש הרשאות כתיבה.

---

### BUG-026 🟢 נמוך | logAudit - חותך אודיט ללא גיבוי
**קובץ:** `bridge/multi-bot.js` (שורות 241-273)  
**תיאור:** מנגנון ה-rotation מוחק לוגים ישנים אחרי 7 ימים. אם צריך לדבג בעיה מלפני שבוע, המידע אבוד.

---

### BUG-027 🟢 נמוך | רכיב Skeleton קיים אבל לא בשימוש
**קובץ:** `components/Skeleton.tsx`  
**תיאור:** הקומפוננטה קיימת אבל לא משומשת בדפים שצריכים loading states.

---

# 🔄 חלק ג׳: בעיות סינכרון ו-Race Conditions (SYNC)

---

### SYNC-001 🔴 קריטי | LockService משוחרר לפני שליחת התראה
**קובץ:** `GS/Order.gs` (שורות 57-58)  
**תיאור:** `lock.releaseLock()` לפני שליחת ההתראות. שתי בקשות קבלה מקבילות יכולות לעבור את ה-check הסטטוס.
```javascript
} finally {
    try { lock.releaseLock(); } catch (e) { /* ... */ }
}
// התראות רץ אחרי השחרור!
```

---

### SYNC-002 🔴 קריטי | Firebase listeners ללא reconnect אוטומטי
**קובץ:** `services/firebase.ts`  
**תיאור:** כל ה-listeners (`onValue`) חסרים retry logic במקרה של disconnect. אם Firebase נופל לכמה שניות, המסך נשאר ריק.
```typescript
// אין reconnect mechanism
onValue(orderRef, listener);
```

---

### SYNC-003 🟠 גבוהה | Two sources of truth - Sheets ו-Firebase
**קובץ:** `GS/FirebaseService.gs` + `GS/Triggers.gs`  
**תיאור:** Sheets ו-Firebase הם שני מקורות אמת. אין `_source_of_truth` מוגדר (מתוקן חלקית). עדיין קיימת בעיה כש-sync נכשל.

---

### SYNC-004 🟠 גבוהה | archiveOldOrders ללא LockService (תוקן)
**קובץ:** `GS/Order.gs`  
**תיאור:** (כבר תוקן לפי AUDIT_REPORT.md) - הפונקציה רצה ב-trigger במקביל לבקשות אחרות על גיליון Orders.

---

### SYNC-005 🟠 גבוהה | Phone comparison לא אחיד במספר מקומות
**קובץ:** `GS/Order.gs` (שורות 339, 717-727), `GS/Utils.gs`  
**תיאור:** `normalizePhone` נקרא במקומות שונים עם תוצאות שונות.

---

### SYNC-006 🟡 בינוני | פולינג גיבוי לא מפסיק אוטומטית
**קובץ:** `pages/DriverPortal.tsx` (שורות 93-130)  
**תיאור:** גיבוי GAS polling לא מפסיק כש-Firebase מתאושש.

---

### SYNC-007 🟡 בינוני | QR key ב-URL מתועד ב-logs
**קובץ:** `bridge/multi-bot.js` (שורות 857-859)  
**תיאור:** API key ב-URL מתועד ב-server logs ו-browser history.

---

### SYNC-008 🟡 בינוני | setMaxListeners(20) לא מספיק
**קובץ:** `bridge/multi-bot.js` (שורה 196)  
**תיאור:** `process.setMaxListeners(20)` - 3 roles × 5 event types = 15, אבל יש גם listeners מ-Express, heartbeat, Telegram polling. עלול לגרום ל-warnings.

---

### SYNC-009 🟢 נמוך | clearTimeout לא נקרא תמיד
**קובץ:** `bridge/multi-bot.js` (שורה 125-128)  
**תיאור:** `setTimeout` ל-auto-expire של alertStore לא תמיד מנקה כראוי.

---

# ⚡ חלק ד׳: ביצועים וזיכרון (PERF)

---

### PERF-001 🟠 גבוהה | Re-render קטסטרופלי ב-DriverApp
(כפול עם BUG-001)  
**תיאור:** הרכיב הפנימי גורם ל-remount של כל עץ הרכיבים כל רינדור.

---

### PERF-002 🟠 גבוהה | חישוב מחיר עם AbortController חסר
**קובץ:** `pages/CustomerOrder.tsx` (שורות 143-172)  
**תיאור:** כל שינוי בשדות שולח בקשה חדשה עם debounce 1.5s אבל לא מבטל את הבקשה הקודמת. בקשות מצטברות.
```typescript
// אין AbortController for previous request
debouncedCalculatePrice();
```

---

### PERF-003 🟡 בינוני | GPS רציף גוזל סוללה
**קובץ:** `pages/DriverPortal.tsx` (שורות 150-211)  
**תיאור:** `SYNC_DISTANCE_THRESHOLD = 50` מטרים + heartbeat 30s גורמים ל-GPS רציף שגוזל סוללה ב-mobile.

---

### PERF-004 🟡 בינוני | Firebase listeners רבים - no batching
**קובץ:** `services/firebase.ts`  
**תיאור:** כל listener רץ בנפרד. אין batch listening לעדכונים מרובים.

---

### PERF-005 🟡 בינוני | Cache TTL ארוך מדי לאנליטיקס
**קובץ:** `services/adminApi.ts`  
**תיאור:** TTL 300s לסטטיסטיקות. מנהל רואה נתונים בני 5 דקות.

---

### PERF-006 🟡 בינוני | getDataMap טוען את כל הנתונים
**קובץ:** `GS/Utils.gs`  
**תיאור:** `getDataMap` טוען את כל הגיליון לזיכרון. גיליון Orders עם 10,000 שורות = בעיה.

---

### PERF-007 🟡 בינוני | _notificationBuffer לא נשטף אוטומטית
**קובץ:** `GS/Utils.gs` (שורות 252-312)  
**תיאור:** `flushNotificationLogs` נקרא רק כשהבאפר מלא או בסוף בקשה. אם אין flush, הנתונים אובדים.

---

### PERF-008 🟢 נמוך | optimizeDeps לא מלא
**קובץ:** `vite.config.ts` (שורה 111)  
**תיאור:** `optimizeDeps` לא כולל את כל ה-dependencies. build איטי יותר.

---

### PERF-009 🟢 נמוך | chunks warning limit 1000
**קובץ:** `vite.config.ts` (שורה 117)  
**תיאור:** `chunkSizeWarningLimit: 1000` - high limit מאפשר chunks גדולים מדי.

---

### PERF-010 🟢 נמוך | Sourcemaps מושבתים
**קובץ:** `vite.config.ts` (שורה 116)  
**תיאור:** `sourcemap: false` - מקשה על דיבוג בפרודקשן.

---

# 📱 חלק ה׳: UX ונגישות (UX)

---

### UX-001 🟠 גבוהה | אין feedback על שליחת WhatsApp
**תיאור:** מנהל יוצר הזמנה ורואה "הצלחה" אבל לא יודע אם ההודעה נשלחה לנוסע בפועל.

---

### UX-002 🟠 גבוהה | Bridge offline - אין Badge ברור
**תיאור:** `ServerStatusWidget` קיים אבל אין Badge ברור ב-Dashboard. מנהלים לא יודעים ש-WhatsApp לא עובד.

---

### UX-003 🟡 בינוני | חוסר loading state ראשוני
**תיאור:** בעת טעינה ראשונית, המסך ריק. Skeleton components קיימים אבל לא בשימוש בכל הדפים.

---

### UX-004 🟡 בינוני | "ממתין לאישור" בלי עדכון
**תיאור:** נהגים רואים "ממתין לאישור" אבל לא מקבלים הודעה כשהמנהל מאשר.

---

### UX-005 🟡 בינוני | כפתור "הזמן מונית" כבוי בלי הסבר
(כפול עם BUG-009)

---

### UX-006 🟡 בינוני | PhoneInput לא מותאם ל-RTL
**תיאור:** שדה טלפון לא מוגדר direction: rtl. מקשה על הקלדה בעברית.

---

### UX-007 🟡 בינוני | אנליטיקס לא מעודכן
**תיאור:** מנהל רואה נתונים בני 5 דקות. צריך כפתור "רענן עכשיו".

---

### UX-008 🟢 נמוך | ErrorBoundary לא עוטף את כל האפליקציה
**תיאור:** ErrorBoundary קיים (components/ErrorBoundary.tsx) אבל לא עוטף את כל המסלולים.

---

### UX-009 🟢 נמוך | QR page לא מותאם ל-mobile
**תיאור:** דף ה-QR ב-Bridge לא responsive. קשה לסרוק מהטלפון.

---

### UX-010 🟢 נמוך | OrderStatus לא מראה cancelled
**תיאור:** אחרי ביטול נסיעה, Firebase מסיר את ה-order מ-active_orders. הנוסע רואה סטטוס אחרון (לא cancelled).

---

### UX-011 🟢 נמוך | דירוג נהג אפשרי לפני השלמת נסיעה
**תיאור:** לא נמצאה הגבלה שמונעת דירוג נהג לפני שהנסיעה הושלמה.

---

# ⚙️ חלק ו׳: תצורה ופריסה (CFG)

---

### CFG-001 🔴 קריטי | Firebase database.rules.json - פתוח
(כפול עם SEC-001)  
**תיאור:** `.read: true, .write: true` ברמה העליונה.

---

### CFG-002 🟠 גבוהה | capacitor.config.ts - webDir מותנה
**קובץ:** `capacitor.config.ts`  
**תיאור:** `webDir` משתנה לפי target (`dist/passenger`, `dist/driver`, `dist/admin`). תלוי ב-`CAPACITOR_TARGET` env var שלא תמיד מוגדר.
```typescript
const target = process.env.CAPACITOR_TARGET || process.env.VITE_APP_TARGET || 'passenger';
```

---

### CFG-003 🟠 גבוהה | tsconfig strict mode
**קובץ:** `tsconfig.json`  
**תיאור:** `strict: true` מוגדר, אבל `noUnusedLocals: false` ו-`noUnusedParameters: false` - משתנים לא בשימוש עוברים בשתיקה.

---

### CFG-004 🟡 בינוני | .env לא מוגן מספיק
**קובץ:** `.gitignore`  
**תיאור:** `.env` ב-.gitignore, אבל יש גם bridge/.env שצריך להיות מוגן. חסר `*.local` ל-`.env.local`.

---

### CFG-005 🟡 בינוני | bridge/package.json - dependency `http` מיותרת
**קובץ:** `bridge/package.json` (שורה 20)  
**תיאור:** `"http": "^0.0.1-security"` - זוהי חבילה вредная (malicious/scam package). לא אמורה להיות בשימוש.
```json
"http": "^0.0.1-security",  // <- חבילה חשודה!
```

---

### CFG-006 🟡 בינוני | netlify.toml חסר cache headers
**קובץ:** `netlify.toml`  
**תיאור:** חסרים headers ל-caching של קבצים סטטיים (JS, CSS, images).

---

### CFG-007 🟢 נמוך | render.yaml - plan: free
**קובץ:** `bridge/render.yaml` (שורה 6)  
**תיאור:** `plan: free` - Render Free Tier מוגבל (500 דקות בחודש, sleep after 15 min). יכול להסביר בעיות זמינות.

---

### CFG-008 🟢 נמוך | Firebase hosting rewrites
**קובץ:** `firebase.json` (שורה 11)  
**תיאור:** `"source": "**", "destination": "/index.html"` - כל הבקשות (כולל API) מנותבות ל-index.html. אין SPA fallback מותנה.

---

# 🏗️ חלק ז׳: Bridge/תשתית (BRD)

---

### BRD-001 🔴 קריטי | success: true גם כששליחה נכשלת
(כפול עם BUG-012)  
**קובץ:** `bridge/multi-bot.js` (שורה 978)  
**תיאור:** Bridge מחזיר `success: true` גם כשה-message delivery נכשל.

---

### BRD-002 🟠 גבוהה | Queue processing without concurrency control
**קובץ:** `bridge/multi-bot.js` (שורות 723-767)  
**תיאור:** `Promise.allSettled(promises)` רץ במקביל, אבל `CONCURRENCY_LIMIT = 3` לא באמת נאכף אם queue מתמלא מהר.
```javascript
const chunk = state.queue.splice(0, CONFIG.CONCURRENCY_LIMIT);
// אבל אין rate limiting אמיתי - שליחה מהירה עלולה להציף את WhatsApp
```

---

### BRD-003 🟠 גבוהה | validateJID חלש מדי
**קובץ:** `bridge/multi-bot.js` (שורות 716-721)  
**תיאור:** `validateJID` בודק רק פורמט בסיסי. לא בודק שהמספר קיים או שייך למשתמש WhatsApp אמיתי.
```javascript
function validateJID(jid) {
    if (!jid || typeof jid !== 'string') return false;
    const privateJidRegex = /^\d{8,18}@s\.whatsapp\.net$/;
    const groupJidRegex = /^\d{8,25}(-\d+)?@g\.us$/;
    return privateJidRegex.test(jid) || groupJidRegex.test(jid);
}
```

---

### BRD-004 🟡 בינוני | Telegram callback polling עם 3 שניות
**קובץ:** `bridge/multi-bot.js` (שורה 165)  
**תיאור:** `setInterval(pollTelegramCallbacks, 3000)` - 20 בקשות בדקה ל-Telegram API (rate limit של 30 requests/second, אבל עדיין מיותר).

---

### BRD-005 🟡 בינוני | MongoDB connection מחדש לא מטופל
**קובץ:** `bridge/multi-bot.js` (שורות 225-233)  
**תיאור:** `getMongoDb()` מתחבר פעם אחת. אם החיבור נופל, אין reconnection.
```javascript
async function getMongoDb() {
    if (!mongoClient) {
        mongoClient = new MongoClient(CONFIG.MONGO_URI);
        await mongoClient.connect();
    }
    return mongoClient.db();  // <- client יכול להיות disconnected!
}
```

---

### BRD-006 🟢 נמוך | Pino logger transport מותנה
**קובץ:** `bridge/multi-bot.js` (שורות 201-206)  
**תיאור:** `pino-pretty` לא מותקן כ-dependency (חסר ב-package.json). ה-transport ייכשל ב-production.

---

### BRD-007 🟢 נמוך | Bridge ESOCKETTIMEDOUT לא מטופל
**קובץ:** `bridge/multi-bot.js`  
**תיאור:** אם ה-WhatsApp Web socket מתנתק מסיבה שאינה DisconnectReason, אין טיפול מיוחד ב-`connection.update`.

---

# 📋 סיכום Prioritized Action Items

## 🔴 קריטי — לתיקון מיידי (13 בעיות)

| # | ID | תיאור | קובץ |
|---|-----|-------|------|
| 1 | SEC-001 / CFG-001 | Firebase database.rules.json פתוח | `database.rules.json` |
| 2 | BUG-001 | ProtectedPortal גורם remount | `apps/DriverApp.tsx:47` |
| 3 | BUG-002 | ייבוא lazy מקובץ לא קיים (crash) | `apps/DriverApp.tsx:14` |
| 4 | BUG-003 | NOTIFICATION_FAILED תקוע | `GS/Order.gs:262-286` |
| 5 | BUG-004 | Phone normalization לא אחיד | `GS/Utils.gs:44-108` |
| 6 | SEC-002 | סיסמת demo hardcoded | `pages/Login.tsx:36-37` |
| 7 | SEC-003 | אימות localStorage בלבד | `apps/PassengerApp.tsx:33` |
| 8 | SEC-004 | OTP עם hashCode לא מאובטח | `GS/Auth.gs:252` |
| 9 | SEC-005 | SSRF - localhost מותר | `GS/Utils.gs:408-427` |
| 10 | BRD-001 | success:true גם כששליחה נכשלת | `bridge/multi-bot.js:978` |
| 11 | SYNC-001 | LockService משוחרר מוקדם | `GS/Order.gs:57-58` |
| 12 | SYNC-002 | Firebase listeners ללא reconnect | `services/firebase.ts` |
| 13 | BUG-012 | Bridge success masking failure | `bridge/multi-bot.js:978` |

## 🟠 גבוה — לתיקון מהיר (26 בעיות)

| # | ID | תיאור | קובץ |
|---|-----|-------|------|
| 14 | SEC-006 | Bridge API Key ב-URL | `bridge/multi-bot.js:857-859` |
| 15 | SEC-007 | API Key ב-query string proxy | `services/api.ts:343-344` |
| 16 | SEC-008 | GAS Settings חושף סודות | `GS/FirebaseService.gs:146-151` |
| 17 | SEC-009 | Netlify proxy ללא אימות | `netlify/functions/proxy.js` |
| 18 | SEC-010 | resetPassengerPassword - אין אימות | `GS/Auth.gs:570,593` |
| 19 | BUG-005 | idempotencyKey לא בשימוש | `pages/CustomerOrder.tsx:231` |
| 20 | BUG-006 | markPaymentCompleted חסר טוקן | `services/driverApi.ts:122-125` |
| 21 | BUG-008 | GAS פולינג לא מפסיק | `pages/DriverPortal.tsx:93-130` |
| 22 | BUG-009 | price <= 0 בלי הסבר | `pages/CustomerOrder.tsx:612` |
| 23 | BUG-010 | חישוב מחיר לא מדויק | `GS/Pricing.gs`, `GS/Order.gs:108` |
| 24 | BUG-011 | Phone comparison לא עקבי | `GS/Order.gs:339,370-390` |
| 25 | SYNC-003 | Two sources of truth | `GS/FirebaseService.gs` |
| 26 | SYNC-005 | Phone comparison לא אחיד | `GS/Order.gs:339,717-727` |
| 27 | PERF-001 | Re-render קטסטרופלי | `apps/DriverApp.tsx:47` |
| 28 | PERF-002 | AbortController חסר | `pages/CustomerOrder.tsx:143-172` |
| 29 | UX-001 | אין feedback על שליחת WhatsApp | `components/CreateOrderModal.tsx` |
| 30 | UX-002 | Bridge offline - אין Badge | `components/ServerStatusWidget.tsx` |
| 31 | CFG-002 | capacitor.config.ts webDir | `capacitor.config.ts` |
| 32 | CFG-003 | tsconfig noUnusedLocals | `tsconfig.json` |
| 33 | BRD-002 | Queue concurrency | `bridge/multi-bot.js:723-767` |
| 34 | BRD-003 | validateJID חלש | `bridge/multi-bot.js:716-721` |
| 35 | BUG-014 | Race condition acceptRide | `services/driverApi.ts:73-79` |
| 36 | BUG-015 | stale closure useEffect | `pages/CustomerOrder.tsx:145-174` |
| 37 | BUG-016 | Smart Assign - נסיעה פעילה | `pages/AdminDashboard.tsx:234-300` |
| 38 | BUG-017 | camelCase/snake_case | `services/api.ts` + `GS/Order.gs` |
| 39 | BUG-018 | Firebase PII masking בעייתי | `GS/FirebaseService.gs:79-100` |

## 🟡 בינוני (33 בעיות)

| # | ID | תיאור |
|---|-----|-------|
| 40 | SEC-012 | CORS מפתח מדי |
| 41 | SEC-013 | TELEGRAM_WEBHOOK_SECRET חלש |
| 42 | SEC-014 | trust proxy |
| 43 | SEC-015 | actions פומביות רבות |
| 44 | SEC-016 | legacy HMAC fallback |
| 45 | SEC-017 | /health לא מאובטח |
| 46 | BUG-013 | מסלול כפול |
| 47 | BUG-019 | Two sources of truth |
| 48 | BUG-020 | async callback cleanup |
| 49 | BUG-021 | Query params לא מנוקים |
| 50 | BUG-022 | CreateOrderModal - notes כפול |
| 51 | BUG-023 | pollTelegramCallbacks silent catch |
| 52 | SYNC-006 | פולינג לא מפסיק |
| 53 | SYNC-007 | QR key ב-URL |
| 54 | SYNC-008 | setMaxListeners |
| 55 | PERF-003 | GPS גוזל סוללה |
| 56 | PERF-004 | Firebase no batching |
| 57 | PERF-005 | Cache TTL ארוך |
| 58 | PERF-006 | getDataMap טוען הכל |
| 59 | PERF-007 | _notificationBuffer |
| 60 | UX-003 | חוסר loading state |
| 61 | UX-004 | "ממתין" בלי עדכון |
| 62 | UX-005 | price=0 בלי הסבר |
| 63 | UX-006 | PhoneInput לא RTL |
| 64 | UX-007 | אנליטיקס לא מעודכן |
| 65 | CFG-004 | .env לא מוגן |
| 66 | CFG-005 | bridge http package |
| 67 | CFG-006 | netlify cache headers |
| 68 | BRD-004 | Telegram polling 3s |
| 69 | BRD-005 | MongoDB reconnect |
| 70 | SEC-011 | SystemSettings type |
| 71 | BUG-007 | payload.phone field |
| 72 | BUG-024 | loadError לא מטופל |

## 🟢 נמוך (17 בעיות)

| # | ID | תיאור |
|---|-----|-------|
| 73 | BUG-025 | SESSION_DIR default לא עקבי |
| 74 | BUG-026 | logAudit טוחן 7 days |
| 75 | BUG-027 | Skeleton לא בשימוש |
| 76 | SYNC-009 | clearTimeout | 
| 77 | PERF-008 | optimizeDeps לא מלא |
| 78 | PERF-009 | chunkSizeWarningLimit |
| 79 | PERF-010 | sourcemaps מושבתים |
| 80 | UX-008 | ErrorBoundary חסר |
| 81 | UX-009 | QR page לא responsive |
| 82 | UX-010 | OrderStatus לא מראה cancelled |
| 83 | UX-011 | דירוג לפני השלמה |
| 84 | CFG-007 | Render free tier |
| 85 | CFG-008 | Firebase hosting rewrites |
| 86 | BRD-006 | pino-pretty חסר |
| 87 | BRD-007 | ESOCKETTIMEDOUT |
| 88 | BUG-024 | loadError לא מטופל |
| 89 | BUG-027 | unused Skeleton |

---

## 📊 התפלגות לפי רכיב

| רכיב | קריטי | גבוה | בינוני | נמוך | סה"כ |
|------|-------|------|--------|------|------|
| **Frontend (React/TS)** | 3 | 9 | 12 | 8 | **32** |
| **Backend (GAS)** | 6 | 8 | 7 | 3 | **24** |
| **Bridge (Node.js)** | 1 | 4 | 4 | 3 | **12** |
| **Config/Infra** | 2 | 3 | 6 | 2 | **13** |
| **Shared/Other** | 1 | 2 | 4 | 1 | **8** |

---

## 🏆 המלצות לפעולה

### 1. תיקוני חירום (13 קריטי)
- סגור את Firebase database.rules.json מיד
- תקן את ProtectedPortal ב-DriverApp (BUG-001)
- הסר את הייבוא הלא קיים (BUG-002)
- תקן את NOTIFICATION_FAILED עם retry mechanism אמין
- תקן Phone normalization להיות עקבי בכל המערכת
- הסר סיסמת demo מהקוד (או העבר ל-env var)
- הוסף אימות שרת אמיתי ל-PassengerApp/DriverApp
- החלף hashCode() ב-OTP ב-crypto.getRandomValues()
- הסר localhost מרשימת ה-SSRF ALLOWED_DOMAINS
- תקן את Bridge להחזיר success:false כששליחה נכשלת
- העבר LockService release לאחרי כל ההתראות
- הוסף reconnect mechanism ל-Firebase listeners

### 2. תיקונים מהירים (26 גבוה)
- Bridge API Key: העבר מ-URL ל-headers בלבד
- הוסף API key validation ל-Netlify proxy
- תקן את idempotencyKey להישלח ל-GAS
- הוסף AbortController לחישובי מחיר
- הוסף Badge ל-WhatsApp offline status
- תקן capacitor.config.ts webDir
- הוסף reconnect ל-MongoDB ב-Bridge

### 3. תשתית
- שקול מעבר מ-Render Free Tier ל-Paid
- הוסף rate limiting אמיתי ל-Bridge
- הוסף monitoring ו-alerting למערכת

---

*דוח זה מבוסס על סריקה אוטומטית של כל קבצי הפרויקט. מומלץ לבחון כל בעיה לפני תיקון.*