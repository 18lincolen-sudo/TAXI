# מפרט האלגוריתם של אתר הנוסע

מסמך זה מתאר את אתר הנוסע מבחינה תכנותית: זרימות, נתיבים, נתונים, פעולות שרת ושילובי תשתית. הוא אינו מפרט עיצוב חזותי.

## 1. תחום והנחות

- האתר הוא אפליקציית React/Vite נפרדת עם נקודת כניסה `entries/passenger.tsx`.
- האתר נבנה ונפרס בנפרד ב־Netlify כיעד `passenger`; אתרי הנהג והניהול הם builds עצמאיים, וכולם משתמשים ב־GAS המשותף. מיפוי היעדים מוגדר ב־`scripts/netlify-target.mjs`.
- היישום מבוסס על `apps/PassengerApp.tsx`, דפי הנוסע והשירותים המשותפים המפורטים בסוף המסמך.
- ה־backend הפעיל הוא Google Apps Script (להלן GAS). נתוני הזמנות/לקוחות נשמרים דרך GAS; הממשק לא קורא ישירות מ־Firebase Realtime Database.
- MASTER הוא מקור תוכן אופציונלי בלבד: כשהוא מופעל, הוא יכול להחליף טקסטים בדף הבית; כשהוא כבוי או לא זמין, משתמשים בטקסטים המקומיים. הוא אינו חלק מזרימות ההזמנה, האימות או סנכרון הנתונים, והאתר חייב לפעול בלעדיו.
- אין להעתיק למסמך או לקוד ערכי סביבה, כתובות deployment, מפתחות API, מזהי לקוח, tokens או סודות. הגדרות נדרשות מופיעות כאן בשמות משתנים בלבד.
- המסמך מתאר את המימוש והחיבורים כפי שהם בקוד. סעיף 13 מפרט פערים והתנהגויות שכדאי להכיר לפני שחזור.

## 2. מבנה ריצה וארכיטקטורה

1. `entries/passenger.tsx` טוענת את `PassengerApp`, את CSS הכללי ואת `styles/ux-passenger.css`.
2. `PassengerApp` מספקת i18n, `BrowserRouter`, טעינה עצלה של דפי תוכן, error boundary ומעטפת SEO.
3. דפי הנוסע קוראים ל־`services/passengerApi.ts` או ל־`services/api.ts`.
4. `sendToBackend(action, payload)` מעביר בקשת POST ל־GAS. GAS מבצע ולידציה, הרשאה, פעולת דומיין וגישה ל־Google Sheets/שירותים חיצוניים.
5. אימות WhatsApp כולל גם Bridge נפרד: הדפדפן פותח מולו session ומבצע polling; GAS תובע (claim) את תוצאת האימות מה־Bridge ומנפיק session token של נוסע.
6. מעקב הנסיעה מבקש את מצב ההזמנה מ־GAS. GAS מחזיר נתוני נהג ומיקום מצומצם לפי ההרשאות. הדפדפן אינו מאזין ישירות ל־Firebase.

### כללי שפה ותוכן

`PassengerI18nProvider` מנהל שפה וכיוון תצוגה. הטקסטים עוברים דרך `t(...)`; שדות, הודעות, תאריכים ו־SEO משתמשים בשפה/locale הנוכחיים. יש להתאים כיוון RTL/LTR לכל מסך. תוכן ברירת המחדל מגיע מהפרויקט; MASTER רשאי להחליף טקסטים בדף הבית בלבד ואינו מקור אמת לנתוני נוסע או נסיעה.

## 3. נתיבים והרשאות

| נתיב | גישה | תפקיד |
|---|---|---|
| `/` | ציבורי | דף הבית. למשתמש לא מחובר מוצגים כניסה/הרשמה; מסך הבית האישי מוצג רק כשקיימים טלפון ו־token מקומיים. |
| `/order` | נדרש session נוסע תקף | אשף יצירת הזמנה. |
| `/order-taxi` | ציבורי, redirect | מפנה ל־`/order`, ושם מתבצעת בדיקת session. |
| `/track-order` | נדרש session נוסע תקף | חיפוש/מעקב אחר הזמנה ומפה. |
| `/profile` | נדרש session נוסע תקף | פרופיל, היסטוריה, סטטיסטיקה והגדרות. |
| `/ride/:orderId` | נדרש session, redirect | מפנה ל־`/track-order?orderId=...`. |
| `/rate-ride` | ציבורי | דירוג נסיעה לפי `orderId` ו־`ratingToken`. |
| `/privacy-policy`, `/terms-of-use`, `/about`, `/services`, `/compare`, `/faq` | ציבורי | דפי מידע ותוכן. דפי המדיניות והתקנון סטטיים ואינם קוראים ל־backend. |
| `/blog`, `/blog/:slug` | ציבורי | מגזין ומאמרים מתוך `data/blogArticles.ts`; אין צורך ב־API של תוכן כדי להציגם. |
| `/smart-preview` | DEV בלבד | תצוגת preview; בסביבת production מוצג Not Found. |
| כל נתיב אחר | ציבורי | Not Found. |

`/blog-page` מופיע בקבועי הנתיבים אך אינו מחובר כנתיב פעיל ב־router.

## 4. אימות נוסע ב־WhatsApp

### 4.1 התחלה

1. בדף הבית בוחרים התחברות או יצירת חשבון.
2. מזינים מספר טלפון; בהרשמה מוצג גם שדה שם. הממשק מאמת מספר ישראלי ומנרמל אותו לפני שליחה.
3. `startWhatsAppLogin(phone, 'passenger')` שולח JSON ב־POST אל Bridge:

   ```json
   { "phone": "<normalized phone>", "role": "passenger" }
   ```

4. ה־Bridge מחזיר `sessionId`, `waLink`, `expiresAt`. הלקוח דורש `sessionId` באורך/תבנית הצפויים, קישור HTTPS ל־`wa.me`, ומחרוזת הודעה המתחילה בקידומת הכניסה של TAXIPRO.
5. פרטי ההמתנה נשמרים ב־`sessionStorage` תחת מפתח תפקיד כדי שניתן יהיה להמשיך לאחר חזרה מ־WhatsApp או טעינת הדף מחדש.
6. במכשיר Android/iPhone הקישור נפתח באותה לשונית; בדפדפן desktop נפתחת לשונית חדשה במהלך פעולת המשתמש. במסך ההמתנה ניתן להמשיך את התהליך.

### 4.2 המתנה והשלמת session

1. הלקוח שולח בקשת `POST /whatsapp-auth/status` עם `{ "sessionId": "..." }` כל 3 שניות.
2. polling נמשך עד 5 דקות. timeout לבקשת status הוא 10 שניות; עד שתי תקלות polling רצופות נסבלות, והשלישית מפסיקה את התהליך. תוצאה `expired` מפסיקה מיד את ההתחברות.
3. לאחר status `verified`, הלקוח קורא ל־GAS:

   ```json
   {
     "action": "completeWhatsAppLogin",
     "payload": { "sessionId": "...", "role": "passenger", "name": "<registration name, when registering>" },
     "authToken": ""
   }
   ```

4. GAS קורא ל־Bridge endpoint `/whatsapp-auth/claim` באמצעות מפתח סודי server-side, בודק שה־role הוא `passenger` ומנרמל את הטלפון.
5. GAS יוצר/מעדכן רשומת לקוח, מייצר `session_secret`, בודק שהשמירה הצליחה, ומחזיר `{ ok: true, data: { phone, token } }`. ה־token בפועל הוא session token של נוסע; הוא נשלח רק ללקוח.
6. הלקוח מנרמל ומוודא את הטלפון, שומר `taxi_passenger_phone` ו־`taxi_passenger_token` ב־`localStorage`, שומר cache מקומי של שם בהרשמה, מנקה את ה־pending login ומנווט ל־`/order`.

### 4.3 בדיקת session והגנה על נתיבים

- `ProtectedRoute` דורש גם טלפון וגם token שמורים. הוא קורא ל־`verifyPassengerToken` מול GAS, עם timeout של 15 שניות.
- session שאומת לאחרונה נשמר בזיכרון למשך 5 דקות כדי למנוע בקשה חוזרת בכל מעבר נתיב.
- תשובת שרת מפורשת של דחייה מנקה את session ומחזירה לדף הבית עם הודעת התחברות. כשל תקשורת אינו מנתק את המשתמש; מוצג מסך נסיון חוזר.
- יציאה מנקה פרטי session, פרופיל, התראות מקומיות, מסלולים אחרונים וטיוטת הזמנה. הסרה של הטלפון ב־tab אחר גורמת לממשק לזהות שהמשתמש יצא.
- wrappers של `requestOTP`/`verifyOTP` עדיין קיימים לתאימות, אך אינם זרימת ההתחברות הפעילה של נוסע; GAS מחזיר עבורם `410` ומפנה לאימות WhatsApp.
- בהרשמה, שם באורך 2–100 תווים נשמר כחלק מ־pending login כדי לשרוד חזרה מ־WhatsApp/טעינת דף, ונשלח ל־GAS יחד עם השלמת האימות. בהתחברות רגילה אין לשלוח שם ריק כדי לדרוס פרופיל קיים.

## 5. שכבת API של GAS

### 5.1 פרוטוקול וכתובת

`sendToBackend` שולח בקשת POST עם `Content-Type: text/plain;charset=utf-8`, ובגוף:

```json
{
  "action": "<action name>",
  "payload": { "<snake_case fields>": "..." },
  "authToken": "<application session token or empty>"
}
```

- סדר מציאת כתובת GAS: cache בזיכרון, `localStorage` בשם `taxi_app_script_url`, מפתח legacy `taxi_app_script_url_v3` (שנודד למפתח החדש), ואז כתובת build-time מ־`VITE_WEBAPP_URL` או ברירת המחדל המוגדרת בקוד.
- אין לכלול במסמך או לשחזור ערך URL. יש להגדיר endpoint תקף דרך סביבת הפריסה.
- ה־payload מומר ל־snake_case לפני שליחה; תשובת GAS מנורמלת בחזרה ל־camelCase, אלא אם ביקשו במפורש תשובה raw.
- ברירת המחדל ל־timeout היא 45 שניות. `sendToBackend` מחזיר אובייקט `{ ok, data?, error?, errorCode? }`; בתקלות תקשורת שמיוצרות בצד הלקוח עשוי להופיע `error_code`. מפתחות תשובה מ־GAS מנורמלים ל־camelCase.
- GAS שומר תוצאת idempotency רק כאשר התשובה היא `{ ok: true }`. שגיאת שרת או חסימת קצב אינן נשמרות, ולכן אותה בקשה עם אותו `idempotencyKey` יכולה להתבצע שוב. בדיקת idempotency קודמת לבקרת הקצב; יצירת הזמנה חדשה מאותו טלפון מוגבלת לבקשה אחת בכל `ORDER_RATE_LIMIT_SEC` שניות (כעת 5), אך ניסיון חוזר עם אותו request ID אינו נספר כבקשה חדשה.
- שכבת ה־API יוצרת `idempotencyKey` לפעולות הכתיבה המוגדרות בה: `createOrder`, `updateOrder`, `acceptRideByPhone`, `acceptByTelegramWebApp`, `completeOrder`, `markPayment`, `markPaymentCompleted`, `cancelOrder`, `registerDriverAndAssignOrder`, `registerDriverSelf` ו־`updateDriverProfile`. עבור הנוסע הפעולות הרלוונטיות ברשימה הן `createOrder` ו־`cancelOrder`.
- רענון אוטומטי של token ב־`sendToBackend` מיועד ל־admin; אין להסתמך עליו עבור session נוסע.

### 5.2 פעולות API של נוסע

| Action | אימות | קלט מרכזי | שימוש ותוצאה |
|---|---|---|---|
| `verifyPassengerToken` | phone + token נוסע | `{ phone, token }` | בדיקת תוקף session לפני הצגת נתיב מוגן. |
| `completeWhatsAppLogin` | session WhatsApp שניתן לתביעה | `{ sessionId, role: "passenger", name? }` | GAS תובע את האימות מה־Bridge ומחזיר `phone`, `token`; שם נשלח רק בהרשמה. |
| `getSystemSettings` | ציבורי | ללא שדות | החזרת הגדרות ציבוריות/allowlisted עבור ממשק הנוסע. אין להעביר סודות או להניח שכל הגדרת admin מוחזרת; בקרות הפיילוט `PAYMENT_REQUESTS_ENABLED` ו־`FREE_RIDES_PER_NEW_DRIVER` אינן מוחזרות לנוסע. |
| `searchAddress` | ציבורי | `{ q, lat?, lon? }` | חיפוש כתובת; `q` קצר משני תווים מחזיר מערך ריק ללא קואורדינטות, ובקואורדינטות מתבצע reverse geocoding. חיפוש טקסט משתמש ב־GraphHopper, Google Places ואז geocoder מובנה. התשובה היא `{ data: [...], provider? }`; בהתאם לספק, איבר עשוי לכלול `displayName`, `name`, `fullAddress`, קואורדינטות או `placeId`. |
| `calculatePrice` | ציבורי | `{ pickupAddress, pickupExactAddress?, destinationAddress, destinationExactAddress?, pickupLat?, pickupLng?, destLat?, destLng?, pickupDate?, pickupTime? }` | `data` כולל `price`, `distanceKm`, `duration`, `multiplier`, `pricingSource`, `fallbackWarning`. |
| `createOrder` | token נוסע; טלפון payload חייב להתאים לטלפון ה־token | פרטי נוסע, מסלול, זמן, מחיר, תשלום וכו׳ | יצירת הזמנה והחזרת `orderId` ו־`notificationState`. |
| `getOrderStatus` | token נוסע | `{ orderId, phone }` | `data` מצומצם: מזהה, סטטוס, זמנים, כתובות כלליות וקואורדינטות, מיקום נהג אם קיים, מחיר, אמצעי תשלום, מצב תשלום ופרטי נהג מורשים. נתוני קשר ישירים מוגבלים לבעל ההזמנה. |
| `getOrder` | token נוסע לפי handler | `{ orderId, phone }` | handler הוא alias ל־`getOrderStatus`, אך חסר ב־`publicActions` של `doPost`; לקוח נוסע רגיל משתמש ב־`getOrderStatus`. |
| `cancelOrder` | token נוסע השייך להזמנה | `{ orderId }` | GAS מאפשר לנוסע לעדכן רק סטטוס ביטול להזמנה שלו; מעבר הסטטוס נבדק ב־state machine. הצלחה מחזירה `{ ok: true }`. |
| `getPassengerHistory` (`getCustomerOrders` הוא alias) | token נוסע וטלפון תואם | `{ phone, page, limit }` | `{ items, total, completedRides, totalSpent, page, limit, hasMore }`; ברירת מחדל 10 פריטים, תקרה 50. הבית מבקש 20 והפרופיל עד 50. |
| `getPassengerProfile` | token נוסע וטלפון תואם | `{ phone }` | `{ phone, name, email, totalRides, memberSince }`; אם אין עדיין רשומת לקוח מוחזר פרופיל ריק באותו מבנה. |
| `updatePassengerProfile` | token נוסע וטלפון תואם | `{ phone, name, email }` | שומר שם ודוא״ל ומחזיר את מבנה הפרופיל המעודכן. |
| `loginWithGoogle` | token נוסע וטלפון שכבר אומת | `{ type: "passenger", idToken, phone }` | GAS מאמת מול Google, מקשר לפי חשבון/דוא״ל/טלפון, ומחזיר `phone`, `googleId`, `token`, `name`, `email`, `totalRides`, `memberSince`; אינו תחליף לאימות טלפון. |
| `submitRating` | ללא session נוסע; נדרש `ratingToken` תקף | `{ orderId, ratingToken, rating, comment? }` | דירוג נסיעה. ה־backend מחזיר `{ ok: true }`, ומגביל לנסיעה שהושלמה, token חד־פעמי והערה עד 1000 תווים. |
| `getTaxiNews` | ללא session רק ב־GET; ה־POST אינו ב־allowlist הציבורי | ללא שדות | `LandingPage.tsx` ו־`BlogPage.tsx` הישנים קוראים ל־wrapper ב־POST, אך אינם מחוברים ל־router הפעיל. `/blog` ו־`/blog/:slug` הפעילים משתמשים במאמרים מקומיים. |

`createOrder` מחזיר `data: { orderId, price, notificationState }`, כאשר מצב ההודעה יכול להיות `sent`, `queued`, `queued_fallback`, `retry_pending` או `queue_failed`. בשידור חוזר עם אותו מפתח עשויים להתווסף `idempotentReplay: true` ו־`notificationState: "already_exists"`. הזמנה שנשמרה אינה מתבטלת עקב כשל בשליחת הודעות.

ה־Bridge הוא API נפרד מ־GAS. פעולות הלקוח הרלוונטיות לכניסה הן:

| Bridge endpoint | גוף | משמעות |
|---|---|---|
| `POST /whatsapp-auth/start` | `{ phone, role: "passenger" }` | יצירת בקשת אימות והחזרת session וקישור WhatsApp. |
| `POST /whatsapp-auth/status` | `{ sessionId }` | בדיקת `pending` / `verified` / `expired`. |
| GAS → `POST /whatsapp-auth/claim` | `{ sessionId }`, עם מפתח server-side | תביעה חד־פעמית של פרטי זהות מאומתים על ידי GAS. |

## 6. הזמנת נסיעה

### 6.1 אשף UI

הדף `CustomerOrder` הוא אשף בן שלושה שלבים:

1. **מסלול**: עיר איסוף, כתובת מדויקת, מספר בניין והערות; עיר יעד, כתובת מדויקת, מספר בניין והערות. ערים נבחרות מתוך השלמה מקומית; מקומות/כתובות יכולים להיבחר דרך Google Places.
2. **מועד**: תאריך ושעה. ברירת המחדל היא כשתי דקות קדימה לפי `Asia/Jerusalem`.
3. **פרטים ומחיר**: שם, טלפון, מספר נוסעים, מטען, מספר טיסה, אמצעי תשלום (`cash`, `credit`, `bit`), מחיר ותוספת/טיפ באמצעות רכיב ההצעה.

כל כתובת מדויקת ומספר בניין עוברים דרך `formatAddressWithBuildingNumber` ומאוחדים לפני שליחה. מספר בניין נבדק לפי תבנית ואורך מקסימלי 12 תווים. השדות `pickupLat`, `pickupLng`, `destLat`, `destLng` נשמרים כשקיימות קואורדינטות.

הזמנות קודמות יכולות לספק שלושת המסלולים האחרונים השונים. בחירה ב״הזמן שוב״ שומרת route draft ב־`sessionStorage`; הדף קורא אותו בעת טעינה.

### 6.2 בחירת כתובת ומיקום

- חיפוש Google Places משתמש במפתח build-time `VITE_GOOGLE_MAPS_API_KEY`; ה־UI יכול להשתמש גם בשדות המפתח שבהגדרות הציבוריות אם קיימים.
- בחירה מ־Places מעדכנת כתובת וקואורדינטות, ובמידת האפשר מפרידה רכיב `street_number` לשדה מספר הבניין.
- כפתור מיקום משתמש ב־`navigator.geolocation`, שומר קואורדינטות, ואז קורא ל־`searchAddress` עם קואורדינטות ו־`q` ריק. GAS מבצע reverse geocoding ומחזיר כתובת ורכיבי עיר כשנמצאה תוצאה.
- קלט קולי משתמש ב־`PassengerVoiceButton`; כתובת שנאמרה נשמרת ככתובת מדויקת. אם נמצא שם עיר מתוך רשימת הערים המקומית, הוא נשמר גם כעיר. פקודת אישור ההזמנה מתקבלת רק עבור אחת מהפקודות המוגדרות: „אשר הזמנה”, „אישור הזמנה”, „אשר את ההזמנה”.

### 6.3 חישוב מחיר

1. שינוי עיר, כתובת מדויקת, מספר בניין, קואורדינטות, תאריך או שעה מבטל מיד מחיר קודם. חישוב אוטומטי לאחר debounce של 1.5 שניות מתבצע רק בשלב 3, לאחר מילוי פרטי החובה (שם, טלפון, ערי איסוף ויעד, מועד, וקואורדינטות מלאות או שתי כתובות מדויקות). כך הקלדה בשדות המסלול אינה מפעילה בקשות מחיר חוזרות.
2. כפתור החישוב הידני נשאר זמין לאחר השלמת אותם פרטי חובה. הגשת הזמנה קולית דורשת מחיר חיובי.
3. בקשות חישוב מקבלות ערים, כתובות מדויקות לאחר צירוף מספרי בניין, תאריך/שעה וקואורדינטות. תוצאת בקשה ישנה לא תעדכן את הטופס לאחר שהקלט השתנה.
4. GAS משתמש בקואורדינטות אם נשלחו; אחרת מבצע geocoding בשרשרת GraphHopper → Google Maps → geocoder מובנה.
5. GAS מחשב מסלול דרך GraphHopper. רק תוצאה שאינה משוערת ואינה מספק Haversine נחשבת תוצאת מסלול תקינה לחישוב לפי מרחק. אם המסלול נכשל, הוא משוער או התקבל מ־Haversine, GAS מחפש מחיר קבוע לזוג הערים; אם אין מחיר כזה, החישוב נכשל ומוחזרת שגיאה.
6. עבור מסלול תקין המחיר הוא `BASE_PRICE + distanceKm * PRICE_PER_KM` (ברירות מחדל בקוד: 35 ו־4, בהתאמה), עם מכפיל חלון עומס לפי שעת האיסוף (ברירת מחדל למכפיל: 1.0). מחירון קבוע אינו מוכפל. תוצאת המחיר מעוגלת למספר שלם.
7. התשובה יכולה לכלול `price`, `distanceKm`, `duration` ו־`fallbackWarning`. ה־UI מציג מחיר, מרחק/משך ואזהרת fallback.

### 6.4 שליחת הזמנה ו־backend

ה־UI בונה payload הכולל `customerName`, `customerPhone`, כתובות/הערות איסוף ויעד, `pickupDate`, `pickupTime`, קואורדינטות, `passengers`, `luggage`, `flightNumber`, `paymentMethod`, `price`, `tipAmount` ו־`idempotencyKey`. `sendToBackend` ממיר את המפתחות ל־snake_case. מספר הטלפון מנורמל ונשמר כ־`taxi_passenger_phone`.

ב־GAS:

1. נבדקים שדות ההזמנה החיוניים וה־payload.
2. נבדק session נוסע והטלפון שבהזמנה חייב להתאים לטלפון שב־token.
3. נעשה ניסיון לקבל Script Lock; אם המערכת עמוסה מוחזרת שגיאת 503 מפורשת.
4. עבור session נוסע, GAS מחשב מחדש מחיר בסיס לפי המסלול והמועד, מוסיף אליו `tipAmount` ומחזיר את הסכום שנשמר. המחיר החיובי שהלקוח שלח אינו מקור אמת. בפעולת admin, מחיר חיובי שהוזן ידנית נשמר; אם חסר מחיר, GAS מנסה לחשב אותו מחדש.
5. נבדקת כפילות לפי idempotency key (חלון בדיקה של 10 דקות), ונשמרת הזמנה עם מזהה `TAXI-...` וסטטוס התחלתי `pending`.
6. לאחר שמירת ההזמנה ה־lock משתחרר; הודעות לנהגים/פעולות לאחר יצירה נשלחות או נכנסות לתור. תשובת ההצלחה כוללת `orderId` ו־`notificationState`; תקלה בהפצת ההודעה אינה מוחקת הזמנה שנשמרה.
7. ה־UI מציג מסך הצלחה ומבצע polling ל־`getOrderStatus` כל 10 שניות עד סטטוס `completed` או `cancelled`.

## 7. מעקב, ביטול ומפה

- `/track-order` מוגן ב־session נוסע. מזינים מספר הזמנה בלבד או פותחים עם `?orderId=...`; מספר הטלפון נלקח מהחשבון המאומת ולא מהחיפוש או מה־URL.
- בקשה ראשונית נעשית מיד לאחר הזנת מזהה/פתיחת קישור, ו־polling כל 10 שניות מתחיל לאחר שהתקבלה הזמנה; הוא נעצר ב־`completed`/`cancelled`.
- `getOrderStatus` עובר דרך GAS, ולא דרך listener של Firebase. ממשק הנוסע לא נרשם ל־`active_orders`.
- `LiveMap` מקבל נקודת איסוף/יעד, מיקום נהג וכיוון אם זמינים. המיקום והפרטים מוגבלים לתשובה המאושרת על ידי GAS.
- סטטוסים עיקריים המוצגים: `pending`, `broadcasted`, `waiting_approval`, `paid`, `assigned`, `confirmed`, `driver_en_route`, `arrived`, `on_route`, `passenger_picked_up`, `in_progress`, `completed`, `cancelled`. ה־timeline מנרמל ערכים לאותיות קטנות וממפה aliases לשלבי התצוגה.
- ביטול מוצע בממשק כאשר ההזמנה נמצאת ב־`pending`, דורש אישור `window.confirm`, ושולח `cancelOrder`. GAS מאמת בעלות ומאשר רק שינוי סטטוס לביטול של נוסע; state machine בודק את תקינות המעבר.

## 8. פרופיל, היסטוריה ו־Google

- טעינת פרופיל והיסטוריה מתבצעת מול GAS עם `taxi_passenger_token`.
- היסטוריה: בקשה ראשונה עד 50 הזמנות, יחד עם `completedRides` ו־`totalSpent`. הבית מבקש 20 פריטים כדי להציג הזמנה פעילה ולחלץ מסלולים אחרונים.
- פרופיל: `getPassengerProfile` מחזיר שם, טלפון, דוא״ל, סך נסיעות ותאריך הצטרפות. `updatePassengerProfile` שומר שם ודוא״ל.
- תוויות סטטוס בפרופיל משתמשות במיפוי המשותף `getStatusConfig` כדי לנרמל סטטוסים לתוויות.
- Google Identity מוצג כשהפרופיל המקומי אינו קיים. הלקוח שולח credential (`idToken`) יחד עם טלפון מאומת ל־`loginWithGoogle`; GAS מאמת ומחזיר פרופיל/session.
- כרטיסי נסיעה מפנים דרך `/ride/:orderId`, שמנותב למסך המעקב.
- לשונית ההתראות קוראת את `taxi_passenger_notifications` מ־localStorage. היא אינה מחוברת כרגע ל־API של פיד התראות.
- מסלולים אחרונים נשמרים תחת `taxi_passenger_recent_routes`, יחד עם טלפון המשתמש, ומוגבלים לשלושה מסלולים שונים.

## 9. דירוג נסיעה

`/rate-ride` ציבורי ומקבל `orderId` ו־`ratingToken` מהקישור. הדף שולח ציון 1–5 והערה אופציונלית ל־`submitRating`. ה־backend מוודא שההזמנה הושלמה, שה־token מתאים וחד־פעמי, מגביל את ההערה ל־1000 תווים ומעדכן ממוצע דירוג נהג. אין לדרוש session נוסע עבור דף זה.

## 10. תוכן ציבורי, SEO ומידע

- דפי אודות, שירותים, השוואה, FAQ, `/privacy-policy` ו־`/terms-of-use` הם דפי תוכן ציבוריים. דפי המדיניות והתקנון מוגשים מקומית ואינם קוראים ל־API. יש לשמר קישורים להזמנה ולדפי המידע.
- `/blog` ו־`/blog/:slug` קוראים את `data/blogArticles.ts` מקומית, מציגים מאמרים/תוכן HTML, ומגדירים metadata ו־schema.org. אין צורך ב־`getTaxiNews` להצגת דפים אלה.
- `SeoMeta`/Helmet מעדכנים title, description, תמונה ו־schema לפי המסך/המאמר.
- MASTER מופעל רק לפי `VITE_MASTER_CONTENT_ENABLED=true`; כשהוא כבוי, נכשל או לא מספק מפתח מסוים, מוצג הטקסט המקומי. תוכן MASTER יכול להחליף טקסטים בדף הבית בלבד.

## 11. אחסון מקומי

| מפתח | אחסון | תוכן |
|---|---|---|
| `taxi_passenger_phone` | `localStorage` | מספר נוסע שאומת. |
| `taxi_passenger_token` | `localStorage` | session token של נוסע ל־GAS. |
| `taxi_passenger_profile` | `localStorage` | cache של פרטי פרופיל. |
| `taxi_passenger_notifications` | `localStorage` | התראות מקומיות שמוצגות בפרופיל. |
| `taxi_passenger_recent_routes` | `localStorage` | עד שלושה מסלולים אחרונים, משויכים לטלפון. |
| `taxi_pending_whatsapp_login_passenger` | `sessionStorage` | session, phone, שם הרשמה ו־purpose (`login`/`registration`) להמשך תהליך WhatsApp ממתין. |
| `taxi_passenger_order_draft` | `sessionStorage` | טיוטת מסלול להזמנה מחדש. |
| `taxi_app_script_url` | `localStorage` | כתובת GAS שנבחרה; יש להימנע מהכנסת ערך פרטי למסמך. |

בעת יציאה או דחיית session יש לנקות את נתוני הזיהוי והטיוטות לפי ההתנהגות שב־`clearPassengerSession`.

## 12. הגדרות וגבולות אחריות

שמות משתני סביבה/הגדרות שהמימוש עשוי לקרוא:

- `VITE_WEBAPP_URL` — כתובת GAS בזמן build; אפשר גם להגדיר URL ב־localStorage.
- `VITE_WHATSAPP_RENDER_URL` — כתובת ה־Bridge הציבורי עבור תהליך אימות WhatsApp.
- `VITE_GOOGLE_MAPS_API_KEY` — שילוב Google Places בממשק הזמנה, אם נדרש.
- `VITE_GOOGLE_CLIENT_ID` — Google Identity בפרופיל, אם מופעל.
- `VITE_MASTER_CONTENT_ENABLED` — הפעלת החלפת טקסטים בדף הבית באמצעות MASTER; ברירת המחדל היא כבוי.
- `VITE_MASTER_API_URL` — כתובת API של MASTER כששילוב התוכן מופעל.
- `GH_API_KEY`, `GOOGLE_MAPS_API_KEY` — מפתחות geocoding/routing של GAS; לשמור ב־backend/Script Properties ולא בלקוח.
- `BRIDGE_API_KEY` — סוד server-side בין GAS ל־Bridge; לא לחשוף בדפדפן או במסמך.

בצד השרת, GAS הוא שער ההרשאות והשירותים. Google Sheets משמש מקור נתונים להזמנות/לקוחות לפי שירותי הדומיין; Firebase משמש אינטגרציה פנימית/מיקום נהג לפי תצורת השרת. הממשק אינו צריך Firebase client SDK כדי לבצע פעולות נוסע.

### בקרות תשלום הנהגים אינן חלק מזרימת הנוסע

המתג הגלובלי `PAYMENT_REQUESTS_ENABLED` ומכסת `FREE_RIDES_PER_NEW_DRIVER` חלים על בקשות עמלה של נהגים בלבד. הם אינם משנים את מחיר הנסיעה, את אמצעי התשלום שבחר הנוסע או את יצירת ההזמנה. נקודת הקצה הציבורית `getSystemSettings` מחזירה allowlist ואינה כוללת את שני המפתחות האלה; החלטת הפטור נעשית ב־GAS בזרימת שיוך/תשלום הנהג.

## 13. פערים והתנהגויות קיימות שיש לשמר או לקבל עליהן החלטה

אלה פרטים שנצפו בקוד הנוכחי, ולא הנחיות ליצירת תלות חדשה:

1. **MASTER בדף הבית:** השילוב אופציונלי ומוגבל לתוכן תצוגה; דף הבית משתמש בטקסט מקומי כשהשילוב כבוי או כשהבקשה נכשלת.
2. **OTP:** פונקציות עטיפה קיימות, אך GAS מחזיר `410` עבור OTP של נוסע. אין לבנות סביבן את זרימת הכניסה.
3. **התראות בפרופיל:** התראות נקראות מ־localStorage בלבד; אין להתייחס אליהן כסנכרון שרת.
4. **תוכן בלוג:** `getTaxiNews` קיים כ־wrapper; שתי קומפוננטות legacy משתמשות בו, אך הן אינן מחוברות ל־router הפעיל. הנתיבים הפעילים `/blog` ו־`/blog/:slug` משתמשים במאמרים מקומיים.
5. **מפתח הזמנה:** `CustomerOrder` יוצר `idempotencyKey` חדש בכל שליחה. GAS מחזיר תוצאה קודמת רק להצלחה עם אותו מפתח; כשל אינו ננעל וניתן לנסות שוב עם אותו מפתח. ניסיון ידני חדש לאחר timeout עשוי לשאת מפתח אחר, ולכן אינו מזוהה בהכרח כאותה בקשה ועלול להיחסם זמנית בבקרת הקצב.

## 14. מבנה פיתוח ובנייה

- נקודת כניסה: `entries/passenger.tsx`.
- פקודות build/בדיקה תלויות ב־`package.json` ובהגדרות Vite של הפרויקט; יש להשתמש בפקודות passenger הקיימות ולא לבנות את אפליקציות הניהול/נהג כחלק מאתר הנוסע.
- אתר הנוסע משתמש בנתיבים של React Router. בפריסה יש להגדיר rewrite של השרת ל־entrypoint של passenger עבור נתיבים פנימיים, כדי ש־`/order`, `/profile`, `/rate-ride` וכדומה ייטענו גם בטעינה ישירה.
- משתני סביבה נחוצים צריכים להיות מוגדרים בזמן build/deploy לפי השירותים שמופעלים; ערכים סודיים של GAS/Bridge נשארים בשרת.

## 15. מפת קוד למימוש

- `entries/passenger.tsx` — כניסת build.
- `apps/PassengerApp.tsx` — shell, דף בית, אימות, route guards ו־router.
- `config/routes.ts` — קבועי נתיבים.
- `config/passengerI18n.tsx` — שפה, תרגום וכיוון.
- `services/api.ts` — כתובת GAS, envelope, timeout, נרמול שדות וטיפול בתקלות.
- `services/passengerApi.ts` — פעולות API, בדיקת session, מסלולים אחרונים וטיוטת הזמנה.
- `services/whatsappLogin.ts` — בקשות Bridge, polling והמשכיות login.
- `pages/CustomerOrder.tsx` — אשף הזמנה, מחיר, כתובות, building number ושליחה.
- `pages/OrderStatus.tsx` — חיפוש/מעקב, polling, מפה וביטול.
- `pages/PassengerProfile.tsx` — פרופיל, היסטוריה, Google ועדכון פרטים.
- `pages/RateRide.tsx` — דירוג ציבורי.
- `pages/PrivacyPolicy.tsx`, `pages/TermsOfUse.tsx` — תוכן מדיניות ותנאים ללא חיבור backend.
- `components/GooglePlacesAutocomplete.tsx`, `components/CityAutocomplete.tsx`, `components/PassengerVoiceButton.tsx`, `components/LiveMap.tsx` — רכיבי כתובות, קול ומפה.
- `utils/address.ts` — צירוף/בדיקת מספר בניין.
- GAS: `GS/entrypoints/HttpEntrypoints.gs`, `GS/api/ActionHandlers.*.gs`, `GS/security/AuthWhatsAppLogin.gs`, `GS/domain/orders/OrderCreation.gs`, `GS/domain/orders/OrderUpdates.gs`, `GS/domain/pricing/Pricing.gs`, שירותי לקוח ודירוג.
- תוכן ציבורי מקומי: `data/blogArticles.ts` וקובצי התוכן/תרגום בפרויקט.
