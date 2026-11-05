import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../GS/reporting/StatsService.gs', import.meta.url), 'utf8');
const reportingHandlersSource = await fs.readFile(new URL('../GS/api/ActionHandlers.Reporting.gs', import.meta.url), 'utf8');

const createReportService = (orders = []) => {
  const sheets = new Map();
  const createSheet = () => {
    const rows = [];
    return {
      rows,
      getLastRow: () => rows.length,
      getLastColumn: () => rows.reduce((max, row) => Math.max(max, row.length), 0),
      getDataRange: () => ({ getValues: () => rows.map(row => [...row]) }),
      getRange: (startRow, startColumn, rowCount = 1, columnCount = 1) => ({
        getValues: () => rows.slice(startRow - 1, startRow - 1 + rowCount)
          .map(row => row.slice(startColumn - 1, startColumn - 1 + columnCount)),
        setValues: values => values.forEach((valueRow, rowOffset) => {
          const targetRow = startRow - 1 + rowOffset;
          if (!rows[targetRow]) rows[targetRow] = [];
          valueRow.forEach((value, columnOffset) => {
            rows[targetRow][startColumn - 1 + columnOffset] = value;
          });
        })
      }),
      appendRow: row => rows.push([...row])
    };
  };
  const spreadsheet = {
    getSheetByName: name => sheets.get(name) || null,
    insertSheet: name => {
      const sheet = createSheet();
      sheets.set(name, sheet);
      return sheet;
    }
  };
  const context = vm.createContext({
    Schema: {
      Sheets: { ORDERS: 'Orders', MONTHLY_EXPENSES: 'MonthlyExpenses' },
      Columns: { MonthlyExpenses: ['month', 'infrastructure', 'marketing', 'payroll', 'communications', 'other', 'updated_at'] }
    },
    OrderStatus: { COMPLETED: 'completed', CANCELLED: 'cancelled' },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    Utilities: {
      formatDate: date => date.toISOString().slice(0, 7)
    },
    Utils: {
      getSS: () => spreadsheet,
      getLiteData: () => orders,
      normalizeHeader: value => String(value || '').trim().toLowerCase(),
      normalizeStatus: value => String(value || '').trim().toLowerCase(),
      normalizePhone: value => {
        const digits = String(value || '').replace(/\D/g, '');
        return digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
      },
      parseDate: value => value instanceof Date ? value : value ? new Date(value) : null,
      parsePrice: value => typeof value === 'number' ? value : Number(String(value || '').replace(/[^\d.]/g, '')) || 0,
      ensureHeaders: (name, headers) => {
        const sheet = spreadsheet.getSheetByName(name);
        const current = sheet.rows[0] || [];
        headers.forEach(header => {
          if (!current.some(value => String(value).toLowerCase() === header.toLowerCase())) {
            current.push(header);
            sheet.rows.forEach(row => row.push(''));
          }
        });
        if (!sheet.rows.length) sheet.rows.push(current);
      },
      json: value => value,
      error: (message, status = 400) => ({ ok: false, error: message, status }),
      log: () => {}
    }
  });
  const service = vm.runInContext(`${source}\nStatsService`, context);
  return { service, sheets };
};

test('business health report uses completed, paid rides and saves monthly expense categories', () => {
  const { service, sheets } = createReportService([
    { status: 'completed', payment_completed: true, created_at: '2026-03-02', completed_at: '2026-03-02', price: 100, commission: 8, customer_phone: '0541234567' },
    { status: 'completed', payment_completed: 'TRUE', created_at: '2026-03-03', completed_at: '2026-03-03', price: 200, commission: 15.5, customer_phone: '+972541234567' },
    { status: 'completed', payment_completed: 'WAITING_APPROVAL', created_at: '2026-03-04', completed_at: '2026-03-04', price: 50, commission: 4, customer_phone: '0547654321' },
    { status: 'cancelled', created_at: '2026-03-05', price: 90 },
    { status: 'completed', payment_completed: true, created_at: '2026-02-28', completed_at: '2026-02-28', price: 400, commission: 32, customer_phone: '0547654321' }
  ]);

  const result = service.getBusinessHealthReport({
    month: '2026-03',
    expenses: { infrastructure: 10, marketing: 20, payroll: 30, communications: 40, other: 5 }
  });

  assert.equal(result.ok, true, result.error);
  assert.equal(result.data.orderCount, 4);
  assert.equal(result.data.cancelledCount, 1);
  assert.equal(result.data.cancellationRate, 25);
  assert.equal(result.data.completedPaidRideCount, 2);
  assert.equal(result.data.completedUnpaidCount, 1);
  assert.equal(result.data.grossFareRevenue, 300);
  assert.equal(result.data.actualStationCommission, 23.5);
  assert.equal(result.data.expenses.total, 105);
  assert.equal(result.data.netContribution, -81.5);
  assert.equal(result.data.contributionPerPaidRide, -40.75);
  assert.equal(result.data.repeatCustomers, 1);
  assert.equal(result.data.repeatCustomerRate, 100);
  assert.equal(result.data.commissionDataComplete, true);
  assert.equal(sheets.get('MonthlyExpenses').rows.length, 2);
});

test('report with no recorded expenses or missing commissions does not present a contribution result', () => {
  const { service } = createReportService([
    { status: 'completed', payment_completed: true, created_at: '2026-03-02', price: 100, customer_phone: '' }
  ]);

  const result = service.getBusinessHealthReport({ month: '2026-03' });
  assert.equal(result.ok, true);
  assert.equal(result.data.expenses.recorded, false);
  assert.equal(result.data.netContribution, null);
  assert.equal(result.data.contributionPerPaidRide, null);
  assert.equal(result.data.missingCommissionCount, 1);
  assert.equal(result.data.commissionDataComplete, false);
  assert.equal(result.data.repeatCustomerRate, null);
});

test('report validates month and rejects negative expense inputs', () => {
  const { service } = createReportService();
  assert.equal(service.getBusinessHealthReport({ month: '2026-13' }).ok, false);
  const invalidExpenses = service.getBusinessHealthReport({
    month: '2026-03',
    expenses: { infrastructure: -1, marketing: 0, payroll: 0, communications: 0, other: 0 }
  });
  assert.equal(invalidExpenses.ok, false);
  assert.match(invalidExpenses.error, /Invalid monthly expense value/);
});

test('business health report action independently requires an administrator token', () => {
  const context = vm.createContext({
    Utils: {
      checkAuth: token => token === 'admin-token',
      error: (message, status) => ({ ok: false, error: message, status })
    },
    StatsService: { getBusinessHealthReport: () => ({ ok: true }) }
  });
  const handlers = vm.runInContext(`${reportingHandlersSource}\n_getReportingActionHandlers()`, context);

  assert.equal(handlers.getBusinessHealthReport({}, {}, 'wrong-token').status, 401);
  assert.equal(handlers.getBusinessHealthReport({}, {}, 'admin-token').ok, true);
});
