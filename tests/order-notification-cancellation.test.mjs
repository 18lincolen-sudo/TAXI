import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = await fs.readFile(path.join(root, 'GS/domain/orders/OrderNotificationDispatch.gs'), 'utf8');

function createDispatchHarness(initialStatus, onSend = () => {}) {
  let status = initialStatus;
  const calls = { sends: 0, updates: [], stats: 0, customerUpdates: 0, logs: [] };
  const orderService = {
    _normalizeNotificationChannels: channels => channels,
    update: payload => {
      calls.updates.push(payload);
      status = payload.updates.status;
      return { ok: true };
    }
  };
  const context = vm.createContext({
    Schema: { Sheets: { ORDERS: 'Orders' } },
    OrderStatus: { PENDING: 'pending', BROADCASTED: 'broadcasted', CANCELLED: 'cancelled', NOTIFICATION_FAILED: 'notification_failed' },
    OrderService: orderService,
    NotificationService: {
      sendNewOrder: () => {
        calls.sends++;
        onSend(() => status = 'cancelled');
        return { whatsapp: { ok: true, bridgeMessageId: 'wa-test-message' }, telegram: null };
      },
      sendAdminAlert: () => {}
    },
    DashboardService: { updateStatsIncremental: () => calls.stats++ },
    CustomerService: { updateProfile: () => calls.customerUpdates++ },
    Firebase: { isEnabled: () => false },
    Utils: {
      getSS: () => ({
        getSheetByName: () => ({
          getDataRange: () => ({ getValues: () => [['order_id', 'status'], ['TAXI-55', status]] })
        })
      }),
      getCanonicalMap: () => ({}),
      normalizeHeader: value => String(value).trim().toLowerCase(),
      compareIds: (left, right) => String(left).replace(/^TAXI-/, '') === String(right).replace(/^TAXI-/, ''),
      normalizeStatus: value => String(value || '').trim().toLowerCase(),
      normalizePhone: value => String(value || ''),
      log: (...args) => calls.logs.push(args),
      error: message => ({ ok: false, error: message }),
      toSnakeCase: value => value,
      getFirebaseOrderPath: () => 'orders/TAXI-55'
    }
  });
  Object.assign(orderService, vm.runInContext(`${source}\n_getOrderNotificationDispatchMethods()`, context));
  return { orderService, calls, getStatus: () => status };
}

const args = ['TAXI-55', { customer_name: 'QA', customer_phone: '0500000000', notificationChannels: ['whatsapp'] }, new Date(), 50, null, {}];

test('post-create notification is skipped when the order was already cancelled', () => {
  const harness = createDispatchHarness('cancelled');
  const result = harness.orderService._executePostCreateActions(...args);

  assert.deepEqual(JSON.parse(JSON.stringify(result)), { ok: true, skipped: true, reason: 'order_cancelled' });
  assert.equal(harness.calls.sends, 0);
  assert.equal(harness.calls.updates.length, 0);
  assert.equal(harness.calls.stats, 0);
});

test('in-flight post-create notification cannot overwrite a concurrent cancellation', () => {
  const harness = createDispatchHarness('pending', cancel => cancel());
  const result = harness.orderService._executePostCreateActions(...args);

  assert.deepEqual(JSON.parse(JSON.stringify(result)), { ok: true, skipped: true, reason: 'order_cancelled_during_notification' });
  assert.equal(harness.getStatus(), 'cancelled');
  assert.equal(harness.calls.sends, 1);
  assert.equal(harness.calls.updates.length, 0);
  assert.equal(harness.calls.stats, 0);
  assert.equal(harness.calls.customerUpdates, 0);
});

test('active post-create notification still transitions the order to broadcasted', () => {
  const harness = createDispatchHarness('pending');
  const result = harness.orderService._executePostCreateActions(...args);

  assert.deepEqual(JSON.parse(JSON.stringify(result)), { ok: true, broadcastIds: { whatsapp: 'wa-test-message' } });
  assert.equal(harness.getStatus(), 'broadcasted');
  assert.equal(harness.calls.sends, 1);
  assert.equal(harness.calls.updates.length, 1);
  assert.equal(harness.calls.stats, 1);
  assert.equal(harness.calls.customerUpdates, 1);
});
