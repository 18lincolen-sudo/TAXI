import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';

const readSource = path => fs.readFile(new URL(path, import.meta.url), 'utf8');

const [adminAppSource, i18nSource, cityAutocompleteSource, createOrderSource, driversTableSource, driverApiSource, completeRideSource, stylesSource, driverAppSource, paymentPortalSource, driverLoginSource, driverPortalSource, identityFormSource] =
  await Promise.all([
    readSource('../apps/AdminApp.tsx'),
    readSource('../config/passengerI18n.tsx'),
    readSource('../components/CityAutocomplete.tsx'),
    readSource('../components/CreateOrderModal.tsx'),
    readSource('../components/DriversTable.tsx'),
    readSource('../services/driverApi.ts'),
    readSource('../pages/CompleteRide.tsx'),
    readSource('../index.css'),
    readSource('../apps/DriverApp.tsx'),
    readSource('../pages/PaymentPortal.tsx'),
    readSource('../pages/DriverLogin.tsx'),
    readSource('../pages/DriverPortal.tsx'),
    readSource('../components/accept-ride/DriverIdentityForm.tsx')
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

test('driver completion screen uses readable addresses and separate light and dark palettes', () => {
  assert.match(completeRideSource, /className="driver-ride-address-grid"/);
  assert.match(completeRideSource, /כתובת איסוף/);
  assert.match(completeRideSource, /כתובת יעד/);
  assert.match(completeRideSource, /pickupExactAddress \|\| rideDetails\?\.pickupAddress/);
  assert.match(stylesSource, /--driver-complete-text: #f8fafc/);
  assert.match(stylesSource, /--driver-complete-text: #0f172a/);
  assert.match(stylesSource, /@media \(min-width: 560px\)[\s\S]*driver-ride-address-grid[\s\S]*repeat\(2, minmax\(0, 1fr\)\)/);
});

test('all driver routes use matching theme palettes and accessible loading states', () => {
  for (const screen of ['driver-portal-shell', 'driver-auth-shell', 'driver-registration-shell', 'driver-accept-shell', 'driver-payment-shell', 'driver-state-page']) {
    assert.ok(stylesSource.includes(screen), `missing shared styles for ${screen}`);
  }
  assert.match(stylesSource, /--driver-ui-text-muted: #cbd5e1/);
  assert.match(stylesSource, /--driver-ui-text-muted: #475569/);
  assert.match(stylesSource, /--driver-ui-border: #64748b/);
  assert.match(stylesSource, /--driver-ui-border: #cbd5e1/);
  assert.match(stylesSource, /class~="text-\[9px\]"/);
  assert.doesNotMatch(stylesSource, /\.app-shell-driver\.driver-theme-light :is\(\s*\.bg-midnight-950,[\s\S]*?background-color: #fff;/);
  assert.match(driverAppSource, /theme=\{isDarkTheme \? 'dark' : 'light'\}/);
  assert.match(driverAppSource, /document\.body\.classList\.toggle\('driver-theme-light', !isDarkTheme\)/);
  assert.match(paymentPortalSource, /driver-payment-amount-label/);
});

test('driver WhatsApp links use an accessible WhatsApp-green treatment', () => {
  assert.match(driverLoginSource, /driver-whatsapp-link/);
  assert.match(driverPortalSource, /driver-whatsapp-link/);
  assert.match(identityFormSource, /driver-whatsapp-link/);
  assert.match(paymentPortalSource, /driver-state-secondary-button driver-whatsapp-link/);
  assert.match(stylesSource, /\.app-shell-driver \.driver-whatsapp-link[\s\S]*background: #4ade80;[\s\S]*color: #052e16/);
  assert.match(stylesSource, /\.app-shell-driver\.driver-theme-light \.driver-whatsapp-link[\s\S]*background: #25d366;[\s\S]*color: #052e16/);
});

test('driver portal fixed navigation remains viewport-fixed inside animated routes', () => {
  const routeViewStyles = stylesSource.match(/\.app-shell-driver \.driver-route-view\s*\{[^}]*\}/)?.[0] || '';
  assert.match(routeViewStyles, /min-height:\s*100dvh/);
  assert.doesNotMatch(routeViewStyles, /will-change:/);
});
