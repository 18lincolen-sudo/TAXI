import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';

const readSource = path => fs.readFile(new URL(path, import.meta.url), 'utf8');

const [adminAppSource, i18nSource, cityAutocompleteSource, createOrderSource, driversTableSource, driverApiSource] =
  await Promise.all([
    readSource('../apps/AdminApp.tsx'),
    readSource('../config/passengerI18n.tsx'),
    readSource('../components/CityAutocomplete.tsx'),
    readSource('../components/CreateOrderModal.tsx'),
    readSource('../components/DriversTable.tsx'),
    readSource('../services/driverApi.ts')
  ]);

test('city autocomplete can render without the passenger-only i18n provider', () => {
  assert.match(i18nSource, /useOptionalPassengerI18n[\s\S]*useContext\(PassengerI18nContext\)/);
  assert.match(cityAutocompleteSource, /useOptionalPassengerI18n/);
  assert.doesNotMatch(cityAutocompleteSource, /usePassengerI18n\(\)/);
  assert.doesNotMatch(adminAppSource, /PassengerI18nProvider/);
});

test('admin order price is invalidated on route changes and recalculated automatically', () => {
  assert.match(createOrderSource, /setValue\('price', 0/);
  assert.match(createOrderSource, /if \(!pickupCitySelected \|\| !destinationCitySelected/);
  assert.match(createOrderSource, /window\.setTimeout\(\(\) => \{\s*void calculatePriceForRoute/);
  assert.match(createOrderSource, /requestId !== priceRequestId\.current/);
  assert.match(createOrderSource, /register\('pickupDate', \{ onChange: invalidatePrice \}\)/);
  assert.match(createOrderSource, /register\('pickupTime', \{ onChange: invalidatePrice \}\)/);
});

test('editing exact street addresses clears city-center coordinates before pricing', () => {
  assert.match(createOrderSource, /onChange=\{\(value\) => \{\s*field\.onChange\(value\);\s*invalidatePrice\(\);\s*setValue\('pickupLat', 0\);\s*setValue\('pickupLng', 0\);/);
  assert.match(createOrderSource, /onChange=\{\(value\) => \{\s*field\.onChange\(value\);\s*invalidatePrice\(\);\s*setValue\('destLat', 0\);\s*setValue\('destLng', 0\);/);
});

test('driver search compares normalized phone numbers', () => {
  assert.match(driversTableSource, /import \{ normalizePhone \} from '\.\.\/utils\/phone'/);
  assert.match(driversTableSource, /phoneQuery = \/\s*\\d\s*\//);
  assert.match(driversTableSource, /normalizePhone\(driver\.phone \|\| ''\)\.includes\(phoneQuery\)/);
});

test('driver ride acceptance does not log the full phone number', () => {
  const acceptRideSource = driverApiSource.slice(
    driverApiSource.indexOf('acceptRide:'),
    driverApiSource.indexOf('/**', driverApiSource.indexOf('acceptRide:'))
  );
  const logStart = acceptRideSource.indexOf("console.log('[driverApi.acceptRide] Sending:'");
  const logEnd = acceptRideSource.indexOf('});', logStart);
  assert.ok(logStart >= 0 && logEnd > logStart);
  assert.doesNotMatch(acceptRideSource.slice(logStart, logEnd), /phone:\s*normalizedPhone/);
});
