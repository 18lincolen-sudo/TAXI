import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => fs.readFile(path.join(root, relativePath), 'utf8');

test('passenger prices are tied to the full quote input and recalculated by GAS at creation', async () => {
  const [form, handler, creation] = await Promise.all([
    read('pages/CustomerOrder.tsx'),
    read('GS/api/ActionHandlers.Orders.gs'),
    read('GS/domain/orders/OrderCreation.gs')
  ]);

  assert.match(form, /pickupDate: values\.pickupDate,[\s\S]*pickupTime: values\.pickupTime/);
  assert.match(form, /const getPriceFingerprint = \(values: CustomerOrderForm\): string =>/);
  assert.match(form, /requestId !== priceRequestId\.current \|\| requestFingerprint !== getPriceFingerprint\(getValues\(\)\)/);
  assert.match(form, /pricedFingerprint !== submissionFingerprint \|\| basePrice <= 0/);
  assert.match(form, /price: finalPrice,[\s\S]*tipAmount,/);
  assert.match(handler, /OrderService\.create\(\{ \.\.\.p, _passengerOrder: !isAdmin \}, s\)/);
  assert.match(creation, /const shouldRecalculate = payload\._passengerOrder \|\| !priceVal \|\| priceVal <= 0/);
  assert.match(creation, /JSON\.parse\(pricingResponse\.getContent\(\)\)/);
  assert.match(creation, /priceVal = basePrice \+ tipAmount/);
});

test('tracking uses the authenticated account phone and logout clears shared passenger state', async () => {
  const [tracking, profile, api] = await Promise.all([
    read('pages/OrderStatus.tsx'),
    read('pages/PassengerProfile.tsx'),
    read('services/passengerApi.ts')
  ]);

  assert.match(tracking, /const trackingPhone = localStorage\.getItem\('taxi_passenger_phone'\)/);
  assert.match(tracking, /setSearchParams\(\{ orderId: requestedOrderId \}\)/);
  assert.doesNotMatch(tracking, /searchParams\.get\(['"]phone['"]\)/);
  assert.match(tracking, /if \(!trackedOrderId \|\| !trackingPhone\) return/);
  assert.match(profile, /const handleLogout = \(\) => \{\s*clearPassengerSession\(\)/);
  assert.match(api, /localStorage\.removeItem\('taxi_passenger_token'\)/);
  assert.match(api, /localStorage\.removeItem\(RECENT_ROUTES_KEY\)/);
  assert.match(api, /sessionStorage\.removeItem\(ORDER_DRAFT_KEY\)/);
});

test('passenger API calls prefer and forward the stored passenger token unchanged', async () => {
  const api = await read('services/api.ts');

  assert.match(api, /const PASSENGER_SESSION_ACTIONS = new Set\(\[[\s\S]*?'verifyPassengerToken'[\s\S]*?'createOrder'[\s\S]*?'getOrderStatus'/);
  assert.match(api, /const passengerToken = localStorage\.getItem\('taxi_passenger_token'\) \|\| ''/);
  assert.match(api, /PASSENGER_SESSION_ACTIONS\.has\(action\) \? passengerToken : ''/);
  assert.match(api, /authToken:\s*token/);
  assert.doesNotMatch(api, /(?:token|authToken)\.startsWith\(/);
});

test('registration name survives WhatsApp return, and MASTER remains optional content only', async () => {
  const [app, docs] = await Promise.all([
    read('apps/PassengerApp.tsx'),
    read('docs/PASSENGER_SITE_ALGORITHM.md')
  ]);

  assert.match(app, /purpose: authMode === 'register' \? 'registration' : 'login'/);
  assert.match(app, /pendingRegistrationNameRef\.current = pending\.purpose === 'registration' \? pending\.name : undefined/);
  assert.match(app, /completeWhatsAppLogin<[\s\S]*registrationName/);
  assert.match(app, /setAuthMode\(pending\.purpose === 'registration' \|\| pending\.name \? 'register' : 'login'\)/);
  assert.match(docs, /MASTER הוא מקור תוכן אופציונלי בלבד/);
  assert.match(docs, /VITE_MASTER_CONTENT_ENABLED=true/);
  assert.doesNotMatch(docs, /MASTER.*יש להסיר\/להשבית תלות/);
});
