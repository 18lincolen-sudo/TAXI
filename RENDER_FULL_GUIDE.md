# מדריך מלא: WhatsApp Bridge על Render + Fallback מקומי אוטומטי

---

## הבנת הארכיטקטורה לפני הכל

המערכת תעבוד כך:

```
Google Apps Script (GAS)
         │
         ▼
   בדיקה: האם הבוט המקומי דלוק?
         │
    ┌────┴────┐
   כן         לא
    │          │
    ▼          ▼
  מקומי     Render
 (localhost)  (ענן)
```

ה-GAS בודק בכל שליחה. אם המחשב שלך דלוק והבוט רץ — ישלח דרך המחשב.
אם לא — עובר לRender אוטומטית. אין צורך לעשות כלום.

---

## חלק א׳ — Git ו-GitHub מאפס

### מה זה בכלל Git?
Git הוא מערכת שעוקבת אחרי שינויים בקבצים שלך. חשוב עליו כ"שמירת גרסאות" אוטומטית.
GitHub הוא אתר שמאחסן את הקבצים בענן — Render יוכל להוריד מהם.

### התקנת Git (אם עוד לא מותקן)

1. לך ל: **https://git-scm.com/download/win**
2. לחץ על הקובץ שהורד (64-bit Setup)
3. לחץ **Next** בכל השלבים — ברירות המחדל טובות
4. בסוף לחץ **Finish**
5. פתח **Command Prompt** (חפש "cmd" בתפריט התחלה)
6. הקלד:
   ```
   git --version
   ```
   אמור להופיע משהו כמו: `git version 2.44.0`

### הגדרת Git עם השם שלך (פעם אחת בלבד)

בחלון cmd:
```
git config --global user.name "השם שלך"
git config --global user.email "המייל@שלך.com"
```
השתמש באותו מייל שיש לך ב-GitHub.

---

## חלק ב׳ — הכנת התיקייה

### מבנה התיקייה הנכון

צור תיקייה חדשה בשם `whatsapp-bridge` במקום שנוח לך (למשל `C:\Projects\whatsapp-bridge`).

בתוכה צריכים להיות:
```
whatsapp-bridge/
├── multi-bot.js          ← הקובץ המעודכן (מהשלב הקודם)
├── package.json
├── render.yaml
├── .env.example
└── .gitignore            ← צריך ליצור אותו עכשיו
```

### יצירת .gitignore

צור קובץ חדש בשם `.gitignore` (בדיוק ככה, עם הנקודה בהתחלה).
תוכן הקובץ:
```
node_modules/
sessions/
auth_*/
.env
*.log
cloudflared.exe
```

**למה זה חשוב?**
- `node_modules/` — תיקייה ענקית שRender ייצור בעצמו. לא צריך לשלוח.
- `sessions/` ו-`auth_*/` — קבצי ה-WhatsApp session. **לא לשים ב-GitHub** — זה מידע רגיש.
- `.env` — הסיסמאות שלך. **לעולם לא לשים ב-GitHub**.
- `cloudflared.exe` — קובץ בינארי גדול, לא שייך ל-Git.

---

## חלק ג׳ — העלאה ל-GitHub

### יצירת repository ב-GitHub

1. לך ל: **https://github.com**
2. לחץ על **+** (בפינה הימנית העליונה) ← בחר **New repository**
3. מלא:
   - **Repository name**: `whatsapp-bridge`
   - **Description**: WhatsApp bridge for taxi dispatch (אופציונלי)
   - בחר **Private** (חשוב! לא לשים ב-Public — יש שם סיסמאות)
   - **אל תסמן** את "Add a README file"
4. לחץ **Create repository**
5. תראה עמוד עם כתובת שנראית כך:
   ```
   https://github.com/YOUR_USERNAME/whatsapp-bridge.git
   ```
   **שמור את הכתובת הזו** — תצטרך אותה בהמשך.

### חיבור התיקייה המקומית ל-GitHub

פתח cmd **בתוך תיקיית הפרויקט שלך**:

דרך קלה: ב-File Explorer, נווט לתיקייה, לחץ על שורת הכתובת (מעל הקבצים), הקלד `cmd` ולחץ Enter.

עכשיו הרץ את הפקודות האלה **אחת אחת**:

```bash
git init
```
↑ יוצר repository מקומי בתיקייה. תראה: `Initialized empty Git repository`

```bash
git add .
```
↑ הנקודה אומרת "הוסף את כל הקבצים". לא אמור להיות output.

```bash
git commit -m "Initial commit"
```
↑ שומר snapshot של הקבצים. תראה רשימה של קבצים שנוספו.

```bash
git branch -M main
```
↑ קורא לענף הראשי "main". לא אמור להיות output.

```bash
git remote add origin https://github.com/YOUR_USERNAME/whatsapp-bridge.git
```
↑ החלף `YOUR_USERNAME` בשם המשתמש שלך ב-GitHub.

```bash
git push -u origin main
```
↑ שולח את הקבצים ל-GitHub. יכול לבקש שם משתמש וסיסמה.

**אם מבקש סיסמה:** GitHub לא מקבל יותר סיסמה רגילה, צריך Personal Access Token:
1. GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)
2. Generate new token → בחר תאריך תפוגה ← סמן `repo`
3. לחץ Generate → **העתק את הטוקן מיד** (לא יוצג שוב)
4. השתמש בטוקן במקום הסיסמה

**בדיקה:** לך ל-GitHub ורענן — אמור לראות את הקבצים שלך.

---

## חלק ד׳ — פתיחת חשבון Render

1. לך ל: **https://render.com**
2. לחץ **Get Started for Free**
3. בחר **Sign up with GitHub** (הכי קל — מחבר אוטומטית)
4. אשר את ההרשאות ל-GitHub
5. Render יבקש לאמת מייל — בדוק את תיבת הדואר ואשר

---

## חלק ה׳ — יצירת שירות ב-Render

### שלב 1: חיבור ה-Repository

1. ב-Render dashboard, לחץ **New +** (כפתור כחול בפינה ימנית עליונה)
2. בחר **Web Service**
3. תראה מסך "Connect a repository"
4. לחץ **Connect** ליד **GitHub**
5. לחץ **Configure GitHub App**
6. GitHub יפתח → בחר את ה-repository `whatsapp-bridge` → לחץ **Save**
7. חזור ל-Render, רענן — תראה את `whatsapp-bridge` ברשימה
8. לחץ **Connect** ליד שם ה-repository

### שלב 2: הגדרות השירות

תראה מסך עם הגדרות. מלא כך:

| שדה | ערך |
|-----|-----|
| **Name** | `whatsapp-taxi-bridge` |
| **Region** | `Frankfurt (EU Central)` — קרוב לישראל |
| **Branch** | `main` |
| **Runtime** | `Node` |
| **Build Command** | `npm install` |
| **Start Command** | `node multi-bot.js` |

### שלב 3: בחירת תוכנית

גלול למטה לחלק **Instance Type**:
- בחר **Starter** ($7/month)
- **למה לא Free?** ה-Free plan נכנס לשינה אחרי 15 דקות חוסר פעילות ולא תומך ב-Persistent Disk.

### שלב 4: Environment Variables

גלול למטה לחלק **Environment Variables** → לחץ **Add Environment Variable** לכל שורה:

| Key | Value |
|-----|-------|
| `BRIDGE_API_KEY` | המפתח הסודי שלך (אותו מפתח שמשתמשים בו עכשיו) |
| `SESSION_DIR` | `/data/sessions` |
| `GAS_SCRIPT_URL` | ה-URL של ה-GAS שלך (אם יש) |
| `CORS_ORIGINS` | הכתובות המורשות (אפשר להשאיר ריק בינתיים) |

לחץ **Create Web Service** — Render יתחיל לבנות את השירות.

### שלב 5: הוספת Persistent Disk

**חשוב מאוד! בלי זה ה-sessions נמחקים בכל deploy.**

לאחר שהשירות נוצר:
1. לחץ על שם השירות לכניסה לדשבורד שלו
2. בתפריט הצד שמאל, לחץ **Disks**
3. לחץ **Add Disk**
4. מלא:
   - **Name**: `wa-sessions`
   - **Mount Path**: `/data/sessions`
   - **Size**: `1 GB`
5. לחץ **Save**
6. Render יעשה redeploy אוטומטי — זה נורמלי

---

## חלק ו׳ — סריקת QR Codes

לאחר ה-deploy (בדרך כלל 2-3 דקות):

### גישה מהדפדפן (מומלץ)

פתח שלושה טאבים:
```
https://whatsapp-taxi-bridge.onrender.com/qr?role=dispatcher&key=YOUR_API_KEY
https://whatsapp-taxi-bridge.onrender.com/qr?role=driver&key=YOUR_API_KEY
https://whatsapp-taxi-bridge.onrender.com/qr?role=passenger&key=YOUR_API_KEY
```
החלף `YOUR_API_KEY` במפתח שהגדרת.

### איך לסרוק:
1. פתח **WhatsApp** בטלפון
2. לך ל **Settings** (הגדרות) → **Linked Devices** (מכשירים מקושרים)
3. לחץ **Link a Device**
4. סרוק את ה-QR שמופיע בדפדפן
5. חזור על זה לכל אחד מ-3 הטאבים (3 מכשירים = 3 טלפונים/חשבונות WhatsApp)

**חשוב:** 3 roles = 3 חשבונות WhatsApp שונים!

### לאחר סריקה מוצלחת:
- הדף יציג "Connected!"
- ה-sessions נשמרים ב-`/data/sessions` (Persistent Disk)
- **לא תצטרך לסרוק שוב לאחר restart/deploy!**

---

## חלק ז׳ — Keep-Alive (מניעת ניתוק)

### UptimeRobot (שירות חינמי)

1. לך ל: **https://uptimerobot.com**
2. לחץ **Register for FREE**
3. מלא פרטים ← אשר מייל
4. לחץ **Add New Monitor**
5. מלא:
   - **Monitor Type**: `HTTP(s)`
   - **Friendly Name**: `WhatsApp Bridge`
   - **URL**: `https://whatsapp-taxi-bridge.onrender.com/health`
   - **Monitoring Interval**: `5 minutes`
6. לחץ **Create Monitor**

זה ישלח request כל 5 דקות → Render לא יכבה את השירות.

### Cron Job ב-Render (גיבוי נוסף)

1. ב-Render dashboard → **New +** → **Cron Job**
2. מלא:
   - **Name**: `keep-alive`
   - **Schedule**: `*/10 * * * *` (כל 10 דקות)
   - **Command**:
     ```
     node -e "const h=require('https');h.get(process.env.TARGET_URL+'/health',r=>console.log('ok:'+r.statusCode)).on('error',e=>console.error(e.message))"
     ```
3. Environment Variables:
   - `TARGET_URL`: `https://whatsapp-taxi-bridge.onrender.com`
4. לחץ **Create Cron Job**

---

## חלק ח׳ — Fallback אוטומטי מקומי ↔ Render

זה החלק שעושה את הקסם. נוסיף לוגיקה ל-GAS שבודקת מי זמין.

### עדכון ה-GAS

ב-Google Apps Script שלך, הוסף את הפונקציות האלה:

```javascript
// ===== BRIDGE CONFIGURATION =====
const RENDER_BRIDGE_URL = 'https://whatsapp-taxi-bridge.onrender.com';
const LOCAL_BRIDGE_URL  = 'http://localhost:3001'; // הפורט של הבוט המקומי שלך
const BRIDGE_API_KEY    = PropertiesService.getScriptProperties().getProperty('BRIDGE_API_KEY');

// Cache: כמה שניות לזכור שהמקומי לא עובד (כדי לא לנסות בכל פעם)
const LOCAL_CACHE_SECONDS = 30;

/**
 * בודק האם הבוט המקומי פועל.
 * מחזיר true אם הוא זמין, false אחרת.
 * מטמון את התוצאה 30 שניות כדי לא להאט.
 */
function isLocalBotAvailable() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('local_bot_status');
  
  if (cached !== null) {
    return cached === 'true';
  }
  
  try {
    const response = UrlFetchApp.fetch(LOCAL_BRIDGE_URL + '/health', {
      method: 'get',
      muteHttpExceptions: true,
      connectTimeout: 2000, // 2 שניות timeout — לא לחכות יותר
      deadline: 3
    });
    
    const available = response.getResponseCode() === 200;
    cache.put('local_bot_status', available ? 'true' : 'false', LOCAL_CACHE_SECONDS);
    
    if (available) {
      console.log('🏠 Local bot is UP');
    } else {
      console.log('☁️ Local bot is DOWN (status ' + response.getResponseCode() + ')');
    }
    
    return available;
  } catch (e) {
    // timeout או connection refused = מקומי לא דלוק
    console.log('☁️ Local bot is unreachable: ' + e.message);
    cache.put('local_bot_status', 'false', LOCAL_CACHE_SECONDS);
    return false;
  }
}

/**
 * מחזיר את ה-URL הנכון לפי מי זמין.
 * Render תמיד כגיבוי.
 */
function getBridgeUrl() {
  if (isLocalBotAvailable()) {
    return LOCAL_BRIDGE_URL;
  }
  return RENDER_BRIDGE_URL;
}

/**
 * שולח הודעת WhatsApp — עם fallback אוטומטי.
 * @param {string} jid - מזהה הנמען
 * @param {string} text - תוכן ההודעה
 * @param {string} role - dispatcher / driver / passenger
 */
function sendWhatsAppMessage(jid, text, role) {
  role = role || 'dispatcher';
  
  let bridgeUrl = getBridgeUrl();
  let isLocal = (bridgeUrl === LOCAL_BRIDGE_URL);
  
  const payload = JSON.stringify({
    jid: jid,
    text: text,
    role: role
  });
  
  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': BRIDGE_API_KEY },
    payload: payload,
    muteHttpExceptions: true
  };
  
  try {
    let response = UrlFetchApp.fetch(bridgeUrl + '/new-order', options);
    let code = response.getResponseCode();
    
    // אם המקומי נכשל — נסה Render
    if (code !== 200 && isLocal) {
      console.warn('⚠️ Local failed (' + code + '), falling back to Render...');
      
      // נקה cache כדי שבפעם הבאה יבדוק מחדש
      CacheService.getScriptCache().remove('local_bot_status');
      
      response = UrlFetchApp.fetch(RENDER_BRIDGE_URL + '/new-order', options);
      code = response.getResponseCode();
    }
    
    const result = JSON.parse(response.getContentText());
    console.log('✅ Sent via ' + (isLocal ? 'LOCAL' : 'RENDER') + ' | Status: ' + code);
    return result;
    
  } catch (e) {
    console.error('❌ sendWhatsAppMessage failed: ' + e.message);
    throw e;
  }
}
```

### שימוש בפונקציה

במקום הקריאות הישנות ל-bridge, השתמש עכשיו ב:
```javascript
sendWhatsAppMessage('972501234567@s.whatsapp.net', 'הזמנה חדשה!', 'driver');
sendWhatsAppMessage('120363XXXX@g.us', 'הודעה לקבוצה', 'dispatcher');
```

### עדכון ה-Properties

ב-GAS: **Project Settings** → **Script Properties** → הוסף:
- `BRIDGE_API_KEY` = המפתח שלך

---

## חלק ט׳ — הפעלה מקומית לצד Render

כשהמחשב שלך דלוק ואתה רוצה שהבוט המקומי ייקח עדיפות:

1. ודא ש-`bot.js` (הגרסה המקומית) רץ על פורט **3001**
2. ב-`.env` המקומי: `PORT=3001`
3. הפעל את הבוט: `node bot.js` (או `node multi-bot.js`)

ה-GAS יזהה אוטומטית שהמקומי פועל ויפנה אליו.
כשתכבה את המחשב — יעבור ל-Render.

### לוג טיפוסי ב-GAS כשהכל עובד:
```
🏠 Local bot is UP
✅ Sent via LOCAL | Status: 200

[כיבית את המחשב]

☁️ Local bot is unreachable: Connect timeout
✅ Sent via RENDER | Status: 200
```

---

## חלק י׳ — ניהול שוטף

### איך לדעת שהכל עובד?

גש ל:
```
https://whatsapp-taxi-bridge.onrender.com/health
```
תראה JSON עם סטטוס כל role.

### איך לעדכן קוד?

כל שינוי ב-`multi-bot.js` → push ל-GitHub → Render יעדכן אוטומטית:
```bash
git add multi-bot.js
git commit -m "תיאור השינוי"
git push
```

### איפוס session ספציפי (למשל אם WhatsApp התנתק):
```
POST https://whatsapp-taxi-bridge.onrender.com/reset-session
Headers: x-api-key: YOUR_KEY
Body: {"role": "driver"}
```
ואז סרוק QR מחדש ב:
```
https://whatsapp-taxi-bridge.onrender.com/qr?role=driver&key=YOUR_KEY
```

### צפייה ב-Logs:
ב-Render dashboard → שם השירות → לשונית **Logs**
שם תראה את כל ה-console.log בזמן אמת.

---

## סיכום עלויות

| שירות | מחיר | הערות |
|--------|------|-------|
| Render Starter | $7/month | שרת ללא שינה + 1GB disk |
| UptimeRobot | חינם | Keep-alive pings |
| GitHub | חינם | Private repo |
| **סה"כ** | **$7/month** | |

---

## שאלות נפוצות

**ש: Render כיבה את הבוט, מה קורה ל-sessions?**
ת: Sessions שמורים ב-Persistent Disk ולא ייפגעו. הבוט יתחבר מחדש אוטומטית.

**ש: WhatsApp ביקש לסרוק QR מחדש אחרי שבוע.**
ת: זה קורה לפעמים. גש ל-`/qr?role=ROLE&key=KEY` וסרוק שוב.

**ש: הבוט המקומי ו-Render שניהם רצים — מה קורה?**
ת: ה-GAS יעדיף את המקומי. הודעות ילכו רק דרכו. Render סתם "ממתין".

**ש: איך יודע ה-GAS שהמקומי כבה?**
ת: הוא מנסה לפנות ל-localhost:3001/health עם timeout של 2 שניות. אם אין תגובה = כבוי.
