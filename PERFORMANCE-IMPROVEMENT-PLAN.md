# תוכנית שיפור ביצועים וזרימה — TaxiPro

## מטרה

**החלטת ביצוע:** שלב המדידה נדחה לפי החלטה תפעולית. השינויים ייושמו בהדרגה עם בדיקות בנייה וזרימה לאחר כל שלב; מדדי p50/p95 יתווספו בהמשך.

**בוצע כעת:** תור הודעות רקע ב־GAS, trigger לעיבוד התור, סגירת חלון יצירת הזמנה 300ms לאחר אישור שמירה, והודעת משתמש שמבהירה שהשליחה ממשיכה ברקע.

**בוצע בהמשך:** מסך התשלום משתמש ב־polling יחיד עם `statusRef`, ולכן שינויי מצב אינם יוצרים בקשות polling חדשות או לולאות מקבילות.

**בוצע בהמשך:** מערכת הניהול מבצעת prefetch לרכיבי אנליטיקה, מפה ויצירת הזמנה לאחר הצגת המסך הראשוני, כך שהפתיחה הראשונה שלהם אינה ממתינה להורדת הקוד.

לקצר את זמן ההמתנה במסכי הניהול, קבלת נסיעה, תשלום ושליחת הזמנה, תוך שמירה על מקור אמת יחיד, הרשאות קיימות, מניעת כפילויות ויכולת חזרה לאחור.

העיקרון המנחה: פעולה עסקית נשמרת ומאומתת ב־GAS/Google Sheets; Firebase משמש להקרנת מצב ועדכונים חיים; שליחת הודעות מתבצעת כתהליך רקע עם retry.

## מצב קיים והחסמים שאותרו

1. `GS/Order.gs` שומר את ההזמנה, אך `OrderService._executePostCreateActions` עדיין שולח WhatsApp ו־Telegram בתוך אותה בקשת `createOrder`. לכן חלון יצירת ההזמנה ממתין לרשת החיצונית.
2. `pages/AdminDashboard.tsx` כבר סוגר את החלון לאחר הצלחה, אך הצלחה מתקבלת רק לאחר סיום פעולות השליחה.
3. Firebase קיים לעדכונים חיים, אך אינו תור שליחה מלא ואינו מחליף את Sheets כמקור האמת.
4. מסך הניהול טוען את Recharts בחבילת JavaScript גדולה גם כאשר מסך האנליטיקה אינו פתוח.
5. קיימים polling ו־fallback במסכי הנהג והתשלום. הם חיוניים ליציבות, אך צריך למנוע polling כפול ולשמור על backoff.

## עקרונות שמירה על הזרימה

- אין שינוי שמוחק או משנה שמות של משתני סביבה קיימים.
- שימוש חוזר ב־`orderId`, `idempotencyKey`, `notificationChannels`, `status`, `paymentCompleted` ו־`authToken`.
- יצירת שדות חדשים רק כאשר נדרש בידוד ברור: `notification_job_id`, `notification_state`, `notification_attempts`, `notification_last_error`.
- כל כתיבה ל־Sheets תישאר תחת מנגנון הנעילה וה־idempotency הקיים.
- כל פעולה תמשיך להחזיר תשובת API במבנה הקיים `{ ok, data, error }`.
- Firebase לא יקבל הרשאות חדשות לקריאת רשימת נסיעות כללית. נהגים ימשיכו לקבל נסיעות דרך GAS מאומת.
- שינויי סטטוס יהיו רק מתוך טבלת המעברים הקיימת ב־`GS/Config.gs`.

## שלבי ביצוע

### שלב 0 — מדידה ובסיס יציב

**מטרה:** למדוד לפני שינוי.

- להוסיף זמני מדידה ל־`createOrder`, `acceptRideByPhone`, `markPaymentCompleted`, `completeOrder` ו־`getOrderDetails`.
- למדוד בנפרד: זמן שמירת Sheet, זמן שליחת הודעות, זמן עדכון Firebase וזמן תשובת הדפדפן.
- לשמור את המדדים ב־`Utils.log` ללא מספרי טלפון או תוכן אישי.
- לתעד baseline של p50/p95 עבור שליחה, קבלת נסיעה ותשלום.

**שער מעבר:** אין עלייה בשגיאות API או בכפילויות לפני מעבר לשלב הבא.

### שלב 1 — טעינה מהירה ללא שינוי עסקי

- להשאיר את הנתיבים וה־API הקיימים.
- להפוך גרפים, מפה, חלונות הזמנה ופרטי הזמנה ל־lazy בלבד.
- לטעון מראש את החבילה הבאה לאחר התחברות מוצלחת או כאשר המשתמש מתקרב לפעולה.
- להוציא את `recharts` מהטעינה הראשונית של `AdminDashboard` באמצעות import דינמי.
- לשמור את Service Worker הקיים ולוודא שגרסה חדשה מנקה cache ישן.
- להציג skeleton ברור במקום מסך ריק.

**קבצים עיקריים:** `pages/AdminDashboard.tsx`, `pages/DriverPortal.tsx`, `vite.config.ts`.

### שלב 2 — הפרדת שמירת הזמנה משליחת הודעות

#### בקשה מהירה

`OrderService.create` יבצע רק:

1. אימות והרשאה.
2. חישוב מחיר אם חסר.
3. בדיקת idempotency.
4. שמירת שורת ההזמנה.
5. יצירת משימת שליחה.
6. החזרת `orderId` ו־`notificationState: "queued"`.

#### worker ברקע

ליצור worker יחיד שמקבל משימות לפי `orderId`, קורא את ההזמנה מ־Sheets, מפעיל את `NotificationService.sendNewOrder`, ומעדכן:

- `queued` — נוצרה משימה.
- `sending` — השליחה התחילה.
- `sent` — לפחות ערוץ אחד הצליח.
- `failed` — כל הערוצים נכשלו.

ה-worker יהיה idempotent: אותה משימה לא תשלח הודעה כפולה לאחר retry מוצלח.

#### בחירת תשתית

1. עדיפות ראשונה: worker קיים ב־Render Bridge עם תור קטן ומתמשך.
2. fallback חינמי: Apps Script time-driven trigger שסורק משימות `queued`.
3. Firebase ישמש להפצת מצב המשימה למסכי הניהול, הנהג והנוסע.

אין להסתמך על `ScriptApp.newTrigger(...).after(1000)` כתגובה מיידית; זמן ההפעלה של trigger אינו מובטח.

**קבצים עיקריים:** `GS/Order.gs`, `GS/NotificationService.gs`, `GS/Triggers.gs`, `bridge/multi-bot.js`, `pages/AdminDashboard.tsx`.

### שלב 3 — חוויית משתמש מהירה

- `CreateOrderModal` ייסגר לאחר קבלת `orderId` ואישור שמירת ההזמנה.
- יוצג toast: `ההזמנה נקלטה; השליחה לנהגים מתבצעת ברקע.`
- `AdminDashboard` יעדכן את הרשימה מ־Firebase מיד, ויבצע refresh קל דרך GAS לאחר מכן.
- לא להפעיל `getDashboardBundle` כבד מיד לאחר יצירה; להשתמש ב־refresh ממוקד להזמנה החדשה.
- במסך קבלת נסיעה: לאחר הצלחת `acceptRideByPhone` לעבור אוטומטית ל־`/ride/:orderId`.
- במסך תשלום: לאחר כתיבת אישור התשלום לעבור למסך הבא, כאשר Firebase/polling מעדכנים את האישור הסופי.

**קבצים עיקריים:** `components/CreateOrderModal.tsx`, `pages/AdminDashboard.tsx`, `pages/AcceptRide.tsx`, `components/accept-ride/AcceptRideSuccess.tsx`, `pages/PaymentPortal.tsx`, `pages/CompleteRide.tsx`.

### שלב 4 — עדכונים חיים ו־fallback

- להפעיל listener Firebase פעם אחת לכל נסיעה פעילה.
- לשמור GAS polling כ־fallback בלבד כאשר Firebase אינו מאומת או אינו זמין.
- להשתמש ב־backoff: 3 שניות, 7 שניות, 15 שניות, עד 60 שניות.
- לעצור polling במסך שאינו פעיל או לאחר `completed`/`cancelled`.
- להשתמש ב־`statusRef` כדי למנוע closure ישן ולמנוע פתיחה חוזרת של מאזינים.

## טיפול בשגיאות

- `401` מ־Firebase לא יעצור את הזרימה; הוא יפעיל fallback ל־GAS ויוצג רק פעם אחת בלוג.
- `404` מ־GAS יגרום לאימות כתובת ה־Web App הפעילה מול `VITE_WEBAPP_URL`/`taxi_app_script_url`, בלי להחליף כתובת אוטומטית לא מוכרת.
- כשל WhatsApp או Telegram לא יבטל הזמנה שנשמרה.
- כשל לאחר שמירת Sheet יטופל על ידי worker ו־retry.
- timeout בדפדפן לא יגרום ליצירת הזמנה נוספת; ה־`idempotencyKey` הקיים יוחזר או יאשר שההזמנה כבר קיימת.

## בדיקות חובה לכל שלב

### בדיקות סטטיות

- `npx.cmd tsc --noEmit`
- בדיקת תחביר לכל קובצי GAS שהשתנו.
- `git diff --check`
- `npm.cmd run build:passenger`
- `npm.cmd run build:driver`
- `npm.cmd run build:admin`

### בדיקת זרימה חיה

1. יצירת הזמנה חדשה.
2. קבלת הודעה ב־WhatsApp/Telegram.
3. קבלת נהג והקצאה.
4. מעבר אוטומטי למסך הנסיעה.
5. סימון תשלום והמתנה לאישור.
6. עדכון הנהג ללא refresh ידני.
7. השלמת נסיעה ועדכון הנוסע.
8. הפעלת כשל זמני ב־bridge ואימות retry ללא כפילות.

## פריסה מדורגת ו־rollback

1. פריסת שלב 1 בלבד ובדיקת זמני טעינה.
2. פריסת worker במצב `shadow`, שבו הוא מתעד משימות בלי לשלוח.
3. הפעלה על ערוץ אחד, למשל Telegram בלבד.
4. הפעלה על WhatsApp ו־Telegram לאחר מדידה.
5. שמירת feature flag ב־Script Properties, לדוגמה `ASYNC_NOTIFICATIONS_ENABLED`, עם ערך ברירת מחדל `false` עד לסיום האימות.
6. rollback: החזרת הדגל ל־`false`, ואז חזרה ל־`_executePostCreateActions` הסינכרוני בלי שינוי API ללקוחות.

## קריטריוני הצלחה

- חלון יצירת הזמנה נסגר בתוך 1–2 שניות מרגע שמירת ההזמנה.
- אין צורך ב־refresh ידני במעבר בין סטטוסים.
- אין ירידה במסירת הודעות או בעלייה בכפילויות.
- p95 של קבלת נסיעה ותשלום נשאר מתחת ל־3 שניות כאשר GAS זמין.
- כל כשל של Firebase או bridge משאיר fallback פעיל דרך GAS.

