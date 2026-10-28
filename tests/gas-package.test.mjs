import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { packageGas } from '../scripts/package-gas.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gasRoot = path.join(repositoryRoot, 'GS');
const mapping = JSON.parse(await fs.readFile(path.join(gasRoot, 'modules.json'), 'utf8'));
const mappedFiles = mapping.modules.flatMap((module) => module.files);
const addedOperationalActions = [
  'completeWhatsAppLogin',
  'getManagedTriggerStatus',
  'setupManagedTriggers',
  'deleteManagedTriggers',
  'getFirebaseSyncQueueStatus',
  'retryFirebaseSyncQueue',
  'getPilotMetrics'
];

test('GS retains all API action names and every source file parses', async () => {
  const handlerSources = await Promise.all(
    mappedFiles
      .filter((file) => file.startsWith('api/ActionHandlers.') && !file.endsWith('ActionHandlers.gs'))
      .map((file) => fs.readFile(path.join(gasRoot, file), 'utf8'))
  );
  const migratedActionNames = handlerSources.flatMap((source) =>
    [...source.matchAll(/^  '([^']+)'\s*:/gm)].map((match) => match[1])
  );
  const registrySource = await fs.readFile(path.join(gasRoot, 'api', 'ActionHandlers.gs'), 'utf8');
  const registeredActionNames = vm.runInNewContext(
    `${handlerSources.join('\n')}\n${registrySource}\nObject.keys(ActionHandlers)`
  );
  const migratedSources = await Promise.all(mappedFiles.map((file) => fs.readFile(path.join(gasRoot, file), 'utf8')));
  const architectureMap = await fs.readFile(path.join(gasRoot, 'ARCHITECTURE.md'), 'utf8');
  const documentedInventory = architectureMap
    .split('### Authentication and access', 2)[1]
    .split('## Deliberately not configured', 1)[0];
  const documentedActions = [...documentedInventory.matchAll(/`([^`]+)`/g)]
    .map((match) => match[1]);

  assert.equal(migratedActionNames.length, 129);
  assert.equal(new Set(migratedActionNames).size, 129);
  for (const name of addedOperationalActions) assert.ok(migratedActionNames.includes(name), `${name} must be available`);
  assert.deepEqual([...registeredActionNames].sort(), [...migratedActionNames].sort());
  assert.deepEqual([...documentedActions].sort(), [...migratedActionNames].sort());
  for (const [index, relativePath] of mappedFiles.entries()) {
    assert.doesNotThrow(() => new Function(migratedSources[index]), `${relativePath} must parse as JavaScript`);
  }
});

test('GS modules load together with the complete set of runtime facades', async () => {
  const sources = await Promise.all(
    mappedFiles.map((file) => fs.readFile(path.join(gasRoot, file), 'utf8'))
  );
  const source = sources.join('\n');

  assert.doesNotThrow(() => new Function(source), 'All modules must parse in one shared GAS global');
  const runtime = vm.runInNewContext(
    `${source}\n({ ActionHandlers, AuthService, BotService, ConnectivityService, CustomerService, ` +
    `DashboardService, DriverService, DriverStatsService, Firebase, FirebaseSync, GraphHopperService, ` +
    `NotificationQueue, NotificationService, OrderService, SettingsService, WhatsAppService, Utils })`
  );

  assert.equal(Object.keys(runtime.ActionHandlers).length, 129);
  assert.equal(typeof runtime.AuthService.loginWithFirebaseToken, 'function');
  assert.equal(typeof runtime.NotificationService.handleTelegramMessage, 'function');
  assert.equal(typeof runtime.NotificationService.sendAdminAlert, 'function');
  assert.equal(typeof runtime.OrderService.update, 'function');
  assert.equal(typeof runtime.SettingsService.getMap, 'function');
  assert.equal(typeof runtime.Firebase.syncSheetRow, 'function');
  assert.equal(typeof runtime.WhatsAppService.sendMessage, 'function');
});

test('managed trigger removal preserves unrelated project triggers and reports status', async () => {
  const triggerSource = await fs.readFile(path.join(gasRoot, 'operations', 'Triggers.gs'), 'utf8');
  const triggers = [
    { getHandlerFunction: () => 'hourlyMaintenance' },
    { getHandlerFunction: () => 'retryFirebaseOrderSyncQueue' },
    { getHandlerFunction: () => 'customUserTrigger' }
  ];
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ScriptApp: {
      getProjectTriggers: () => triggers,
      deleteTrigger: (trigger) => triggers.splice(triggers.indexOf(trigger), 1)
    },
    Utils: { log: () => {} }
  });
  const service = vm.runInContext(`${triggerSource}\nTriggersService`, context);

  const result = service.clearAll();
  assert.equal(result.ok, true);
  assert.equal(result.deleted, 2);
  assert.deepEqual(triggers.map(trigger => trigger.getHandlerFunction()), ['customUserTrigger']);
  assert.equal(service.getStatus().missing.length, 16);
});

test('system setup does not reinstall triggers and reports Stats initialization failure', async () => {
  const setupSource = await fs.readFile(path.join(gasRoot, 'operations', 'SpreadsheetOperations.gs'), 'utf8');
  assert.doesNotMatch(setupSource, /TriggersService\.setupAutomation\(\)/);
  assert.match(setupSource, /statsResult\.ok/);
  assert.match(setupSource, /Could not initialize \$\{sheetName\} headers/);
  assert.match(setupSource, /Settings defaults were not persisted/);
  assert.match(setupSource, /System trigger installation is a separate operation/);
});

test('Firebase sync queue status reports actionable pending and failed counts', async () => {
  const queueSource = await fs.readFile(path.join(gasRoot, 'integrations', 'FirebaseSyncQueue.gs'), 'utf8');
  const headers = ['order_id', 'operation', 'queued_at', 'attempts', 'next_attempt_at', 'last_error', 'status', 'entity_type', 'entity_id', 'sync_token'];
  const rows = [
    headers,
    ['1020', 'upsert', new Date(), 0, new Date(Date.now() - 1000), '', 'pending', 'orders', '1020', 'a'],
    ['1021', 'upsert', new Date(), 3, new Date(Date.now() + 60000), 'network down', 'failed', 'orders', '1021', 'b'],
    ['1022', 'upsert', new Date(), 1, new Date(), '', 'done', 'orders', '1022', 'c']
  ];
  const sheet = {
    getLastRow: () => rows.length,
    getLastColumn: () => headers.length,
    getRange: (row, column, rowCount = 1, columnCount = headers.length) => ({
      getValues: () => rows.slice(row - 1, row - 1 + rowCount)
        .map(values => values.slice(column - 1, column - 1 + columnCount))
    })
  };
  const context = vm.createContext({
    Firebase: { _getOrderSyncQueueSheet: () => sheet },
    Utils: {
      normalizeHeader: value => String(value || '').trim().toLowerCase(),
      log: () => {}
    },
    Schema: { Sheets: { FIREBASE_SYNC_QUEUE: 'FirebaseSyncQueue' }, Columns: { FirebaseSyncQueue: headers } }
  });
  vm.runInContext(queueSource, context);

  const result = context._getFirebaseSyncQueueMembers().getOrderSyncQueueStatus();
  assert.equal(result.ok, true);
  assert.equal(result.data.total, 3);
  assert.equal(result.data.pending, 1);
  assert.equal(result.data.due, 1);
  assert.equal(result.data.failed, 1);
  assert.equal(result.data.done, 1);
  assert.equal(result.data.failures[0].lastError, 'network down');
});

test('GS failed-notification tracking uses an existing OrderService update method', async () => {
  const source = await fs.readFile(
    path.join(gasRoot, 'notifications', 'NotificationEscalation.gs'),
    'utf8'
  );
  const properties = {};
  const orderUpdates = [];
  const context = vm.createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        setProperty: (key, value) => { properties[key] = value; }
      })
    },
    OrderService: { update: (...args) => { orderUpdates.push(args); } },
    SettingsService: { getMap: () => ({ configured: true }) },
    console: { error: () => {} }
  });
  vm.runInContext(`${source}\ntrackFailedNotification('TAXI-1022', 'NOTIFICATION_FAILED');`, context);

  assert.equal(JSON.parse(properties['NOTIFICATION_FAILED_TAXI-1022']).orderId, 'TAXI-1022');
  assert.equal(orderUpdates.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(orderUpdates[0][0])), {
    orderId: 'TAXI-1022',
    updates: { status: 'NOTIFICATION_FAILED' },
    skipAuth: true
  });
  assert.deepEqual(JSON.parse(JSON.stringify(orderUpdates[0][1])), { configured: true });
});

test('GS packaging preserves the domain hierarchy and Apps Script manifest', async () => {
  const claspIgnore = await fs.readFile(path.join(gasRoot, '.claspignore'), 'utf8');
  assert.match(claspIgnore, /^modules\.json$/m);
  assert.match(claspIgnore, /^!appsscript\.json$/m);
  const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'taxi-gas-package-'));
  const outputPath = path.join(temporaryRoot, 'package');
  try {
    const result = await packageGas(outputPath);
    assert.equal(result.sourceCount, mappedFiles.length);

    const outputFiles = await Promise.all(mappedFiles.map(async (file) => {
      const source = await fs.readFile(path.join(gasRoot, file));
      const packaged = await fs.readFile(path.join(outputPath, file));
      assert.deepEqual(packaged, source);
      return file;
    }));
    assert.deepEqual([...outputFiles].sort(), [...mappedFiles].sort());
    assert.deepEqual(
      await fs.readFile(path.join(outputPath, 'appsscript.json')),
      await fs.readFile(path.join(gasRoot, mapping.manifest))
    );
    await assert.rejects(packageGas(outputPath), /not empty/);
  } finally {
    await fs.rm(temporaryRoot, { recursive: true, force: true });
  }
});
