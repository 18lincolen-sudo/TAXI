# תוכנית ביצוע תיקונים — TAXIWORK

## סדר עדיפויות לתיקון

### 🔴 Priority 1 — קריטי (נהג + Admin)

| # | קובץ | תיקון |
|---|------|-------|
| A | `App.tsx` | הסרת Route `/` הכפול (שורה 143 — בתוך showPassenger) |
| B | `DriverPortal.tsx` | כפתור "עזרה" בנאב — `onClick` + פאנל תמיכה |
| C | `DriverPortal.tsx` | כפתורי דוח כפולים — מחיקת Section 2, איחוד לוגיקה |
| D | `DriverPortal.tsx` | כפתור Menu ב-header — `onClick` לפתיחת side drawer |
| E | `DriverPortal.tsx` | useEffect GPS — הסרת `location` מ-deps, הוספת distance threshold |
| F | `AdminDashboard.tsx` | הסרת `setInterval` polling (Firebase מספיק) |
| G | `AdminDashboard.tsx` | `alert()` → `setToast()` בפונקציית download |
| H | `OrderStatus.tsx` | כפתור "ביטול הזמנה" — הוספת `onClick` + קריאת cancelOrder |
| I | `OrderStatus.tsx` | כפתור "עזרה" — חיבור ל-WhatsApp/tel |

### 🟠 Priority 2 — חשוב

| # | קובץ | תיקון |
|---|------|-------|
| J | `Login.tsx` | Token fallback `'valid'` — הסרה, הוספת validation |
| K | `OrderStatus.tsx` | Rating hardcoded → `data.driver.averageRating` |
| L | `CustomerOrder.tsx` | auto-redirect אחרי הזמנה (4 שניות countdown) |
| M | `CustomerOrder.tsx` | `XCircle` במקום `CheckCircle` לשגיאות |

---

## פרטי תיקון לכל קובץ

### A. App.tsx — Route כפול
**הבעיה:** שורה 143: `<Route path="/" element={<LandingPage />} />` בתוך showPassenger
**והשורה 201-205** מחוץ — הניתוב החכם (Admin→/admin, Driver→/driver/portal) לא פועל.

**תיקון:** הסרת שורה 143 מתוך showPassenger — לשמור רק את שורות 201-205.

---

### B. DriverPortal.tsx — כפתור עזרה

```tsx
// לפני:
<button className="flex flex-col items-center gap-2 text-slate-500 ...">
  <Headset size={26} />
  <span>עזרה</span>
</button>

// אחרי:
<button 
  onClick={() => setActiveTab('support')} 
  className={`flex flex-col items-center gap-2 transition-all duration-500 ${activeTab === 'support' ? 'text-primary-400 scale-110' : 'text-slate-500 hover:text-slate-300'}`}
>
  <Headset size={26} strokeWidth={activeTab === 'support' ? 2.5 : 2} />
  <span className="text-[9px] font-black uppercase tracking-widest leading-none">עזרה</span>
</button>
```

וטאב `support` חדש עם כפתורי WhatsApp + טלפון.

---

### C. DriverPortal.tsx — כפתורי דוח כפולים

**Section 1 (Business)** — נשמר עם הלוגיקה האמיתית:
- `שלח דו"ח יומי` → API call (`sendToBackend('getDailyReport')`)
- `ייצוא CSV` → CSV download

**Section 2 (Personal/Driver)** — מחיקת שורות 489-491 (3 כפתורים עם `setActiveTab('finance')` שכפולים):
```tsx
// למחוק:
<DashboardTile label={"דו\"ח יומי"} onClick={() => setActiveTab('finance')} />
<DashboardTile label={"דו\"ח חודשי"} onClick={() => setActiveTab('finance')} />
<DashboardTile label={"שלח דו\"ח יומי"} onClick={() => setActiveTab('finance')} />
```

---

### D. DriverPortal.tsx — Menu Button

```tsx
// לפני (div בלי onClick):
<div className="w-10 h-10 ... cursor-pointer">
  <Menu size={22} />
</div>

// אחרי:
<button 
  onClick={() => setActiveTab('profile')}
  className="w-10 h-10 ... hover:bg-primary-600/30 transition-all active:scale-90"
  title="פרופיל"
>
  <Menu size={22} />
</button>
```

---

### E. DriverPortal.tsx — GPS useEffect Fix

```tsx
// לפני (location בין deps גורם לאינסוף re-renders):
}, [data?.driver?.driverId, isOnline, location, syncStatus]);

// אחרי (הסרת location):
}, [data?.driver?.driverId, isOnline, syncStatus]);
```

+ הוספת distance threshold (50 מטר) לפני syncStatus:
```tsx
const SYNC_DISTANCE_THRESHOLD = 50; // מטרים
const newLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
const last = lastLocation.current;
const distMoved = last ? getDistanceMeters(last, newLoc) : Infinity;
if (distMoved >= SYNC_DISTANCE_THRESHOLD) {
  syncStatus(newLoc);
}
```

---

### F. AdminDashboard.tsx — הסרת setInterval

```tsx
// למחוק כולו — שורות 534-559:
useEffect(() => {
  const refreshDashboardData = async () => { ... };
  autoRefreshIntervalRef.current = setInterval(refreshDashboardData, 60000);
  return () => { clearInterval(autoRefreshIntervalRef.current!); };
}, [fetchData]);
```

Firebase listeners כבר מספקים real-time updates. הכפתור "רענן עכשיו" נשמר.

---

### G. AdminDashboard.tsx — alert → toast

```tsx
// לפני (שורה 140):
alert('שגיאה בהפקת הדו"ח: ' + res.error);

// אחרי:
setToast({ message: 'שגיאה בהפקת הדו"ח: ' + (res.error || 'נסה שוב'), type: 'error' });
```

---

### H. OrderStatus.tsx — כפתור ביטול

```tsx
// לפני:
<button className="text-danger/60 font-bold text-xs hover:text-danger px-4 py-2 opacity-50">
  ביטול הזמנה
</button>

// אחרי:
const [isCancelling, setIsCancelling] = useState(false);

<button 
  onClick={async () => {
    if (!confirm('האם לבטל את ההזמנה?')) return;
    setIsCancelling(true);
    try {
      const { cancelOrder } = await import('../services/passengerApi');
      const res = await cancelOrder(orderId);
      if (res.ok) {
        setData(prev => ({ ...prev, status: 'cancelled' }));
      } else {
        alert(res.error || 'שגיאה בביטול');
      }
    } finally {
      setIsCancelling(false);
    }
  }}
  disabled={isCancelling}
  className="text-danger font-bold text-xs hover:text-danger/80 px-4 py-2 disabled:opacity-50"
>
  {isCancelling ? 'מבטל...' : 'ביטול הזמנה'}
</button>
```

---

### I. OrderStatus.tsx — כפתור עזרה

```tsx
// לפני:
<button className="btn-outline py-4 rounded-2xl text-slate-600">
  <Shield size={16} /> עזרה
</button>

// אחרי:
<a
  href="tel:0549946953"
  className="btn-outline py-4 rounded-2xl text-slate-600 flex items-center justify-center gap-2"
>
  <Shield size={16} /> עזרה / תמיכה
</a>
```

---

### J. Login.tsx — Token Validation

```tsx
// לפני (שורה 87):
const token = response.data?.token || 'valid';

// אחרי:
const token = response.data?.token;
if (!token) {
  setError('שגיאת אימות: לא התקבל token תקין מהשרת');
  setIsLoading(false);
  return;
}
```

---

### K. OrderStatus.tsx — Rating אמיתי

```tsx
// לפני:
{[1,2,3,4,5].map(i => <span key={i}>★</span>)}
<span>(5.0)</span>

// אחרי:
{[1,2,3,4,5].map(i => (
  <span key={i} className={i <= Math.round(data.driver.averageRating || 5) ? 'text-accent' : 'text-slate-300'}>★</span>
))}
<span>({(data.driver.averageRating || 5).toFixed(1)})</span>
```

---

### L. CustomerOrder.tsx — Auto-redirect

```tsx
// להוסיף ב-useEffect לאחר הזמנה מוצלחת:
useEffect(() => {
  if (orderStatus === 'success' && orderId) {
    const timer = setTimeout(() => {
      navigate(`/track-order?orderId=${orderId}`);
    }, 4000);
    return () => clearTimeout(timer);
  }
}, [orderStatus, orderId, navigate]);
```

---

### M. CustomerOrder.tsx — XCircle לשגיאות

```tsx
// לפני:
<CheckCircle size={18} className="rotate-45" />

// אחרי:
<XCircle size={18} />
```
