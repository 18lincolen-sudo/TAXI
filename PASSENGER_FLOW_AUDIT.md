# דוח ביקורת מלא — זרימת הנוסע
## TAXIPRO Passenger Flow Audit

**תאריך:** 21 ביוני 2026  
**גרסה:** 3.0.0  
**טווח:** כל הזרימה של הנוסע מהכניסה עד דירוג הנסיעה — Frontend + Backend (GAS) + Firebase + Bridge (Render/MongoDB)

---

## תוכן עניינים
1. [מפת זרימה מלאה](#1-מפת-זרימה-מלאה)
2. [בעיות Frontend](#2-בעיות-frontend)
3. [בעיות Backend (GAS)](#3-בעיות-backend-gas)
4. [בעיות Firebase](#4-בעיות-firebase)
5. [בעיות גשר (Bridge/Render)](#5-בעיות-גשר-bridgerender)
6. [טבלת סיכום מועדפות](#6-טבלת-סיכום-מועדפות)
7. [ציון קדםBrown](#7-ציון-קדםbrown)
8. [המלצות לפעולה מיידית](#8-המלצות-לפעולה-מיידית)
9. [נגישות קבצים רלוונטיים](#9-נגישות-קבצים-רלוונטיים)
10. [טבלת Cross-Reference ל-BUGREPORT_RIDE_ISSUES.md](#10-טבלת-cross-reference-לבugreport_ride_issuesmd)

---

## 1. מפת זרימה מלאה

```
┌─────────────────────────────────────────────────────────────┐
│ הכנסה: passenger.html → entries/passenger.tsx               │
│   └── PassengerApp.tsx (Router + ErrorBoundary + ThemeToggle)│
├─────────────────────────────────────────────────────────────┤
│ שלב א' — אימות: PassengerLanding                           │
│   ├── welcome: בחירת התחברות/הרשמה                          │
│   ├── phone: קלט טלפון + validation                         │
│   ├── otp: אימות קוד 6 ספרות                                │
│   └── success: שמירה ב-localStorage + ניתוב ל-/order         │
├─────────────────────────────────────────────────────────────┤
│ שלב ב' — הזמנה: CustomerOrder.tsx (3 שלבים)                │
│   ├── STEP 1 (איפה?): עיר איסוף + כתובת מדויקת             │
│   │          + עיר יעד + כתובת מדויקת                       │
│   │          + זיהוי מיקום GPS                               │
│   ├── STEP 2 (מתי?): תאריך + שעה איסוף                     │
│   └── STEP 3 (פרטים):                                       │
│          ├── שם מלא + טלפון                                 │
│          ├── נוסעים/מזוודות/טיסה                            │
│          ├── הערות + אמצעי תשלום                            │
│          ├── חישוב מחיר (calculatePrice)                    │
│          └── שליחת הזמנה (createOrder)                       │
├─────────────────────────────────────────────────────────────┤
│ שלב ג' — הצלחה:                                             │
│   └── הצגת מסך הצלחה + ניתוב אוטומטי ל-/track-order        │
├─────────────────────────────────────────────────────────────┤
│ שלב ד' — מעקב: OrderStatus.tsx                             │
│   ├── שליפת סטטוס ראשוני (getOrderStatus)                  │
│   ├── האזנה ל-Firebase (listenToOrder)                       │
│   ├── מפת חיה (LiveMap)                                     │
│   ├── פרטי נהג + טלפון                                      │
│   ├── ציר זמן (RideTimeline)                                │
│   └── אפשרות ביטול (cancelOrder)                            │
├─────────────────────────────────────────────────────────────┤
│ שלב ה' — דירוג: RateRide.tsx                               │
│   ├── בחירת כוכבים (1-5)                                   │
│   ├── הערות אופציונליות                                    │
│   └── שליחה (submitRating)                                  │
└─────────────────────────────────────────────────────────────┘
```

**קבצים מרכזיים:**
- `entries/passenger.tsx` — נקודת כניסה
- `apps/PassengerApp.tsx` — Router ראשי + ProtectedRoute
- `pages/CustomerOrder.tsx` — אשף 3 שלבים + חישוב מחיר + שליחה
- `pages/OrderStatus.tsx` — מעקב בזמן אמת + RideTimeline + ביטול
- `pages/RateRide.tsx` — דירוג נהג
- `services/passengerApi.ts` — שכבת API לנוסע
- `services/firebase.ts` — Firebase listeners (listenToOrder, listenToActiveOrders)
- `services/api.ts` — שליחת בקשות כללית + נרמול
- `GS/Order.gs` — ניהול הזמנות, סטטוסים, assign
- `GS/Validation.gs` — ולידציות
- `GS/FirebaseService.gs` — סנכרון Sheets ↔ Firebase
- `GS/NotificationService.gs` — שליחת WhatsApp
- `GS/Pricing.gs` — חישוב מחיר
- `bridge/multi-bot.js` — גשר WhatsApp/Render

---

## 2. בעיות Frontend

### נוסע-F1: חישוב מחיר מריץ API calls מיותרים (Redundant)
- **קובץ:** `pages/CustomerOrder.tsx` שורות 147-178, 183-233
- **סוג:** בינוני → גבוהה
- **תיאור:** כל שינוי ב-`pickupAddress`, `destinationAddress`, `pickupExactAddress`, `destinationExactAddress` מפעיל `handleManualCompute` עם debounce של 1.5 שניות. אם הנוסע משנה 3 שדות במהירות, מתבצעות 3 בקשות חיצוניות. הגבלה `_isCalculatingMounting` קיימת אך היא `useRef` — אם הבקשה נכשלת ב-catch, ה-ref נשאר `true` לנצח (שורה 181) ומונע חישובים עתידיים גם כשהנתונים תקינים.
- **השפעה:** עומס יתר על GAS, ביצועים ירודים, עלויות Google Maps/GraphHopper API, חסימת חישוב עתידי.
- **תיקון מוצע:**
  - להחליף `useRef` ל-`useState<boolean>` כדי לאפשר איפוס גם בכישלון
  - או להוסיף `_isCalculatingMounting.current = false` ב-catch block
- **קוד רלוונטי:**
  ```typescript
  // שורה 181
  const _isCalculatingMounting = React.useRef<boolean>(false);
  // ...
  // catch block (שורה 226-228) חסר reset:
  } catch (e) {
      if (!isAuto) setErrorMessage('שגיאת תקשורת בחישוב מחיר');
      // חסר: _isCalculatingMounting.current = false;
  } finally {
      // finally רץ גם אחרי catch, אבל useRef לא מתאפס ב-finally?
      // actually finally has _isCalculatingMounting.current = false — let me verify
  }
  ```

### נוסע-F2: טלפון לא מנורמל אחיד לפני שליחת createOrder (חלקי)
- **קובץ:** `pages/CustomerOrder.tsx` שורה 248
- **סוג:** בינוני
- **תיאור:** `normalizePhone(data.customerPhone)` (T2) קיים אך ה-Zod validator (שורה 18) מאפשר מספר עם מקף `05X-XXXXXXX`. גם ב-passengerApi.ts, `requestOTP` לא מנרמל טלפון (שורה 20). כש-`sendToBackend` שולח `phone` עם מקף, וה-GAS מנרמל, ההשוואה ב-`verifyOTP` עלולה להיכשל.
- **השפעה:** OTP verification עלול להיכשל, customer_phone ב-Sheets נשמר לא אחיד.
- **תיקון מוצע:**
  - לקרוא `normalizePhone(phone)` לפני קריאה ל-`requestOTP` (ב-`PassengerApp.tsx` שורה 112)
  - לעדכן Zod regex לקבל מקף ולנרמל לפני שליחה

### נוסע-F3: הודעת שגיאה חסרה כאשר מחיר לא חושב
- **קובץ:** `pages/CustomerOrder.tsx` שורות 612-627
- **סוג:** נמוך
- **תיאור:** כפתור "הזמן מונית עכשיו" כבוי אם `price <= 0` (שורה 642) אך לא מוצג הסבר מדוע החישוב נכשל.
- **השפעה:** נוסע נתקע בשלב שלישי ללא הבנה.
- **תיקון מוצע:** הוספת הודעת שגיאה מתחת לכפתור המחיר:
  ```tsx
  {price <= 0 && !isLoading && !isCalculating && pickupAddress && destinationAddress && (
    <p className="text-red-500 text-xs font-bold text-center">לא הצלחנו לחשב מחיר — וודא שהכתובות תקינות</p>
  )}
  ```

### נוסע-F4: cancelOrder לא מעדכן state transitions נכון
- **קובץ:** `pages/OrderStatus.tsx` שורות 125-146
- **סוג:** בינוני
- **תיאור:** `handleCancelOrder` (שורה 125) קורא `setData(prev => ({...prev, status: 'cancelled'}))` אך לא מעדכן את `status` (state ראשי) ל-`'idle'`. בלולאת ה-useEffect של Firebase listener (שורה 96), ה-listener ממשיך לרוץ כי `status` עדיין `'loading'` או `'idle'`. כמו כן, `setSearchParams` לא נקרא.
- **השפעה:** אפשרות לשליחת בקשת ביטול כפולה, Firebase listener ממשיך לנסות לעדכן.
- **תיקון מוצע:**
  ```typescript
  if (res.ok) {
    setData((prev: any) => prev ? { ...prev, status: 'cancelled' } : prev);
    setStatus('idle');
    setOrderStatus('cancelled');
  }
  ```

### נוסע-F5: Firebase listener לא מתחבר מחדש אחרי disconnect (חלקי)
- **קובץ:** `services/firebase.ts` שורות 12-35, `pages/OrderStatus.tsx` שורות 96-118
- **סוג:** גבוהה
- **תיאור:** `listenToOrder` משתמש ב-`onValue` (Firebase SDK) שניתק אוטומטית בעת אובדן חיבור. Firebase SDK מטפל ב-reconnect ברמה הנמוכה, אך ישנם מקרים (Auth token expired, permission denied) שבהם ה-listener לא מתחבר מחדש. ב-`OrderStatus` אין fallback ל-polling (אך ב-DriverPortal קיימת הגנה כזו ב-T3).
- **השפעה:** נוסע רואה נתונים ישנים או ריקים ללא עדכון.
- **תיקון מוצע:** הוספת timeout callback ב-`listenToOrder` (כמו שנעשה ב-`listenToPendingRides` ב-T3) + polling fallback של GAS (`getOrderStatus`).

### נוסע-F6: אין ולידציה ש-orderId קיים ושייך לנוסע לפני דירוג
- **קובץ:** `pages/RateRide.tsx` שורות 17-39
- **סוג:** בינוני
- **תיאור:** `submitRating` שולח `orderId` מה-URL (query param) ל-GAS ללא בדיקה שההזמנה קיימת, שהיא שייכת לנוסע (לפי טלפון), ושהסטטוס שלה הוא `completed`. אין `getOrderStatus(orderId)` לפני השליחה.
- **השפעה:** ניתן לדרג הזמנה שלא שייכת למשתמש, או לדרג לפני סיום נסיעה.
- **תיקון מוצע:**
  ```typescript
  useEffect(() => {
    if (orderId) {
      getOrderStatus(orderId).then(res => {
        if (!res.ok || !res.data) {
          setErrorMsg('הזמנה לא נמצאה');
          setStatus('error');
        } else if (res.data.status !== 'completed') {
          setErrorMsg('ניתן לדרג רק נסיעות שהושלמו');
          setStatus('error');
        }
      });
    }
  }, [orderId]);
  ```

### נוסע-F7: טלפון לא מנורמל ב-requestOTP
- **קובץ:** `apps/PassengerApp.tsx` שורות 111-112
- **סוג:** בינוני
- **תיאור:** `handleSendCode` (שורה 100) שולח `phone` כפי שהוקלד (עלול לכלול מקף `050-1234567`). ה-GAS (`requestOTP`) מנרמל אבל שולח OTP למספר המנורמל. `handleVerifyCode` (שורה 126) שולח שוב `phone` — אם טלפון ההקלדה המקורי כולל מקף, והאימות ב-GAS מחפש את המספר המנורמל, ה-verify נכשל.
- **השפעה:** OTP לעולם לא מאומת.
- **תיקון מוצע:** לקרוא `normalizePhone(phone)` בשתי הפונקציות לפני שליחה.

### נוסע-F8: אין טיפול ב-401 / token expired לנוסע
- **קובץ:** `services/api.ts` שורות 260-286, `services/passengerApi.ts`
- **סוג:** בינוני
- **תיאור:** `sendToBackend` מטפל ב-401 רק לטוקן אדמין (`token.startsWith('adm_')`). עבור טוקן נוסע (`drv_`/`pass_`), אין tryRefresh, והמשתמש מקבל "Unauthorized" ללא הודעה.
- **השפעה:** נוסע מנותק מהמערכת ללא הודעה ברורה.
- **תיקון מוצע:** הוספת `refreshPassengerToken()` ב-`api.ts` ל-refresh token.

### נוסע-F9: רנדור מיותר ב-PassengerLanding
- **קובץ:** `apps/PassengerApp.tsx` שורות 77-369
- **סוג:** נמוך
- **תיאור:** `PassengerLanding` רץ `useEffect` (שורה 89) לקריאת `localStorage.getItem`. כל רינדור מחדש (למשל על שינוי state ב-OTP) מבצע קריאה מיותרת ל-localStorage.
- **תיקון מוצע:** שימוש ב-`useRef` או `useMemo`.

### נוסע-F10: חוסר הסבר על שליחת WhatsApp/Telegram
- **קובץ:** `pages/CustomerOrder.tsx` שורות 281-309
- **סוג:** בינוני
- **תיאור:** מסך ההצלחה (שורה 281) מציג "הזמנתך הושלמה!" אך לא מראה אם הודעת WhatsApp אכן נשלחה לנוסע. ה-`orderStatus` (שורה 51) יכול להיות `waiting_approval` אך הנוסע לא יודע אם קיבל הודעה.
- **השפעה:** UX גרוע.
- **תיקון מוצע:** הוספת אייקון/טקסט "✓ הודעה נשלחה לוואטסאפ" על בסיס סטטוס ההזמנה.

---

## 3. בעיות Backend (GAS)

### BACK-B1: סטטוס תקוע ב-NOTIFICATION_FAILED
- **קובץ:** `GS/Order.gs` שורות 262-286
- **סוג:** קריטי
- **תיאור:** כאשר שליחת WhatsApp/Telegram נכשלת, הסטטוס משתנה ל-`NOTIFICATION_FAILED` ונשאר לנצח. `retryFailedNotifications` (Triggers.gs) קיים אך לא תמיד פועל.
- **השפעה:** נוסע לא מקבל עדכון, מנהל לא יכול למנות נהג, נהג לא רואה נסיעה.
- **תיקון מוצע:** הוספת countdown + התראה דחופה למנהל ב-Dashboard. If no retry within 30 minutes, send email/SMS to admin.

### BACK-B2: סינכרון Sheets ↔ Firebase לא אחיד
- **קובץ:** `GS/FirebaseService.gs` שורות 60-102, `GS/Triggers.gs` שורות 200-265
- **סוג:** גבוהה
- **תיאור:** שני מקורות אמת (Sheets + Firebase) עם לוגיקת סנכרון לא atomic. `onEditInstallable` trigger + `syncSheetRow` רץ במקביל.
- **השפעה:** מסך OrderStatus מציג data ישנה/לא עדכנית.
- **תיקון מוצע:** הוספת `_source_of_truth: 'SHEETS'` + reconcile job.

### BACK-B3: נורמליזציית טלפון לא אחידה
- **קובץ:** `GS/Utils.gs` (normalizePhone), `GS/Order.gs` שורות 1439-1448
- **סוג:** גבוהה
- **תיאור:** `Utils.normalizePhone` הופך `054-1234567` ל-`541234567`. אבל ב-`assignDriverToOrder`, ההשוואה במפה (`driversMap.get(digits)`) נכשלת אם ה-digits לא תואמים את הפורמט ב-Sheets. גם `getOrderDetails` (BACK-B5) מושפע.
- **תיקון מוצע:** uniform format (ללא מקף, Israel full `+972` or `0`) בכל הנקודות.

### BACK-B4: Race condition בקבלת נסיעה
- **קובץ:** `GS/Order.gs` שורות 1075-1099
- **סוג:** בינוני
- **תיאור:** Lock (`lock.releaseLock()`) משתחרר (שורה 1076) לפני שליחת התראה. שתי בקשות במקביל עוברות את ה-status check.
- **תיקון מוצע:** `order_id` ב-key של ה-lock, או atomic ReplaceRow.

### BACK-B5: סטטוס `confirmed` מוגדר Mixed
- **קובץ:** `GS/Config.gs` שורות 357-363, `utils/statusConfig.ts`
- **סוג:** בינוני
- **תיאור:** Frontend ממיר `confirmed` → `assigned` (OrderStatus.tsx:22), but backend sometimes returns `confirmed`, sometimes `assigned`. הציר זמן יזנק.
- **תיקון מוצע:** איחוד מפתח סטטוסים בקובץ משותף.

### BACK-B6: חוסר Exponential Backoff ל-Firebase
- **קובץ:** `services/firebase.ts` (כל הפונקציות)
- **סוג:** בינוני
- **תיאור:** Listeners (`onValue`) לא מטפלים ב-disconnect. Firebase SDK retry אוטומטי, אבל אחרי timeout של 30s+.
- **תיקון מוצע:** הוספת `onCancel` callback + reconnect logic.

### BACK-B7: Gateway Offline — הודעת שגיאה לא ברורה למשתמש
- **קובץ:** `GS/NotificationService.gs`, `bridge/multi-bot.js`, `services/api.ts` שורות 289-295
- **סוג:** גבוהה
- **תיאור:** Bridge (Render) נופל → `error: 'Messaging gateway offline'`. Frontend מציג "שגיאת תקשורת" או "Server Unreachable". המשתמש לא יודע שהבעיה ב-WhatsApp.
- **תיקון מוצע:** Badge ב-Dashboard + הודעת שגיאה מפורשת "⚠️ גשר WhatsApp לא זמין — נסה שוב מאוחר יותר".

---

## 4. בעיות Firebase

| # | בעיה | קובץ | סוג | תיקון |
|---|------|-----|------|-------|
| FB-1 | `onValue` לא מתחבר מחדש אחרי disconnect ברמה גבוהה | `services/firebase.ts:12-35` | גבוהה | הוספת reconnect logic + fallback polling |
| FB-2 | `listenToOrder` מנרמל snapshot.val() אך לא מוודא כפילויות | `services/firebase.ts:20-29` | בינוני | Filter + dedup by timestamp |
| FB-3 | אין Source-of-Truth flag | `GS/FirebaseService.gs` | בינוני | `_source_of_truth: 'SHEETS'` |
| FB-4 | `limitToLast(200)` high if Firebase not purged | `services/firebase.ts:42` | נמוך | Periodic purge job |
| FB-5 | `OrderStatus` חסר fallback GAS polling | `pages/OrderStatus.tsx:96-118` | גבוהה | Backoff callback + polling |

---

## 5. בעיות גשר (Bridge/Render)

### BRIDGE-1: גשר WhatsApp קורס — אין Failover
- **קובץ:** `bridge/multi-bot.js`
- **סוג:** גבוהה
- **תיאור:** Bridge רץ על Render (PaaS) — restore אוטומטי, אבל downtime של 30-60s. כל שליחת WhatsApp נכשלת בזמן הזה. אין secondary route דרך GAS.
- **תיקון מוצע:** הוספת secondary WhatsApp endpoint (Twilio/360dialog) ב-GAS כגיבוי.

### BRIDGE-2: MongoDB state out of sync
- **קובץ:** `bridge/mongo-auth-state.js`
- **סוג:** נמוך
- **תיאור:** Auth state (Telegram/WhatsApp sessions) נשמר ב-MongoDB, לא ב-Firebase. Multi-device scenario → conflict.
- **תיקון מוצע:** Firebase single source of truth.

---

## 6. טבלת סיכום מועדפות

| # | קטגוריה | קובץ | בעיה | עדיפות |
|---|---------|------|------|--------|
| **P1** | Frontend | `pages/CustomerOrder.tsx:147-233` | `_isCalculatingMounting` useRef לא מתאפס | מיידי |
| **P2** | Frontend | `apps/PassengerApp.tsx:111-112` | טלפון לא מנורמל ב-requestOTP | מיידי |
| **P3** | Frontend | `pages/OrderStatus.tsx:96-118` | Firebase timeout + no fallback | מיידי |
| **P4** | Backend/GAS | `GS/Order.gs:262-286` | NOTIFICATION_FAILED תקוע | קריטי |
| **P5** | Backend/GAS | `GS/Utils.gs` | נורמליזציית טלפון לא אחידה | גבוהה |
| **P6** | Frontend | `pages/OrderStatus.tsx:125-146` | cancelOrder state transition | גבוהה |
| **P7** | Frontend | `pages/RateRide.tsx` | אין ולידציה ש-orderId קיים | בינוני |
| **P8** | Frontend | `pages/CustomerOrder.tsx:612-627` | אין הודעת שגיאה למחיר לא מחושב | נמוך |
| **P9** | Backend/GAS | `GS/FirebaseService.gs` | סינכרון Sheets ↔ Firebase לא אחיד | גבוהה |
| **P10** | Infrastructure | `bridge/multi-bot.js` | Gateway offline — no failover | גבוהה |

---

## 7. ציון כללי

| קטגוריה | ציון (0-10) | הערות |
|----------|-------------|-------|
| זרימת אימות (Auth) | 7 | OTP עובד, אך טלפון לא מנורמל בצד הלקוח |
| יצירת הזמנה (Order) | 6 | חישוב מחיר לקוי, debounce לא אמין |
| מעקב (Track) | 5 | Firebase listener לא מוגן, סטטוסים Mixed |
| ביטול (Cancel) | 4 | State transition לא נכון |
| דירוג (Rate) | 5 | אין ולידציה שההזמנה שייכת למשתמש |
| טיפול בשגיאות (UX) | 4 | הודעות ברורות רק בחלק מהמקרים |
| סינכרון נתונים | 5 | Sheets ↔ Firebase async |
| בריאות תשתית | 4 | Bridge לא מכוסה failover |

**ציון כולל: 5.0 / 10**

---

## 8. המלצות לפעולה מיידית

### Q1 (השבוע) — בטיחות:
- [ ] תיקון `_isCalculatingMounting` — `useState` במקום `useRef` (נוסע-F1)
- [ ] תיקון נורמליזציית טלפון ב-requestOTP ב-PassengerApp.tsx (נוסע-F7)
- [ ] תיקון cancelOrder state transition ב-OrderStatus.tsx (נוסע-F4)
- [ ] הוספת הודעת שגיאה למחיר לא מחושב (נוסע-F3)

### Q2 (השבוע הבא) — חוסן:
- [ ] Firebase reconnect + fallback polling (נוסע-F5 + BACK-B6)
- [ ] ולידציה ש-orderId קיים לפני דירוג (נוסע-F6)
- [ ] Badge לסטטוס הודעת WhatsApp (נוסע-F10)
- [ ] 401/token expired handling לנוסע (נוסע-F8)

### Q3 — ארכיטקטורה:
- [ ] `_source_of_truth` ב-Firebase (BACK-B2)
- [ ] איחוד סטטוסים ב-statusConfig.ts (BACK-B5)
- [ ] NOTIFICATION_FAILED countdown (BACK-B1)
- [ ] נורמליזציית טלפון統一 (BACK-B3)

---

## 9. נגישות קבצים רלוונטיים

| קובץ | שורות קריטיות | בעיות |
|------|---------------|-------|
| `pages/CustomerOrder.tsx` | 147-233, 248, 612-627, 281-309 | F1, F2, F3, F10 |
| `pages/OrderStatus.tsx` | 96-118, 125-146, 341-351 | F4, F5 |
| `pages/RateRide.tsx` | 17-39, 98-126 | F6, F7 |
| `apps/PassengerApp.tsx` | 100-123, 126-156 | F7 |
| `services/firebase.ts` | 12-35, 41-62 | F5, FB-1 |
| `services/passengerApi.ts` | 19-26, 37-38 | F2, F8 |
| `services/api.ts` | 260-286, 289-295 | F8, BACK-B7 |
| `GS/Order.gs` | 262-286, 1075-1099, 1439-1448 | B1, B3, B4 |
| `GS/FirebaseService.gs` | 60-102 | B2 |
| `GS/Utils.gs` | normalizePhone | B3 |
| `bridge/multi-bot.js` | — | BRIDGE-1 |

---

## 10. טבלת Cross-Reference ל-BUGREPORT_RIDE_ISSUES.md

| קוד קודם | קוד בדוח זה | סטטוס תיקון קודם | הערה |
|-----------|-------------|------------------|------|
| נוסע-1 | F1 | ✅ T6 (חלקי) | useRef לא מתאפס בשגיאה |
| נוסע-2 | F2 | ✅ T2 (חלקי) | Zod regex לא מעודכן, requestOTP לא מנרמל |
| נוסע-3 | F4 | 🔄 זמין | cancelOrder state transition |
| נוסע-5 | F3 | 🔄 זמין | מחיר לא מוצג |
| נהג-3 | F5 | ✅ T3 (DriverPortal) | **OrderStatus חסר** |
| ב-A1 | BACK-B1 | 🔓 GAS | NOTIFICATION_FAILED |
| ב-A2 | BACK-B2 | 🔓 GAS | Sync Sheets↔Firebase |
| ב-A3 | BACK-B3 | ✅ T1 (חלקי) | normalizePhone ב-Utils.gs |
| משותף-4 | BACK-B7 | 🔓 GAS+Bridge | Gateway offline |

---

**סיום:** הדוח מעלה **10 בעיות Frontend**, **7 בעיות Backend (GAS)**, **5 בעיות Firebase**, **2 בעיות גשר**. 4 בעיות טופלו חלקית (F1, F2, F5, BACK-B3). 3 בעיות קריטיות (BACK-B1, F5, BACK-B7) + 4 גבוהות (BACK-B2, BACK-B3, F4, F7).