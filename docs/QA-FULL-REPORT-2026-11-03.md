# דוח QA מלא ומחמיר — TaxiPro

**תאריך:** 2026-11-03  
**היקף:** Passenger, Driver, Admin, GAS/Google Sheets, Firebase RTDB, Render WhatsApp Bridge ו-MongoDB configuration  
**סביבת בדיקה:** source checkout מקומי ובדיקות Production read-only זמינות  
**סטטוס כללי:** **לא ניתן לאשר Production Ready**

## תקציר מנהלים

הקוד וה-build הבסיסי במצב טוב יחסית: 39 בדיקות אוטומטיות עברו, TypeScript עבר, שלושת היישומים נבנו ו-`verify:release` עבר. גם GAS, Firebase public rules ועמודי Netlify המרכזיים נבדקו.

עם זאת, נמצאו blockers תפעוליים ואבטחתיים:

1. Render WhatsApp מחזיר HTTP 503 גם ב-`/health` וגם ב-`/status` בשתי בדיקות חוזרות.
2. `passenger.html` באתר Production מחזיר HTTP 200 אך מציג עמוד “לא נמצא” — הצלחת HTTP מטעה.
3. `npm run gas:package` נכשל כאשר `GS-package` כבר קיים ואינו ריק; האריזה אינה reproducible במצב זה.
4. הוצג בשיחת העבודה MongoDB URI עם credentials. יש לבצע rotation מיידי, גם אם `.env` אינו tracked.
5. לא ניתן היה להוכיח מסלול E2E מאומת של נוסע → הזמנה → WhatsApp → נהג → תשלום → completion, משום שלא הופעל session מאומת בפועל.

## מטריצת תוצאות

| תחום | תוצאה | ראיה |
|---|---|---|
| Unit/source tests | PASS | `npm test`: 39/39 |
| TypeScript | PASS | `npm run lint` / `tsc --noEmit` |
| Frontend build | PASS | `npm run build:all` השלים Passenger, Driver, Admin ו-artifacts נוספים |
| Release layout | PASS | `npm run verify:release` |
| GAS packaging | FAIL | `Package output directory is not empty: GS-package` |
| Render health | FAIL | שתי הרצות: HTTP 503 ב-`/health` |
| Render status | FAIL | שתי הרצות: HTTP 503 ב-`/status` |
| GAS bridge config | PASS | HTTP 200, מצב `RENDER` |
| GAS public settings | PASS | HTTP 200, ללא `leakedKeys` בדוח האינטגרציה |
| Firebase public read | PASS | HTTP 401, קריאה ציבורית חסומה |
| Frontend root/admin/driver | PASS חלקי | HTTP 200 וטעינה מחדש הצליחו |
| Passenger deep entry | FAIL | `/passenger.html` HTTP 200 אך תוכן “עמוד לא נמצא” |
| Browser local artifact | PASS | preview נפרד של `dist/passenger` החזיר 200 לנתיבים המרכזיים |
| Dependency audit | PASS ללא פלט אזהרות | `npm audit --omit=dev --audit-level=high` |
| Bridge syntax | PASS | `node --check bridge/multi-bot.js` ו-`diagnose.js` |
| Authenticated ride E2E | NOT PROVEN | לא בוצע session חי מאומת |

## ממצאים

### QA-001 — Render WhatsApp Bridge אינו זמין

**חומרה:** Critical  
**סוג:** כשל שנצפה ב-Production  
**רכיב:** Render / WhatsApp Bridge

**שחזור:**

```text
npm run audit:integration
render.health  -> HTTP 503
render.status  -> HTTP 503
```

הכשל חזר בשתי הרצות עוקבות בתאריך 2026-11-03. GAS עדיין מצביע על `BRIDGE_MODE=RENDER` ועל אותו Render host, לכן מסלול WhatsApp אינו זמין כרגע מבחינת הלקוח העסקי.

**השפעה:** התחברות WhatsApp, OTP/verification, הפצת הזמנות והודעות completion עלולות להיכשל.

**פעולה נדרשת:** לבדוק Render deployment logs, crash/startup, MongoDB connectivity, environment variables ו-session initialization. לאחר תיקון יש להריץ health, status ושליחת הודעת test מבוקרת.

### QA-002 — Passenger production entry מציג Not Found תחת HTTP 200

**חומרה:** High  
**סוג:** באג/כשל deployment  
**רכיב:** Netlify Passenger

`/passenger.html` החזיר status 200 אך ה-sample של הדף הכיל “עמוד לא נמצא”. לעומת זאת root, admin ו-driver נטענו בהצלחה.

**השפעה:** קישורים ישירים של Passenger, קישורי rating או bookmark עלולים להציג מסך שגוי למרות status תקין; ניטור המבוסס רק על HTTP יפספס זאת.

**פעולה נדרשת:** לאמת את Netlify site target של Passenger, את publish directory ואת קיום `passenger.html` ב-artifact שפורסם. להוסיף בדיקת smoke שמחפשת marker עסקי ולא רק status 200.

### QA-003 — GAS package אינו reproducible כאשר output קיים

**חומרה:** High  
**סוג:** כשל tooling/release  
**רכיב:** `scripts/package-gas.mjs`

`npm run gas:package` נכשל עם:

```text
Package output directory is not empty: F:\AVODOT\TAXI1\GS-package
```

הסקריפט דורש תיקייה ריקה, אך הפקודה הסטנדרטית אינה מנקה או יוצרת output זמני. לא מחקתי את התיקייה אוטומטית.

**השפעה:** pipeline או deploy חוזר עלולים להיכשל לאחר run קודם.

**פעולה נדרשת:** להחליט על policy בטוח: output זמני נקי לכל build, או `--output` לתיקייה חדשה. יש להוסיף test להרצה שנייה של האריזה ולוודא שאין מחיקה של נתיב לא מאומת.

**סטטוס בעקבות ניקוי תהליך GAS:** הממצא ההיסטורי נפתר באמצעות הסרת כלי האריזה, המניפסט הישן ותיקיית `GS-package`. המקור מועלה ישירות מתוך `GS/` לפי סדר הקבצים ב-`.clasp.json`. `npm test` עבר (48/48), `npm run lint` עבר ו-`clasp status` זיהה את המקור; לא בוצע `clasp push`.

### QA-004 — MongoDB credential נחשף בשיחת העבודה

**חומרה:** Critical  
**סוג:** סיכון אבטחה  
**רכיב:** MongoDB / Render secret management

הודבק credential מלא של `MONGODB_URI` הכולל username/password. `.env` אינו tracked ומוחרג ב-`.gitignore`, אך עצם החשיפה מחייבת rotation.

**פעולה מיידית:**

- לבטל או להחליף את משתמש MongoDB והסיסמה.
- לעדכן את Render בלבד דרך Secret Environment Variables.
- לבדוק MongoDB audit logs ושימושים חריגים.
- לחפש את הסוד ב-Git history, logs, CI artifacts ו-chat exports.
- לא להכניס את הערך לדוח, source או screenshots.

### QA-005 — Preview מקומי ברירת מחדל אינו תואם ל-release layout

**חומרה:** Medium  
**סוג:** סיכון tooling  
**רכיב:** Vite preview / `dist`

`npm run preview` מצביע על `dist` root, בעוד `verify:release` מפרסם `dist/passenger`, `dist/driver` ו-`dist/admin`. לכן preview root החזיר 404 לכל הנתיבים שנבדקו. Preview נפרד של `dist/passenger` עבר.

**השפעה:** מפתח או QA עלולים להסיק שה-release שבור בגלל דרך preview שאינה מייצגת את Netlify.

**פעולה נדרשת:** להוסיף scripts מפורשים ל-preview של כל role או להגדיר wrapper שמקבל target ומונע בדיקה על `dist` root.

## אבטחה ותצורה

- Firebase rules מתחילות ב-`.read=false` ו-`.write=false`, עם הרשאות scoped לפי admin, driver או passenger claims — ממצא חיובי סטטי.
- בדיקת האינטגרציה קיבלה `publicReadBlocked=true` ו-HTTP 401 מ-Firebase.
- בדיקת GAS public settings לא דיווחה על `leakedKeys`.
- `.env` אינו tracked ומסומן ב-`.gitignore`; אין בכך ביטול לצורך rotation של credential שנחשף מחוץ ל-repository.
- לא נמצא בפלט הסריקה המקומית logging ישיר של plaintext OTP/password/API key. זו אינה הוכחה שאין דליפה דרך runtime או dependency.
- לא בוצעה penetration testing או fuzzing, בהתאם להיקף שאושר.

## מסלול E2E שלא הוכח

לא בוצעה התחברות אמיתית עם חשבונות נוסע, נהג ומנהל, ולכן לא ניתן לאשר:

- יצירת הזמנה אמיתית ב-Sheets.
- קבלת WhatsApp בפועל.
- זהות הנהג שאישר.
- transition מלא של statuses.
- אישור תשלום והשלמה.
- הודעות סופיות ודירוג.
- ניקוי נתוני בדיקה.

אין להשתמש ב-build או ב-health checks כתחליף לראיות אלו.

### ניסיון E2E בדפדפן — 2026-11-03

בוצע ניסיון אמיתי דרך דפדפן headless באתר Passenger Production:

1. נפתח `https://taxi-pro-il.netlify.app/`.
2. נבחרה “התחברות לחשבון”.
3. הוזן מספר הנוסע שסופק על ידי המשתמש.
4. נלחץ “התחברות מהירה בוואטסאפ”.
5. הזרימה הסתיימה ללא OTP עם ההודעה: **“שירות ההתחברות בוואטסאפ לא הגיב בזמן”**.

לא נוצרה הזמנה, לא נשלחה הודעת הפצת נהגים ולא השתנו נתוני Production. לא בוצעה עקיפת OTP. בדיקת הנהג לא התחילה, משום שהנוסע לא עבר את שלב האימות וה-WhatsApp Bridge אינו זמין.

### ניסיון חוזר בדפדפן — 2026-11-03

בניסיון חוזר, `GET /health` של Render החזיר HTTP 200 והסשנים דווחו כמחוברים. עם זאת, פעולת ההתחברות עצמה נכשלה:

```text
POST https://taxi-jer8.onrender.com/whatsapp-auth/start -> HTTP 503
Browser message: WhatsApp account number is unavailable
```

הממצא מצמצם את הבעיה: liveness של השירות תקין, אך endpoint האימות או זמינות חשבון ה-WhatsApp אינם תקינים. גם בניסיון זה לא נשלח OTP, לא נוצרה הזמנה ולא השתנו נתוני Production.

## Verdict

**מצב קוד:** עובר baseline אוטומטי ו-build.  
**מצב release:** layout עובר, GAS packaging נכשל בהרצה עם output קיים.  
**מצב אבטחה:** Firebase rules בסיסיות נראות מוגנות; credential שנחשף מחייב rotation.  
**מצב שירותים:** Render WhatsApp חסום כרגע ב-HTTP 503.  
**מצב E2E:** לא הוכח.  
**Production Ready:** **לא מאושר** עד תיקון Render, תיקון Passenger deployment, תיקון GAS packaging, rotation של MongoDB credential וביצוע מסלול E2E מאומת.

## קבצי ראיות

- [דוח אינטגרציה גולמי](../integration-audit-report.json)
- [כללי Firebase](../database.rules.json)
- [תצורת clasp](../GS/.clasp.json)
- [תצורת Render](../render.yaml)
- [תצורת Netlify](../netlify.toml)

## עדכון בדיקת דפדפן Production — 2026-11-03

בוצעה בדיקה נוספת ב-`https://taxi-pro-il.netlify.app/` באמצעות דפדפן:

| בדיקה | תוצאה | ראיה |
|---|---|---|
| טעינת דף הבית בעברית | PASS | כותרת `הזמנת מונית \| TAXIPRO`, תוכן ופעולות כניסה מוצגים |
| התחברות נוסע | BLOCKED | ניסיון התחברות נכשל; `POST /whatsapp-auth/start` החזיר HTTP 503 והדף הציג `WhatsApp account number is unavailable` |
| יצירת הזמנה וחישוב מחיר | NOT TESTED | לא ניתן לעבור אימות; לכן לא ניתן לאמת מסלול, מחיר, שמירת הזמנה או שיוך נהג |
| מסכי Passenger, Driver ו-Admin כנתיבים באותו host | לא רלוונטי לפריסה | המשתמש הבהיר שכל `dist` נפרס לאתר Netlify נפרד; הנתיבים הישירים אינם בדיקת smoke תקפה למסכים אלה |
| FAQ | PASS חלקי | הדף נטען ותוכן התשובות מוצג; מוסבר שהמחיר הוא אומדן ושיש לבדוק את הפרטים לפני האישור |
| תצוגת מובייל | PASS | ברוחב viewport של 390px לא נצפה גלילה אופקית; כפתורי הכניסה נראו |
| החלפת שפה | PASS | מעבר לצרפתית עדכן את הכותרת, התוכן והכפתורים; הדפדפן הוחזר לעברית |
| Console | FAIL נקודתי | שגיאת משאב יחידה, תואמת לתשובת 503 של שירות ההתחברות; לא נמצאו שגיאות Console בבדיקת דף הבית הראשונית, FAQ או נתיבי 404 |

### משמעות ומגבלות

- הניסיון בוצע עם פרטי הנוסע שסופקו לצורך הבדיקה. בקשת ההתחברות נשלחה לשירות WhatsApp, אך השירות השיב 503; לא התקבל אימות.
- לא נשלחה בקשת יצירת הזמנה, לא חושב מחיר בפועל ולא בוצע שיוך/הודעה לנהג. לא נרשמה הזמנה בבדיקה זו.

## בדיקת האתרים הייעודיים לפי פריסת DIST — 2026-11-04

בהתאם להבהרת המשתמש, כל `dist` עולה לאתר Netlify נפרד. נבדקו כתובות Production שנמסרו:

| אתר | תוצאה | ראיה |
|---|---|---|
| Passenger — `https://taxi-pro-il.netlify.app/` | PASS חלקי | דף הבית ו-FAQ נטענו; ניסיון ההתחברות נכשל מול שירות WhatsApp ב-503, ולכן מסלול ההזמנה לא הגיע לחישוב מחיר |
| Driver — `https://taxipro-il.netlify.app/` | PASS חלקי | פורטל הנהג נטען עם טופס התחברות ושדה טלפון. אין שגיאות Console ולא נצפה overflow ברוחב מובייל 390px. לא בוצעה התחברות או בדיקת נסיעה |
| Admin — `https://admenachem-il.netlify.app/` | PASS חלקי | מסך ניהול נטען עם שדות Endpoint, משתמש וסיסמה. אין שגיאות Console ולא נצפה overflow ברוחב מובייל 390px. לא הוזנו פרטי גישה ולא בוצעה התחברות |

הנתיבים `/passenger.html`, `/driver.html` ו-`/admin.html` שנבדקו קודם בדומיין Passenger החזירו “עמוד לא נמצא”, אך אין להתייחס לכך ככשל בפריסות הנפרדות. בדיקת ה-smoke העדכנית מאשרת ששני האתרים הייעודיים Driver ו-Admin נטענים.

## המשך בדיקת דפדפן — כניסת מנהל וזרימות תפעול — 2026-11-04

בוצעה כניסה מוצלחת למערכת המנהל בכתובת `https://admenachem-il.netlify.app/` באמצעות הפרטים שסופקו. לא נשמרו פרטי הגישה בדוח. נבדקו במצב קריאה בלבד לוח הבקרה, אנליטיקה, שיווק, פרסום, הגדרות, הוספת נהג, ניהול משלוחים, תור עתידי, צי נהגים, מפה חיה, מוקדי ביקוש ותורי הודעות.

| בדיקה | תוצאה | ראיה |
|---|---|---|
| כניסה למערכת המנהל | PASS | מעבר ללוח הבקרה לאחר הזנת פרטי הגישה |
| עמודי ניווט מרכזיים במנהל | PASS חלקי | העמודים נפתחו והציגו תוכן; לא הופעלו פעולות כתיבה/פרסום/סנכרון |
| פתיחת “הזמנה חדשה” ממסך המנהל | FAIL — חוסם | מיד לאחר הלחיצה האפליקציה הציגה מסך שגיאה: `usePassengerI18n must be used within PassengerI18nProvider`. לא נשלחה הזמנה |
| איתור נהג קיים | PASS חלקי | חיפוש טלפון בפורמט המקומי עם אפס מוביל לא החזיר תוצאות; אותו מספר ללא האפס המוביל החזיר רשומת נהג אחת |
| כניסה לפורטל הנהג | ממתין לאימות ידני | לאחר אישור המשתמש הופעלה התחברות; הפורטל יצר קישור WhatsApp עם הודעת אימות מוכנה. לא נשלחה ההודעה ולא הושלם האימות |
| בדיקות אנליטיקה מול לוח בקרה | דורש בירור | לוח הבקרה והאנליטיקה הציגו מדדי תקופה שונים באופן מהותי באותה כניסה; יש לאמת את טווחי הזמן והמקור לפני הסתמכות עליהם |
| מצב WhatsApp | דורש בירור | לוח הבקרה הציג “כל החשבונות מחוברים”, בעוד ניטור היסטורי הציג זמינות Bridge נמוכה/אפסית בחלק מהימים. המדידה העדכנית הייתה על מספר דגימות מצומצם |

### צעדים שלא בוצעו

- לא נשמרו הגדרות, לא הותקנו/הוסרו triggers, לא בוצע סנכרון או retry, לא נוסף נהג ולא פורסם תוכן.
- לא נשלחה הודעת אימות לנוסע או לנהג; לא נוצרה הזמנה ולא נשלחו הודעות לנהג.
- מסך הניהול הגולמי כולל עריכה ישירה של נתוני Sheets. הוא נצפה בלבד ולא נערכו בו שדות.

### חסמים להשלמת מסלול הנסיעה

1. מסך “הזמנה חדשה” במנהל קורס מיד בפתיחה עקב שגיאת Provider. יש לתקן ולבדוק גם את מסלול Passenger.
2. פורטל הנהג דורש שליחה ידנית של הודעת WhatsApp מוכנה מחשבון הנהג אל מספר השירות. הקישור נוצר אך ההודעה לא נשלחה; ההמשך ממתין לפעולה ידנית של המשתמש.
3. יש לבדוק/לתקן נרמול מספרי טלפון בשדה החיפוש בצי הנהגים: חיפוש עם אפס מוביל נכשל, אף שהרשומה נמצאה בגרסה המנורמלת.

## ביקורת קוד סטטית ואימותים — 2026-11-04

**היקף:** כניסת מנהל, מסך יצירת הזמנה, autocomplete של ערים/רחובות, חישוב מחיר והזמנת נהג; בדיקת קוד וסקריפטי בדיקה רלוונטיים. לא נקראו קובצי סביבה ולא נבדקו ערכי סודות.

### ממצאים לפי חומרה

#### CODE-001 — מסך יצירת הזמנה קורס בגלל Provider חסר

**חומרה:** Blocker  
**ביטחון:** גבוה — שוחזר בדפדפן ואושר מעקב הקוד

`AdminApp` אינו עטוף ב-`PassengerI18nProvider`, אך `CreateOrderModal` מציג `CityAutocomplete`, המשתמש ב-`usePassengerI18n`. פתיחת המודאל גורמת לחריגת React `usePassengerI18n must be used within PassengerI18nProvider` ולמסך “אופס”; בפועל המנהל אינו יכול לפתוח טופס הזמנה.

**ראיות:** `entries/admin.tsx`, `apps/AdminApp.tsx`, `components/CreateOrderModal.tsx`, `components/CityAutocomplete.tsx`, `apps/PassengerApp.tsx`.

#### CODE-002 — תמחור לפי מאגר הרחובות עלול לחשב מסלול בין מרכזי ערים

**חומרה:** High  
**ביטחון:** גבוה — שרשרת הנתונים והעדיפות במנוע התמחור מפורשות בקוד

בחירת עיר ב-`CreateOrderModal` שומרת את קואורדינטות העיר. בחירת רחוב מתוך המאגר המקומי ב-`StreetAutocomplete` מעדכנת כתובת אך אינה מחזירה קואורדינטות. לאחר מכן `Pricing.gs` מעדיף קואורדינטות קיימות על פני geocoding של הכתובת המלאה. לכן ניתן לחשב מחיר לפי נקודת העיר ולא לפי הרחוב/מספר הבית. בחירת מיקום דרך Google Places עשויה לעדכן קואורדינטות; הממצא מתייחס למסלול בחירת הרחוב המקומי.

**השפעה:** מרחק ומחיר עלולים להיות שונים ממיקום האיסוף והיעד המדויקים.

**ראיות:** `components/CreateOrderModal.tsx`, `components/StreetAutocomplete.tsx`, `GS/domain/pricing/Pricing.gs`.

#### CODE-003 — המחיר אינו מחושב אוטומטית בממשק מנהל

**חומרה:** Medium  
**ביטחון:** גבוה

מחיר הטופס מתחיל ב-0, סכמת הטופס דורשת מחיר גדול מ-0, וחישוב המחיר מתבצע רק בלחיצה על “חשב מחיר אוטומטי לפי מרחק”. לכן אין חישוב אוטומטי בעקבות בחירת מסלול, וטופס ההזמנה לא ניתן לשליחה לפני הפעלת החישוב הידני. לשרת יש fallback לחישוב מחיר כשהמחיר חסר, אך סכמת הלקוח מונעת מהטופס להגיע למסלול זה.

**ראיות:** `components/CreateOrderModal.tsx`, `GS/domain/orders/OrderCreation.gs`.

#### CODE-004 — חיפוש נהג אינו מנרמל את מספר הטלפון

**חומרה:** Medium  
**ביטחון:** גבוה — שוחזר בדפדפן ותואם למימוש

חיפוש צי הנהגים משווה את מחרוזת החיפוש ישירות למחרוזת `driver.phone`. בנתוני Production שנצפו, החיפוש עם המספר המקומי המלא לא החזיר תוצאה, בעוד חיפוש ללא האפס המוביל החזיר נהג אחד. אין נרמול למספרי טלפון לפני ההתאמה.

**ראיות:** `components/DriversTable.tsx`.

#### CODE-005 — מספר הטלפון המלא נכתב ל-Console בעת קבלת נסיעה

**חומרה:** Low  
**ביטחון:** גבוה

`driverApi.acceptRide` כותב ל-Console את המספר המנורמל המלא יחד עם מזהה ההזמנה. הדבר חושף מידע אישי בכלי הפיתוח/לוגים של הדפדפן שבהם נרשמות הודעות Console.

**ראיות:** `services/driverApi.ts`.

### בדיקות אוטומטיות

| פקודה | תוצאה |
|---|---|
| `npm test` | PASS — 39/39 |
| `npm run lint` | PASS — `tsc --noEmit` |
| `npm run verify:release` | PASS — `dist/passenger`, `dist/driver`, `dist/admin` |

הבדיקות הקיימות מכסות בין השאר idempotency, שיוך נהג, OTP, מדדי פיילוט ופריסת Netlify. הן לא תפסו את חריגת ה-Provider בזמן פתיחת המודאל, תמחור הרחוב המקומי או נרמול חיפוש הנהגים.

### סיכום

ה-build/release הקיימים נראים תקינים ברמת בדיקות המבנה והטיפוסים, אך בדיקת ריצה חשפה חוסם תפעולי ממשי במסך יצירת הזמנה. לאחר תיקון החוסם, יש לאמת את נקודת תמחור המסלול המדויק, את UX של חישוב המחיר ואת החיפוש לפי מספר טלפון לפני אישור זרימת Production מלאה.

## סטטוס תיקונים בקוד — 2026-11-04

בוצעו תיקונים ב-worktree המקומי:

- `CityAutocomplete` משתמש כעת בהקשר תרגום אופציונלי, כדי לא לקרוס כשהרכיב מוצג באפליקציית Admin ללא `PassengerI18nProvider`.
- במודאל יצירת ההזמנה המחיר מתאפס עם שינוי כתובת/מועד ומחושב מחדש אוטומטית לאחר בחירת שתי הערים; בקשות מחיר ישנות אינן יכולות לדרוס תוצאה חדשה או מחיר ידני.
- עריכת כתובת רחוב מנקה קואורדינטות קודמות של מרכז העיר, כך שמנוע המחיר יוכל לאתר את הכתובת ולא להשתמש במיקום העיר הישנה.
- חיפוש נהגים מנרמל מספרי טלפון לפני התאמה.
- הוסר מספר הטלפון המלא מלוג ה-Console בעת קבלת נסיעה.
- נוספו חמש בדיקות רגרסיה ממוקדות.

**אימות לאחר השינוי:** `npm test` עבר עם 44/44; `npm run lint` עבר; `npm run build:all` השלים את Passenger, Driver, Admin ואת Driver bundle שבאתר Admin; `npm run verify:release` עבר.

**הגבלה:** התיקונים קיימים בקוד המקומי בלבד ולא נפרסו ל-Production. מסלול הזמנה אמיתי וחישוב מחיר מול שירותי Production לא נבדקו לאחר התיקון, כדי לא ליצור הזמנה או לשלוח הודעות ללא אישור נפרד.
