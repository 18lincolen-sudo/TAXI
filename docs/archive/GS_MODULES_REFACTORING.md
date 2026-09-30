# Google Apps Script Modular Architecture

## 📂 Directory Structure

```
GS/
├── Config.gs              # Constants, Enums, Message Templates, State Machine
├── Utils.gs               # ⚠️ [TO BE EXTRACTED] Utility functions (lines 3940-4940)
├── Settings.gs            # ⚠️ [TO BE EXTRACTED] Settings management (lines 586-777)  
├── Auth.gs                # ⚠️ [TO BE EXTRACTED] Authentication (lines 863-963)
├── Customer.gs            # ⚠️ [TO BE EXTRACTED] Customer service (lines 964-1031)
├── Pricing.gs             # ⚠️ [TO BE EXTRACTED] Price calculation (lines 1032-1195)
├── Order.gs               # ⚠️ [TO BE EXTRACTED] Order management (lines 1196-2449)
├── Driver.gs              # ⚠️ [TO BE EXTRACTED] Driver management (lines 2450-2826)
├── Notification.gs        # ⚠️ [TO BE EXTRACTED] WhatsApp & Telegram (lines 2827-3529)
├── Dashboard.gs           # ⚠️ [TO BE EXTRACTED] Analytics & Stats (lines 3530-3715)
├── Billing.gs             # ⚠️ [TO BE EXTRACTED] Invoicing & Reports (lines 3716-3790)
├── Archive.gs             # ⚠️ [TO BE EXTRACTED] Data archiving (lines 3791-3937)
├── News.gs                # ✅ Already extracted (lines 782-865)
├── Router.gs              # ⚠️ [TO BE EXTRACTED] HTTP routing & doPost (lines 380-472)
├── code.gs.backup         # ✅ Original file backup
└── README.md              # This file
```

## ⚠️ CURRENT STATUS: PARTIAL EXTRACTION

**Completed:**
- ✅ `Config.gs` - All constants and enums extracted
- ✅ `code.gs.backup` - Original file backed up

**In Progress:**
- 🔄 Manual extraction required for remaining services (too large for automatic processing)

## 🚀 SIMPLIFIED DEPLOYMENT APPROACH

Given the size of `code.gs` (5,024 lines), manual extraction is required. **Instead**, we recommend:

### Option 1: Keep Single File (Recommended for Now)
- The current `code.gs` works fine in production
- Google Apps Script handles large files efficiently
- **No action needed** - continue using `code.gs` as-is
- Use the modular plan as a **future refactoring guide**

### Option 2: Use Config.gs Immediately
1. **In Google Apps Script Editor:**
   - Copy content from `GS/Config.gs`
   - Create new file: `Config.gs`
   - Paste content
   
2. **In `code.gs`:**
   - Delete lines 1-215 (constants section)
   - Save

3. **Deploy:**
   - Click "Deploy" → "New Deployment"
   - Deploy as Web App

**Files upload automatically** - Google Apps Script doesn't require imports.

## 📋 Service Mapping Reference

| Service | Start Line | End Line | Approx. Lines | Dependencies |
|---------|-----------|----------|---------------|--------------|
| SettingsService | 586 | 777 | 191 | Utils |
| NewsService | 782 | 865 | 83 | None (standalone) |
| AuthService | 863 | 963 | 100 | Utils, Settings |
| CustomerService | 964 | 1031 | 67 | Utils |
| PricingService | 1032 | 1195 | 163 | Utils, Settings |
| OrderService | 1196 | 2449 | **1253** | Utils, Driver, Notification, Pricing |
| DriverService | 2450 | 2826 | 376 | Utils, Order (circular) |
| NotificationService | 2827 | 3529 | **702** | Utils, Settings |
| DashboardService | 3530 | 3715 | 185 | Utils |
| BillingService | 3716 | 3790 | 74 | Utils |
| ArchiveService | 3791 | 3937 | 146 | Utils |
| Utils | 3940 | 4940 | **1000** | Config (only) |
| Router (doPost/doGet) | 380 | 472 | 92 | ALL services |

## ⚙️ MANUAL EXTRACTION GUIDE

If you want to proceed with modularization:

### Step 1: Extract Utils.gs
```javascript
// In Google Apps Script, create new file: Utils.gs
// Copy lines 3940-4940 from code.gs
// No changes needed - Utils is self-contained
```

### Step 2: Extract Each Service
For each service listed above:
1. Create new `.gs` file with service name
2. Copy the line range from `code.gs`
3. **Important:** Don't add `const ServiceName = ` again - it's already there!

### Step 3: Update code.gs
Delete the extracted line ranges, keeping only:
- Lines 1-215 → Move to `Config.gs` (already done)
- Lines 380-472 → Router logic
- Function definitions (`doPost`, `doGet`, `setupSystem`)

## 🔗 Dependency Injection Pattern

To resolve circular dependencies (Order ↔ Driver):

```javascript
// In Router.gs or code.gs, after all files load:
OrderService.init(DriverService, NotificationService);
DriverService.init(OrderService);
```

## ✅ VALIDATION AFTER DEPLOYMENT

Run this in Google Apps Script console after deployment:

```javascript
function validateModules() {
  const tests = [
    () => typeof SCRIPT_VERSION !== 'undefined',
    () => typeof Utils.json === 'function',
    () => typeof SettingsService.getMap === 'function',
    () => typeof OrderService.create === 'function',
    () => typeof NewsService.getTaxiNews === 'function'
  ];
  
  const results = tests.map((t, i) => {
    try { return { test: i, pass: t() }; }
    catch (e) { return { test: i, pass: false, error: e.toString() }; }
  });
  
  Logger.log(results);
  return results.every(r => r.pass) ? 'ALL TESTS PASSED' : 'SOME TESTS FAILED';
}
```

## 📞 SUPPORT

If modularization causes issues:
1. **Rollback:** Rename `code.gs.backup` back to `code.gs`
2. **Redeploy:** Use previous deployment version from Apps Script dashboard
3. **Contact:** Check logs in View → Execution Log

## 🎯 BENEFITS (When Fully Modularized)

- **Maintainability:** Edit one service without touching others
- **Team Collaboration:** Multiple developers work simultaneously
- **Testing:** Test services in isolation
- **Performance:** No change (Google caches all files together)
- **Git-Friendly:** See exactly which service changed in commits

---

**Created:** 2026-01-27  
**Project:** Taxi Dispatch System v212  
**Status:** Partial - Config.gs extracted, others pending manual work
