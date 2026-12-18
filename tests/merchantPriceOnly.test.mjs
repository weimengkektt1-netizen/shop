import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Merchant InventoryPage allows editing selling price only (product & variant price_myr)', () => {
  const invSrc = fs.readFileSync(path.join(ROOT, 'src/pages/merchant/InventoryPage.jsx'), 'utf8');
  assert.match(invSrc, /updateMerchantProductPrice/);
  assert.match(invSrc, /updateMerchantVariantPrice/);
  assert.match(invSrc, /改价/);
  assert.equal(invSrc.includes('updateMerchantProductStock'), false);

  const svcSrc = fs.readFileSync(path.join(ROOT, 'src/services/merchantService.js'), 'utf8');
  assert.match(svcSrc, /export async function updateMerchantProductPrice/);
  assert.match(svcSrc, /\.update\(\{\s*price_myr:\s*parsed\s*\}\)/);
  assert.match(svcSrc, /export async function updateMerchantVariantPrice/);
});
