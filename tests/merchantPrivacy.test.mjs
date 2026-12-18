import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('MerchantOrdersPage hides buyer phone and shipping address and only shows buyer name', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'src/pages/merchant/MerchantOrdersPage.jsx'),
    'utf8'
  );
  assert.equal(src.includes('shipping_snapshot?.phone'), false);
  assert.equal(src.includes('ship.phone'), false);
  assert.equal(src.includes('address_line_1'), false);
  assert.equal(src.includes('address_line_2'), false);
  assert.equal(src.includes("'联系电话'"), false);
  assert.equal(src.includes("'收货地址'"), false);
  assert.match(src, /买家姓名/);
  assert.match(src, /物流进度/);
  assert.match(src, /shipped_at/);
  assert.match(src, /delivered_at/);
  assert.match(src, /官方物流查询/);
});

test('merchantService sanitizes shipping_snapshot to recipient_name only', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/services/merchantService.js'), 'utf8');
  assert.match(src, /export function sanitizeMerchantOrderShipping/);
  assert.match(src, /\.map\(sanitizeMerchantOrderShipping\)/);
});

test('Merchant after-sales service and page do not expose buyer email or phone', () => {
  const svc = fs.readFileSync(path.join(ROOT, 'src/services/afterSalesService.js'), 'utf8');
  assert.match(svc, /MERCHANT_AFTER_SALES_SELECT/);
  assert.match(svc, /profiles:buyer_id\s*\(\s*id,\s*full_name\s*\)/);

  const page = fs.readFileSync(
    path.join(ROOT, 'src/pages/merchant/MerchantAfterSalesPage.jsx'),
    'utf8'
  );
  assert.equal(page.includes('profiles?.email'), false);
  assert.equal(page.includes('profiles?.phone'), false);
});
