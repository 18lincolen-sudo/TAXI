import test from 'node:test';
import assert from 'node:assert/strict';

const source = await (await import('node:fs/promises')).readFile(new URL('../GS/Order.gs', import.meta.url), 'utf8');
const apiSource = await (await import('node:fs/promises')).readFile(new URL('../services/api.ts', import.meta.url), 'utf8');
const gasIdempotencySource = await (await import('node:fs/promises')).readFile(new URL('../GS/IdempotencyService.gs', import.meta.url), 'utf8');
const authSource = await (await import('node:fs/promises')).readFile(new URL('../GS/Auth.gs', import.meta.url), 'utf8');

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

test('OTP logs contain only a fingerprint and never the plaintext code', () => {
  assert.match(authSource, /otpFingerprint/);
  assert.match(authSource, /phoneSuffix/);
  assert.doesNotMatch(authSource, /OTP Sent via WhatsApp'[^\n]*otp\s*:/i);
});
