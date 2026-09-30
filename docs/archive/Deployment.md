# 🚀 מדריך פריסה ועדכון גרסה - Taxi Pro IL
**גרסה:** v217 | **עודכן:** מרץ 2026

מדריך זה מיועד **לפיתוח ועדכוני קוד בלבד**. להפעלה ראשונית ראו `INTEGRATION_GUIDE_HE.md`.

---

## 📋 תוכן עניינים
1. [קדם-פריסה: ודאו שהתנאים מתקיימים](#prerequisites)
2. [עדכון קוד Frontend (React / Vite)](#frontend-deploy)
3. [עדכון קוד Backend (Google Apps Script)](#gas-deploy)
4. [עדכון קוד WhatsApp Bridge](#bridge-deploy)
5. [עדכון כללי Firebase](#firebase-rules)
6. [בדיקות עשן לאחר כל פריסה](#smoke-tests)
7. [rollback — ביטול עדכון שנכשל](#rollback)

---

<a name="prerequisites"></a>
## ✅ קדם-פריסה: ודאו שהתנאים מתקיימים

לפני שמפרסמים גרסה חדשה:
- [ ] ה-Build עובר ללא שגיאות: `npm run build`
- [ ] שינויי הקוד עברו בדיקת logic בסביבה מקומית (`npm run dev`)
- [ ] אם שיניתם **Script Properties** — גיביתם את הערכים הישנים
- [ ] אם שיניתם **Firebase Rules** — בדקתם אותן עם Firebase Simulator

---

<a name="frontend-deploy"></a>
## 🌐 1. עדכון קוד Frontend (React / Vite)

**מתי זה נדרש:** כל פעם שמשנים קבצים בתיקיות `pages/`, `services/`, `components/`, `styles/`.

### שלב א: Build מקומי
פתחו Terminal בתיקיית השורש של הפרויקט והריצו:
```bash
npm run build
```
**מה לחפש:** בסוף הפלט אמורה להופיע שורה:
```
✓ built in XX.XXs
```
אם יש שגיאות `ERROR`, תקנו אותן לפני שממשיכים.

### שלב ב: העלאה ל-Netlify
#### אפשרות א: גרירה ידנית (פשוט)
1. היכנסו ל-[app.netlify.com](https://app.netlify.com).
2. בחרו את האתר שלכם.
3. לחצו על לשונית **Deploys**.
4. גררו את תיקיית `dist/` לתיבה שכתוב בה **Drag and drop your site output folder here**.
5. המתינו שה-deploy יסתיים (כ-30 שניות).

#### אפשרות ב: Git Auto-Deploy (מקצועי)
1. חברו את הרפוזיטורי ב-Netlify → **Link site to Git**.
2. מכאן, כל `git push` לענף `main` יפרסם אוטומטית.

### שלב ג: עדכון Environment Variables (אם הוספתם משתנים חדשים)
1. **Site settings → Environment variables**.
2. הוסיפו את המשתנים החדשים.
3. **חשוב:** לאחר הוספת משתנים, יש לבצע deploy נוסף: **Deploys → Trigger deploy → Clear cache and deploy site**.

### ✅ אימות הצלחה
- הכנסו לכתובת האתר ב-Netlify.
- ודאו שהדף נטען ולא מציג שגיאת לבן/ריק.
- בדקו את Console הדפדפן — לא אמורות להיות שגיאות אדומות.

---

<a name="gas-deploy"></a>
## ⚙️ 2. עדכון Backend — Google Apps Script

**מתי זה נדרש:** כל שינוי בקבצי `.gs` בתיקיית `GS/`.

> ⚠️ **אזהרה:** כל פריסה חדשה יוצרת URL חדש! עדכנו את הURL בכל המקומות הרלוונטיים.

### שלב א: דחיפת הקוד
#### בעזרת Clasp (מומלץ)
```bash
# עמדו בתיקיית GS/
cd GS

# דחפו לאפוק Scripts
npx @google/clasp push
```
**הודעת הצלחה:** `Pushed X files.`

#### ידנית (ללא Clasp)
1. פתחו את עורך Apps Script.
2. לכל קובץ `.gs` — פתחו את הקובץ בעורך, מחקו את התוכן הקיים, העתיקו את התוכן החדש.
3. שמרו (Ctrl+S).

### שלב ב: פריסה חדשה (New Deployment)
> **למה New Deployment ולא Manage Deployments?**  
> כי Google Apps Script לא מעדכן Deployments קיימים מבחינת קוד — חובה ליצור חדש.

1. לחצו **Deploy → New Deployment**.
2. לצד "Select type" בחרו **Web App**.
3. מלאו:
   - **Description:** `v2.XX - תיאור השינוי`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
4. לחצו **Deploy**.
5. **העתיקו את ה-URL החדש** שמתקבל.

### שלב ג: עדכון ה-URL
עדכנו את הURL החדש בשני מקומות:
1. **בקובץ `.env`:** `VITE_WEBAPP_URL=https://script.google.com/macros/s/NEW_ID/exec`
2. **בקובץ `.env` של Bridge:** `APPS_SCRIPT_URL=https://script.google.com/macros/s/NEW_ID/exec`

לאחר עדכון קובץ `.env` — חייבים לבצע build ו-deploy חדש ל-Netlify (ראו סעיף 1).

### שלב ד: הרצת Setup
לאחר כל פריסה ראשית (לא לשינויים קטנים):
1. בעורך Apps Script, בחרו `setupSystem` מהרשימה הנפתחת.
2. לחצו ▶️ **Run**.
3. ודאו שב-Execution Log מופיע: `System Setup Completed`.

---

<a name="bridge-deploy"></a>
## 💬 3. עדכון WhatsApp Bridge

**מתי זה נדרש:** שינויים בתיקיית `whatsapp-taxi-bridge/`.

### שלב א: עצרו את הגשר
1. סגרו את שני חלונות הטרמינל שנפתחו על ידי `start_with_tunnel.bat`.

### שלב ב: עדכון הקוד
אם שיניתם קבצים ידנית — ודאו שהשינויים שמורים.

### שלב ג: התקנת תלויות (אם הוספתם packages חדשים)
```bash
cd whatsapp-taxi-bridge
npm install
```

### שלב ד: הפעלה מחדש
1. לחצו פעמיים על `start_with_tunnel.bat`.
2. על-פי הצורך, סרקו QR Code מחדש (נדרש רק אם ה-session נמחק).
3. עדכנו את כתובת Cloudflare החדשה בגיליון Settings.

---

<a name="firebase-rules"></a>
## 🔥 4. עדכון כללי Firebase

**מתי זה נדרש:** שינוי ב-`database.rules.json`.

### שלב א: בדיקה עם Simulator
1. ב-Firebase Console → **Realtime Database → Rules**.
2. לחצו על **Rules Playground**.
3. הדמיינות קריאה/כתיבה מ-authenticated user ו-unauthenticated user.
4. ודאו שהתוצאות כמצופה.

### שלב ב: פרסום
1. הדביקו את תוכן `database.rules.json` החדש.
2. לחצו **Publish**.

**הכלל:** תמיד בדקו שעם Simulator שכתיבה לא-מורשית נחסמת לפני שמפרסמים.

---

<a name="smoke-tests"></a>
## 🧪 בדיקות עשן לאחר כל פריסה

לאחר כל עדכון, בצעו את הבדיקות הבאות **בסדר הזה**:

| # | בדיקה | ציפייה |
|:--|:--|:--|
| 1 | כניסה לאתר | האתר נטען, לא לבן |
| 2 | כניסה לאדמין | Bridge Status = ✅ ירוק |
| 3 | הזמנת נסיעה דמיונית | הזמנה מופיעה בלוח בזמן אמת |
| 4 | OTP בוואטסאפ | קוד מגיע תוך 30 שניות |
| 5 | התראת Telegram | הודעה על נסיעה חדשה בקבוצה |
| 6 | כניסת נהג לפורטל | הפורטל נטען ומציג נסיעות |

---

<a name="rollback"></a>
## ↩️ Rollback — ביטול עדכון שנכשל

### Frontend (Netlify)
1. היכנסו ל-Netlify → **Deploys**.
2. מצאו את ה-deploy הטוב האחרון ברשימה.
3. לחצו עליו → **Publish deploy**.
4. האתר חוזר לגרסה הישנה תוך 10 שניות.

### Google Apps Script
1. ב-Deploy → **Manage Deployments**.
2. מצאו deploy ישן עם תיאור מוכר.
3. העתיקו את ה-URL שלו.
4. עדכנו את ה-URL בקובץ `.env` ובגיליון.
5. כן — גם כאן צריך build+deploy חדש ל-Netlify.

---

*לשאלות נוספות — ראו `INTEGRATION_GUIDE_HE.md` למדריך ההתקנה המלא.*
