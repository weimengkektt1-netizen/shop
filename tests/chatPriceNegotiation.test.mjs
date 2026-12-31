import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateOfferSummary,
  parseOfferCardMessage,
  formatChatPreview,
  OFFER_STATUS_LABELS,
} from '../src/lib/chatProductCard.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('calculateOfferSummary computes bulk discount math accurately (e.g. RM 50 -> RM 45 x 100)', () => {
  const s = calculateOfferSummary(50, 45, 100);
  assert.equal(s.originalUnit, 50);
  assert.equal(s.offeredUnit, 45);
  assert.equal(s.quantity, 100);
  assert.equal(s.originalTotal, 5000);
  assert.equal(s.offeredTotal, 4500);
  assert.equal(s.savingsTotal, 500);
  assert.equal(s.discountPct, 10);
  assert.equal(s.discountFoldLabel, '9折');

  const s85 = calculateOfferSummary(100, 85, 20);
  assert.equal(s85.offeredTotal, 1700);
  assert.equal(s85.savingsTotal, 300);
  assert.equal(s85.discountFoldLabel, '8.5折');
});

test('parseOfferCardMessage and formatChatPreview parse structured chat offer cards cleanly', () => {
  const payload = {
    offer_id: '11111111-1111-1111-1111-111111111111',
    product_id: '22222222-2222-2222-2222-222222222222',
    slug: 'demo-item',
    name: 'Premium Coffee Beans',
    variant: 'Size: 1KG',
    image_url: 'https://example.com/item.jpg',
    proposer_side: 'buyer',
    original_unit_price_myr: 50,
    offered_unit_price_myr: 45,
    quantity: 100,
    total_myr: 4500,
    note: '买100个可以每个45吗？',
  };
  const body = `【买家开价】Premium Coffee Beans · 100件 × RM 45.00（原价 RM 50.00） — 买100个可以每个45吗？\n[[OFFER_CARD:${JSON.stringify(payload)}]]`;

  const { offerCard, text } = parseOfferCardMessage(body);
  assert.ok(offerCard);
  assert.equal(offerCard.offer_id, payload.offer_id);
  assert.equal(offerCard.proposer_side, 'buyer');
  assert.equal(offerCard.original_unit_price_myr, 50);
  assert.equal(offerCard.offered_unit_price_myr, 45);
  assert.equal(offerCard.quantity, 100);
  assert.equal(text, '买100个可以每个45吗？');

  const preview = formatChatPreview(body);
  assert.equal(preview.includes('[[OFFER_CARD'), false);
  assert.match(preview, /【买家开价】Premium Coffee Beans/);

  assert.equal(OFFER_STATUS_LABELS.pending, '待对方确认');
  assert.equal(OFFER_STATUS_LABELS.accepted, '双方已同意');
  assert.equal(OFFER_STATUS_LABELS.ordered, '已下单生效');
});

test('Migration 050 defines chat_price_offers table, RLS, and secure negotiation/checkout RPCs', () => {
  const sql = read('supabase/migrations/050_chat_price_negotiation.sql');
  assert.match(sql, /create table if not exists public\.chat_price_offers/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /\(select auth\.uid\(\)\)/i);
  assert.match(sql, /create or replace function public\.create_chat_price_offer/i);
  assert.match(sql, /create or replace function public\.respond_chat_price_offer/i);
  assert.match(sql, /create or replace function public\.place_negotiated_offer_order/i);
  assert.match(sql, /if v_buyer_role = 'merchant' then/i);
  assert.match(sql, /perform public\.sync_order_financial_record\(v_order_id\)/i);
  assert.match(sql, /revoke all on function public\.create_chat_price_offer/i);
  assert.match(sql, /revoke all on function public\.respond_chat_price_offer/i);
  assert.match(sql, /revoke all on function public\.place_negotiated_offer_order/i);
});

test('Chat panels, StoreCatalogOfferModal, ChatMessageBody, and CheckoutPage wire up store inquiry & two-way price negotiation', () => {
  const multiPanel = read('src/components/support/MultiPartyChatPanel.jsx');
  assert.match(multiPanel, /StoreCatalogOfferModal/);
  assert.match(multiPanel, /店铺商品/);
  assert.match(multiPanel, /向商家开价/);
  assert.match(multiPanel, /给买家报价/);
  assert.match(multiPanel, /createChatPriceOffer/);
  assert.match(multiPanel, /respondChatPriceOffer/);

  const adminPanel = read('src/pages/admin/AdminSupportPage.jsx');
  assert.match(adminPanel, /StoreCatalogOfferModal/);
  assert.match(adminPanel, /代商家报价/);

  const msgBody = read('src/components/support/ChatMessageBody.jsx');
  assert.match(msgBody, /parseOfferCardMessage/);
  assert.match(msgBody, /同意此价格/);
  assert.match(msgBody, /还价/);
  assert.match(msgBody, /按协商价去结账/);

  const checkout = read('src/pages/public/CheckoutPage.jsx');
  assert.match(checkout, /searchParams\.get\('offerId'\)/);
  assert.match(checkout, /fetchChatPriceOfferById/);
  assert.match(checkout, /placeNegotiatedOfferOrder/);
  assert.match(checkout, /协商专享价结账/);
});
