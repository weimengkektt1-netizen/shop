import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Migration 044 enforces database-level spending isolation between buyers and merchants', () => {
  const sql = read('supabase/migrations/044_isolate_merchant_sourcing_spending.sql');

  // 1. place_order blocks merchant accounts from retail mall checkout
  assert.match(sql, /create or replace function public\.place_order\(/);
  assert.match(sql, /if v_buyer_role = 'merchant' then/);

  // 2. pay_pending_transaction_with_wallet blocks merchant wallet spending on mall payments
  assert.match(sql, /create or replace function public\.pay_pending_transaction_with_wallet\(/);
  assert.match(sql, /if public\.get_my_role\(\) = 'merchant' then/);

  // 3. submit_payment_proof blocks merchant payment proof submission on mall orders
  assert.match(sql, /create or replace function public\.submit_payment_proof\(/);

  // 4. Defense-in-depth BEFORE INSERT trigger on public.orders
  assert.match(sql, /create trigger trg_block_merchant_mall_order_insert/);
  assert.match(sql, /before insert on public\.orders/);

  // 5. Tightened RLS policies on carts and cart_items
  assert.match(sql, /on public\.carts for all[\s\S]*public\.get_my_role\(\) <> 'merchant'/);
  assert.match(sql, /on public\.cart_items for all[\s\S]*public\.get_my_role\(\) <> 'merchant'/);

  // 6. Sourcing RPC already restricts buyers from purchasing in sourcing catalog
  const sourcingSql = read('supabase/migrations/041_super_admin_qna_and_sourcing_proxy.sql');
  assert.match(sourcingSql, /v_role not in \('merchant', 'super_admin'\)/);
});

test('Frontend enforces buyer vs merchant storefront/sourcing isolation across cart, checkout, payment, and nav', () => {
  const cartCtx = read('src/contexts/CartContext.jsx');
  assert.match(cartCtx, /isMerchantAccount/);
  assert.match(cartCtx, /MERCHANT_MALL_BLOCKED_MSG/);

  const cartPage = read('src/pages/public/CartPage.jsx');
  assert.match(cartPage, /isMerchantAccount/);
  assert.match(cartPage, /前往选品库进货/);

  const checkoutPage = read('src/pages/public/CheckoutPage.jsx');
  assert.match(checkoutPage, /isMerchantAccount/);
  assert.match(checkoutPage, /卖家账号不可在零售商城结算下单/);

  const paymentPage = read('src/pages/public/PaymentPage.jsx');
  assert.match(paymentPage, /isMerchantAccount/);
  assert.match(paymentPage, /商家进货资金不可用于商城订单支付/);

  const pdp = read('src/pages/public/ProductDetailPage.jsx');
  assert.match(pdp, /isMerchantAccount/);
  assert.match(pdp, /商家账号仅限在选品库进货消费/);

  const card = read('src/components/storefront/ProductCard.jsx');
  assert.match(card, /!isMerchantAccount/);

  const navbar = read('src/components/layout/Navbar.jsx');
  assert.match(navbar, /!isMerchantAccount/);

  const mobileNav = read('src/components/layout/MobileBottomNav.jsx');
  assert.match(mobileNav, /isMerchantAccount[\s\S]*\/merchant\/wallet/);

  const app = read('src/App.jsx');
  assert.match(app, /path="\/sourcing"[\s\S]*ROLES\.MERCHANT/);
});
