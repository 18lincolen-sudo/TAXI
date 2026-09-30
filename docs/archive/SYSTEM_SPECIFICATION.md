# מפרט מערכת (System Specification)
**נכתב על ידי: הארכיטקט (System Architect)**

## 1. סקירת על (High-Level Architecture)

מערכת ניהול המוניות פועלת במודל **היברידי (Hybrid Hub-and-Spoke)**, המשלב אמינות, עלות נמוכה וביצועים בזמן אמת.

### רכיבי המפתח:
1.  **Google Apps Script (GAS)**: משמש כ-"מוח" המרכזי (Backend). הוא מנהל את הלוגיקה העסקית, התקשורת מול גוגל שיטס (מסד הנתונים הראשי), ואימות הרשאות.
2.  **Firebase Realtime Database**: שכבת "זמן אמת". משמשת לסינכרון מיידי של הזמנות פעילות ומיקומי נהגים בין כל הממשקים, ללא העומס של קריאות חוזרות ל-GAS.
3.  **React Frontend**: ממשק משתמש מודרני (Vite/TypeScript) עבור מנהלים (Dashboard), נהגים (Driver Portal/App), ולקוחות (Landing Page).
4.  **WhatsApp Bridge**: שרת Node.js מקומי המגשר בין WhatsApp Web לבין ה-Backend, ומאפשר אוטומציה של שליחת הודעות בקבוצות ופרטי מתוך המספר של התחנה.

---

## 2. תרשים זרימת מידע (Data Flow)

```mermaid
graph TD
    User[לקוח/סדרן] -->|יצירת הזמנה| ReactApp
    ReactApp -->|REST API| GAS[Google Apps Script]
    GAS -->|כתיבה| Sheets[Google Sheets DB]
    GAS -->|עדכון| Firebase[Firebase Realtime DB]
    
    Driver[נהג] -->|קבלת עדכון| Firebase
    Firebase -->|סנכרון| ReactApp
    
    GAS -->|Webhook| Bridge[WhatsApp Bridge Server]
    Bridge -->|הודעה| WA[WhatsApp Group/Private]
```

---

## 3. עקרונות אמינות ושרידות

*   **מקור אמת יחיד (Single Source of Truth)**: כל המידע נשמר בסופו של דבר ב-Google Sheets. ה-Firebase משמש כ-"Cache" חכם ומהיר, אך במקרה של סתירה, הנתונים ב-Sheets קובעים (ניתן לבצע `forceSync` לשחזור).
*   **נעילות (Concurrency Locking)**: שימוש ב-`LockService` של גוגל למניעת כפילויות (למשל, שני נהגים הלוקחים את אותה נסיעה בו-זמנית).
*   **אידמפוטנטיות (Idempotency)**: כל פעולה קריטית (תשלום, לקיחת נסיעה) כוללת מזהה ייחודי (`idempotency_key`) למניעת ביצוע כפול במקרה של תקלות רשת.
*   **גיבוי מרחק (Distance Fallback)**: שימוש ב-API של **OSRM** כגיבוי חינמי במקרה ש-GraphHopper נכשל או חורג ממכסת השימוש.

---

## 4. אבטחת מידע

1.  **הפרדת הרשאות**:
    *   **Admin**: גישה מלאה להכל (token מבוסס סיסמה).
    *   **Driver**: גישה רק לנתונים שלו ולהזמנות פתוחות (token מבוסס מספר טלפון ו-secret).
    *   **Public**: גישה מוגבלת ליצירת הזמנה בלבד (מוגן ב-Rate Limiting).
2.  **Redaction (הסתרת מידע)**: פרטי לקוח (טלפון/שם מלא) מוסתרים מהנהג עד לרגע אישור התשלום.
3.  **אימות נתונים**: כל קלט מה-Frontend ומה-Bridge עובר סניטציה (Sanitization) ב-GAS לפני עיבוד.

---

## 5. סיכום

המערכת בנויה לצמיחה. המודל ההיברידי מאפשר לשרת מאות נהגים ואלפי הזמנות ביום בעלות תשתית אפסית (Serverless), תוך שמירה על חווית משתמש מהירה וחלקה.
