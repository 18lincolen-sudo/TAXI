# 📖 מדריך מפעיל מלא - Taxi Pro IL
**גרסה:** v217 | **עודכן:** מרץ 2026  
מדריך זה מיועד למפעיל המערכת. הוא מפרט **כל שלב** הנדרש להפעלה ולתחזוקה יומיומית של המערכת, כולל פתרון בעיות.

---

## 📋 תוכן עניינים
1. [מי הם הרכיבים של המערכת?](#architecture)
2. [בדיקות מוקדמות לפני הפעלה](#prerequisites)
3. [שלב 1: הגדרת Google Apps Script](#step1-gas)
4. [שלב 2: הגדרת Firebase](#step2-firebase)
5. [שלב 3: הגדרת בוט Telegram](#step3-telegram)
6. [שלב 4: הגדרת Google Maps API](#step4-maps)
7. [שלב 5: הפעלת WhatsApp Bridge + Cloudflare Tunnel](#step5-bridge)
8. [שלב 6: פרסום הפרונטאנד ב-Netlify](#step6-netlify)
9. [מילון משתני הסביבה המלא](#env-vars)
10. [שגרת הפעלה יומיומית](#daily-routine)
11. [פתרון בעיות נפוצות](#troubleshooting)

---

<a name="architecture"></a>
## 🏗️ מי הם הרכיבים? (ארכיטקטורה)

המערכת מורכבת מ-5 רכיבים שמתקשרים אחד עם השני:

```
[לקוח / נהג / אדמין] → אתר Netlify
        ↓
[Google Apps Script] → הלב של המערכת (בסיס נתונים, הגיון עסקי)
        ↓  (שמירת נסיעות בזמן אמת)    ↓ (שליחת הודעות)
   [Firebase RTDB]              [WhatsApp Bridge]
   (מפה, מעקב נהגים)          ← Cloudflare Tunnel (חשיפה לאינטרנט)
                                     ↓
                               [Telegram Bot]
```

| רכיב | תפקיד | מקום הרצה |
|:--|:--|:--|
| Google Sheets | "בסיס הנתונים" — הזמנות, נהגים, הגדרות | ענן Google |
| Google Apps Script | השרת — מקבל בקשות מהאתר ומנהל עסקים | ענן Google |
| Firebase Realtime DB | נסיעות בזמן אמת, מיקום נהגים | ענן Google |
| WhatsApp Bridge | שולח OTPs ועדכוני נסיעה ב-WhatsApp | **המחשב שלכם** |
| Cloudflare Tunnel | חושף את ה-Bridge לאינטרנט ללא חיבור קבוע | **המחשב שלכם** |
| Netlify | אחסון האתר לנוסע, נהג ואדמין | ענן Netlify |

---

<a name="prerequisites"></a>
## ✅ בדיקות מוקדמות לפני כל הגדרה

לפני שמתחילים, ודאו שיש ברשותכם:
- [ ] חשבון Google (רצוי חשבון ייעודי לעסק)
- [ ] חשבון Firebase (חינמי | [firebase.google.com](https://firebase.google.com))
- [ ] חשבון Netlify (חינמי | [netlify.com](https://netlify.com))
- [ ] חשבון Telegram (לבוט הנהגים)
- [ ] Node.js מותקן במחשב (גרסה 18 ומעלה) | [nodejs.org](https://nodejs.org)
- [ ] קובץ `cloudflared.exe` מוּרד (ראו שלב 5)

---

<a name="step1-gas"></a>
## ⚙️ שלב 1: הגדרת Google Sheets + Apps Script

### 1.1 יצירת הגיליון
1. היכנסו ל-[Google Drive](https://drive.google.com) וצרו גיליון חדש.
2. שנו את שמו ל-`Taxi Pro - Main System`.
3. כנסו לגיליון וודאו שייצירת לשונית ראשונה בשם `Settings`.

### 1.2 חיבור Apps Script
1. בגיליון, לחצו על: **Extensions (תוספות) → Apps Script**.
2. ייפתח עורך הקוד של Apps Script בחלון חדש.
3. מחקו את כל הקוד הקיים בקובץ `Code.gs`.
4. העתיקו את תוכן כל קבצי `.gs` מתיקיית `GS/` בפרויקט — ידנית או בעזרת `clasp push` (ראו סעיף 1.3).

### 1.3 העלאה בעזרת Clasp (מומלץ)
אם מותקן Node.js:
```bash
# שלב א: התחברות לגוגל
npx @google/clasp login

# שלב ב: עמדו בתיקייה GS/ של הפרויקט
cd GS

# שלב ג: דחפו את הקוד לאפוק Scripts
npx @google/clasp push
```

### 1.4 הגדרת Script Properties (סודות)
זה **קריטי לאבטחה** — הסודות לא נשמרים בגיליון אלא בנפרד:
1. בעורך Apps Script, לחצו: **Project Settings ⚙️** (סמל גלגל שיניים בצד שמאל).
2. גללו למטה עד **Script Properties**.
3. לחצו **Add Script Property** והוסיפו את הערכים הבאים:

| Property Name | ערך לדוגמה | הסבר |
|:--|:--|:--|
| `ADMIN_PASSWORD` | `MyStrongPass2024!` | סיסמת הכניסה לאדמין |
| `BRIDGE_API_KEY` | `secret-bridge-key-random123` | מפתח אבטחה לגשר WhatsApp |
| `FIREBASE_SERVICE_ACCOUNT_EMAIL` | `firebase-adminsdk-...@project.iam.gserviceaccount.com` | ראו שלב 2 |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | `-----BEGIN PRIVATE KEY-----\n...` | ראו שלב 2 |

### 1.5 הרצת Setup ראשוני
1. בראש עורך Apps Script, בחרו `setupSystem` מהרשימה הנפתחת.
2. לחצו ▶️ **Run**.
3. אשרו הרשאות כשתישאלו.
4. ודאו שב-Execution Log מופיע: `System Setup Completed`.

### 1.6 פריסת ה-Web App
1. לחצו ▶ **Deploy → New Deployment**.
2. לצד "Select type", בחרו **Web App**.
3. הגדרות:
   - **Description:** `Taxi Pro v1`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
4. לחצו **Deploy**.
5. **חשוב:** העתיקו את ה-**Web App URL** שמתקבל — זה יהיה ה-`VITE_WEBAPP_URL` שלכם.

---

<a name="step2-firebase"></a>
## 🔥 שלב 2: הגדרת Firebase

### 2.1 יצירת פרויקט
1. היכנסו אל [console.firebase.google.com](https://console.firebase.google.com).
2. לחצו **Add project**.
3. שם הפרויקט: `taxi-pro-il` (או לפי בחירתכם).
4. השביתו את Google Analytics (לא חיוני).
5. לחצו **Create project**.

### 2.2 יצירת Realtime Database
1. בתפריט השמאלי, לחצו **Build → Realtime Database**.
2. לחצו **Create Database**.
3. בחרו אזור: **europe-west1 (Belgium)** (הקרוב ביותר לישראל).
4. בחרו **Start in test mode** (נשנה לכללים מאובטחים בשלב הבא).
5. לחצו **Enable**.

### 2.3 הגדרת כללי אבטחה (Rules)
1. לחצו על לשונית **Rules** בתוך Realtime Database.
2. מחקו את כל התוכן הקיים.
3. העתיקו את תוכן הקובץ `database.rules.json` מתיקיית הפרויקט:
```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "active_orders": {
      ".indexOn": ["status"],
      ".read": "auth != null",
      "$orderId": {
        ".write": "auth != null && auth.token.admin === true",
        "driver_location": {
          ".write": "auth != null && (data.parent().child('driver_id').val() === auth.uid || auth.token.admin === true)"
        }
      }
    },
    "drivers": {
      ".read": "auth != null",
      "$driverId": {
        ".write": "auth != null && ($driverId === auth.uid || auth.token.admin === true)",
        "location": {
          ".write": "auth != null && ($driverId === auth.uid || auth.token.admin === true)"
        }
      }
    },
    "notifications": {
      "$driverId": {
        ".read": "auth != null && ($driverId === auth.uid || auth.token.admin === true)",
        ".write": "auth != null && auth.token.admin === true"
      }
    },
    "system": {
      ".read": "auth != null",
      ".write": "auth != null && auth.token.admin === true"
    }
  }
}
```
4. לחצו **Publish**.

### 2.4 הפקת Service Account (לשרת GAS)
1. לחצו על סמל גלגל השיניים ⚙️ ← **Project Settings**.
2. לחצו על לשונית **Service Accounts**.
3. לחצו **Generate new private key**.
4. יורד קובץ JSON. פתחו אותו עם Notepad.
5. העתיקו את ה-`client_email` ל-Script Property: `FIREBASE_SERVICE_ACCOUNT_EMAIL`.
6. העתיקו את ה-`private_key` (כולל `-----BEGIN PRIVATE KEY-----`) ל-Script Property: `FIREBASE_SERVICE_ACCOUNT_KEY`.

### 2.5 הפקת Web Config (לפרונטאנד)
1. בתוך **Project Settings**, גללו למטה ל-**Your apps**.
2. לחצו על סמל `</>` (Web).
3. שם האפליקציה: `taxi-pro-frontend`.
4. **אל תסמנו** את Firebase Hosting.
5. לחצו **Register app**.
6. העתיקו את כל ה-`firebaseConfig` לקובץ `.env` בפרויקט:
```bash
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_AUTH_DOMAIN=taxi-pro-il.firebaseapp.com
VITE_FIREBASE_DATABASE_URL=https://taxi-pro-il-default-rtdb.europe-west1.firebasedatabase.app
VITE_FIREBASE_PROJECT_ID=taxi-pro-il
VITE_FIREBASE_STORAGE_BUCKET=taxi-pro-il.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
VITE_FIREBASE_APP_ID=1:123456789:web:abc123
```

---

<a name="step3-telegram"></a>
## 🤖 שלב 3: הגדרת בוט Telegram

### 3.1 יצירת הבוט
1. פתחו Telegram וחפשו את `@BotFather`.
2. שלחו `/newbot`.
3. הזינו שם לבוט (לדוגמה: `Taxi Pro Drivers`).
4. הזינו שם משתמש לבוט (חייב להסתיים ב-`bot`, לדוגמה: `TaxiProDriversBot`).
5. **העתיקו את ה-Token** שקיבלתם — נראה כך: `7123456789:AAHbGwF...`

### 3.2 יצירת קבוצת הנהגים
1. צרו קבוצת Telegram חדשה בשם `נהגי Taxi Pro`.
2. הוסיפו את הבוט שיצרתם לקבוצה.
3. הפכו את הבוט ל-**Admin** (הרשאות: שליחת הודעות).

### 3.3 קבלת Chat ID של הקבוצה
1. הוסיפו לקבוצה את הבוט `@getidsbot`.
2. הוא ישלח הודעה עם פרטי הקבוצה — ה-**Chat ID** מתחיל ב-`-100...`.
3. העתיקו את ה-Chat ID.
4. הסירו את `@getidsbot` מהקבוצה.

### 3.4 הגדרת ה-Settings בגיליון
1. פתחו את גיליון Google Sheets שלכם.
2. עברו ללשונית **Settings**.
3. מצאו את השורות הבאות ועדכנו אותן:

| Key | ערך |
|:--|:--|
| `TELEGRAM_BOT_TOKEN` | הטוקן מ-BotFather |
| `TELEGRAM_CHAT_ID` | ה-Chat ID של הקבוצה (מתחיל ב-`-100`) |

---

<a name="step4-maps"></a>
## 🗺️ שלב 4: הגדרת Google Maps API

### 4.1 פתיחת Google Cloud Project
1. היכנסו אל [console.cloud.google.com](https://console.cloud.google.com).
2. בחרו את הפרויקט שמחובר ל-Firebase שלכם (אותו שם).
3. אם לא בחרתם פרויקט, לחצו **Select Project** בראש הדף.

### 4.2 הפעלת APIs
1. בתפריט השמאלי: **APIs & Services → Library**.
2. חפשו והפעילו את ה-APIs הבאים אחד אחד (לחצו Enable):
   - `Maps JavaScript API`
   - `Places API`
   - `Directions API`
   - `Geocoding API`
   - `Distance Matrix API`
3. **חשוב:** הפעילו גם **Billing** (חיוב). אין חיוב בפועל ב-trial, אבל ה-API לא יעבוד ללא כרטיס אשראי מחובר.

### 4.3 יצירת API Key
1. לחצו: **APIs & Services → Credentials → Create Credentials → API Key**.
2. לאחר היצירה, לחצו על המפתח שנוצר.
3. תחת **API restrictions**, בחרו **Restrict key** ובחרו את ה-APIs שהפעלתם.
4. תחת **Application restrictions**, בחרו **HTTP referrers** והוסיפו:
   - את כתובת Netlify שלכם (לדוגמה: `https://taxiil-pro.netlify.app/*`)
   - `http://localhost:*` (לפיתוח מקומי)
5. לחצו **Save**.
6. העתיקו את ה-API Key.

### 4.4 הוספת המפתח
הזינו את המפתח בשני מקומות:
1. בקובץ `.env` של הפרויקט: `VITE_GOOGLE_MAPS_API_KEY=AIzaSy...`
2. בגיליון Settings: שורת `GOOGLE_MAPS_API_KEY`

---

<a name="step5-bridge"></a>
## 💬 שלב 5: הפעלת WhatsApp Bridge + Cloudflare Tunnel

### 5.1 הכנת הרצת הבוט (פעם אחת בלבד)
1. פתחו את תיקיית `whatsapp-taxi-bridge` בפרויקט.
2. צרו קובץ `.env` בתוך התיקייה עם התוכן הבא:
```bash
PORT=3000
BRIDGE_API_KEY=secret-bridge-key-random123
GAS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_SCRIPT_ID/exec
```
   > **חשוב:** `BRIDGE_API_KEY` חייב להיות זהה ל-Script Property שהגדרתם בשלב 1.

### 5.2 הורדת cloudflared.exe (פעם אחת בלבד)
1. הורידו את הקובץ מהכתובת: [cloudflared-windows-amd64.exe](https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe)
2. **שנו את שם הקובץ** מ-`cloudflared-windows-amd64.exe` ל-`cloudflared.exe`.
3. **העתיקו** את הקובץ לתוך תיקיית `whatsapp-taxi-bridge`.
4. ודאו שהמבנה נראה כך:
```
whatsapp-taxi-bridge/
├── cloudflared.exe       ← כאן
├── start_with_tunnel.bat
├── multi-bot.js
└── .env
```

### 5.3 הפעלה יומיומית (בכל פעם שמדליקים את המחשב)
1. גשו לתיקיית `whatsapp-taxi-bridge`.
2. הדרך המומלצת:
   - או לחיצה כפולה על `start_auto.bat` (מ-CMD, חלון אחד).
   - או להריץ ידנית:
     ```powershell
     powershell -ExecutionPolicy Bypass -File .\start_auto.ps1
     ```
3. **אל תסגרו את החלון** — הוא חייב לרוץ ברקע כל הזמן.

### 5.4 חיבור WhatsApp (פעם ראשונה בלבד)
1. בחלון הבוט (חלון 1), יופיע **QR Code** (ריבוע מרובע מנקודות).
2. פתחו WhatsApp במכשיר הטלפון שלכם.
3. גשו ל: **Settings → Linked Devices → Link a Device**.
4. סרקו את ה-QR Code עם המצלמה.
5. הבוט יציג `✅ WhatsApp Connected!` — הסריקה הצליחה.
6. מעכשיו החיבור נשמר ולא נדרשת סריקה חוזרת (אלא אם תנתקו ידנית).

### 5.5 עדכון הכתובת בגיליון (אוטומטי)
כאשר מפעילים `start_auto.ps1`, ה-Bridge מזהה את כתובת ה-`trycloudflare.com` ומעדכן אוטומטית את `WHATSAPP_BRIDGE_URL` דרך ה-GAS action `updateBridgeUrl`.

אם הכתובת לא מתעדכנת:
- ודאו שביצעתם **Deploy → New Deployment** ב-GAS אחרי עדכוני קוד (חובה).
- ודאו שב-`whatsapp-taxi-bridge/.env` מוגדר `GAS_SCRIPT_URL`.
- ודאו ש-`BRIDGE_API_KEY` זהה בין `.env` לבין Script Properties.

---

<a name="step6-netlify"></a>
## 🌐 שלב 6: פרסום 3 האפליקציות ב-Netlify

המערכת שלנו מחולקת ל-3 אפליקציות נפרדות (נוסע, נהג, אדמין). לכן יש להעלות כל אחת מהן בנפרד כאתר עצמאי ב-Netlify. אפשר לעשות זאת ידנית או (מומלץ) בחיבור ל-GitHub כמפורט בקובץ `DEPLOY_TO_NETLIFY.md`.

### 6.1 בניית הפרויקטים ידנית (מקומי)
בתיקיית השורש של הפרויקט הריצו את הפקודות הבאות:
```bash
# בניית אפליקציית הנוסע (ייווצר בתיקיית dist/passenger)
npm run build:passenger

# בניית אפליקציית הנהג (ייווצר בתיקיית dist/driver)
npm run build:driver

# בניית מערכת הניהול (ייווצר בתיקיית dist/admin)
npm run build:admin
```

### 6.2 העלאה ל-Netlify (יש לבצע 3 פעמים, עבור כל אתר בנפרד)
1. היכנסו ל-[app.netlify.com](https://app.netlify.com).
2. לחצו **Add new site → Deploy manually**.
3. גררו את התיקייה הרלוונטית (למשל `dist/passenger` או `dist/driver` או `dist/admin`) לתוך הריבוע.
4. בהגדרות האתר (**Site settings → Domain management**) שנו את השם שיהיה מובן (למשל `taxiil-passenger.netlify.app`).
5. חזרו על הפעולה עבור שאר האפליקציות.

### 6.3 הגדרת משתני סביבה ב-Netlify (בכל 3 האתרים)
בכל אחד מ-3 האתרים שניצרת ב-Netlify יש להגדיר את משתני הסביבה לפני הפעלה:
1. לחצו: **Site settings → Environment variables → Add variable**.
2. הוסיפו את כל המשתנים מהטבלה מהסעיף הבא.
3. לאחר הוספת כל המשתנים, לחצו בהגדרות האתר על **Trigger deploy → Clear cache and deploy site** כדי לאתחל את האתר.

---

<a name="env-vars"></a>
## 📑 מילון משתני הסביבה המלא

### בקובץ `.env` (פרונטאנד)
```bash
# כתובת Google Apps Script (מסעיף 1.6)
VITE_WEBAPP_URL=https://script.google.com/macros/s/YOUR_ID/exec

# Firebase Config (מסעיף 2.5)
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_AUTH_DOMAIN=taxi-pro-il.firebaseapp.com
VITE_FIREBASE_DATABASE_URL=https://taxi-pro-il-default-rtdb.europe-west1.firebasedatabase.app
VITE_FIREBASE_PROJECT_ID=taxi-pro-il
VITE_FIREBASE_STORAGE_BUCKET=taxi-pro-il.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
VITE_FIREBASE_APP_ID=1:123456789:web:abc123

# Google Maps (מסעיף 4.3)
VITE_GOOGLE_MAPS_API_KEY=AIzaSy...
```

### בקובץ `.env` של Bridge (`whatsapp-taxi-bridge/.env`)
```bash
PORT=3000
BRIDGE_API_KEY=secret-bridge-key-random123
GAS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_ID/exec
```

### בגיליון Settings (לשונית Settings בגוגל שיטס)
| Key | תיאור | דוגמה |
|:--|:--|:--|
| `WHATSAPP_BRIDGE_URL` | כתובת Cloudflare (מתעדכן בכל הפעלה) | `https://abc.trycloudflare.com` |
| `WHATSAPP_BRIDGE_URL_UPDATED_AT` | זמן עדכון אחרון (אוטומטי) | `2026-03-04T12:34:56.000Z` |
| `WHATSAPP_BRIDGE_URL_UPDATED_BY` | שם מחשב שעדכן (אוטומטי) | `DISPATCH-PC` |
| `WHATSAPP_BRIDGE_TUNNEL_TYPE` | סוג Tunnel (אוטומטי) | `cloudflared` |
| `BRIDGE_API_KEY` | אותו מפתח כמו ב-.env של Bridge | `secret-bridge-key-random123` |
| `GOOGLE_MAPS_API_KEY` | מפתח Google Maps | `AIzaSy...` |
| `TELEGRAM_BOT_TOKEN` | טוקן מ-BotFather | `7123456789:AAH...` |
| `TELEGRAM_CHAT_ID` | ID קבוצת הנהגים | `-1001234567890` |
| `ADMIN_PASSWORD` | `[SECURELY_STORED_IN_PROPS]` | (מוסתר) |
| `STATION_COMMISSION_PCT` | אחוז עמלת התחנה | `15` |
| `STATION_PAYMENT_PHONE` | טלפון לתשלום עמלה | `050-1234567` |
| `APP_URL` | כתובת האתר ב-Netlify | `https://taxiil-pro.netlify.app` |

### ב-Script Properties (Apps Script)
| Property | תיאור |
|:--|:--|
| `ADMIN_PASSWORD` | סיסמת האדמין (מאובטח) |
| `BRIDGE_API_KEY` | מפתח אבטחה לגשר |
| `FIREBASE_SERVICE_ACCOUNT_EMAIL` | אימייל Service Account של Firebase |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | המפתח הפרטי (Private Key) של Firebase |

---

<a name="daily-routine"></a>
## 🌅 שגרת הפעלה יומיומית

**בכל פעם שמדליקים את המחשב — בצעו את השלבים הבאים:**

### שגרת בוקר (5 דקות)

**שלב א — הפעלת הגשר:**
1. פתחו את תיקיית `whatsapp-taxi-bridge`.
2. הריצו את `start_auto.ps1` (חלון אחד).
3. ממתינים כ-10 שניות עד שהגשר עולה והכתובת מתעדכנת אוטומטית.

**שלב ג — בדיקה:**
1. נכנסים לממשק האדמין.
2. בודקים שה-"Bridge Status" מציג ✅ (ירוק).
3. אם לא — ראו פתרון בעיות למטה.

---

<a name="troubleshooting"></a>
## 🆘 פתרון בעיות נפוצות

### ❌ "cloudflared is not recognized..."
**סיבה:** הקובץ `cloudflared.exe` לא נמצא בתיקייה הנכונה.  
**תיקון:**
1. ודאו שהקובץ נמצא בתוך `whatsapp-taxi-bridge/`.
2. ודאו שהשם הוא בדיוק `cloudflared.exe` (ללא `-windows-amd64`).
3. הריצו את `start_auto.ps1` מחדש.

### ❌ לא מגיעים OTPs בוואטסאפ
**בדיקות לבצע:**
1. האם חלון `start_auto.bat` / `start_auto.ps1` פתוח ורץ? → אם לא, הפעילו מחדש.
2. האם `WHATSAPP_BRIDGE_URL` מתעדכן אוטומטית בגיליון? → אם לא, בדקו `GAS_SCRIPT_URL` ו-Deploy חדש ב-GAS.
3. האם ב-`BRIDGE_API_KEY` בגיליון ובקובץ `.env` יש אותו ערך בדיוק?
4. בחלון הבוט — האם מופיע `WhatsApp Connected`? → אם לא, ייתכן שצריך לסרוק QR מחדש.

### ❌ הבוט של Telegram לא שולח הזמנות
**בדיקות:**
1. ודאו ש-`TELEGRAM_BOT_TOKEN` בגיליון Settings נכון (הפיקו מחדש מ-BotFather אם צריך).
2. ודאו ש-`TELEGRAM_CHAT_ID` מתחיל ב-`-100` ושייך לקבוצה הנכונה.
3. ודאו שהבוט הוא אדמין בקבוצה עם הרשאת שליחת הודעות.
4. ב-Apps Script, הריצו ידנית: `NotificationService.setWebhook(...)` ובדקו לוגים.

### ❌ הנסיעות לא מופיעות בלוח הבקרה בזמן אמת
**בדיקות:**
1. ודאו שה-Firebase Database Rules מועלים כמות שצריך (סעיף 2.3).
2. ודאו שבקובץ `.env` ה-`VITE_FIREBASE_DATABASE_URL` נכון ומצביע לאירופה (`europe-west1`).
3. ב-Firebase Console → Realtime Database, בדקו ידנית שמופיעים נתונים תחת `active_orders/`.

### ❌ שגיאת "Unauthorized" בלוח האדמין
**סיבה:** הטוקן של האדמין פג (תוקף של שעה).  
**תיקון:** התנתקו והתחברו מחדש — המערכת תחדש טוקן אוטומטית.

### ❌ עודכנתם קוד ב-GAS והשינויים לא נכנסו לתוקף
**תיקון:** כל שינוי ב-Apps Script דורש **New Deployment**:
1. לחצו **Deploy → New Deployment**.
2. הוסיפו תיאור (לדוגמה: `v2.1 bug fixes`).
3. לחצו **Deploy**.
4. קבלו URL חדש — עדכנו אותו בקובץ `.env` ובגיליון Settings!

---

## 🔐 אבטחה — מה **אסור** לעשות
- ❌ אל תשתפו את ה-`BRIDGE_API_KEY` עם אף אחד.
- ❌ אל תעלו את קובץ `.env` לגיט (הוא כבר ב-`.gitignore`).
- ❌ אל תציגו את ה-Google Sheets בפומבי — הוא מכיל פרטי לקוחות ונהגים.
- ❌ אל תשנו ב-Firebase Database Rules ל-"Test Mode" בפרודקשן.

---

### 5.6 הרצה אוטומטית אחרי אתחול (אופציונלי)
כדי שהגשר יעלה אוטומטית עם Windows:
1. פתחו את **Task Scheduler** (לוח זמנים).
2. צרו משימה חדשה (**Create Task**).
3. בחרו Trigger: **At log on** עבור המשתמש שמפעיל את הגשר.
4. ב־Actions הגדירו:
   - Program/script: `powershell.exe`
   - Arguments:  
     `-ExecutionPolicy Bypass -File "F:\AVODOT\TAXIWORK\whatsapp-taxi-bridge\start_auto.ps1"`
5. שמרו והפעילו את המשימה פעם אחת לבדיקה.

---

*מדריך זה עודכן לאחרונה ב-04/03/2026. לשאלות נוספות פנו למפתח המערכת.*
