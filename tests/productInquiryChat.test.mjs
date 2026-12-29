import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildProductInquiryMessage,
  formatChatPreview,
  parseProductCardMessage,
} from '../src/lib/chatProductCard.js';

const ROOT = process.cwd();

test('buildProductInquiryMessage and parseProductCardMessage round-trip product card data safely', () => {
  const body = buildProductInquiryMessage({
    id: 'prod-123',
    slug: 'thermos-cup-500ml',
    name: '304不锈钢保温杯 500ml',
    price_myr: 49.9,
    variant: '颜色: 曜石黑',
    sku: 'CUP-01A',
    image_url: 'https://example.com/cup.jpg',
    store_name: 'Home.Life.store',
  });

  const { card, text } = parseProductCardMessage(body);
  assert.ok(card);
  assert.equal(card.id, 'prod-123');
  assert.equal(card.slug, 'thermos-cup-500ml');
  assert.equal(card.name, '304不锈钢保温杯 500ml');
  assert.equal(card.price_myr, 49.9);
  assert.equal(card.variant, '颜色: 曜石黑');
  assert.equal(card.image_url, 'https://example.com/cup.jpg');
  assert.equal(text, '你好，我想询问这款商品的详情。');

  // Preview strips internal marker even if truncated
  const preview = formatChatPreview(body.slice(0, 120));
  assert.equal(preview.includes('[[PRODUCT_CARD'), false);
  assert.match(preview, /【询问产品】304不锈钢保温杯 500ml/);

  // Plain text messages remain untouched
  const plain = parseProductCardMessage('请问今天下单什么时候发货？');
  assert.equal(plain.card, null);
  assert.equal(plain.text, '请问今天下单什么时候发货？');

  // Dangerous javascript: image URLs are stripped
  const unsafe = buildProductInquiryMessage({
    id: 'p1',
    slug: 'p1',
    name: 'Test',
    price_myr: 10,
    image_url: 'javascript:alert(1)',
  });
  assert.equal(parseProductCardMessage(unsafe).card.image_url, '');
});

test('ProductDetailPage and chat panels wire up 询问产品 inquiry card flow', () => {
  const pdp = fs.readFileSync(
    path.join(ROOT, 'src/pages/public/ProductDetailPage.jsx'),
    'utf8'
  );
  assert.match(pdp, /sendProductInquiryToMerchant/);
  assert.match(pdp, /handleInquireProduct/);
  assert.match(pdp, /询问产品/);
  assert.match(pdp, /\?convId=/);

  const supportService = fs.readFileSync(
    path.join(ROOT, 'src/services/supportService.js'),
    'utf8'
  );
  assert.match(supportService, /export async function sendProductInquiryToMerchant/);
  assert.match(supportService, /conversation_type', 'buyer_merchant'/);

  const multiChat = fs.readFileSync(
    path.join(ROOT, 'src/components/support/MultiPartyChatPanel.jsx'),
    'utf8'
  );
  assert.match(multiChat, /searchParams\.get\('convId'\)/);
  assert.match(multiChat, /ChatMessageBody/);
  assert.match(multiChat, /formatChatPreview/);

  const adminSupport = fs.readFileSync(
    path.join(ROOT, 'src/pages/admin/AdminSupportPage.jsx'),
    'utf8'
  );
  assert.match(adminSupport, /ChatMessageBody/);
  assert.match(adminSupport, /formatChatPreview/);
});
