/**
 * Migration Script: Normalize existing phone numbers in Google Sheets
 * Run this once from GAS script editor to fix all existing driver/customer phones
 * 
 * Usage: Open GAS > Run migrateAllPhones()
 */

function normalizePhone(phone) {
  if (!phone || typeof phone !== 'string') return '';
  
  let p = String(phone).replace(/\D/g, '');
  
  // Handle Israeli international format (972) -> Local (0)
  if (p.startsWith('972') && p.length > 9) {
    p = '0' + p.substring(3);
  }
  
  // Add leading zero if missing for Israeli mobile (9 digits starting with 5)
  if (p.length === 9 && p.startsWith('5')) {
    p = '0' + p;
  }
  
  // Add leading zero if missing for Israeli landline (8 digits starting with 2,3,4,8,9)
  if (p.length === 8 && /^[23489]/.test(p)) {
    p = '0' + p;
  }
  
  return p;
}

function migrateAllPhones() {
  const ss = SpreadsheetApp.openById('YOUR_SPREADSHEET_ID'); // Replace with actual ID
  if (!ss) {
    console.error('Spreadsheet not found');
    return;
  }
  
  // 1. Migrate Drivers sheet
  const driversSheet = ss.getSheetByName('Drivers');
  if (driversSheet) {
    const driversData = driversSheet.getDataRange().getValues();
    const phoneColIdx = 2; // Adjust based on actual column position (0-indexed)
    
    for (let i = 1; i < driversData.length; i++) {
      const rawPhone = driversData[i][phoneColIdx];
      if (rawPhone) {
        const normalized = normalizePhone(String(rawPhone));
        if (normalized !== rawPhone) {
          driversSheet.getRange(i + 1, phoneColIdx + 1).setValue(normalized);
          console.log(`Fixed driver phone row ${i + 1}: ${rawPhone} -> ${normalized}`);
        }
      }
    }
    console.log(`Migrated ${driversData.length - 1} driver records`);
  }
  
  // 2. Migrate Customers/Orders sheet  
  const ordersSheet = ss.getSheetByName('Orders');
  if (ordersSheet) {
    const ordersData = ordersSheet.getDataRange().getValues();
    const customerPhoneColIdx = 3; // Adjust based on actual column position
    
    for (let i = 1; i < ordersData.length; i++) {
      const rawPhone = ordersData[i][customerPhoneColIdx];
      if (rawPhone) {
        const normalized = normalizePhone(String(rawPhone));
        if (normalized !== rawPhone) {
          ordersSheet.getRange(i + 1, customerPhoneColIdx + 1).setValue(normalized);
          console.log(`Fixed order customer_phone row ${i + 1}: ${rawPhone} -> ${normalized}`);
        }
      }
    }
    console.log(`Migrated ${ordersData.length - 1} order records`);
  }
  
  // 3. Log summary
  console.log('Phone migration completed. Check logs for details.');
}

/**
 * Alternative: Run on every edit to ensure consistency
 */
function onEditInstallable(e) {
  const sheet = e.source.getActiveSheet();
  const range = e.range;
  
  // Skip if not in Drivers or Orders sheet
  if (!sheet || !['Drivers', 'Orders'].includes(sheet.getName())) return;
  
  const phoneCol = sheet.getName() === 'Drivers' ? 3 : 4; // Adjust column numbers
  if (range.getColumn() === phoneCol) {
    const rawPhone = range.getValue();
    if (rawPhone) {
      const normalized = normalizePhone(String(rawPhone));
      if (normalized !== rawPhone) {
        range.setValue(normalized);
        console.log(`Normalized on-edit: ${rawPhone} -> ${normalized}`);
      }
    }
  }
}