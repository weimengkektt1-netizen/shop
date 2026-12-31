import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  maskPhoneLast4,
  sanitizeMerchantOrderShipping,
  formatMerchantShippingAddress,
} from '../src/lib/merchantOrderPrivacy.js';

const ROOT = process.cwd();

test('maskPhoneLast4 hides the last 4 digits while preserving prefix formatting', () => {
  assert.equal(maskPhoneLast4('012-3456789'), '012-345****');
  assert.equal(maskPhoneLast4('019-5965052'), '019-596****');
  assert.equal(maskPhoneLast4('+601112345678'), '+60111234****');
  assert.equal(maskPhoneLast4('+60 12-345 6789'), '+60 12-345 ****');
  assert.equal(maskPhoneLast4('1234'), '****');
  assert.equal(maskPhoneLast4('99'), '****');
  assert.equal(maskPhoneLast4(''), '');
  assert.equal(maskPhoneLast4(null), '');
});

test('sanitizeMerchantOrderShipping preserves buyer name, shipping address, and last-4-masked phone while stripping email and raw phone', () => {
  const sanitized = sanitizeMerchantOrderShipping({
    id: 'ord-1',
    order_number: 'MY-20261231-TEST01',
    shipping_snapshot: {
      recipient_name: 'Tan Wei Ming',
      phone: '012-3456789',
      recipient_phone: '+60123456789',
      email: 'buyer@example.com',
      address_line_1: 'No. 18 Jalan Bukit Bintang',
      address_line_2: 'Unit 12-03',
      postcode: '55100',
      city: 'Kuala Lumpur',
      state: 'W.P. Kuala Lumpur',
      country: 'Malaysia',
    },
  });

  assert.equal(sanitized.shipping_snapshot.recipient_name, 'Tan Wei Ming');
  assert.equal(sanitized.shipping_snapshot.phone, '012-345****');
  assert.equal(sanitized.shipping_snapshot.phone.includes('6789'), false);
  assert.equal(sanitized.shipping_snapshot.address_line_1, 'No. 18 Jalan Bukit Bintang');
  assert.equal(sanitized.shipping_snapshot.address_line_2, 'Unit 12-03');
  assert.equal(sanitized.shipping_snapshot.postcode, '55100');
  assert.equal(sanitized.shipping_snapshot.city, 'Kuala Lumpur');
  assert.equal(sanitized.shipping_snapshot.state, 'W.P. Kuala Lumpur');
  assert.equal(sanitized.shipping_snapshot.country, 'Malaysia');

  assert.equal('recipient_phone' in sanitized.shipping_snapshot, false);
  assert.equal('email' in sanitized.shipping_snapshot, false);

  assert.equal(
    formatMerchantShippingAddress(sanitized.shipping_snapshot),
    'No. 18 Jalan Bukit Bintang, Unit 12-03, 55100 Kuala Lumpur, W.P. Kuala Lumpur, Malaysia'
  );
});

test('MerchantOrdersPage shows buyer shipping address and masked phone while keeping buyer email hidden', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'src/pages/merchant/MerchantOrdersPage.jsx'),
    'utf8'
  );
  assert.equal(src.includes('shipping_snapshot?.email'), false);
  assert.match(src, /买家姓名/);
  assert.match(src, /手机号：\{ship\.phone\}/);
  assert.match(src, /买家手机号：\{slipOrder\.shipping_snapshot\.phone\}/);
  assert.match(src, /买家手机号\(尾号隐藏\)/);
  assert.match(src, /收货地址/);
  assert.match(src, /formatMerchantShippingAddress/);
  assert.match(src, /物流进度/);
  assert.match(src, /shipped_at/);
  assert.match(src, /delivered_at/);
  assert.match(src, /官方物流查询/);
});

test('merchantService sanitizes shipping_snapshot via sanitizeMerchantOrderShipping', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/services/merchantService.js'), 'utf8');
  assert.match(src, /sanitizeMerchantOrderShipping/);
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
