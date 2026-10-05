/**
 * MAINTENANCE SERVICE
 * Consolidated data retention, archiver, and backup logic.
 */

const MaintenanceService = {
   runDaily: () => {
     if (typeof SystemResetService !== 'undefined' && SystemResetService.isRunning()) return;
     Utils.log('INFO', 'Maintenance: Starting daily tasks...');
     MaintenanceService.runArchive();
     MaintenanceService.runCleanup();
     MaintenanceService.runBackup();
   },

   rollUpDailyStats: () => {
     try {
       const ss = Utils.getSS();
       const today = Utilities.formatDate(new Date(), "Asia/Jerusalem", "yyyy-MM-dd");
       const stats = DashboardService.syncStats();
       
       let sheet = ss.getSheetByName('DailyStats');
       if (!sheet) {
         sheet = ss.insertSheet('DailyStats');
         sheet.appendRow(['date', 'orders', 'revenue', 'commission']);
         sheet.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#f3f3f3');
         sheet.setFrozenRows(1);
       }
       
       const existingDates = sheet.getRange(2, 1, Math.max(1, sheet.getLastRow() - 1), 1).getValues()
         .map(r => String(r[0] || '').trim())
         .filter(d => d);
       
       if (!existingDates.includes(today)) {
         const settings = SettingsService.getMap();
         const commPct = getCommissionPct(settings);
         sheet.appendRow([
           today,
           stats.ordersToday || 0,
           stats.revenueToday || 0,
           Math.round((stats.revenueToday || 0) * (commPct / 100))
         ]);
         Utils.log('AUDIT', 'DailyStats Rolled Up', { date: today, stats });
       }
       
       return stats;
     } catch (e) {
       Utils.log("ERROR", "rollUpDailyStats failed", e.toString());
       return { error: e.toString() };
     }
   },

  runArchive: () => {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) return;
    try {
      const ss = Utils.getSS();
      const ordersSheet = ss.getSheetByName('Orders');
      if (!ordersSheet || ordersSheet.getLastRow() < 2) return;

      const data = ordersSheet.getDataRange().getValues();
      const headers = data[0].map(Utils.normalizeHeader);
      const statusIdx = headers.indexOf('status');
      const updatedIdx = headers.indexOf('updated_at');

      const now = new Date().getTime();
      const CUTOFF_MS = 7 * 24 * 60 * 60 * 1000;
      const rowsToMove = [];
      const rowsToKeep = [data[0]];

      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        const status = String(row[statusIdx]).toLowerCase();
        const updated = row[updatedIdx] ? new Date(row[updatedIdx]).getTime() : 0;
        if (['completed', 'cancelled'].includes(status) && (now - updated > CUTOFF_MS)) {
          rowsToMove.push(row);
        } else {
          rowsToKeep.push(row);
        }
      }

      if (rowsToMove.length > 0) {
        const archiveName = 'Archived_Orders';
        let archive = ss.getSheetByName(archiveName) || ss.insertSheet(archiveName);
        if (archive.getLastRow() === 0) archive.appendRow(data[0]);
        const startRow = archive.getLastRow() + 1;
        archive.getRange(startRow, 1, rowsToMove.length, rowsToMove[0].length).setValues(rowsToMove);

        ordersSheet.clearContents();
        ordersSheet.getRange(1, 1, rowsToKeep.length, rowsToKeep[0].length).setValues(rowsToKeep);
      }
    } finally { lock.releaseLock(); }
  },

runCleanup: () => {
     const logs = Utils.getSS().getSheetByName('Audit_Log');
     if (logs && logs.getLastRow() > 5000) {
       logs.deleteRows(2, logs.getLastRow() - 1000);
     }
   },

   runRetention: () => {
    Logger.log('runRetention called');
  },

  runBackup: () => {
    try {
      const file = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
      const folder = DriveApp.getFoldersByName('TaxiWork_Backups').hasNext() ?
                     DriveApp.getFoldersByName('TaxiWork_Backups').next() :
                     DriveApp.createFolder('TaxiWork_Backups');
      file.makeCopy(`Backup_${new Date().toISOString().split('T')[0]}`, folder);
    } catch(e) { console.error('Backup failed', e); }
  }
};

/** Triggers */
function doDailyMaintenance() { MaintenanceService.runDaily(); }
