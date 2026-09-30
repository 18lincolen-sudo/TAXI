# מפרט טכני (Technical Specification)
**נכתב על ידי: המפתח הבכיר (Senior Developer)**

## 1. מחסנית טכנולוגית (Tech Stack)

*   **Backend Runtime**: Google Apps Script (V8 Engine).
*   **Database**:
    *   Primary: Google Sheets (Spreadsheet API).
    *   Realtime: Firebase Realtime Database (REST API).
*   **Frontend**: React 18, Vite, TypeScript, Tailwind CSS.
*   **Libraries**:
    *   `lucide-react` (אייקונים).
    *   `recharts` (גרפים).
    *   `firebase/app`, `firebase/database` (SDK).
*   **External APIs**:
    *   GraphHopper / OSRM (חישובי מרחק וזמן).
    *   WhatsApp Web.js / Baileys (דרך Bridge Server).

---

## 2. סכימת מסד נתונים (Schema)

הנתונים מאורגנים בגיליונות (Tabular Data). להלן המבנה המרכזי:

### טבלת הזמנות (`Orders`)
| Column | Type | Description |
| :--- | :--- | :--- |
| `order_id` | String | מזהה ייחודי (נוצר ע"י `Utils.generateId`). |
| `status` | Enum | `pending`, `confirmed`, `completed`, `cancelled`. |
| `customer_phone` | String | מנורמל לפורמט `0501234567`. |
| `pickup_address` | String | כתובת מקור. |
| `destination_address` | String | כתובת יעד. |
| `price` | Number | מחיר ללקוח בשקלים. |
| `commission` | Number | עמלת תחנה (נגזרת מ-`STATION_COMMISSION_PCT`). |
| `payment_completed` | Boolean | האם העמלה שולמה? (`TRUE`/`FALSE`). |
| `driver_id` | String | מזהה הנהג המבצע (ריק אם טרם נלקח). |
| `created_at` | Date | חותמת זמן יצירה. |

### טבלת נהגים (`Drivers`)
| Column | Type | Description |
| :--- | :--- | :--- |
| `driver_id` | String | מזהה ייחודי. |
| `phone` | String | מפתח זיהוי ראשי לכניסה. |
| `status` | Enum | `active`, `blocked`, `pending_approval`. |
| `session_secret` | String | טוקן לאימות בקשות API (JWT-like). |
| `lat`, `lng` | Number | מיקום אחרון (מסונכרן ל-Firebase). |

### הגדרות מערכת (`Settings`)
טבלת Key-Value לשליטה דינמית:
*   `BASE_PRICE`: מחיר התחלתי.
*   `PRICE_PER_KM`: תעריף לקילומטר.
*   `BRIDGE_API_KEY`: מפתח אבטחה לשרת ה-WhatsApp.

---

## 3. מבנה הקוד (Code Structure)

הקוד ב-GAS מחולק לקבצים לפי תחומי אחריות ("Services"):

*   **`code.gs`**: נקודת הכניסה (`doPost`, `doGet`). נתב (Router) שמפנה בקשות ל-Service המתאים.
*   **`GS/Order.gs`**: לוגיקה של הזמנות (יצירה, עדכון, ביטול, הקצאת נהג). מכיל את הלוגיקה של אימות תשלום ו-timeout.
*   **`GS/Driver.gs`**: ניהול נהגים, הרשמה, ועדכון מיקום.
*   **`GS/Pricing.gs`**: מנוע התמחור. מכיל את הלוגיקת Fallback בין GraphHopper ל-OSRM.
*   **`GS/Utils.gs`**: פונקציות עזר. חשוב: המרת אובייקטים (`toSnakeCase`), נעילות (`withLock`), לוגים.
*   **`GS/Firebase.gs`**: מחלקה (Class) לניהול התקשורת מול Firebase (קריאה/כתיבה ב-REST).

---

## 4. תהליכים קריטיים (Critical Flows)

### בדיקת תשלום ועמעום (Payment Timeout)
פונקציית `checkPaymentTimeouts` (רצה בטריגר כל דקה):
1.  סורקת הזמנות בסטטוס פעיל אך ללא תשלום (`payment_completed = FALSE`).
2.  בודקת אם עברו **5 דקות** מאז העדכון האחרון.
3.  במידה וכן: הופכת את הסטטוס ל-`pending`, מסירה את הנהג, ומעדכנת מיידית ב-Firebase כדי "לזרוק" את הנהג מהמסך.

### סינכרון היברידי (Hybrid Sync)
כל פונקציית עדכון (למשל `OrderService.update`) מבצעת:
1.  כתיבה ל-Google Sheet (מקור האמת).
2.  קריאה ל-`Firebase.update` עם האובייקט המעודכן (לשיקוף ל-Frontend).

---

## 5. הנחיות למפתח

*   **שינוי סכמה**: בהוספת עמודה חדשה, יש לעדכן את `GS/Config.gs -> Schema.Columns` ולהריץ `setupSystem()`.
*   **הוספת API**: יש לרשום את הפונקציה ב-`ActionHandlers` ב-`code.gs` ולהוסיף הרשאה מתאימה.
*   **טיפול בשגיאות**: תמיד לעטוף קריאות חיצוניות (API) ב-`try/catch` ולרשום לוג שגיאה עם `Utils.log`.
