# מדריך פריסה - פרק ג', תיקונים חלקיים

## קבצי Frontend (React) - מוכנים לפריסה ✅

### קבצים מקוריים (ללא שינוי)
- `src/utils/phone.ts` - normalizePhone utility (בדוק ב-BUGREPORT T1/T2)
- `src/pages/AcceptRide.tsx` - normalizePhone לפני AcceptRide (שורות 53, 80, 127)  
- `src/pages/CustomerOrder.tsx` - normalizePhone לפני createOrder (שורה 233)
- `src/services/firebase.ts` - listenToPendingRides עם timeout (שורה 322)
- `src/pages/DriverPortal.tsx` - fallback polling + acceptingId guard (שורות 55-57, 136-137)
- `src/pages/AdminDashboard.tsx` - Smart Assign מסננת נהגים פעילים (שורות 247-258)
- `src/components/ConfirmationModal.tsx` - onCancel optional (שורה 8)

### קבצים חדשים/עודכנו לפני פריסה
- `src/components/CreateOrderModal.tsx` - הוספת normalizePhone + notificationStatus

## קבצי GAS (Backend) - צוריך להעלות

### 1. NotificationEscalation.gs (חדש)
**ספרייה:** `GS/`
**תפקיד:** מתן countdown + escalation ל-NOTIFICATION_FAILED

```
DEPLOY: GS/NotificationEscalation.gs
- עקיפת בעיה ב-A1: נסיעה נשארת תקועה ב-NOTIFICATION_FAILED
- מתזמן כל דקה לבדוק נסיעות תקועות
- שולח התראה למנהל אם יותר מ-5 דקות ללא תיקון
```

### 2. migrate-phones.gs (קיים ב-scripts/)
**ספרייה:** `GS/scripts/`  
**תפקיד:** נרמול טלפונים קיימים ב-Sheets

```
DEPLOY: ריץ פעם אחת
- migrateAllPhones() - ריצה ידנית פעם אחת
- onEditInstallable() - כבר קיים ב-Triggers.gs, צוריך לשנות את השם ל-onEditInstallable
```

### 3. Triggers.gs - עדכון נדרש
**הוספה:** לפני קריאה ל-`setupAutomation()`, הוסף:

```javascript
// [FIX A1] NOTIFICATION_FAILED Escalation (Every minute)
ScriptApp.newTrigger('checkAndEscalateFailedNotifications')
  .timeBased()
  .everyMinutes(1)
  .create();
```

### 4. Order.gs - אין צורך בתיקון
- `acceptByPhone` כבר משתמש ב-`Utils.normalizePhone` (שורה 1441)
- `assignDriverToOrder` כבר משתמש ב-lock + atomic check (שורות 915-1007)

## קבצי Firebase Rules
**נתיב:** `firebase-rules.json`  
**פריסה:** `firebase deploy --only database`

```json
{
  "rules": {
    "active_orders": {
      ".indexOn": ["status", "pickupLat", "pickupLng"],
      "$orderId": {
        "customerPhone": {
          ".validate": "newData.val().matches(/^05[0-9]{8}$/)"
        }
      }
    },
    "drivers": {
      ".indexOn": ["phone", "isOnline", "lat", "lng", "lastHeartbeat"],
      "$driverId": {
        "phone": {
          ".validate": "newData.val().matches(/^05[0-9]{8}$/)"
        }
      }
    }
  }
}
```

## פקודות פריסה מדויקות

### Frontend
```bash
npm run build
firebase deploy --only hosting
```

### GAS  
1. פתח script.google.com
2. העלה קבצים מהתיקייה `GS/`
3. הריץ `setupAutomation()` מהמראש
4. הריץ `migrateAllPhones()` פעם אחת

### Firebase Rules
```bash
firebase deploy --only database:rules
```

## בדיקה לאחר פריסה
- [ ] נהג דרך WhatsApp - phone עם מקף/בלי → עובד
- [ ] לקוח יוצר הזמנה - phone נרמל ב-Sheets  
- [ ] Firebase נדפק - מראה נסיעות מגיבוי
- [ ] Smart Assign - לא שובץ נהג עם נסיעה פעילה
- [ ] NOTIFICATION_FAILED > 5 דקות - שלח התראה למנהל