import test from 'node:test';
import assert from 'node:assert/strict';

const fs = await import('node:fs/promises');
const orderFiles = ['OrderCreation.gs', 'OrderAssignmentCore.gs', 'OrderDetailQueries.gs'];
const source = (await Promise.all(
  orderFiles.map((file) => fs.readFile(new URL(`../GS/domain/orders/${file}`, import.meta.url), 'utf8'))
)).join('\n');
const orderHandlerSource = await fs.readFile(
  new URL('../GS/api/ActionHandlers.Orders.gs', import.meta.url),
  'utf8'
);
const apiSource = await (await import('node:fs/promises')).readFile(new URL('../services/api.ts', import.meta.url), 'utf8');
const whatsappLoginSource = await fs.readFile(new URL('../services/whatsappLogin.ts', import.meta.url), 'utf8');
const driverRegistrationSource = await fs.readFile(new URL('../pages/DriverRegistration.tsx', import.meta.url), 'utf8');
const gasIdempotencySource = await fs.readFile(new URL('../GS/core/IdempotencyService.gs', import.meta.url), 'utf8');
const authSource = await fs.readFile(new URL('../GS/security/AuthOtpRequest.gs', import.meta.url), 'utf8');
const statsSource = await fs.readFile(new URL('../GS/reporting/StatsService.gs', import.meta.url), 'utf8');
const adminAppSource = await (await import('node:fs/promises')).readFile(new URL('../apps/AdminApp.tsx', import.meta.url), 'utf8');

test('order idempotency accepts the client key', () => {
  assert.match(source, /payload\.idempotency_key \|\| payload\.idempotencyKey/);
  assert.match(source, /_generateIdempotencyKey\(payload, priceVal, pickupDate, suppliedKey\)/);
});

test('fallback duplicate fingerprint includes destination and pickup timestamp', () => {
  assert.match(source, /destination_address \|\| payload\.destinationAddress/);
  assert.match(source, /pickupDate\.getTime\(\)/);
});

test('client-key replay returns the original order instead of a duplicate error', () => {
  assert.match(source, /notificationState: 'already_exists'/);
  assert.match(source, /idempotentReplay: true/);
});

test('driver registration with assignment is protected from repeated requests', () => {
  assert.match(apiSource, /'registerDriverAndAssignOrder'/);
  assert.match(gasIdempotencySource, /registerDriverAndAssignOrder: true/);
});

test('WhatsApp login returns the original credentials when its completion request is retried', () => {
  assert.match(apiSource, /'completeWhatsAppLogin'/);
  assert.match(whatsappLoginSource, /idempotencyKey: `whatsapp-login:\$\{role\}:\$\{sessionId\}`/);
  assert.match(gasIdempotencySource, /completeWhatsAppLogin: true/);
});

test('driver registration retries with the same WhatsApp proof and renews expired ride journeys', () => {
  assert.match(driverRegistrationSource, /idempotencyKey: `driver-registration:\$\{sessionId\}`/);
  assert.match(driverRegistrationSource, /await confirmDriverForOffer\(/);
  assert.match(driverRegistrationSource, /if \(data\.orderId && !res\.ok && \/ride session/);

  const submitCatch = driverRegistrationSource.slice(
    driverRegistrationSource.indexOf('} catch (err) {'),
    driverRegistrationSource.indexOf('\n  };', driverRegistrationSource.indexOf('} catch (err) {'))
  );
  assert.doesNotMatch(submitCatch, /clearPendingWhatsAppLogin|setVerifiedSessionId\(''\)/);
});

test('driver ride assignment invalidates the order cache before payment lookup', () => {
  const assignmentStart = source.indexOf('assignDriverToOrder:');
  const paymentLookupStart = source.indexOf('getPaymentInfo:');
  assert.ok(assignmentStart >= 0 && paymentLookupStart >= 0);
  const assignmentSource = source.slice(assignmentStart, source.indexOf('unassignDriver:', assignmentStart));
  const paymentLookupSource = source.slice(paymentLookupStart, source.indexOf('incrementRides:', paymentLookupStart));

  assert.match(assignmentSource, /SpreadsheetApp\.flush\(\)[\s\S]{0,100}Utils\.clearCache\('Orders'\)/);
  assert.match(assignmentSource, /currentDriverId && Utils\.compareIds\(currentDriverId, driver\.driver_id\) &&\s+activeAssignedStatuses\.includes\(normStatus\)\)\s+\{\s+NotificationService\.clearDriverInviteToken\(orderId\);\s+Utils\.clearCache\('Orders'\);/);
  assert.match(assignmentSource, /preWriteDriverId && Utils\.compareIds\(preWriteDriverId, driver\.driver_id\) &&\s+activeAssignedStatuses\.includes\(preWriteStatus\)\)\s+\{\s+NotificationService\.clearDriverInviteToken\(orderId\);\s+Utils\.clearCache\('Orders'\);/);
  assert.match(paymentLookupSource, /Utils\.getData\(Schema\.Sheets\.ORDERS,\s*true\)/);
  assert.doesNotMatch(paymentLookupSource, /Utils\.getDataMap\(['"]Orders['"],\s*['"]order_id['"]\)/);
  assert.match(paymentLookupSource, /Utils\.checkAuth\(token, 'driver', authSettings\)\s*&&\s*Utils\.compareIds/);
  assert.match(paymentLookupSource, /if \(!isAdmin && !isAssignedDriver && !isOwningPassenger\)/);
});

test('new orders invalidate cached order lookups after being appended', () => {
  const saveStart = source.indexOf('_saveOrderRow:');
  const saveSource = source.slice(saveStart);
  assert.match(saveSource, /Utils\.appendRowWithRetry\(sheet, row\)\)\s*\{\s*Utils\.clearCache\(Schema\.Sheets\.ORDERS\);/);
});

test('offer details expose exact addresses only to admins or valid invite holders', () => {
  const detailStart = source.indexOf('getOfferDetails:');
  const details = source.slice(detailStart, source.indexOf('getPaymentInfo:', detailStart));
  assert.match(details, /pickup_exact_address:\s*payload\.includeExactAddresses/);
  assert.match(details, /destination_exact_address:\s*payload\.includeExactAddresses/);
  assert.match(orderHandlerSource, /includeExactAddresses:\s*isAdmin \|\| hasValidInviteToken/);
});

test('OTP logs contain only a fingerprint and never the plaintext code', () => {
  assert.match(authSource, /otpFingerprint/);
  assert.match(authSource, /phoneSuffix/);
  assert.doesNotMatch(authSource, /OTP Sent via WhatsApp'[^\n]*otp\s*:/i);
});

test('today dashboard aggregates use a rolling day range and exclude future orders', () => {
  const ordersTodayFormula = statsSource.match(/\['ordersToday',[^\n]+/)?.[0];
  const revenueTodayFormula = statsSource.match(/\['revenueToday',[^\n]+/)?.[0];
  assert.ok(ordersTodayFormula);
  assert.ok(revenueTodayFormula);
  assert.match(ordersTodayFormula, /">="&TODAY\(\)/);
  assert.match(ordersTodayFormula, /"<"&TODAY\(\)\+1/);
  assert.match(revenueTodayFormula, />=TODAY\(\)/);
  assert.match(revenueTodayFormula, /<TODAY\(\)\+1/);
  assert.doesNotMatch(statsSource, /DATEVALUE\("\$\{today\}"\)/);
});

test('Firebase bootstrap does not force a dashboard remount', () => {
  assert.match(adminAppSource, /const ProtectedRoutes: React\.FC/);
  assert.doesNotMatch(adminAppSource, /firebaseBootstrapVersion/);
  assert.doesNotMatch(adminAppSource, /<AdminDashboard key=/);
});
