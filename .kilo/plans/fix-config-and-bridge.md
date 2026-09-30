# מערכת ניהול מוניות — תיקונים נדרשים

## gratefully

1. עליך להגדיר את `WHATSAPP_RENDER_URL` ולהשלים את `STATION_PAYMENT_PHONE` כמו Symphony:
   - `WHATSAPP_RENDER_URL=https://taxi-jer8.onrender.com`
   - `STATION_PAYMENT_PHONE=0549946953` (book 0 חסrone)

2. лекарства – כעת המערכת אינה אספקת תשלום עמלה אוטומטית לפני שהנהג מקבל פרטים מלאים, ולכן יש להוסיף שיבוץ תשלומי (קצה עמלה) וכן הודעת WhatsApp לקבוצת הנהגים.

3. יש להוסיף טיימאוט `/status ושאר הקריאות מ-GAS ל-Bridge כפי שצוין בדוחות קודמים.

## שינויי קוד

### GS/Config.gs
- עדכן `WHATSAPP_RENDER_URL` ו-`STATION_PAYMENT_PHONE` ובדוק `APP_URL`.

### GS/WhatsAppService.gs
- ודא שכבר קיים `muteHttpExceptions: true` וטיימאוט על הודעות WhatsApp.

### GS/code.gs
- `UrlFetchApp.fetch` מה-Bridge כולל טיימאוט 10 שניות עקב בעיות תקשורת.

### bridge/multi-bot.js
- כבר שומר `fetchWithTimeout` (AbortController) ל-15 שניות על קריאות Fetch לכל גוגל אפליקציית סקריפט.

## Action Items
- [ ] עדכן הגדרות מערכת ב-`Config.gs`
- [ ] הוסף `VITE_WHATSAPP_RENDER_URL` לקובץ `.env` (.env לא קיים, ב W    tsrif `.env` יהיהoplus
- [ ] בדוק שFlow מחיר אוטומטי עובד (PricingService)
- [ ] וודא שפרטי נסיעה מוצנעות עד אישור תשלום
- [ ] Ensure all links contained removal of stale CORS domain