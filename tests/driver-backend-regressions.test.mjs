import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => fs.readFile(path.join(root, relativePath), 'utf8');

test('driver Firebase and location actions pass the POST allowlist and driver-session guard', async () => {
  const entrypoints = await read('GS/entrypoints/HttpEntrypoints.gs');
  const publicActions = entrypoints.match(/const publicActions = \[([\s\S]*?)\];/)?.[1] || '';
  const driverActions = entrypoints.match(/const driverActions = \[([\s\S]*?)\];/)?.[1] || '';

  for (const action of ['getFirebaseToken', 'updateDriverLocation']) {
    assert.match(publicActions, new RegExp(`['"]${action}['"]`));
    assert.match(driverActions, new RegExp(`['"]${action}['"]`));
  }
});

test('getOrderDetails exposes exact passenger data only after recorded approval', async () => {
  const source = await read('GS/domain/orders/OrderDetailQueries.gs');
  const buildDetails = (paymentCompleted) => {
    const driver = { driver_id: '42', phone: '0501234567', status: 'active' };
    const order = {
      order_id: 'TAXI-42',
      driver_id: '42',
      status: 'assigned',
      price: 100,
      commission: 10,
      driver_profit: 90,
      pickup_address: 'אזור איסוף',
      destination_address: 'אזור יעד',
      pickup_exact_address: 'כתובת איסוף מדויקת',
      destination_exact_address: 'כתובת יעד מדויקת',
      pickup_notes: 'הערת איסוף',
      destination_notes: 'הערת יעד',
      customer_name: 'נוסע לדוגמה',
      customer_phone: '0501234567',
      payment_completed: paymentCompleted
    };
    const context = vm.createContext({
      Schema: { Sheets: { DRIVERS: 'Drivers' }, Columns: { Orders: [] } },
      DriverStatus: { ACTIVE: 'active', DELETED: 'deleted', BLOCKED: 'blocked' },
      OrderStatus: { COMPLETED: 'completed' },
      SheetRepository: { getLite: () => [order] },
      getCommissionPct: () => 10,
      calculateCommissionAmount: () => 10,
      Utils: {
        compareIds: (left, right) => String(left).replace(/^TAXI-/i, '') === String(right).replace(/^TAXI-/i, ''),
        normalizePhone: value => String(value || '').replace(/\D/g, ''),
        checkAuth: (_token, role) => role === 'driver',
        getDataMap: () => new Map([['42', driver]]),
        getLiteData: () => [],
        normalizeStatus: value => String(value || '').toLowerCase(),
        parsePrice: value => Number(String(value || '').replace(/[₪,]/g, '')) || 0,
        error: (message, status) => ({ ok: false, error: message, status }),
        json: value => value
      }
    });
    const getOrderDetails = vm.runInContext(
      `${source}\n_getOrderDetailQueriesMethods().getOrderDetails`,
      context
    );
    return JSON.parse(JSON.stringify(getOrderDetails({
      orderId: 'TAXI-42',
      phone: '0501234567',
      authToken: 'drv_42_session'
    }, {})));
  };

  const waiting = buildDetails('WAITING_APPROVAL').data;
  assert.equal(waiting.payment_approved, false);
  assert.equal(waiting.manager_approved, false);
  assert.equal(waiting.destination_exact_address, null);
  assert.equal(waiting.customer_phone, null);

  const approved = buildDetails('TRUE').data;
  assert.equal(approved.payment_approved, true);
  assert.equal(approved.manager_approved, true);
  assert.equal(approved.destination_exact_address, 'כתובת יעד מדויקת');
  assert.equal(approved.customer_phone, '0501234567');
});

test('driver portal returns only the profile fields it needs, not the full driver record', async () => {
  const source = await read('GS/domain/drivers/DriverPortal.gs');
  const driver = {
    driver_id: '42',
    driver_name: 'נהג לדוגמה',
    phone: '0501234567',
    service_area: 'נתניה',
    license_number: 'LIC-42',
    taxi_plate_number: 'TAXI-42',
    average_rating: 4.8,
    status: 'active',
    session_secret: 'must-not-be-returned'
  };
  const context = vm.createContext({
    DriverStatus: { ACTIVE: 'active', DELETED: 'deleted' },
    OrderStatus: { COMPLETED: 'completed' },
    SettingsService: { getMap: () => ({}) },
    Utils: {
      checkAuth: () => true,
      getDataMap: () => new Map([['42', driver]]),
      getLiteData: () => [],
      compareIds: (left, right) => String(left) === String(right),
      normalizeStatus: value => String(value || '').toLowerCase(),
      parsePrice: value => Number(value) || 0,
      toSnakeCase: value => JSON.parse(JSON.stringify(value)),
      json: value => value,
      log: () => {}
    }
  });
  const getPortalData = vm.runInContext(
    `${source}\n_getDriverPortalMembers().getPortalData`,
    context
  );
  const response = JSON.parse(JSON.stringify(getPortalData('drv_42_session', {})));

  assert.equal(response.ok, true);
  assert.equal(response.data.driver.driver_id, '42');
  assert.equal(response.data.driver.average_rating, 4.8);
  assert.equal(Object.hasOwn(response.data.driver, 'session_secret'), false);
});

test('PayPal return reports payment and returns to server-authoritative ride status', async () => {
  const source = await read('pages/PaymentPortal.tsx');
  const start = source.indexOf("const urlStatus = searchParams.get('status');");
  const end = source.indexOf('let isActive = true;', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const returnFlow = source.slice(start, end);

  assert.match(returnFlow, /driverApi\.markPaymentCompleted/);
  assert.match(returnFlow, /navigate\(`\/ride\/\$\{encodeURIComponent\(orderId\)\}[\s\S]*paymentReported=true/);
  assert.doesNotMatch(returnFlow, /setStatus\('success'\)/);
});
