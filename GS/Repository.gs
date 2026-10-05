/**
 * Canonical access layer for Google Sheets.
 *
 * Services should use this facade for reads so cache policy, key normalization
 * and the optimized column projection stay consistent. Existing direct writes
 * remain supported while callers migrate incrementally.
 */
const SheetRepository = {
  getAll: (sheetName, options) => {
    options = options || {};
    return Utils.getData(sheetName, options.noCache === true, options.limitLast);
  },

  getLite: (sheetName, requiredHeaders) => Utils.getLiteData(sheetName, requiredHeaders),

  findByKey: (sheetName, keyField, key, options) => {
    options = options || {};
    const transform = options.transformKey || (value => String(value == null ? '' : value).trim());
    const wanted = transform(key);
    const rows = SheetRepository.getAll(sheetName, options);
    return rows.find(row => transform(row[keyField]) === wanted) || null;
  },

  findLiteByKey: (sheetName, requiredHeaders, keyField, key, options) => {
    options = options || {};
    const transform = options.transformKey || (value => String(value == null ? '' : value).trim());
    const wanted = transform(key);
    const rows = Utils.getLiteData(sheetName, requiredHeaders);
    return rows.find(row => transform(row[keyField]) === wanted) || null;
  },

  updateFields: (sheetName, rowIndex, fields) => {
    if (!rowIndex || !fields || typeof fields !== 'object') return { ok: false, error: 'Invalid row update' };
    const sheet = Utils.getSS().getSheetByName(sheetName);
    if (!sheet || rowIndex < 2 || rowIndex > sheet.getLastRow()) return { ok: false, error: 'Row not found' };
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
    const row = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];
    Object.keys(fields).forEach(key => {
      const index = headers.indexOf(Utils.normalizeHeader(key));
      if (index >= 0) row[index] = fields[key];
    });
    sheet.getRange(rowIndex, 1, 1, headers.length).setValues([row]);
    Utils.clearCache(sheetName);
    return { ok: true, rowIndex };
  }
};
