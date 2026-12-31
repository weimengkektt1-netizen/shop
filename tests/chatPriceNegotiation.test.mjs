import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateOfferSummary,
  parseOfferCardMessage,
  formatChatPreview,
  OFFER_STATUS_LABELS,
  OFFER_ESCROW_LABELS,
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

test('parseOfferCardMessage and formatChatPreview parse structured chat offer cards with escrow metadata cleanly', () => {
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
    escrow_amount_myr: 4500,
    escrow_status: 'frozen',
    note: '买100个可以每个45吗？',
  };
  const body = `【买家已预付冻结开价】Premium Coffee Beans · 100件 × RM 45.00（原价 RM 50.00） — 买100个可以每个45吗？\n[[OFFER_CARD:${JSON.stringify(payload)}]]`;

  const { offerCard, text } = parseOfferCardMessage(body);
  assert.ok(offerCard);
  assert.equal(offerCard.offer_id, payload.offer_id);
  assert.equal(offerCard.proposer_side, 'buyer');
  assert.equal(offerCard.escrow_amount_myr, 4500);
  assert.equal(offerCard.escrow_status, 'frozen');
  assert.equal(offerCard.original_unit_price_myr, 50);
  assert.equal(offerCard.offered_unit_price_myr, 45);
  assert.equal(offerCard.quantity, 100);
  assert.equal(text, '买100个可以每个45吗？');

  const preview = formatChatPreview(body);
  assert.equal(preview.includes('[[OFFER_CARD'), false);
  assert.match(preview, /【买家已预付冻结开价】Premium Coffee Beans/);

  assert.equal(OFFER_STATUS_LABELS.pending, '协商中');
  assert.equal(OFFER_ESCROW_LABELS.frozen, '平台已冻结货款');
  assert.equal(OFFER_ESCROW_LABELS.refunded, '冻结款已原路退回');
});

test('Migration 050 and 051 enforce buyer escrow freezing, merchant stock check on accept, delivery-gated settlement, and instant refund on reject', () => {
  const sql50 = read('supabase/migrations/050_chat_price_negotiation.sql');
  assert.match(sql50, /create table if not exists public\.chat_price_offers/i);
  assert.match(sql50, /enable row level security/i);
  assert.match(sql50, /\(select auth\.uid\(\)\)/i);

  const sql51 = read('supabase/migrations/051_chat_offer_escrow_and_stock.sql');
  assert.match(sql51, /add column if not exists escrow_amount_myr/i);
  assert.match(sql51, /add column if not exists escrow_status/i);
  assert.match(sql51, /frozen_myr = frozen_myr \+ v_escrow_total/i);
  assert.match(sql51, /create or replace function public\.buyer_pay_and_freeze_offer/i);
  assert.match(sql51, /店铺现货库存不足，无法同意协商接单/);
  assert.match(sql51, /frozen_myr = greatest\(0, frozen_myr - v_escrow\)/i);
  assert.match(sql51, /balance_myr = balance_myr \+ v_escrow/i);
  assert.match(sql51, /perform public\.sync_order_financial_record\(v_order_id\)/i);
  assert.match(sql51, /revoke all on function public\.buyer_pay_and_freeze_offer/i);
});

test('Chat panels, StoreCatalogOfferModal, and ChatMessageBody wire up escrow freezing, stock checks, and refunds', () => {
  const modal = read('src/components/support/StoreCatalogOfferModal.jsx');
  assert.match(modal, /平台担保冻结规则/);
  assert.match(modal, /预付冻结/);
  assert.match(modal, /merchantStockShort/);
  assert.match(modal, /onPayEscrowOffer/);

  const multiPanel = read('src/components/support/MultiPartyChatPanel.jsx');
  assert.match(multiPanel, /buyerPayAndFreezeOffer/);
  assert.match(multiPanel, /handleBuyerPayEscrowOffer/);
  assert.match(multiPanel, /onBuyerPayOffer/);

  const adminPanel = read('src/pages/admin/AdminSupportPage.jsx');
  assert.match(adminPanel, /校验商家店铺库存并扣减库存生成托管订单/);

  const msgBody = read('src/components/support/ChatMessageBody.jsx');
  assert.match(msgBody, /OFFER_ESCROW_LABELS/);
  assert.match(msgBody, /同意接单（校验库存）/);
  assert.match(msgBody, /拒绝并退款/);
  assert.match(msgBody, /撤回并退冻结款/);
  assert.match(msgBody, /买家确认收货后自动放款/);
});
