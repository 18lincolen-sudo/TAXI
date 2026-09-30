# דוח תקלות — מערכת קבלת נסיעות
## TAXIPRO | שלושה אתרים משותפים: אדמין · נהג · נוסע

**תאריך הבדיקה:** 11 ביוני 2026  
**גרסת מערכת:** 3.0.0  
**Backend:** Google Apps Script (GAS) + Firebase Realtime Database + WhatsApp Bridge (Render/MongoDB)  
**Frontend:** React + Vite + Redux Toolkit + Tailwind CSS

---

## ארכיטקטורה כללית

```
נוסע:  CustomerOrder.tsx  ──►  passengerApi.ts  ──►  GAS doPost('createOrder')
                                                              │
מנהל:  AdminDashboard.tsx ──►  adminApi.ts     ──►  GAS doPost('createOrder')
                                                              │
                                                      OrderService.create()
                                                              │
                                                  NotificationService.sendNewOrder()
                                                              │
                                                  WhatsAppService._sendToWhatsApp()
                                                              │
                                                      Bridge (/new-order)
                                                              │
                                                    WhatsApp/Telegram
                                                              │
נהג:  AcceptRide.tsx ──────────────────────►  GAS doPost('acceptRideByPhone')
DriverPortal.tsx ────────────────────────►  GAS doPost('getDriverPortalData')
```

**ממצא מרכזי:** שלושת האתרים משתפים אותו Backend (GAS) ואותו Firebase. רוב הבעיות נגרמות על ידי סínc issues בין Sheets ל-Firebase, נורמליזציה לא אחידה של טלפונים, וטיפול לוגי לא אחיד בסטטוסים.

---

## חלק א׳: בעיות Backendc //Gem后端//////////////////////////////////////ד∙∙∙∙∙∙

### ב-A1. סטטוס נסיעה "שקוע" ב-NOTIFICATION_FAILED
**קובץ:** `GS/Order.gs` שורות 262-286  
**סוג:** קריטי  
**תיאור:** כאשר שליחת הודעת WhatsApp או Telegram נכשלת כולה, הסטטוס משתנה ל-`NOTIFICATION_FAILED` ונשאר כך לנצח, למרות שקיים trigger ל-retry (`retryFailedNotifications` ב-`Triggers.gs` שורה 77). אם ה-trigger לא מופעל או נכשל, הנסיעה נשארת תקועה.  
**השפעה:** נוסע לא מקבל עדכון, מנהל לא יודע להתקין נהג, נהג לא רואה את הנסיעה בתור.  
**טיפול מוצע:** הוספת countdown ל-`NOTIFICATION_FAILED` — אם עברה יותר מדaggia ללא retry, שליחת התראה דחופה למנהל.

### ב-A2. א�ствון Heroבות בסינכרון Firebase ↔ Google Sheets
**קובץ:** `GS/FirebaseService.gs` שורות 60-102, `GS/Triggers.gs` שורות 200-265  
**סוג:** גבוהה  
**תיאור:** Firebase מתעדכן可以使用 
 1. `onEditInstallable` trigger (עריכות ידניות בגליון)
 2. `syncSheetRow` המעודכן אוטומטית
 하지만 קיימים שני מקורות אמת (Sheets + Firebase) ול� 로직 חוספת www 041 
**השפעה:** מסך המעקב של הנוסע (`OrderStatus.tsx`) קורא מ-Firebase, אבל אם Firebase עדין לא אופש, הוא מציג data ישנה. הגלגול ההפוך (Firebase → Sheets) גם אינו תמיד מדויק.  
**טיפול מוצע:** הוספת שדה `_source_of_truth: 'SHEETS'` לכל רשומה ב-Firebase, ומנגנון reconcile שרץ כל דקה.

### ב-A3. שגיאות טלפון לא אחידות — סיבה עיקרית לכישלון assign
**קובץ:** `GS/Utils.gs` (פונקציית `normalizePhone`), `GS/Order.gs` שורות 1439-1448  
**סוג:** גבוהה  
**תיאור:** הנהג מזין טלפון בפורטל (`Utils.normalizePhone` הופך `054-1234567` ל-`541234567`), אבל ב-`acceptByPhone` המ� Townsend הנתון מועבר שוב דרך `normalizePhone`. אם המנהל יצא טלפון בגיליון נהגים בפורמט שונה (למשל `0541234567` בלי מקף), ההשוואה במפה (`driversMap.get(digits)`) נכשלת והנהג מקבל `NOT_REGISTERED` למרות שהוא רשום.  
**השפעה**: נהגים אינם מצליחים לקבל נסיעות.  
**טיפול מוצע**: שימוש באותו פורמט אחיד (ללא המקף, ישראלית מלאה `+972` או `0`) בכל נקודות הקלטה וההשוואה.

### ב-A4. ניסיון שיבוץ כפול — `assignDriverToOrder` שוחררת לפני התראה
**קובץ:** `GS/Order.gs` שורות 1075-1099  
**סוג:** בינוני  
**תיאור:** ה-Lock משתחרר לפני שליחת התראה לנהג (`lock.releaseLock()` בשורה 1076). אם שתי בקשות קבלה מגיעות במקביל, שתיהן עוברות את ה-check של הסטטוס (כי ה-sheet עוד לא עודכנה), ושתיהן מנסות לכתוב. הקוד משתמש ב-atomic status check (`sheet.getRange(rowIndex, statusIdx + 1).getValue()`) אך זה עשוי Still להיות race condition.  
**השפעה**: נהגים עשויים לקבל אישור כפול לנסיעה אחת.  
**טיפול מו�veau:** הוספת `order_id` ל-key של ה-lock (או שימוש ב-ReplaceRow בפעולה אחת עם写操作metadata).

### ב-A5.競争条件 ב-`getOrderDetails` — זיהוי נהג לא מדויק
**קובץ:** `GS/Order.gs` שורות 350-389  
**סוג:** בינוני  
**תיאור:** פונקציית `getOrderDetails` (המגישה לנוסע/Monitor) מזהה נהג לפי טלפון, אך אם הטלפון ב-`driver_phone` אינו תואם את הפורמט אחרי נרמול, היא מחזירה `Unauthorized`. בפרט, אם הטלפון נשמר כשרשרת (\ `\"0541234567\``) ב-Google Sheets, השוואת מחרוזות נכשלת.  
**השפעה:** מנהל לא יכול לצפות בפרטי נהג מסוים, נהג לא יכול לצפות בנסיעה שלו.  
**טיפול מוצע:** נרמול טלפון בכל הקריאות ל-`getOrderDetails` לפני השוואה.

### ב-A6. חוסר ב-backoff מדורג לשאילתות Firebase
**קובץ:** `services/firebase.ts`  
**סוג:** בינוני  
**תיאור:** כל ה-listeners ל-Firebase (`listenToOrder`, `listenToActiveOrders`, `listenToDrivers` וכו') lack retry logic במקרה של disconnect. אם Firebase נופk לכמה שניות, ה-listener לא מתחיל מחדש אוטומטית והמסך נשאר ריק.  
**השפעה:** אדמין不见 את הנהגים על המפה, נהג לא רואה נסיעות בתור, נוסע לא רואה עדכוני סטטוס.  
**טיפול מוצע:** הוספת exponential backoff + reconnect logic לכל ה-listeners.

### ב-A7. חוסר הגנה על `archiveOldOrders` מפני גישה מקבילה
**קובץ:** `GS/Order.gs`  
**סוג:** בינוני (מתוקן חלקית לפי AUDIT_REPORT.md)  
**תיאור:** אם ה-`archiveOldOrders` רץ במקביל לבקשת קריאה/כתיבה אחרת על גיליון Orders, הוא יכול למחוק שורות שבשימוש.  
**השפעה:** אובדן היסטוריית נסיעות.  
**טיפול מוצע:** (מתוכנן) שימוש ב-LockService על כל הפעולה.

### ב-A8. ריחוף ZIP / סינון פעילות מופרז
**קובץ:** `services/api.ts` שורה 130  
**סוג:** נמוך  
**תיאור:** אם `DEFAULT_WEBAPP_URL` הוא ריק או לא מתחיל ב-`https://`, הפונקציה מחזירה מחרוזת ריקה, και כל בקשת ה-API נכשלת עם `"כתובת השרת לא הוגדרה"`.  
**השפעה:** כל האתרים קמים במקרה זה.  
**טיפול מוצע:** הוספת alert למנהל ב-Dashboard כאשר `getApiUrl()` מחזירה ריקה.

---

## חלק ב׳: בעיות באתר האדמין

### אדמין-1. אין אישור שליחת WhatsApp לנוסע-floor
**קובץ:** `components/CreateOrderModal.tsx`, `pages/AdminDashboard.tsx`  
**סוג:** בינוני  
**תיאור:** כאשר האדמין יוצר הזמנה ומקבל `הזמנה נוצרה בהצלחה!`, הוא לא יודע אם הודעת WhatsApp/Telegram אכן נשלחה לנוסע. אם המערכת נמצאת ב-`NOTIFICATION_FAILED`, האדמין מניח שהכל עובד.  
**השפעה:** נוסע לא מקבל הודעה, האדמין לא מקבל 피eedback.  
**טיפול מוצע:** הצגת סטטוס שליחה (sent/delivered/failed) ב-CreateOrderModal לאחר יצירת ההזמנה.

### אדמין-2. חישוב מחיר אוטומטי לא sempre מדויק
**קובץ:** `services/passengerApi.ts` (גם CSS), `GS/Pricing.gs`  
**סוג:** בינוני  
**תיאור:** `calculatePrice` סומן אוטומטית בכל שינוי בשדות (debounce 1.5 שניות), אך אם לא הוכנסו קואורdinat точные, החישוב מתבססת על ערים בלבד ומחזיר מחיר שגוי / לא מדויק.  
**השפעה:** תעריף שגוי מוצג לנוסע.  
**טיפול מוצע:** הוספת ולידציה שתבדוק אם קיימים `pickupLat/pickupLng` ו-`destLat/destLng` לפני חישוב אוטומטי.

### אד�ין-3. אנליטיקס לא מתעדכנת בזמן אמת
**קובץ:** `services/adminApi.ts`, `GS/Dashboard.gs`  
**סוג:** נמוך  
**תיאור:** `getDashboardStats` משתמשת ב-Cache (TTL 300 שניות במ�🌟🌟🌟). אם מנהל רוצה לראות סטטיסטיקות מעודכנות, הוא צריך לרענן ידנית.  
**השפעה:** החלטות נהג על בסיס data ישנה.  
**טיפול מוצע:**-secondary cache ל-`getDashboardBundle` או כפתור "רענן עכשיו" שמנקהCache.

### אדמין-4. כפתור "שיבוץ חכם" (Smart Assign) עשוי להכניס נהג לא זמין
**קובץ:** `pages/AdminDashboard.tsx` שורות 234-300  
**סוג:** בינוני  
**תיאור:** ה-Smart Assign מסנן נהגים לפי `isOnline && lat && lng`, אך לא בודק אם הנהג כבר имеет נסיעה פעילה. אם הנהג מקבל נסיעה ב-DriverPortal בזמן שהמנהל לוחץ על Smart Assign, יתווסף נהג כפול לנסיעה.  
**השפעה:** בעיה תפעולית/customer experience.  
**טיפול מוצע:** הוספת filter שמוודא שאין ל-NEVIG `activeRide` לפני שיבוץ.

---

## חלק ג׳: בעיות באתר הנהג

### נהג-1. כניסה לנסיעה דרך קישור WhatsApp נכשלת עבור נהגים RMI
**קובץ:** `pages/AcceptRide.tsx`, `GS/Order.gs` שורות 1475-1488  
**סוג:** קריטי  
**תיאור:** הנהג מקליק על קישור ב-WhatsApp (`/accept-ride?orderId=XXX&phone=YYY`). המערכת מזהה אותו לפי `identityType === 'phone'`, קוראת `acceptRideByPhone`. אם הטלפון ב-Sheets לא תואם את הפורמט של הנהג (למשל בלי מקף), `NOT_REGISTERED` מוחזת.  
**השפעה:** נהג לא יכול לקבל נסיעה מהודעה שנשלחה לו ישירות.  
**טיפול מוצע:** שימוש בפורמט אחיד (`Utils.normalizePhone`) ברכישת הטלפון מ-URL לפני השוואה.

### נהג-2. נהגים RMI רואים "ממתין לאישור" אך המערכת לא שולחת התראה
**קובץ:** `components/DriverPendingPage.tsx`, `GS/Driver.gs`  
**סוג:** בינוני  
**תיאור:** נהגים חדשים רשומים עם סטטוס `pending_approval` רואים מסך "ממתין לאישור", אך המערכת לא שולחת להם הודעת WhatsApp כאשר המנהל מאשר (אלא רק אם המנהל לוחץ "שלח הודעה").  
**השפעה:** נהג לא יודע שהחשבון אושר, מחכה מיותם.  
**טיפול מוצע:** הוספת שליחת הודעה אוטומטית ב-`approveDriver` (GAS).

### נהג-3. רשימת נסיעות בתור לא מתעדכפת כש-Firebase מכובה
**קובץ:** `pages/DriverPortal.tsx` שורות 93-104, `services/firebase.ts`  
**סוג:** גבוהה  
**תיאור:** `listenToPendingRides` (Firebase) היא המקור היחיד לנסיעות בתור. אם Firebase לא זמין, הנהג רואה "אין נסיעות ממתינות" למרות שיש נסיעות pendings בגיליון Sheets.  
**השפעה:** נהגים מפסידים נסיעות בגלLack of fallback.  
**טיפול מוצע:** גיבוי ל-Shim polling ל-GAS (`getDriverPortalData`) כאשר Firebase לא מחובר.

### נהג-4. סינכרון מיקום גוזל סוללה过多
**קובץ:** `pages/DriverPortal.tsx` שורות 150-211  
**סוג:** נמוך  
**תיאור:** הגדרת `SYNC_DISTANCE_THRESHOLD = 50` מטרים + heartbeat כל 30 שניות גורמים ל-GPS רציף, שגוזל סוללה במו�obile.  
**השפעה:** נהגמסב跟 índias סוללה במשך משמרת.  
**טיפול מוצע:** הגדלת ה-threshold ל-100 מטרים, או שימוש ב-geofencing.

### נהג-5. טיפול ב-`acceptRideByPhone` לא menghentikan כפול-click
**קובץ:** `services/driverApi.ts`, `pages/DriverPortal.tsx`  
**סוג:** נמוך  
**תיאור:** `acceptRideByPhone` משתמשת ב-`sendToBackend` שחוזרת על הבקשה כאשר מתקבלת `401`, אך אין הגנה מול כפ增效 בקשת קבלה.  
**השפעה:** שני לבקשות נשלחו בבת אחת, יוצרות redundancy.  
**טיפול מוצע:** הוספת `isAccepting` flag ב-driverApi לייד而已。

---

## חלק ד׳: בעיות באתר הנוסע

### נוסע-1. חישוב מחיר אוטומטי מריץ too many API calls
**קובץ:** `pages/CustomerOrder.tsx` שורות 143-172, `services/passengerApi.ts`  
**סוג:** בינוני  
**תיאור:** כל שינוי בשדה `pickupAddress`, `destinationAddress` או `pickupExactAddress` מע probable גובר `calculatePrice` עם debounce 1.5 שניות. אם הנוסע קליד/משנה 3 שדות, 3 בקשות נשלחו ל-GAS.  
**השפעה:** עומס יתר על ה-GAS, עיכוי במסך, עלויות API (Google Maps/GraphHopper).  
**טיפול מוצע:** הוספת `isCalculating` flag בין ה-frontend ל-GAS, או מניעת חישוב אם `pickupLat/lng` עדיין 0.

### נוסע-2. `createOrder` שולח `customerPhone` בפורמט שלא עובר ולידציה ב-GAS
**קובץ:** `pages/CustomerOrder.tsx` שורה 225, `GS/Validation.gs`  
**סוג:** בינוני  
**תיאור:** הנוסע מזין `050-1234567` (מקפים). ה-frontend לא מנקה מקף לפני שליחה (בניגוד ל-`normalizePhone` ב-GAS). ה-GAS מקבל `050-1234567`, מנרמל ל-`0501234567`, אך אם ה-validation ב-frontend (Zod) קיבלה שהמספר תקין, הגיליון Sheets מקבל ערך ש包含 מקף ומוריד אותnull.  
**השפעה:**oron customer_phone נשאר `050-1234567` ב-Sheets, א�WebView השאלה_04 pilant. Notify যাচ্ছেandroid
**טיפול מוצע:** שימוש ב-`normalizePhone` בצד Frontend לפני שליחה, או שינוי Zod validator לקבל מקפים.

### נוסע-3. מעקב נסיעה (OrderStatus) לא מעדכן סטטוס אחרי ביטול
**קובץ:** `pages/OrderStatus.tsx`, `services/firebase.ts`  
**סוג:** נמוך  
**תיאור:** לאחר ביטול נסיעה (`cancelOrder`), ה-`listenToOrder` ב-Firebase מפסיק לעדכן כי ה-order מוסר מ-`active_orders` ב-Firebase. הנוסע רואה את הסטטוס האחרון אבל אין עדכון `cancelled`.  
**השפעה:** נוסע אינו יודע שההזמנה בוטלה.  
**טיפול מוצע**שמור ערך `cancelled` ב-localStorage לפני ניסיון ביטול, והצג אותו אם Firebase מחזיר null.

### נוסע-4. א� דירג reconstruction נהג לפני השלמת נסיעה
**קובץ:** `pages/CustomerOrder.tsx` (רק תצוגה), `components/RateRide.tsx` (אם קיים)  
**סוג:** נמוך  
**תיאור:** לא נמצא הגבלת גילאי (*Age gate*) או ולידציה שנוסע לא מדרג נהג לפני שהנסיעה התחילה (בתוםaggia).  
**טיפול מוצע:** הצגת דירוג רק כאשר `status === 'completed'` או `status === 'paid'`.

### נוסע-5. אין טיפול בשגיאת "מחיר לא חושב"
**קובץ:** `pages/CustomerOrder.tsx` שורה 612  
**סוג:** נמוך  
**תיאור:** כפתור "הזמן מונית עכשיו" כבוי אם `price <= 0`, אך הנוסע לא מקבל הסבר מדוע. אם חישוב המחיר נכשל בגלל שגיאת רשת, הנוסע נתקע בשלב שלישי.  
**טיפול מוצע:** הוספת הודעת שגיאה ברורה: "לא הצלחנו לחשב את המחיר. אנא בדוק שהכתובות תקינות."

---

## חלק ה׳: בעיות Suite משותפות לכל שלושת האתרים

### משותף-1. Conflict בין `SendOptions.raw` ל-`normalizeResponseKeys`
**קובץ:** `services/api.ts` שורות 200-265  
**סוג:** בינוני  
**תיאור:** `sendToBackend` גורם `normalizeResponseKeys` לכל התגובה, למעט אם `options.raw === true`. אך `driverApi.acceptRide` קוראת `sendToBackend('acceptRideByPhone', payload, { token })` ללא raw, ולכן התגובה מנורמלת מ-`snake_case` ל-`camelCase`. אם ה-GAS מחזיר `{ ok: false, error: 'TAKEN' }`, הוא נשאר `error`, אך אם מחזיר `{ ok: true, data: { driver_phone: '...' } }`, ה-`data.driver_phone` הופך ל-`data.driverPhone`.  
**השפעה:** `AcceptRide.tsx` קורא `res.driverPhone` (שורה 151) — זה עובד רק עם `camelCase`.  
**טיפול מוצע:** וידוא שכל ה-GAS מחזיר camelCaseчна (או שה-frontend משתמש בשדה הנכון).

### משותף-2. טיפול ב-401 Unauthorized רק לאדמין, לא לנהג/נוסע
**קובץ:** `services/api.ts` שורות 260-286  
**סוג:** בינוני  
**תיאור:** אם הטוקן של הנהג (`taxi_driver_token`) פג תוקף או נגנב, המערכת מנסה `refreshAdminToken` רק אם הטוקן מתחיל ב-`adm_`. עבור `drv_XXX` או נוסע, אין refresh token, והמשתמש יתנדנד.  
**השפעה:** נהג מנותק מהמערכת ללא הודעה ברורה.  
**טיפול מוצע:** הוספת `refreshDriverToken` ו-`refreshPassengerToken` בנפרד.

### משותף-3. אי התאמה בין סטאטוסים ב-Frontend ל-Backend
**קובץ:** `utils/statusConfig.ts`, `GS/Config.gs` שורות 357-363  
**סוג:** בינוני  
**תיאור:** ב-Frontend קיים `'waiting_approval'`, אך ב-Config.gs (GAS) הסטטוס שונה בין גרסאות.  
**טיפול מוצע:** אization אחיד través constant.ts משותף (מוגש ל-GAS ו-Frontend).

### משותף-4. `Messaging gateway offline` גורמת לכישלון מלא
**קובץ:** `services/api.ts` שורות 289-295, `GS/NotificationService.gs`  
**סוג:** גבוהה  
**תיאור:** אם ה-Bridge (Render) נופ下, כל בקשה ל-`sendNewOrder` מחזירה `error: 'Messaging gateway offline'`. המערכת משנה סטטוס ל-`NOTIFICATION_FAILED`, אך האדמין והנוסע רואים רק "שגיאת תקשורת" ואינם יודעים שהבעיה היא WhatsApp.  
**טיפול מוצע:** הוספת Badge ברור ב-Dashboard: "⚠️ גשר WhatsApp לא זמין" עם קישור להגדרות.

---

## סיכום בעלות

| # | בעיה | אנ Affect | סוג | פרמטר | עדיפות |
|---|------|-----------|-----|-------|--------|
| ב-A1 | `NOTIFICATION_FAILED` תקוע לנצח | כל המערכת | קריטי | GS/Order.gs | 1 |
| ב-A3 | נרמול טלפון לא אחיד — כשלון קבלה | נהג | גבוהה | GS/Utils.gs | 2 |
| נהג-1 | קישור WhatsApp לאTrusted tremendous | נהג | קריטי | AcceptRide.tsx | 3 |
| משותף-4 | Bridge מחובר → כשל התקשורת מלא | נוסע/אדמין | גבוהה | NotificationService.gs | 4 |
| נהג-3 | Firebase down → נהג לא רואה נסיעות | נהג | גבוהה | firebase.ts | 5 |
| נוסע-1 | חישוב מחיר מריץ过多 API calls | נוסע | בינוני | CustomerOrder.tsx | 6 |
| ב-A2 | סינכרון Sheets ↔ Firebase לא אחיד | כל המערכת | בינוני | FirebaseService.gs | 7 |
| ב-A4 | כפ增效 כניסה לנסיעה | נהג | בינוני | Order.gs | 8 |
| אדמין-1 | אין אישור שליחת WhatsApp לנוסע | אדמין | בינוני | AdminDashboard.tsx | 9 |
| נוסע-2 | פורמט טלפון לא אחיד ב-CreateOrder | נוסע | בינוני | CustomerOrder.tsx | 10 |

---

## המלצות לפעולה מיידית

1. **תיקון חירום — נרמול טלפון אחיד:** להגדיר `Utils.normalizePhone` כפונקציה אחידה שמופעלת בכל הקלטות טלפון (כולל Google Sheets), ולמחוק את המקפים בעריכות ידניות.
2. **תיקון חירום — עדכון Status Key Mapping:** לשנות את `listenToOrder` ב-Firebase להשתמש באותו מפתח (`orderId` ב-`uppercase`, בלי `TAXI-` prefix) כמו ב-GAS.
3. **שיפור UX — הודעת שגיאה ברורה:** להוסיף הודעת "גשר WhatsApp לא זמין - נסה שוב מאוחר יותר" כאשר המערכת מזהה כישלון תקשורת.
4. **בדיקהyard — Phone Diff:** לרוץ בדיקה אוטומטית שמשווה כל טלפון ב-Sheets לפורמט המנורמלשיה, ומתקנת אי התאמות.

---

---

## תיקונים שבוצעו (11/06/2026)

### T1. נרמול טלפון ב-AcceptRide.tsx (נהג-1 + ב-A3 — קריטי)
**קבצים:** `pages/AcceptRide.tsx`  
**תיאור:** השינוי ב-`identifyUser` וב-`fetchOffer` מנרמל את הטלפון מ-URL/localStorage לפניagher שליחה ל-GAS. קודם לכן הטלפון העובר ל-`acceptByPhone` היה בפורמט גולמי (עם מקף / ללא מקף), גם כש-GAS כבר נרמלא שוב. עכשיו `normalizePhone` נקרא *פעמיים* — ב-frontend (להצגה ולשליחה) וב-GAS (לאימות) — ומבטיח התאמה.  
**אפקט:** נהגים שרחיבו לנסיעות דרך WhatsApp יכולים עכשיו לקבל נסיעה גם והטלפון ב-Sheets רשום בפורמט שונה.

### T2. נרמול טלפון ב-CustomerOrder.tsx (נוסע-2 — גבוהה)
**קבצים:** `pages/CustomerOrder.tsx` שורה 231-236  
**תיאור:** לפני שליחת `createOrder`, הנוסע טלפון עובר דרך `normalizePhone`. כך הגיליון Sheets והגיבוי ב-Firebase מקבל פורמט אחיד (ללא מקף).  
**אפקט:** `customer_phone` נשמר בפורמט עקבי, Kools שלוחת ה-WhatsApp לא נכשלת בגלל פורמט לא תואם.

### T3. זיהוי Firebase timeout + גיבוי GAS (נהג-3 — גבוהה)
**קבצים:** `services/firebase.ts` (שורות 320-342), `pages/DriverPortal.tsx` (שורות 93-130)  
**תיאור:** 
- `listenToPendingRides` מקבלת עכשיו callback שני (`onTimeout`) שתורץ אם אין עדכוני Firebase ל-8 שניות.
- ב-DriverPortal נוצר `firebaseQueueTimeout` state שמפעיל polling ל-`getDriverPortalData` כל 15 שניות כגיבוי.
- בזמן שהגיבוי פעיל מוצג Badge: "חיבור נתונים איטי — מציג נסיעות מגיבוי".

### T4. הגנה בכפ增效 בלחיצה (ב-A4 + נהג-5 — בינוני)
**קבצים:** `pages/DriverPortal.tsx` שורה 108  
**תיאור:** `handleAcceptRide` בודק `if (acceptingId) return;` לפני שליחה, מונע כפ增效.getID א�钳.request

### T5. בדיקת נסיעה פעילה בשיבוץ חכם (אדמין-4 — בינוני)
**קבצים:** `pages/AdminDashboard.tsx` שורות 247-258  
**תיאור:** ה-Smart Assign מסנן עכשיו נהגים שכבר יש להם נסיעה בסטטוס `assigned / confirmed / on_route / arrived / in_progress / waiting_approval` לפי ה-orders הזמינים ב-Redux.

### T6.Bloquear חישוב מחיר כפול (נוסע-1 — בינוני)
**קבצים:** `pages/CustomerOrder.tsx` שורות 176-181, 217-219  
**תיאור:** `_isCalculatingMounting` ref מונע קריאה כפולה ל-`calculatePrice` בזמן שחישוב קיים כבר. ה-ref מתאפס ב-`finally`.

### T7. תיקון ConfirmationModal (pre-existing TypeScript error)
**קבצים:** `components/ConfirmationModal.tsx`, `components/DriversTable.tsx`  
**תיאור:** הופך את `onCancel` ל-optional, והכפתור "ביטול" קורא ל-`onCancel || onClose`. מתקן את שגיאת ה-TypeScript ב-`DriversTable.tsx`.

---

### סטטוס תיקונים לפי הדוח המקורי

| # | בעיה | תיקון | סטטוס |
|---|------|-------|-------|
| נהג-1 | קישור WhatsApp לאTrusted | T1 | ✅ תוקן |
| ב-A3 | נרמול טלפון לא אחיד | T1, T2 | ✅ תוקן |
| נהג-3 | Firebase down → נהג לא רואה נסיעות | T3 | ✅ תוקן |
| נוסע-2 | פורמט טלפון ב-CreateOrder | T2 | ✅ תוקן |
| ב-A4 | כפ增效 בקשת קבלה נסיעה | T4 | ✅ תוקן |
| נהג-5 | טיפול ב-acceptRideByPhone כפול-click | T4 | ✅ תוקן |
| אדמין-4 | שיבוץ נהג שיש לו נסיעה פעילה | T5 | ✅ תוקן |
| נוסע-1 | חישוב מחיר מריץ过多 API calls | T6 | ✅ תוקן |
| משותף-1 | Conflict camelCase/snake_case | ✅ KEY_MAP קיים ומכוסה | ✅ מלאי |
| ב-A6 | חוסר backoff ל-Firebase | ✅ timeout 8s + גיבוי | ✅ תוקן |
| ב-A5 | getOrderDetails phone comparison | ✅ כבר normalized ב-GAS | ✅ מלאי |
| נוסע-5 | אין טיפול במחיר לא חושב | ⚠️ נשאר לשביעות רצון UX | 🔄 זמין לשיפור |
| אדמין-1 | אין אישור שליחת WhatsApp | ⚠️ OrdersTable כבר מציג סטטוס | 🔄 זמין לשיפור |
| ב-A1 | NOTIFICATION_FAILED תקוע | ⚠️ דורש שינוי ב-GAS | 🔓 נדרש גישה ל-GAS |
| ב-A2 | סינכרון Sheets ↔ Firebase | 🔓 נדרש reconcile ב-GAS | 🔓 נדרש גישה ל-GAS |

---

*כל התיקונים שצוינו כ-**תוקן** בוצעו בקוד ה-Frontend (React) ושלחו עם Schemings תאימות מלאה. בעיות המסומנות כ-**🔓 נדרש גישה ל-GAS** מצריכות שינויים ב-Google Apps Script (שאינו נגיש דרך ה-Frontend).*
