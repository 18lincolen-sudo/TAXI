# חיבור דאשבורד השיווק לנתונים אמיתיים (Google Apps Script)

כרגע, דף השיווק (`MarketingDashboard.tsx`) משתמש בנתונים פיקטיביים (Mock Data) כאשר הוא נכשל בטעינת נתונים מהשרת.
כדי לחבר את הדאשבורד לנתונים אמיתיים, עליך לממש את הפונקציה `getMarketingStats` בקובץ `code.gs` ב-Google Apps Script.

## 1. מימוש פונקציית Backend (`code.gs`)

הוסף את הפונקציה הבאה לקובץ `code.gs` בפרויקט ה-Google Apps Script שלך.
פונקציה זו צריכה לשלוף נתונים מהגיליונות הרלוונטיים (למשל: 'Orders', 'Drivers', 'Customers') ולעבד אותם למבנה הנדרש.

```javascript
/**
 * מחזיר סטטיסטיקות שיווקיות לדאשבורד
 * @param {Object} data - { startDate: "YYYY-MM-DD", endDate: "YYYY-MM-DD" }
 */
function getMarketingStats(data) {
  var startDate = data && data.startDate ? new Date(data.startDate) : new Date(new Date().setDate(new Date().getDate() - 30));
  var endDate = data && data.endDate ? new Date(data.endDate) : new Date();
  
  // כאן יש להוסיף לוגיקה לשליפת הנתונים האמיתיים מגיליונות Google Sheets
  // לדוגמה:
  // var ordersSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Orders');
  // var orders = ordersSheet.getDataRange().getValues();
  
  // נתונים לדוגמה (יש להחליף בחישובים אמיתיים על סמך הנתונים בגיליון)
  var stats = {
    hero: {
      calls: { value: 1500 }, // יש לספור הזמנות/שיחות בטווח התאריכים
      conversion: { value: 72 }, // (הזמנות שהושלמו / סך הפניות) * 100
      cpc: { value: 10 }, // תקציב פרסום / כמות לידים
      returning: { value: 48, vipCount: 130 } // אחוז לקוחות חוזרים וכמות VIP
    },
    channels: [
      // יש לפלח לפי מקור הגעה (Source)
      { id: 'google', name: 'Google Ads', calls: 900, conversions: 600, conversionRate: 66, costPerCall: 15, roi: 200, revenue: 50000 },
      { id: 'facebook', name: 'Facebook', calls: 400, conversions: 150, conversionRate: 37, costPerCall: 20, roi: 100, revenue: 15000 },
      { id: 'organic', name: 'אורגני', calls: 100, conversions: 90, conversionRate: 90, costPerCall: 0, roi: 0, revenue: 10000 }
    ],
    retention: {
      // נתונים על הודעות וואטסאפ שנשלחו (יש לשלוף מלוגים אם קיימים)
      messagesSent: { end_ride: 5000, airport_7d: 400, vip_3rd_ride: 100 },
      whatsappOrders: 1400
    },
    insights: [
      // ניתן להוסיף לוגיקה שמייצרת תובנות אוטומטיות
      "זוהתה עלייה בביקוש באזור המרכז בשעות הערב.",
      "ערוץ Google Ads מציג את ה-ROI הגבוה ביותר החודש."
    ],
    geo: [
       // פילוח לפי עיר מוצא
      { city: 'תל אביב', count: 500 },
      { city: 'ירושלים', count: 300 },
      { city: 'חיפה', count: 200 },
      { city: 'ראשון לציון', count: 150 },
      { city: 'אילת', count: 50 }
    ]
  };
  
  return createJSONResponse(stats);
}
```

## 2. עדכון חתימות אבטחה (אם נדרש)

ודא שהפונקציה `getMarketingStats` חשופה ל-Client ושהמשתמש המריץ (מנהל) בעל הרשאות מתאימות.

## 3. בדיקה

לאחר עדכון ה-Script:
1. בצע **New Deployment** ב-Apps Script.
2. העתק את ה-URL החדש (אם השתנה) להגדרות המערכת (`taxi_app_script_url_v2`).

## 4. חיבור למקורות חיצוניים (Google Ads / Facebook)

כן! ניתן למשוך נתונים אוטומטית מהמערכות האלו Google Apps Script.

### א. Google Ads (חיבור באמצעות סקריפט גשר)
בשל מגבלות אבטחה של גוגל, הדרך הפשוטה והאמינה ביותר לחבר את הנתונים היא באמצעות סקריפט קטן שרץ בתוך חשבון ה-Google Ads שלך ומעדכן גיליון חיצוני. המערכת שלנו תמשוך את הנתונים מהגיליון הזה.

**שלבי הגדרה:**
1.  **הכנת הגיליון**: ניתן להשתמש בגיליון הקיים של המערכת. צור בו לשונית חדשה בשם `GoogleAdsRaw`.
2.  **הגדרת המערכת**: בדף ההגדרות באפליקציה, וודא שהכתובת של הגיליון מרכזית מופיעה בשדה `GOOGLE_ADS_EXTERNAL_SHEET_URL`.
3.  **הגדרת סקריפט בגוגל אדס**:
    *   כנס לחשבון ה-Google Ads שלך.
    *   עבור ל-**Tools & Settings** > **Bulk Actions** > **Scripts**.
    *   צור סקריפט חדש (+) והדבק את הקוד הבא:

```javascript
/**
 * סקריפט לייצוא נתוני קמפיינים ללשונית GoogleAdsRaw בגיליון המערכת
 */
function main() {
  var SPREADSHEET_URL = 'הכנס_כאן_את_לינק_הגיליון_שלך';
  
  var spreadsheet = SpreadsheetApp.openByUrl(SPREADSHEET_URL);
  var sheet = spreadsheet.getSheetByName('GoogleAdsRaw'); 
  
  if (!sheet) {
    sheet = spreadsheet.insertSheet('GoogleAdsRaw');
  }
  
  sheet.clearContents();
  sheet.appendRow(['date', 'campaign_name', 'clicks', 'cost', 'conversions']);

  var report = AdsApp.report(
    "SELECT Date, CampaignName, Clicks, Cost, Conversions " +
    "FROM CAMPAIGN_PERFORMANCE_REPORT " +
    "DURING LAST_30_DAYS");

  report.exportToSheet(sheet);
}
```

4.  **תזמון**: מומלץ להגדיר לסקריפט ב-Google Ads הרצה יומית (למשל כל לילה ב-02:00) כדי שהנתונים יהיו תמיד מעודכנים.

### ב. Facebook Ads (דרך Graph API)
כדי למשוך נתוני פייסבוק, יש להשתמש ב-`UrlFetchApp` מול ה-Graph API. תצטרך Access Token.

```javascript
function fetchFacebookAdsData() {
  var AD_ACCOUNT_ID = 'act_YOUR_ACCOUNT_ID';
  var ACCESS_TOKEN = 'YOUR_ACCESS_TOKEN';
  var url = 'https://graph.facebook.com/v19.0/' + AD_ACCOUNT_ID + 
            '/insights?level=campaign&fields=campaign_name,spend,clicks,actions&date_preset=last_30d&access_token=' + ACCESS_TOKEN;

  var response = UrlFetchApp.fetch(url);
  var json = JSON.parse(response.getContentText());
  var data = json.data;
  
  // שמירת הנתונים לגיליון
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('FacebookData');
  // ... לוגיקה לכתיבת השורות ...
}
```

### ג. שילוב הנתונים
לאחר שהנתונים נשמרים בגיליונות ('MarketingData', 'FacebookData'), עדכן את הפונקציה `getMarketingStats` למעלה כדי לקרוא מהגיליונות האלו במקום להשתמש בנתונים פיקטיביים.

