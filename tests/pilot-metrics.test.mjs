import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../GS/operations/SystemMonitor.gs', import.meta.url), 'utf8');

const createMonitor = ({ history = {} } = {}) => {
  const properties = new Map();
  const firebaseWrites = [];
  const firebaseRemovals = [];
  const context = vm.createContext({
    Firebase: {
      isEnabled: () => true,
      get: () => ({ ok: true, data: history }),
      update: (path, data) => {
        firebaseWrites.push({ path, data });
        return { ok: true };
      },
      remove: path => {
        firebaseRemovals.push(path);
        return { ok: true };
      }
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => properties.get(key) || null,
        setProperty: (key, value) => properties.set(key, value),
        deleteProperty: key => properties.delete(key)
      })
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} })
    },
    Utilities: {
      formatDate: date => date.toISOString().slice(0, 10)
    },
    Utils: { log: () => {} }
  });
  const monitor = vm.runInContext(`${source}\nSystemMonitor`, context);
  return { monitor, properties, firebaseWrites, firebaseRemovals };
};

test('pilot history aggregates only operational values over the retention window', () => {
  const today = new Date().toISOString().slice(0, 10);
  const { monitor } = createMonitor({
    history: {
      [today]: {
        sample1: {
          sampled_at: new Date().toISOString(),
          services: {
            bridge: { available: true, response_ms: 120 },
            sheets: { available: true, response_ms: 35 },
            firebase: { available: false, response_ms: 80 }
          },
          queue: { total: 4 },
          notification_failures: { total: 2, terminal: 1 },
          private_order_id: 'TAXI-123'
        },
        sample2: {
          sampled_at: new Date().toISOString(),
          services: {
            bridge: { available: false, response_ms: 180 },
            sheets: { available: true, response_ms: 45 },
            firebase: { available: true, response_ms: 70 }
          },
          queue: { total: 6 },
          notification_failures: { total: 3, terminal: 1 }
        }
      }
    }
  });

  const result = monitor.getPilotMetrics();
  assert.equal(result.ok, true);
  assert.equal(result.data.retentionDays, 30);
  assert.equal(result.data.summary.samples, 2);
  assert.equal(result.data.summary.bridgeAvailabilityPercent, 50);
  assert.equal(result.data.summary.bridgeAverageResponseMs, 150);
  assert.equal(result.data.summary.sheetsAverageResponseMs, 40);
  assert.equal(result.data.summary.firebaseAvailabilityPercent, 50);
  assert.equal(result.data.summary.peakQueue, 6);
  assert.equal(result.data.summary.notificationFailures, 3);
  assert.equal(result.data.summary.terminalNotificationFailures, 1);
  assert.equal(JSON.stringify(result.data).includes('TAXI-123'), false);
});

test('notification failures are counted without storing identifying information', () => {
  const { monitor, properties } = createMonitor();
  monitor.recordNotificationFailure(false);
  monitor.recordNotificationFailure(true);

  assert.deepEqual(JSON.parse(JSON.stringify(monitor.getNotificationFailures())), { total: 2, terminal: 1 });
  const [key, value] = [...properties.entries()][0];
  assert.match(key, /^PILOT_NOTIFICATION_FAILURES_\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(JSON.parse(value), { total: 2, terminal: 1 });
});

test('pilot metric records are written to date-partitioned Firebase paths and expired dates are pruned', () => {
  const { monitor, firebaseWrites, firebaseRemovals, properties } = createMonitor();
  monitor.recordPilotSnapshot({ sampled_at: new Date().toISOString(), services: {}, queue: {} });
  monitor.prunePilotMetrics();

  assert.match(firebaseWrites[0].path, /^system\/pilot_metrics\/\d{4}-\d{2}-\d{2}\/\d+$/);
  assert.equal(firebaseRemovals.length, 1);
  assert.match(firebaseRemovals[0], /^system\/pilot_metrics\/\d{4}-\d{2}-\d{2}$/);
  assert.equal(properties.has('PILOT_METRICS_LAST_CLEANUP'), true);
});
