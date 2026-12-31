import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Buyer address forms in AdminBuyersPage, BuyerAddressesPage, and CheckoutPage omit the Malaysia state/region dropdown', () => {
  for (const rel of [
    'src/pages/admin/AdminBuyersPage.jsx',
    'src/pages/buyer/BuyerAddressesPage.jsx',
    'src/pages/public/CheckoutPage.jsx',
  ]) {
    const src = read(rel);
    assert.equal(
      src.includes('MALAYSIA_STATES'),
      false,
      `${rel} should not render MALAYSIA_STATES region dropdown`
    );
    assert.equal(
      src.includes("state: 'W.P. Kuala Lumpur'"),
      false,
      `${rel} should not default address state to W.P. Kuala Lumpur`
    );
  }
});

test('Address persistence services safely default state to empty string', () => {
  const adminSvc = read('src/services/adminService.js');
  assert.match(adminSvc, /state:\s*address\.state\?\.trim\(\)\s*\|\|\s*''/);

  const buyerSvc = read('src/services/buyerService.js');
  assert.match(buyerSvc, /state:\s*payload\.state\?\.trim\(\)\s*\|\|\s*''/);
});
