import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const assignmentSource = await fs.readFile(
  new URL('../GS/domain/orders/OrderAssignmentCore.gs', import.meta.url),
  'utf8'
);
const orderHandlerSource = await fs.readFile(
  new URL('../GS/api/ActionHandlers.Orders.gs', import.meta.url),
  'utf8'
);

const createAssignmentHarness = ({ status, driverId, driverName }) => {
  const headers = ['order_id', 'status', 'driver_id', 'driver_name', 'driver_phone', 'price', 'commission', 'driver_profit', 'updated_at'];
  const row = ['TAXI-1022', status, driverId, driverName, '0501234567', 300, 30, 270, new Date()];
  const writes = [];
  const sheet = {
    getDataRange: () => ({ getValues: () => [headers, row] }),
    getLastColumn: () => headers.length,
    getRange: (rowNumber, columnNumber) => ({
      getValue: () => rowNumber === 2 ? row[columnNumber - 1] : undefined,
      setValue: value => {
        writes.push({ rowNumber, columnNumber, value });
        row[columnNumber - 1] = value;
      },
      setNumberFormat: () => {}
    })
  };
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    SpreadsheetApp: { flush: () => {} },
    Schema: { Sheets: { ORDERS: 'Orders' } },
    OrderStatus: {
      PENDING: 'pending',
      BROADCASTED: 'broadcasted',
      ASSIGNED: 'assigned',
      ARRIVED: 'arrived',
      WAITING_APPROVAL: 'waiting_approval',
      PAID: 'paid',
      IN_PROGRESS: 'in_progress',
      COMPLETED: 'completed',
      CANCELLED: 'cancelled',
      NOTIFICATION_FAILED: 'notification_failed',
      ON_ROUTE: 'on_route'
    },
    Utils: {
      getSS: () => ({ getSheetByName: () => sheet }),
      getCanonicalMap: () => ({}),
      normalizeHeader: value => String(value || '').trim().toLowerCase(),
      normalizeStatus: value => String(value || '').trim().toLowerCase(),
      compareIds: (left, right) => String(left || '').replace(/^TAXI-/i, '').toLowerCase() ===
        String(right || '').replace(/^TAXI-/i, '').toLowerCase(),
      error: (error, code) => ({ ok: false, error, code }),
      json: value => value,
      log: () => {},
      clearCache: () => {},
      ensureHeaders: () => {}
    },
    NotificationService: { clearDriverInviteToken: () => {} }
  });
  const assignDriverToOrder = vm.runInContext(
    `${assignmentSource}\n_getOrderAssignmentCoreMethods().assignDriverToOrder`,
    context
  );

  return {
    assign: driver => assignDriverToOrder('TAXI-1022', driver, {}),
    writes
  };
};

test('an assigned order cannot be claimed by a different driver', () => {
  const { assign, writes } = createAssignmentHarness({
    status: 'assigned',
    driverId: 'DRV-1003',
    driverName: 'מנחם'
  });

  const response = assign({ driver_id: 'DRV-1005', driver_name: 'נהג אחר', phone: '0509999999' });

  assert.equal(response.ok, false);
  assert.match(response.error, /^TAKEN: מנחם$/);
  assert.equal(response.code, 409);
  assert.equal(writes.length, 0);
});

test('the current driver may safely retry an active assignment', () => {
  const { assign, writes } = createAssignmentHarness({
    status: 'in_progress',
    driverId: 'DRV-1003',
    driverName: 'מנחם'
  });

  const response = assign({ driver_id: 'DRV-1003', driver_name: 'מנחם', phone: '0501234567' });

  assert.equal(response.ok, true);
  assert.equal(response.driverName, 'מנחם');
  assert.equal(writes.length, 0);
});

test('notification failure does not release the committed driver assignment', () => {
  const failureBranch = assignmentSource
    .split('if (!assignRes || !assignRes.ok) {')[1]
    .split('// 2. Secondary Notifications')[0];

  assert.match(failureBranch, /_enqueueAssignmentNotification/);
  assert.doesNotMatch(failureBranch, /set\('driverid',\s*''\)|set\('drivername',\s*''\)|OrderStatus\.NOTIFICATION_FAILED/);
});

test('a stale invitation link reports the assigned driver instead of asking another driver to accept', () => {
  const context = vm.createContext({
    Schema: { Sheets: { ORDERS: 'Orders' } },
    OrderStatus: {
      ASSIGNED: 'assigned',
      ARRIVED: 'arrived',
      WAITING_APPROVAL: 'waiting_approval',
      PAID: 'paid',
      IN_PROGRESS: 'in_progress',
      ON_ROUTE: 'on_route'
    },
    Utils: {
      checkAuth: () => false,
      getDataMap: () => ({
        get: () => ({ status: 'assigned', driver_id: 'DRV-1003', driver_name: 'מנחם' })
      }),
      normalizeStatus: value => String(value || '').trim().toLowerCase(),
      error: (error, code) => ({ ok: false, error, code }),
      log: () => {}
    },
    NotificationService: { getDriverInviteToken: () => '' },
    OrderService: { getOfferDetails: () => ({ ok: true }) }
  });
  const handlers = vm.runInContext(
    `${orderHandlerSource}\n_getOrdersActionHandlers()`,
    context
  );

  const response = handlers.getOfferDetails({
    orderId: 'TAXI-1022',
    inviteToken: 'expired-token'
  }, {}, '');

  assert.equal(response.ok, false);
  assert.equal(response.code, 409);
  assert.equal(response.error, 'TAKEN: מנחם');
});
