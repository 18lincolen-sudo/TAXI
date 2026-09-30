# 🚀 מדריך מפורט: העלאת 3 אפליקציות נפרדות ל-Netlify

בגלל שהשתמשנו ב-Vite, אנחנו יכולים לבנות את כל 3 האפליקציות (נוסע, נהג, מנהל) מאותו תיקיית קוד אחת, אבל להעלות אותן ל-**3 כתובות אתר שונות**.

כך זה עובד בפועל:

---

## המושג המרכזי: אתר אחד בגיטהאב ⬅️ שלושה אתרים ב-Netlify
אתה לא צריך ליצור תיקיות ידנית במחשב. התהליך קורה אוטומטית בשרתים של Netlify לפי ההגדרות שנכניס.

### שלב 1: דחיפת הקוד ל-GitHub
פתח את הטרמינל (CMD או PowerShell) בתיקיית הפרויקט והרצ:
```bash
git add .
git commit -m "Update build config for Netlify"
git push origin main
```

---

### שלב 2: הגדרת האתר הראשון (למשל: אפליקציית נוסע)
1. כנס ל-[Netlify](https://app.netlify.com/).
2. לחץ על **"Add new site"** ⬅️ **"Import from an existing project"**.
3. בחר **GitHub** ואת הפרויקט שלך.
4. **עכשיו החלק החשוב - ה-Build Settings:**
   - **Build command:** `npm run build:passenger`
   - **Publish directory:** `dist/passenger`
5. לחץ על **"Deploy site"**. לאחר דקה האתר יהיה באוויר.
6. כנס ל-**Site configuration > Environment variables** והגדר את כל מפתחות ה-Firebase (ראה טבלה בסוף).

---

### שלב 3: הגדרת האתר השני (אפליקציית נהג)
1. חזור לדף הבית של Netlify.
2. לחץ **שוב** על **"Add new site"** ⬅️ **"Import from an existing project"**.
3. בחר **שוב** את אותו פרויקט GitHub.
4. **ב-Build Settings עבור הנהג:**
   - **Build command:** `npm run build:driver`
   - **Publish directory:** `dist/driver`
5. לחץ על **"Deploy site"**.
6. אל תשכח להגדיר את אותם משתני סביבה (Firebase) גם כאן.

---

### שלב 4: הגדרת האתר השלישי (מערכת ניהול - Admin)
1. חזור על הפעולה פעם שלישית עבור אותו פרויקט.
2. **ב-Build Settings עבור האדמין:**
   - **Build command:** `npm run build:admin`
   - **Publish directory:** `dist/admin`
3. לחץ על **"Deploy site"**.
4. הגדר את משתני הסביבה.

---

## ❓ שאלות נפוצות (FAQ)

**שאלה: האם אני צריך ליצור את תיקיות `dist/driver` וכו' בעצמי?**
**תשובה:** לא! כשאתה מריץ את פקודת ה-Build ב-Netlify, המערכת של Netlify יוצרת את התיקיות האלו לפי ההנחיות שלנו ב-`vite.config.ts`. אתה רק צריך להגיד ל-Netlify באיזו תיקייה נמצא הקוד המוכן (Publish directory).

**שאלה: איך אני נותן לכל אחד דומיין שונה?**
**תשובה:** ב-Netlify, לכל "Site" שיצרת יש הגדרה של "Domain management". אתה יכול להגדיר למשל:
- `passenger.yourtaxi.com` לאפליקציית הנוסע.
- `driver.yourtaxi.com` לאפליקציית הנהג.
- `admin.yourtaxi.com` למערכת הניהול.

---

## 🔑 משתני סביבה חובה (Environment Variables)
בכל אתר ב-Netlify חובה להוסיף את המשתנים הבאים תחת **Site configuration > Environment variables**:

| Key | מה להזין |
| :--- | :--- |
| `VITE_FIREBASE_API_KEY` | הערך מהקובץ `.env` שלך |
| `VITE_FIREBASE_AUTH_DOMAIN` | הערך מהקובץ `.env` שלך |
| `VITE_FIREBASE_DATABASE_URL` | הערך מהקובץ `.env` שלך |
| `VITE_FIREBASE_PROJECT_ID` | הערך מהקובץ `.env` שלך |
| `VITE_FIREBASE_STORAGE_BUCKET` | הערך מהקובץ `.env` שלך |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | הערך מהקובץ `.env` שלך |
| `VITE_FIREBASE_APP_ID` | הערך מהקובץ `.env` שלך |
| `VITE_FIREBASE_VAPID_KEY` | הערך מהקובץ `.env` שלך |
| `VITE_WEBAPP_URL` | כתובת ה-Web App של ה-Google Apps Script שלך |

---

## סיכום הפקודות ב-Package.json
לנוחיותך, אלו הפקודות שהגדרתי שמנהלות את הכל:
- `npm run build:passenger` ⬅️ בונה את הנוסע לתוך `dist/passenger`.
- `npm run build:driver` ⬅️ בונה את הנהג לתוך `dist/driver`.
- `npm run build:admin` ⬅️ בונה את האדמין לתוך `dist/admin`.
