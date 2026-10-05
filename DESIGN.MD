אני רוצה שנבצע את כל התיקונים הבאים - התיקונים הם רק בעיצוב 

המערכת הנוכחית שלך כוללת Passenger, Driver ו־Admin, עם React/Vite, GAS, Firebase RTDB ו־WhatsApp bridge, ולכן ה־Design System להלן מפריד בין **שפה ויזואלית משותפת** לבין **UX ייעודי לכל תפקיד**. 

# TAXIPRO — Complete Design System v1.0

## 1. Brand Direction

**Brand personality:**

* Premium
* Professional
* Fast
* Reliable
* Operational
* Modern
* Calm under pressure
* Enterprise-grade

### Design principle

> **"Complex operations. Simple experience."**

המערכת יכולה לבצע הרבה דברים מאחורי הקלעים, אבל המשתמש לא צריך להרגיש את המורכבות.

---

# 2. Color System

## 2.1 Core palette

### Midnight

```css
--tp-midnight-950: #070D18;
--tp-midnight-900: #0B1220;
--tp-midnight-800: #111A2B;
--tp-midnight-700: #162238;
--tp-midnight-600: #1C2940;
```

שימוש:

* Admin background
* Driver background
* Sidebar
* Navigation
* Modal background
* Dark map interface

---

## 2.2 Brand Gold

```css
--tp-gold-500: #C9A45C;
--tp-gold-400: #D4B36F;
--tp-gold-300: #E1C78F;
--tp-gold-600: #A9823D;
--tp-gold-700: #80632F;
```

### שימוש

Gold מיועד ל:

* Primary actions
* Active navigation
* Brand
* Important metrics
* Premium indicators
* Focus states
* Selected elements

**אסור** להפוך את כל המערכת לזהב.

Gold הוא accent.

---

# 3. Semantic Colors

```css
--tp-success: #22C55E;
--tp-success-bg: rgba(34,197,94,.10);

--tp-warning: #F59E0B;
--tp-warning-bg: rgba(245,158,11,.10);

--tp-danger: #EF4444;
--tp-danger-bg: rgba(239,68,68,.10);

--tp-info: #38BDF8;
--tp-info-bg: rgba(56,189,248,.10);
```

### משמעות

| צבע   | משמעות                       |
| ----- | ---------------------------- |
| Green | Success / Online / Completed |
| Amber | Warning / Pending            |
| Red   | Error / Cancelled / Offline  |
| Blue  | Information                  |
| Gold  | Brand / Primary action       |

---

# 4. Text Colors

```css
--tp-text-primary: #F8FAFC;
--tp-text-secondary: #CBD5E1;
--tp-text-muted: #94A3B8;
--tp-text-disabled: #64748B;
```

### Light theme

```css
--tp-light-bg: #F6F8FC;
--tp-light-surface: #FFFFFF;
--tp-light-surface-2: #F1F5F9;

--tp-light-text: #0F172A;
--tp-light-text-secondary: #475569;
--tp-light-text-muted: #64748B;
```

---

# 5. Theme Architecture

## Admin

```text
Dark Premium
```

## Driver

```text
Dark Operational
```

## Passenger

```text
Light Consumer
```

אבל שלושתם משתמשים באותם:

* Brand colors
* Status colors
* Typography
* Radius
* Components
* Icons
* Spacing
* Interaction rules

כך הם מרגישים כמו **מוצר אחד**.

---

# 6. Typography

## Font

Primary:

```text
Inter
```

Hebrew fallback:

```text
Heebo
```

### Scale

```css
--text-xs: 12px;
--text-sm: 13px;
--text-md: 14px;
--text-base: 15px;
--text-lg: 16px;
--text-xl: 18px;
--text-2xl: 20px;
--text-3xl: 24px;
--text-4xl: 28px;
--text-5xl: 32px;
--text-6xl: 40px;
```

### Weight

```text
400 Regular
500 Medium
600 Semibold
700 Bold
```

לא להשתמש ב־800/900 אלא אם יש סיבה אמיתית.

---

# 7. Typography hierarchy

### Page title

```text
28–32px
700
```

### Section title

```text
18–20px
600
```

### Card title

```text
15–16px
600
```

### Body

```text
14–15px
400
```

### Secondary

```text
13px
400
```

### KPI

```text
28–36px
700
```

---

# 8. Spacing System

בסיס:

```text
4px
```

Scale:

```css
--space-1: 4px;
--space-2: 8px;
--space-3: 12px;
--space-4: 16px;
--space-5: 20px;
--space-6: 24px;
--space-8: 32px;
--space-10: 40px;
--space-12: 48px;
--space-16: 64px;
```

### כלל

כל המרווחים במערכת חייבים להגיע מה־spacing scale.

לא:

```css
margin: 17px;
```

כן:

```css
margin: var(--space-4);
```

---

# 9. Border Radius

```css
--radius-sm: 6px;
--radius-md: 8px;
--radius-lg: 12px;
--radius-xl: 16px;
--radius-full: 9999px;
```

### שימוש

| Component | Radius |
| --------- | -----: |
| Input     |    8px |
| Button    |    8px |
| Card      |   12px |
| Modal     |   16px |
| Badge     |   Full |
| Avatar    |   Full |

---

# 10. Borders

Dark:

```css
border: 1px solid rgba(255,255,255,.07);
```

Hover:

```css
border: 1px solid rgba(255,255,255,.12);
```

Active:

```css
border: 1px solid rgba(201,164,92,.45);
```

Light:

```css
border: 1px solid #E2E8F0;
```

---

# 11. Shadows

### Small

```css
0 2px 8px rgba(0,0,0,.12)
```

### Medium

```css
0 8px 24px rgba(0,0,0,.18)
```

### Large

```css
0 16px 48px rgba(0,0,0,.25)
```

Dark UI צריכה להסתמך יותר על borders ו־surface elevation מאשר על shadows.

---

# 12. Buttons

## Primary

Gold background.

```text
[ + Create Order ]
```

מאפיינים:

* 40–44px height
* 8px radius
* 14px font
* 600 weight
* Gold background
* Dark text

Hover:

Gold becomes slightly lighter.

Active:

Gold becomes darker.

---

## Secondary

```text
[ View Details ]
```

Dark surface + border.

---

## Ghost

לפעולות משניות:

```text
[ Cancel ]
```

---

## Danger

```text
[ Cancel Ride ]
```

Red.

---

# 13. Button sizing

```text
Small: 32px
Medium: 40px
Large: 48px
```

ברירת המחדל:

**40px**

---

# 14. Inputs

```text
Height: 44px
Radius: 8px
Padding: 12px
```

מבנה:

```text
Pickup Location

┌────────────────────────────┐
│ 📍  Enter pickup location  │
└────────────────────────────┘
```

Focus:

```text
Gold border
subtle gold glow
```

---

# 15. Cards

Card:

```text
background: #111A2B
border: 1px solid rgba(255,255,255,.07)
border-radius: 12px
padding: 20px
```

לא להוסיף shadow לכל Card.

---

# 16. KPI Cards

מבנה:

```text
┌─────────────────────────────┐
│ ACTIVE RIDES           ↗    │
│                             │
│ 24                          │
│ +12% from yesterday         │
└─────────────────────────────┘
```

### היררכיה

Label → Value → Trend

לא:

Icon → 5 numbers → 3 badges → graph → button.

---

# 17. Status Badges

```text
● ONLINE
● OFFLINE
● WAITING
● ASSIGNED
● ON THE WAY
● COMPLETED
● CANCELLED
```

מבנה:

```text
● ON THE WAY
```

לא להשתמש רק בריבוע צבעוני.

---

# 18. Driver Status

### Online

🟢

### Available

🟢

### Busy

🟡

### Offline

⚪ / muted

### Suspended

🔴

---

# 19. Order Status System

```text
NEW
↓
PENDING
↓
BROADCASTED
↓
ASSIGNED
↓
DRIVER_EN_ROUTE
↓
PASSENGER_PICKED_UP
↓
IN_PROGRESS
↓
PAYMENT_PENDING
↓
COMPLETED
```

Exceptional:

```text
CANCELLED
FAILED
EXPIRED
```

ה־UI צריך להציג status human-readable ולא את enum הטכני.

---

# 20. Admin Layout

```text
┌────────────┬──────────────────────────────────────┐
│            │ Header                               │
│            ├──────────────────────────────────────┤
│ Sidebar    │                                      │
│            │ Main Content                         │
│            │                                      │
│            │                                      │
│            │                                      │
└────────────┴──────────────────────────────────────┘
```

Desktop:

```text
Sidebar: 240px
Header: 64px
```

Collapsed sidebar:

```text
72px
```

---

# 21. Sidebar

```text
TAXIPRO
Dispatch Platform

◉ Dashboard
◉ Live Operations
◉ Orders
◉ Drivers
◉ Customers
◉ Payments

────────────

◉ Reports
◉ Notifications
◉ Settings

────────────

● System Online

Admin
```

Active:

```text
Gold left indicator
+
surface highlight
+
gold icon
```

---

# 22. Header

```text
┌───────────────────────────────────────────────┐
│ Dashboard                  🔍   🔔   Admin ▾ │
└───────────────────────────────────────────────┘
```

גובה:

```text
64px
```

לא להפוך את Header למרכז של המערכת.

---

# 23. Live Operations

זה צריך להיות **המסך החשוב ביותר ב־Admin**.

המערכת שלך כבר מבוססת על `active_orders`, driver locations ו־Realtime updates, ולכן ה־UI צריך לשקף את זה ולא להתייחס למפה כתוספת. 

Layout:

```text
┌──────────────────────────────────────────────┐
│ LIVE OPERATIONS                 ● LIVE       │
├───────────────────┬──────────────────────────┤
│ ACTIVE RIDES      │                          │
│                   │                          │
│ #10482            │                          │
│ David Cohen       │          MAP             │
│ ● On the way      │                          │
│                   │      🚕                  │
│ #10481            │                 🚕       │
│ Waiting           │                          │
│                   │              📍          │
└───────────────────┴──────────────────────────┘
```

---

# 24. Map Design

Dark map.

### Markers

Driver:

```text
🚕
```

או marker branded.

Pickup:

```text
●
```

Destination:

```text
◎
```

Selected driver:

```text
Gold halo
```

Active route:

Gold / brand line.

---

# 25. Orders Table

Desktop:

```text
ORDER     PASSENGER    DRIVER     STATUS       PRICE    ACTION
#10482    David        Daniel     ON THE WAY   ₪82      View
#10481    Moshe        —          WAITING      ₪65      Assign
```

### Rules

* לא יותר מדי columns
* Actions תמיד בצד
* Status תמיד visible
* Order ID clickable
* Hover row

---

# 26. Order Details

Modal / side panel:

```text
ORDER #10482

STATUS
● ON THE WAY

PASSENGER
David Cohen
050-XXX-XXXX

PICKUP
Herzl 12, Tel Aviv

DESTINATION
Rothschild 45

DRIVER
Daniel Levi

PAYMENT
₪82

TIMELINE
✓ Order created
✓ Driver assigned
✓ Driver accepted
● Driver on the way
○ Completed
```

---

# 27. Timeline

ה־Timeline צריך להיות אחד האלמנטים המרכזיים.

```text
● Order created
│
● Broadcasted
│
● Driver assigned
│
● Driver accepted
│
◉ Driver on the way
│
○ Completed
```

---

# 28. Driver App

הנהג לא צריך לקבל Admin UI מוקטן.

זה מוצר אחר.

### Home

```text
TAXIPRO
● ONLINE

┌─────────────────────────┐
│ NEW RIDE                │
│                         │
│ Pickup                 │
│ Herzl 12                │
│                         │
│ Destination             │
│ Rothschild 45           │
│                         │
│ Estimated               │
│ ₪82                     │
│                         │
│ [ ACCEPT RIDE ]         │
└─────────────────────────┘
```

---

# 29. Driver Navigation

Mobile:

```text
Rides
Map
Earnings
Profile
```

לא יותר מ־4–5 items.

---

# 30. Driver UX Rules

כל פעולה קריטית צריכה להיות:

**One tap**

לדוגמה:

```text
Accept
Arrived
Start Ride
Complete
```

לא:

```text
Menu
→ Actions
→ Confirm
→ Continue
→ Accept
```

אלא אם מדובר בפעולה מסוכנת.

---

# 31. Passenger Design

Passenger = Light.

### Home

```text
Good evening

Where are you going?

┌───────────────────────┐
│ 📍 Pickup             │
│ Current location      │
└───────────────────────┘

┌───────────────────────┐
│ ◎ Destination         │
│ Enter destination     │
└───────────────────────┘

Estimated fare

₪82

[ REQUEST RIDE ]
```

---

# 32. Passenger Tracking

```text
Driver on the way

Daniel is coming to you

        🚕

ETA

07 min

Pickup
Herzl 12

[ Contact Driver ]
```

ה־Passenger לא צריך לראות מידע תפעולי.

---

# 33. Mobile Bottom Navigation

```text
┌──────────────────────────────────┐
│                                  │
│             CONTENT              │
│                                  │
├──────────────────────────────────┤
│  🏠       🚕       💰       👤   │
│ Home     Rides   Earnings   Me   │
└──────────────────────────────────┘
```

---

# 34. Modal System

### Small

Confirmation.

### Medium

Forms.

### Large

Order details.

### Fullscreen

Maps / complex operations.

Modal תמיד:

```text
Overlay
↓
Surface
↓
Title
↓
Content
↓
Actions
```

---

# 35. Toasts

Success:

```text
✓ Ride assigned successfully
```

Error:

```text
! Unable to assign driver
```

Warning:

```text
! Driver is currently offline
```

מיקום:

**Bottom-right Desktop**

**Bottom-center Mobile**

---

# 36. Notifications

Priority hierarchy:

```text
Critical
↓
Warning
↓
Information
↓
Success
```

Critical notifications יכולות להיות persistent.

Success נעלמות אוטומטית.

---

# 37. Skeleton Loading

לעולם לא:

```text
Loading...
```

במקום:

```text
████████████
██████
██████████████
```

Skeleton צריך להיות subtle.

---

# 38. Empty States

```text
No active rides

There are currently no rides
requiring attention.

[ View Orders ]
```

לא להשאיר שטח ריק ללא הסבר.

---

# 39. Error States

```text
Something went wrong

We couldn't load the rides.

[ Try Again ]
```

Admin יכול לקבל:

```text
Error ID: ORD-10482
```

---

# 40. Search

Search global:

```text
⌘ K
```

חיפוש:

```text
Orders
Drivers
Customers
Phone
Order ID
```

תוצאות grouped:

```text
Orders
#10482

Drivers
Daniel Levi

Customers
David Cohen
```

---

# 41. Tables

Rules:

* Header muted
* Row height 56–64px
* Hover subtle
* Status visible
* Primary identifier bold
* Actions right
* Pagination bottom

לא להשתמש ב־vertical borders בין כל column.

---

# 42. Forms

כל Form צריך להיות בנוי:

```text
Label
Helper text
Input
Error
```

לדוגמה:

```text
Phone number

Enter customer's mobile number

┌─────────────────────────┐
│ 050-1234567             │
└─────────────────────────┘
```

---

# 43. Validation

שגיאה צריכה להופיע **מתחת לשדה**, לא רק Toast.

```text
Phone number

┌──────────────────────┐
│ 050-123              │
└──────────────────────┘

⚠ Enter a valid phone number
```

---

# 44. Icons

ספרייה:

**Lucide Icons**

סגנון:

* Outline
* 1.8–2px stroke
* Consistent size

גדלים:

```text
16px — inline
18px — buttons
20px — navigation
24px — cards
28px+ — empty states
```

---

# 45. Icon Rules

אייקון לא צריך להחליף טקסט כאשר הפעולה אינה ברורה.

לא:

```text
[ 🗑 ]
```

בפעולה קריטית.

כן:

```text
[ 🗑 Delete ]
```

---

# 46. Animation System

Animation = feedback, לא decoration.

```css
--duration-fast: 120ms;
--duration-normal: 200ms;
--duration-slow: 300ms;
```

Easing:

```text
ease-out
```

אנימציות:

* Modal
* Dropdown
* Toast
* Status transition
* Sidebar
* New ride
* Loading

לא לעשות:

* spinning cards
* floating UI
* excessive parallax
* gradients moving everywhere

---

# 47. Accessibility

יעד:

**WCAG AA**

חובה:

* Keyboard navigation
* Focus states
* aria-labels
* visible focus
* contrast
* color + icon + text for statuses
* touch targets ≥ 44px

---

# 48. RTL

מכיוון שהמערכת מיועדת גם לישראל:

```text
dir="rtl"
```

אבל חשוב:

**Map / phone / numbers / IDs / technical data צריכים להישאר LTR כשצריך.**

לדוגמה:

```text
Order #10482
050-1234567
```

לא להפוך אותם.

---

# 49. Data Formatting

### Currency

```text
₪82
```

ולא:

```text
82 NIS
```

### Time

```text
14:35
```

### Relative

```text
2 min ago
```

### Date

```text
05 Oct 2026
```

---

# 50. Responsive Breakpoints

```css
--breakpoint-sm: 640px;
--breakpoint-md: 768px;
--breakpoint-lg: 1024px;
--breakpoint-xl: 1280px;
--breakpoint-2xl: 1536px;
```

### Mobile

< 768

### Tablet

768–1023

### Desktop

1024+

### Large Operations

1280+

---

# 51. Desktop Grid

Admin:

```text
12-column grid
```

Gaps:

```text
16–24px
```

Dashboard:

```text
4 KPI cards
```

Large screens:

```text
Live operations = 8 columns
Side panel = 4 columns
```

---

# 52. Design Tokens — Master CSS

זה ה־Foundation שהייתי מכניס לפרויקט:

```css
:root {
  --tp-midnight-950: #070D18;
  --tp-midnight-900: #0B1220;
  --tp-midnight-800: #111A2B;
  --tp-midnight-700: #162238;
  --tp-midnight-600: #1C2940;

  --tp-gold-700: #80632F;
  --tp-gold-600: #A9823D;
  --tp-gold-500: #C9A45C;
  --tp-gold-400: #D4B36F;
  --tp-gold-300: #E1C78F;

  --tp-success: #22C55E;
  --tp-warning: #F59E0B;
  --tp-danger: #EF4444;
  --tp-info: #38BDF8;

  --tp-text-primary: #F8FAFC;
  --tp-text-secondary: #CBD5E1;
  --tp-text-muted: #94A3B8;
  --tp-text-disabled: #64748B;

  --tp-space-1: 4px;
  --tp-space-2: 8px;
  --tp-space-3: 12px;
  --tp-space-4: 16px;
  --tp-space-5: 20px;
  --tp-space-6: 24px;
  --tp-space-8: 32px;
  --tp-space-10: 40px;
  --tp-space-12: 48px;
  --tp-space-16: 64px;

  --tp-radius-sm: 6px;
  --tp-radius-md: 8px;
  --tp-radius-lg: 12px;
  --tp-radius-xl: 16px;
  --tp-radius-full: 9999px;

  --tp-duration-fast: 120ms;
  --tp-duration-normal: 200ms;
  --tp-duration-slow: 300ms;
}
```

---

# 53. Component Architecture

מבחינת React, הייתי מגדיר את ה־UI בצורה הזאת (אך להתאים לקיים):

```text
src/
└── components/
    └── ui/
        ├── Button
        ├── Input
        ├── Select
        ├── Checkbox
        ├── Badge
        ├── Card
        ├── Avatar
        ├── Modal
        ├── Drawer
        ├── Toast
        ├── Tooltip
        ├── Dropdown
        ├── Tabs
        ├── Table
        ├── Pagination
        ├── Skeleton
        ├── EmptyState
        ├── ErrorState
        ├── StatCard
        ├── StatusBadge
        ├── Timeline
        └── CommandSearch
```

ואז:

```text
components/
├── layout/
├── orders/
├── drivers/
├── passengers/
├── maps/
├── notifications/
└── dashboard/
```

---

# 54. Design Principle חשוב במיוחד לקוד הקיים

**ה־Design System לא משנה את ה־business logic.**

הוא משנה:

```text
UI
UX
Layout
Typography
Colors
Spacing
Components
Interactions
Responsive behavior
```

אבל לא משנה:

```text
GAS API
Firebase paths
Authentication
Order lifecycle
Pricing
WhatsApp bridge
Telegram
Database structure
```

זה חשוב במיוחד אצלך משום שה־GAS הוא שכבת ה־operational core שמטפלת בהזמנות, auth, pricing, notifications ו־Firebase synchronization. 

---

# 55. חוק הזהב של TAXIPRO


> **כל מסך צריך להציג קודם את מה שהמשתמש צריך לדעת, אחר כך את מה שהוא צריך לעשות, ורק בסוף את המידע הנוסף.**

### Admin

**What is happening?**

### Driver

**What do I need to do?**

### Passenger

**Where is my ride?**

## היעד הוויזואלי הסופי

```text
                 TAXIPRO
        PREMIUM DISPATCH PLATFORM


     DARK          GOLD          CLEAN
     MODERN        TRUST          FAST
     REALTIME      CONTROL        SIMPLE
```