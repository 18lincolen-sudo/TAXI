import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await fs.readFile(new URL('../utils/address.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020
  }
}).outputText;
const addressModule = { exports: {} };
new Function('module', 'exports', compiled)(addressModule, addressModule.exports);
const { BUILDING_NUMBER_PATTERN, formatAddressWithBuildingNumber } = addressModule.exports;

test('building number is appended to street address exactly once', () => {
  assert.equal(formatAddressWithBuildingNumber('הרצל', '12א'), 'הרצל 12א');
  assert.equal(formatAddressWithBuildingNumber('הרצל 12א', '12א'), 'הרצל 12א');
  assert.equal(formatAddressWithBuildingNumber('  הרצל   ', ''), 'הרצל');
});

test('building number validation accepts common numeric and letter suffixes', () => {
  for (const number of ['12', '12A', '12א', '12/3', '12-3']) {
    assert.match(number, BUILDING_NUMBER_PATTERN);
  }
  assert.match('', BUILDING_NUMBER_PATTERN);
  for (const number of ['12 Main', '12!!']) {
    assert.doesNotMatch(number, BUILDING_NUMBER_PATTERN);
  }
});

test('admin and passenger forms collect numbers and serialize them into existing address fields', async () => {
  const [adminSource, passengerSource] = await Promise.all([
    fs.readFile(new URL('../components/CreateOrderModal.tsx', import.meta.url), 'utf8'),
    fs.readFile(new URL('../pages/CustomerOrder.tsx', import.meta.url), 'utf8')
  ]);

  for (const field of ['pickupBuildingNumber', 'destinationBuildingNumber']) {
    assert.match(adminSource, new RegExp(`id="${field}"[\\s\\S]*register\\('${field}'\\)`));
    assert.match(passengerSource, new RegExp(`id="${field}"[\\s\\S]*register\\('${field}'\\)`));
  }
  assert.match(adminSource, /pickupExactAddress: formatAddressWithBuildingNumber\(data\.pickupExactAddress/);
  assert.match(adminSource, /destinationExactAddress: formatAddressWithBuildingNumber\(data\.destinationExactAddress/);
  assert.match(passengerSource, /pickupExactAddress: formatAddressWithBuildingNumber\(data\.pickupExactAddress/);
  assert.match(passengerSource, /destinationExactAddress: formatAddressWithBuildingNumber\(data\.destinationExactAddress/);
});
