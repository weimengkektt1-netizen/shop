import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  formatMYR,
  calcDiscountPercent,
  calcShippingFeeMYR,
  calcCarrierShippingFeeMYR,
  isValidMalaysiaPostcode,
} from '../src/lib/formatters.js';
import { MY_COURIERS, PAYMENT_METHODS } from '../src/lib/constants.js';
import { getSalesDisplayInfo } from '../src/lib/salesCounter.js';
import { validateMediaUpload } from '../src/lib/uploadValidation.js';
import { exportMerchantProductsToCSV, parseCsvLine } from '../src/lib/csvUtils.js';
import {
  getCategoryLabel,
  getDescendantCategoryIds,
  sortCategoriesHierarchically,
} from '../src/lib/categoryUtils.js';
import { sortSourcingProducts } from '../src/lib/sourcingSort.js';
import {
  buildVariantSku,
  getNextAutoVariantSku,
  removeVariantWithSkuSync,
  syncVariantSkusOnBaseChange,
} from '../src/lib/sourcingSku.js';

const ROOT = process.cwd();

test('MYR currency formatting and discount math', () => {
  assert.equal(formatMYR(69), 'RM 69.00');
  assert.equal(formatMYR(1299.5), 'RM 1,299.50');
  assert.equal(calcDiscountPercent(75, 100), 25);
  assert.equal(calcDiscountPercent(100, 80), 0);
});

test('Malaysia shipping fees for West vs East Malaysia and free threshold', () => {
  assert.equal(calcShippingFeeMYR(40, 'Selangor'), 8);
  assert.equal(calcShippingFeeMYR(40, 'Sabah'), 15);
  assert.equal(calcShippingFeeMYR(40, 'Sarawak'), 15);
  assert.equal(calcShippingFeeMYR(40, 'W.P. Labuan'), 15);
  assert.equal(calcShippingFeeMYR(69, 'Sabah'), 0);
  assert.equal(calcShippingFeeMYR(85, 'W.P. Kuala Lumpur'), 0);
});

test('Malaysia 5-digit postcode validation', () => {
  assert.equal(isValidMalaysiaPostcode('50450'), true);
  assert.equal(isValidMalaysiaPostcode('88000'), true);
  assert.equal(isValidMalaysiaPostcode('5045'), false);
  assert.equal(isValidMalaysiaPostcode('ABCDE'), false);
});

test('Category options stay grouped by parent and show the full category path', () => {
  const categories = [
    { id: 'child-b', parent_id: 'root-b', name: '子类 B', sort_order: 2 },
    { id: 'root-a', parent_id: null, name: '主类 A', sort_order: 1 },
    { id: 'root-b', parent_id: null, name: '主类 B', sort_order: 2 },
    { id: 'child-a', parent_id: 'root-a', name: '子类 A', sort_order: 1 },
  ];

  assert.deepEqual(
    sortCategoriesHierarchically(categories).map((category) => category.id),
    ['root-a', 'child-a', 'root-b', 'child-b']
  );
  assert.equal(getCategoryLabel(categories[0], categories), '主类 B / 子类 B');
});

test('Category expansion migration adds detailed two-level taxonomy without overwriting existing slugs', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/025_expand_product_categories.sql'),
    'utf8'
  );
  assert.match(migration, /mother-baby/);
  assert.match(migration, /pets-food-treats/);
  assert.match(migration, /electronics-phones-tablets/);
  assert.match(migration, /where parent\.parent_id is null/i);
  assert.match(migration, /on conflict \(slug\) do nothing/i);
  assert.ok((migration.match(/\('[a-z0-9-]+', '[^']+', '[a-z0-9-]+', \d+\)/g) || []).length >= 60);
});

test('Sourcing catalog enforces staff publishing and atomic merchant wallet purchases', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/023_sourcing_catalog.sql'),
    'utf8'
  );
  assert.match(migration, /alter table public\.sourcing_products enable row level security/i);
  assert.match(migration, /get_my_role\(\) in \('super_admin', 'agent_admin'\)/i);
  assert.match(migration, /get_my_role\(\) = 'merchant'\s+and status = 'active'/i);
  assert.match(migration, /create or replace function public\.purchase_sourcing_products/i);
  assert.match(migration, /v_role is distinct from 'merchant'/i);
  assert.match(migration, /v_account_status is distinct from 'active'/i);
  assert.match(migration, /from public\.wallets[\s\S]*?for update/i);
  assert.match(migration, /balance_myr < v_total/i);
  assert.match(migration, /insert into public\.wallet_transactions/i);
  assert.match(migration, /set_config\('app\.allow_sourcing_purchase', 'true', true\)/i);
  assert.match(migration, /expected_unit_price_myr/i);

  const service = fs.readFileSync(path.join(ROOT, 'src/services/sourcingService.js'), 'utf8');
  assert.match(service, /\.rpc\('purchase_sourcing_products'/);
  assert.equal(/\.from\('wallets'\)\s*\.update/i.test(service), false);

  const app = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(app, /path="\/sourcing"/);
  assert.match(app, /ROLES\.SUPER_ADMIN, ROLES\.AGENT_ADMIN, ROLES\.MERCHANT/);

  const navbar = fs.readFileSync(
    path.join(ROOT, 'src/components/layout/Navbar.jsx'),
    'utf8'
  );
  assert.match(navbar, /canAccessSourcing/);
  assert.match(navbar, /to="\/sourcing"/);
});

test('Sourcing variants keep per-option prices, images, stock, and store variant links', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/024_sourcing_product_variants.sql'),
    'utf8'
  );
  assert.match(migration, /create table if not exists public\.sourcing_product_variants/i);
  assert.match(migration, /suggested_sale_price_myr\s+numeric[\s\S]*check \(suggested_sale_price_myr >= original_price_myr\)/i);
  assert.match(migration, /insert into public\.sourcing_product_variants[\s\S]*select[\s\S]*sp\.original_price_myr/i);
  assert.match(migration, /create or replace function public\.save_sourcing_product_variants/i);
  assert.match(migration, /v_role not in \('super_admin', 'agent_admin'\)/i);
  assert.match(migration, /update public\.sourcing_products[\s\S]*set stock_qty = v_total_stock/i);
  assert.match(migration, /add column if not exists sourcing_product_variant_id uuid/i);
  assert.match(migration, /create or replace function public\.purchase_sourcing_products/i);
  assert.match(migration, /expected_unit_price_myr/i);
  assert.match(migration, /from public\.sourcing_product_variants[\s\S]*for update/i);
  assert.match(migration, /insert into public\.product_variants[\s\S]*sourcing_product_variant_id/i);
  assert.match(migration, /v_source_variant\.suggested_sale_price_myr/i);

  const service = fs.readFileSync(path.join(ROOT, 'src/services/sourcingService.js'), 'utf8');
  assert.match(service, /sourcing_product_variants/);
  assert.match(service, /\.rpc\('save_sourcing_product_variants'/);
  assert.match(service, /variant_id: item\.variant_id/);

  const page = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingCatalogPage.jsx'),
    'utf8'
  );
  assert.match(page, /每件进货价/);
  assert.match(page, /每件建议销售价/);
  assert.match(page, /上传规格图片/);
  assert.match(page, /variant_id: variant\.id/);
});

test('Security check: frontend contains no service_role secret and public signup sends no role', () => {
  const srcFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) srcFiles.push(full);
    }
  }
  walk(path.join(ROOT, 'src'));

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      content.includes('SUPABASE_SERVICE_ROLE_KEY'),
      false,
      `Frontend file ${file} must never reference SUPABASE_SERVICE_ROLE_KEY`
    );
  }

  const authService = fs.readFileSync(
    path.join(ROOT, 'src/services/authService.js'),
    'utf8'
  );
  assert.equal(authService.includes('role:'), false);
});

test('Security check: SQL trigger forces buyer role and Edge Function binds agent team server-side', () => {
  const triggerSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/003_auth_triggers.sql'),
    'utf8'
  );
  assert.match(triggerSql, /'buyer'/);
  assert.match(triggerSql, /protect_profile_privileged_columns/);
  assert.equal(
    /current_user\s+in\s*\(/i.test(triggerSql),
    false,
    'SECURITY DEFINER trigger must never trust current_user'
  );

  const rlsSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/002_rls_policies.sql'),
    'utf8'
  );
  for (const table of [
    'profiles',
    'agent_teams',
    'merchants',
    'categories',
    'products',
    'product_images',
    'carts',
    'cart_items',
    'shipping_addresses',
    'orders',
    'order_items',
    'platform_settings',
  ]) {
    assert.match(
      rlsSql,
      new RegExp(`alter table public\\.${table} enable row level security`, 'i'),
      `RLS must be enabled on ${table}`
    );
  }

  const createMerchantFn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/create-merchant/index.ts'),
    'utf8'
  );
  assert.match(createMerchantFn, /caller\.role === 'agent_admin'/);
  assert.match(createMerchantFn, /resolvedTeamId = callerTeam\.id/);

  const supportSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/006_support_chat.sql'),
    'utf8'
  );
  assert.match(supportSql, /alter table public\.support_conversations enable row level security/i);
  assert.match(supportSql, /alter table public\.support_messages enable row level security/i);
  assert.match(supportSql, /handle_new_support_message/);

  const enhancementsSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/007_ecommerce_enhancements.sql'),
    'utf8'
  );
  assert.match(enhancementsSql, /alter table public\.product_reviews enable row level security/i);
  assert.match(enhancementsSql, /alter table public\.wishlists enable row level security/i);
  assert.match(enhancementsSql, /alter table public\.vouchers enable row level security/i);
  assert.match(enhancementsSql, /protect_review_fields/);
  assert.match(enhancementsSql, /cancel_buyer_order/);
  assert.match(enhancementsSql, /confirm_buyer_delivery/);
});

test('Footer payment and logistics badges match supported Checkout and Merchant channels', () => {
  const badgesFile = fs.readFileSync(
    path.join(ROOT, 'src/components/layout/PaymentLogisticsBadges.jsx'),
    'utf8'
  );
  const paymentSection = badgesFile.split('export const LOGISTICS_BADGES')[0];
  const badgePaymentIds = [...paymentSection.matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
  const checkoutMethodIds = new Set(PAYMENT_METHODS.map((pm) => pm.id));
  assert.ok(badgePaymentIds.length >= 12);
  for (const id of badgePaymentIds) {
    assert.equal(checkoutMethodIds.has(id), true, `Payment badge ${id} must exist in PAYMENT_METHODS`);
  }

  const adminOrdersSrc = fs.readFileSync(
    path.join(ROOT, 'src/pages/admin/AdminOrdersPage.jsx'),
    'utf8'
  );
  assert.equal(adminOrdersSrc.includes('MY_COURIERS'), true);

  for (const courier of [
    'SPX Express',
    'Pos Malaysia / PosLaju',
    'BEST Express',
    'BEST Cargo',
    'KEX Express',
    'GDEX',
    'City-Link Express',
    'remobie',
    'Instant Delivery (当日达)',
    'J&T Express',
    'Ninja Van Malaysia',
    'DHL eCommerce',
  ]) {
    assert.equal(
      MY_COURIERS.includes(courier),
      true,
      `MY_COURIERS must support ${courier}`
    );
  }
});

test('Mobile responsive UI: index.html uses device-width viewport, CSS locks text-size-adjust, and StorefrontLayout mounts MobileBottomNav', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /width=device-width,\s*initial-scale=1\.0/);
  assert.match(indexHtml, /viewport-fit=cover/);

  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(cssSrc, /text-size-adjust:\s*100%/);
  assert.match(cssSrc, /overflow-x:\s*clip/);

  const layoutSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/layout/StorefrontLayout.jsx'),
    'utf8'
  );
  assert.match(layoutSrc, /MobileBottomNav/);
});

test('Security check: admin_process_order RPC enforces super_admin role and atomic stock restoration', () => {
  const adminSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/009_admin_enhancements.sql'),
    'utf8'
  );
  assert.match(adminSql, /public\.get_my_role\(\) <> 'super_admin'/);
  assert.match(adminSql, /admin_process_order/);
  assert.match(adminSql, /stock_qty \+ v_item\.quantity/);
});

test('Security check: wallet schema enables RLS, restricts adjustments to super_admin, and deducts atomically on wallet checkout', () => {
  const walletSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/010_wallet_and_admin_suite.sql'),
    'utf8'
  );
  for (const tbl of [
    'wallets',
    'wallet_transactions',
    'wallet_topups',
    'wallet_withdrawals',
    'admin_audit_logs',
  ]) {
    assert.match(
      walletSql,
      new RegExp(`alter table public\\.${tbl} enable row level security`, 'i'),
      `RLS must be enabled on ${tbl}`
    );
  }
  assert.match(walletSql, /admin_adjust_wallet/);
  assert.match(walletSql, /admin_review_wallet_topup/);
  assert.match(walletSql, /admin_review_wallet_withdrawal/);
  assert.match(walletSql, /p_payment_method = 'wallet'/);
  assert.equal(PAYMENT_METHODS.some((m) => m.id === 'wallet'), true);
});

test('Custom Sales Counter: display modes, separation from actual_sold_count, and RLS protection', () => {
  const actualMode = getSalesDisplayInfo({
    actual_sold_count: 14,
    sold_count: 14,
    product_sales_counters: {
      sales_display_mode: 'actual',
      display_sold_count: 999,
      enable_sales_counter: true,
    },
  });
  assert.equal(actualMode.enabled, true);
  assert.equal(actualMode.count, 14);
  assert.equal(actualMode.isSimulated, false);
  assert.equal(actualMode.badgeLabel, '真实成交');

  const simMode = getSalesDisplayInfo({
    actual_sold_count: 5,
    product_sales_counters: {
      sales_display_mode: 'simulation',
      display_sold_count: 320,
      enable_sales_counter: true,
      auto_increment: false,
    },
  });
  assert.equal(simMode.enabled, true);
  assert.equal(simMode.count, 320);
  assert.equal(simMode.actualCount, 5);
  assert.equal(simMode.isSimulated, true);
  assert.equal(simMode.badgeLabel, '模拟展示数据');

  const testHidden = getSalesDisplayInfo({
    actual_sold_count: 9,
    product_sales_counters: {
      sales_display_mode: 'test',
      display_sold_count: 88,
      enable_sales_counter: false,
    },
  });
  assert.equal(testHidden.enabled, false);

  const counterSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/011_custom_sales_counter.sql'),
    'utf8'
  );
  assert.match(counterSql, /alter table public\.product_sales_counters enable row level security/i);
  assert.match(counterSql, /alter table public\.product_sales_counter_logs enable row level security/i);
  assert.match(counterSql, /protect_product_actual_sold_count/);
  assert.match(counterSql, /save_product_sales_counter/);
  assert.match(counterSql, /sync_due_sales_counters/);
});

test('Milestone A security: upload MIME validation, order column trigger, external payment not auto-paid, and commission ledger RLS', () => {
  assert.throws(() =>
    validateMediaUpload({ name: 'evil.html', type: 'text/html', size: 1024 })
  );
  assert.throws(() =>
    validateMediaUpload({ name: 'huge.jpg', type: 'image/jpeg', size: 10 * 1024 * 1024 })
  );
  assert.deepEqual(
    validateMediaUpload({ name: 'photo.webp', type: 'image/webp', size: 500000 }),
    { ext: 'webp', isVideo: false }
  );

  const m12Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/012_milestone_a_finance_payments_security.sql'),
    'utf8'
  );
  assert.match(m12Sql, /protect_order_privileged_columns/);
  assert.match(m12Sql, /alter table public\.payment_transactions enable row level security/i);
  assert.match(m12Sql, /alter table public\.commission_rules enable row level security/i);
  assert.match(m12Sql, /alter table public\.order_financials enable row level security/i);
  assert.match(m12Sql, /v_order_status := 'pending';[\s\S]*v_payment_status := 'unpaid';/);
  assert.match(m12Sql, /settle_order_financials/);

  const webhookFn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/payment-webhook/index.ts'),
    'utf8'
  );
  assert.match(webhookFn, /PAYMENT_WEBHOOK_SECRET/);
  assert.match(webhookFn, /verifyHmacSha256/);
});

test('Milestone B: weight-based carrier shipping math, CSV helpers, after-sales RMA & notifications RLS', () => {
  const westCarrier = {
    code: 'jnt',
    west_base_myr: 7.5,
    west_per_kg_myr: 2.2,
    east_base_myr: 15,
    east_per_kg_myr: 5.8,
    free_threshold_myr: 69,
  };
  assert.equal(
    calcCarrierShippingFeeMYR({ subtotal: 40, weightGrams: 800, state: 'Selangor', carrier: westCarrier }),
    7.5
  );
  assert.equal(
    calcCarrierShippingFeeMYR({ subtotal: 40, weightGrams: 2400, state: 'Selangor', carrier: westCarrier }),
    11.9
  );
  assert.equal(
    calcCarrierShippingFeeMYR({ subtotal: 40, weightGrams: 1500, state: 'Sabah', carrier: westCarrier }),
    20.8
  );
  assert.equal(
    calcCarrierShippingFeeMYR({ subtotal: 80, weightGrams: 3000, state: 'Sabah', carrier: westCarrier }),
    0
  );

  const csvOut = exportMerchantProductsToCSV([
    { name: '白咖啡, 礼盒', sku: 'WC-01', categories: { name: '美食' }, price_myr: 29.9, stock_qty: 20, weight_grams: 600 },
  ]);
  const dataRow = csvOut.split('\n')[1];
  const parsed = parseCsvLine(dataRow);
  assert.equal(parsed[0], '白咖啡, 礼盒');
  assert.equal(parsed[1], 'WC-01');

  const m13Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/013_milestone_b_logistics_aftersales_notifications.sql'),
    'utf8'
  );
  for (const tbl of ['shipping_carriers', 'after_sales_requests', 'notifications']) {
    assert.match(m13Sql, new RegExp(`alter table public\\.${tbl} enable row level security`, 'i'));
  }
  assert.match(m13Sql, /execute_after_sales_refund/);
  assert.match(m13Sql, /can_access_support_conversation/);
  assert.match(m13Sql, /merchant_batch_ship_orders/);
});

test('Milestone C: multi-variant SKU, Q&A, store followers, review moderation protection & legacy sales separation', () => {
  const m14Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/014_milestone_c_catalog_variants_reviews_analytics.sql'),
    'utf8'
  );
  for (const tbl of [
    'product_variants',
    'product_questions',
    'store_followers',
    'review_helpful_votes',
    'review_reports',
  ]) {
    assert.match(m14Sql, new RegExp(`alter table public\\.${tbl} enable row level security`, 'i'));
  }
  assert.match(m14Sql, /protect_review_privileged_columns/);
  assert.match(m14Sql, /import_product_legacy_sales/);
  assert.match(m14Sql, /track_product_view/);
  assert.match(m14Sql, /track_product_cart_add/);
});

test('Milestone D: promotions flash sale, scoped vouchers, loyalty points redemption, login logs & CMS security', () => {
  const m15Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/015_milestone_d_promotions_loyalty_cms_security.sql'),
    'utf8'
  );
  for (const tbl of [
    'promotions',
    'promotion_items',
    'loyalty_accounts',
    'loyalty_transactions',
    'login_logs',
  ]) {
    assert.match(m15Sql, new RegExp(`alter table public\\.${tbl} enable row level security`, 'i'));
  }
  assert.match(m15Sql, /redeem_loyalty_points/);
  assert.match(m15Sql, /award_loyalty_on_delivery/);
  assert.match(m15Sql, /record_login_log/);
  assert.match(m15Sql, /deactivate_own_account/);
  assert.match(m15Sql, /v_voucher_cat = 'first_order'/);
});

test('Regression: no direct .catch() chained onto supabase.rpc builders & sales counter renders array/object shapes', () => {
  const srcFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) srcFiles.push(full);
    }
  }
  walk(path.join(ROOT, 'src'));

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      /\.rpc\([\s\S]*?\)\s*\.catch\s*\(/.test(content),
      false,
      `${file} must not chain .catch() directly onto supabase.rpc(...) (PostgrestFilterBuilder lacks .catch)`
    );
  }

  const info = getSalesDisplayInfo({
    actual_sold_count: 1,
    sold_count: 1,
    product_sales_counters: {
      sales_display_mode: 'simulation',
      display_sold_count: 10,
      enable_sales_counter: true,
      auto_increment: true,
      increment_interval: 60,
      increment_amount: 2,
      last_incremented_at: new Date().toISOString(),
    },
  });
  assert.equal(info.enabled, true);
  assert.equal(info.isSimulated, true);
  assert.equal(info.count, 10);

  for (const storefrontFile of [
    'src/components/storefront/ProductCard.jsx',
    'src/pages/public/HomePage.jsx',
    'src/pages/public/ProductDetailPage.jsx',
  ]) {
    const sfContent = fs.readFileSync(path.join(ROOT, storefrontFile), 'utf8');
    assert.equal(sfContent.includes('badgeLabel'), false, `${storefrontFile} should not display simulation badge labels`);
    assert.equal(sfContent.includes('shortTag'), false, `${storefrontFile} should not display simulation short tags`);
    assert.equal(sfContent.includes('非真实订单'), false, `${storefrontFile} should not show simulation disclaimer banner`);
  }
});

test('Agent and merchant deletion migration enforces role scope, self-delete protection, and order guards', () => {
  const m16Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/016_delete_agent_and_merchant.sql'),
    'utf8'
  );
  assert.match(m16Sql, /admin_delete_agent_team/);
  assert.match(m16Sql, /scoped_delete_merchant/);
  assert.match(m16Sql, /v_role <> 'super_admin'/);
  assert.match(m16Sql, /v_role = 'agent_admin'/);
  assert.match(m16Sql, /v_merchant\.owner_id = v_uid/);
  assert.match(m16Sql, /insert into public\.admin_audit_logs/);
});

test('Verified-order reviews enforcement: 018 removes test-review generator and restores NOT NULL order/buyer checks', () => {
  const m18Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/018_remove_dev_test_reviews.sql'),
    'utf8'
  );
  assert.match(m18Sql, /drop function if exists public\.generate_test_product_review/i);
  assert.match(m18Sql, /drop function if exists public\.clear_test_product_reviews/i);
  assert.match(m18Sql, /alter column order_id set not null/i);
  assert.match(m18Sql, /alter column buyer_id set not null/i);

  for (const file of [
    'src/services/reviewService.js',
    'src/pages/admin/AdminProductsPage.jsx',
    'src/pages/merchant/MerchantProductsPage.jsx',
    'src/pages/public/ProductDetailPage.jsx',
  ]) {
    const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.equal(content.includes('generateTestProductReview'), false, `${file} should not include generateTestProductReview`);
    assert.equal(content.includes('is_test_data'), false, `${file} should not reference is_test_data`);
  }
});

test('AdminCategoriesPage supports category editing modal and saveCategoryAdmin prevents circular self-parent', () => {
  const adminCategoriesJsx = fs.readFileSync(
    path.join(ROOT, 'src/pages/admin/AdminCategoriesPage.jsx'),
    'utf8'
  );
  assert.match(adminCategoriesJsx, /editingCategory/);
  assert.match(adminCategoriesJsx, /openEditModal/);
  assert.match(adminCategoriesJsx, /handleSaveEdit/);

  const adminServiceJs = fs.readFileSync(
    path.join(ROOT, 'src/services/adminService.js'),
    'utf8'
  );
  assert.match(adminServiceJs, /不可将分类的所属上级设为自身/);
});

test('Super Admin management suite covers product edit/delete, voucher edit/dates, buyer addresses/logins, analytics leaderboards, and login audit logs', () => {
  const adminServiceJs = fs.readFileSync(path.join(ROOT, 'src/services/adminService.js'), 'utf8');
  for (const fn of [
    'updateProductAdmin',
    'deleteProductAdmin',
    'fetchAllLoginLogsAdmin',
    'fetchBuyerLoginLogsAdmin',
    'todayOrderCount',
    'todayGmvMYR',
    'disputedAfterSalesCount',
    'merchantRankings',
    'topProducts',
  ]) {
    assert.ok(adminServiceJs.includes(fn), `adminService.js missing ${fn}`);
  }

  const voucherServiceJs = fs.readFileSync(path.join(ROOT, 'src/services/voucherService.js'), 'utf8');
  assert.match(voucherServiceJs, /starts_at/);
  assert.match(voucherServiceJs, /expires_at/);

  const productsPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminProductsPage.jsx'), 'utf8');
  assert.match(productsPage, /categoryFilter/);
  assert.match(productsPage, /openEditProduct/);
  assert.match(productsPage, /handleDeleteProduct/);

  const vouchersPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminVouchersPage.jsx'), 'utf8');
  assert.match(vouchersPage, /editingVoucher/);
  assert.match(vouchersPage, /starts_at/);
  assert.match(vouchersPage, /expires_at/);

  const buyersPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminBuyersPage.jsx'), 'utf8');
  assert.match(buyersPage, /saveBuyerAddressAdmin/);
  assert.match(buyersPage, /deleteBuyerAddressAdmin/);
  assert.match(buyersPage, /fetchBuyerLoginLogsAdmin/);

  const overviewPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminOverviewPage.jsx'), 'utf8');
  assert.match(overviewPage, /disputedAfterSalesCount/);
  assert.match(overviewPage, /todayOrderCount/);

  const analyticsPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminAnalyticsPage.jsx'), 'utf8');
  assert.match(analyticsPage, /merchantRankings/);
  assert.match(analyticsPage, /topProducts/);
  assert.match(analyticsPage, /handleExportSummaryCsv/);

  const logsPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminAuditLogsPage.jsx'), 'utf8');
  assert.match(logsPage, /fetchAllLoginLogsAdmin/);
  assert.match(logsPage, /ROLE_LABELS/);
});

test('Custom bank/QR payment gateway config and buyer payment slip proof upload flow are enforced', () => {
  const m19Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/019_manual_bank_payment_proofs.sql'),
    'utf8'
  );
  assert.match(m19Sql, /add column if not exists bank_name/i);
  assert.match(m19Sql, /add column if not exists account_number/i);
  assert.match(m19Sql, /add column if not exists account_holder/i);
  assert.match(m19Sql, /add column if not exists qr_code_url/i);
  assert.match(m19Sql, /insert into storage\.buckets[\s\S]*payment-proofs/i);
  assert.match(m19Sql, /submit_payment_proof/i);

  const finSvc = fs.readFileSync(path.join(ROOT, 'src/services/financeService.js'), 'utf8');
  assert.match(finSvc, /createCustomBankGatewayAdmin/);
  assert.match(finSvc, /uploadPaymentAssetFile/);
  assert.match(finSvc, /deletePaymentGatewayAdmin/);

  const gwTab = fs.readFileSync(
    path.join(ROOT, 'src/components/finance/AdminPaymentGatewaysTab.jsx'),
    'utf8'
  );
  assert.match(gwTab, /account_number/);
  assert.match(gwTab, /account_holder/);
  assert.match(gwTab, /qr_code_url/);

  const payPage = fs.readFileSync(path.join(ROOT, 'src/pages/public/PaymentPage.jsx'), 'utf8');
  assert.match(payPage, /handleUploadSlip/);
  assert.match(payPage, /proofUrl/);

  const reviewTab = fs.readFileSync(
    path.join(ROOT, 'src/components/finance/AdminPaymentsReviewTab.jsx'),
    'utf8'
  );
  assert.match(reviewTab, /previewProof/);
  assert.match(reviewTab, /tx\.proof_url/);
});

test('Order automation closed-loop, partial cart checkout, and trilingual (ZH/EN/BM) coverage are enforced', () => {
  const m20Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/020_automation_loop_and_partial_checkout.sql'),
    'utf8'
  );
  assert.match(m20Sql, /p_cart_item_ids uuid\[\] default null/i);
  assert.match(m20Sql, /run_marketplace_order_automation/i);
  assert.match(m20Sql, /get_automation_candidates_summary/i);
  assert.match(m20Sql, /pg_cron/i);
  assert.match(m20Sql, /settle_order_financials/i);

  const cartCtx = fs.readFileSync(path.join(ROOT, 'src/contexts/CartContext.jsx'), 'utf8');
  assert.match(cartCtx, /selectedCartItemIds/);
  assert.match(cartCtx, /toggleSelectMerchant/);
  assert.match(cartCtx, /toggleSelectAll/);

  const cartPage = fs.readFileSync(path.join(ROOT, 'src/pages/public/CartPage.jsx'), 'utf8');
  assert.match(cartPage, /freeShippingGap/);
  assert.match(cartPage, /selectedSubtotalMYR/);

  const adminOrders = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminOrdersPage.jsx'), 'utf8');
  assert.match(adminOrders, /runOrderAutomationAdmin/);
  assert.match(adminOrders, /fetchOrderAutomationSummaryAdmin/);

  const langCtx = fs.readFileSync(path.join(ROOT, 'src/contexts/LanguageContext.jsx'), 'utf8');
  assert.match(langCtx, /CATEGORY_TRANSLATIONS/);
  assert.match(langCtx, /ORDER_STATUS_I18N/);
  assert.match(langCtx, /PAYMENT_STATUS_I18N/);
  assert.match(langCtx, /beauty-cosmetics/);
  assert.match(langCtx, /menswear/);
  assert.match(langCtx, /womenswear/);
  assert.match(langCtx, /kids-clothing/);
  assert.match(langCtx, /baby-products/);
  assert.match(langCtx, /sports-equipment/);
  assert.match(langCtx, /office-supplies/);
});

test('Full-site audit regression: storage buckets, voucher preview, CSV enum, auth/cart/UI fixes, and migration 021 hardening', () => {
  const svcDir = path.join(ROOT, 'src/services');
  for (const fname of fs.readdirSync(svcDir)) {
    if (!fname.endsWith('.js')) continue;
    const body = fs.readFileSync(path.join(svcDir, fname), 'utf8');
    assert.equal(
      body.includes("'merchant-assets'") || body.includes('"merchant-assets"'),
      false,
      `src/services/${fname} must not reference non-existent storage bucket 'merchant-assets'`
    );
  }

  const voucherSvc = fs.readFileSync(path.join(ROOT, 'src/services/voucherService.js'), 'utf8');
  assert.match(voucherSvc, /starts_at:\s*normalizeDate\(payload\.starts_at\)\s*\|\|\s*new Date\(\)\.toISOString\(\)/);
  assert.match(voucherSvc, /voucher_category === 'free_shipping'/);

  const csvSvc = fs.readFileSync(path.join(ROOT, 'src/services/csvProductService.js'), 'utf8');
  assert.match(csvSvc, /'archived'/);
  assert.equal(csvSvc.includes("['active', 'draft', 'inactive']"), false);

  const authCtx = fs.readFileSync(path.join(ROOT, 'src/contexts/AuthContext.jsx'), 'utf8');
  assert.match(authCtx, /hydratedUserIdRef/);

  const cartCtx = fs.readFileSync(path.join(ROOT, 'src/contexts/CartContext.jsx'), 'utf8');
  assert.match(cartCtx, /selectOnlyItem/);
  assert.match(cartCtx, /i\.id === itemKey \|\| i\.product_id === itemKey/);

  const pdp = fs.readFileSync(path.join(ROOT, 'src/pages/public/ProductDetailPage.jsx'), 'utf8');
  assert.match(pdp, /t\('addedToCart'\)/);

  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /<ErrorBoundary>/);
  assert.match(appJsx, /path="after-sales"/);

  const m21Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/021_post_audit_db_hardening.sql'),
    'utf8'
  );
  assert.match(m21Sql, /v_agent_admin, 'settlement', v_fin\.agent_commission_myr, v_wallet\.balance_myr/);
  assert.equal(m21Sql.includes('v_wallet.balance_after_myr'), false);
  assert.match(m21Sql, /update public\.product_variants/);
  assert.match(m21Sql, /c\.status <> 'closed'/);
  assert.match(m21Sql, /v_tx\.status in \('expired', 'refunded'\)/);
});

test('Wallet top-up mirrors checkout payment gateways, bank/QR card, and transfer slip upload/review', () => {
  const walletPanel = fs.readFileSync(
    path.join(ROOT, 'src/components/wallet/WalletCenterPanel.jsx'),
    'utf8'
  );
  assert.match(walletPanel, /fetchPaymentGatewayConfigs/);
  assert.match(walletPanel, /EXCLUDED_TOPUP_CODES = new Set\(\['wallet', 'cod'\]\)/);
  assert.match(walletPanel, /PAYMENT_BADGE_MAP/);
  assert.match(walletPanel, /uploadPaymentAssetFile/);
  assert.match(walletPanel, /handleCopyAccount/);
  assert.match(walletPanel, /selectedGateway\.qr_code_url/);

  const adminFinance = fs.readFileSync(
    path.join(ROOT, 'src/pages/admin/AdminFinancePage.jsx'),
    'utf8'
  );
  assert.match(adminFinance, /extractTopupProof/);
  assert.match(adminFinance, /previewProof/);
  assert.match(adminFinance, /getGatewayLabel/);

  const m22Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/022_wallet_topup_proof_url.sql'),
    'utf8'
  );
  assert.match(m22Sql, /add column if not exists proof_url text/i);
  assert.match(m22Sql, /p_proof_url text default null/i);
});

test('System settings shipping carriers support full create, edit, toggle, and delete lifecycle', () => {
  const logSvc = fs.readFileSync(path.join(ROOT, 'src/services/logisticsService.js'), 'utf8');
  assert.match(logSvc, /export async function createShippingCarrierAdmin/);
  assert.match(logSvc, /export async function updateShippingCarrierAdmin/);
  assert.match(logSvc, /export async function deleteShippingCarrierAdmin/);

  const carriersTab = fs.readFileSync(
    path.join(ROOT, 'src/components/admin/AdminShippingCarriersTab.jsx'),
    'utf8'
  );
  assert.match(carriersTab, /openCreateModal/);
  assert.match(carriersTab, /openEditModal/);
  assert.match(carriersTab, /handleDelete/);
  assert.match(carriersTab, /handleToggleEnabled/);
});

test('Integrated admin order review/status/payout and independent dual wallets (recharge vs earnings) are enforced', () => {
  const m26Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/026_integrated_order_payout_and_dual_wallets.sql'),
    'utf8'
  );
  assert.match(m26Sql, /add column if not exists earnings_balance_myr/i);
  assert.match(m26Sql, /add column if not exists earnings_frozen_myr/i);
  assert.match(m26Sql, /add column if not exists total_earnings_myr/i);
  assert.match(m26Sql, /add column if not exists wallet_bucket/i);
  assert.match(m26Sql, /v_wallet\.earnings_balance_myr < v_amt/);
  assert.match(m26Sql, /create or replace function public\.spend_sourcing_wallet/i);
  assert.match(m26Sql, /p_action = 'complete_and_settle'/);
  assert.match(m26Sql, /earnings_balance_myr = earnings_balance_myr \+ v_fin\.merchant_net_myr/);

  const sourcingPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingCatalogPage.jsx'),
    'utf8'
  );
  assert.match(sourcingPage, /进货充值钱包/);
  assert.match(sourcingPage, /earnings_balance_myr/);

  const adminOrders = fs.readFileSync(
    path.join(ROOT, 'src/pages/admin/AdminOrdersPage.jsx'),
    'utf8'
  );
  assert.match(adminOrders, /completeAndSettleOrderAdmin/);
  assert.match(adminOrders, /审核完成订单并下发款项给卖家/);
  assert.match(adminOrders, /审核通过并保存状态\/物流/);

  const walletPanel = fs.readFileSync(
    path.join(ROOT, 'src/components/wallet/WalletCenterPanel.jsx'),
    'utf8'
  );
  assert.match(walletPanel, /earnings_balance_myr/);
  assert.match(walletPanel, /不可提现/);
  assert.match(walletPanel, /resolveWalletBucket/);

  const adjustModal = fs.readFileSync(
    path.join(ROOT, 'src/components/admin/AdminWalletAdjustModal.jsx'),
    'utf8'
  );
  assert.match(adjustModal, /walletBucket/);
  assert.match(adjustModal, /进货充值钱包/);
  assert.match(adjustModal, /卖货收益钱包/);

  const homePage = fs.readFileSync(path.join(ROOT, 'src/pages/public/HomePage.jsx'), 'utf8');
  assert.match(homePage, /to=\{canAccessSourcing \? '\/sourcing' : '\/login'\}/);
  assert.match(homePage, /商家供货中心 · 选品库/);

  const dashLayout = fs.readFileSync(
    path.join(ROOT, 'src/components/layout/DashboardLayout.jsx'),
    'utf8'
  );
  assert.match(dashLayout, /to="\/sourcing"/);
});

test('MerchantOrdersPage is strictly read-only and migration 027 restricts order updates to super_admin', () => {
  const merchantOrdersSrc = fs.readFileSync(
    path.join(ROOT, 'src/pages/merchant/MerchantOrdersPage.jsx'),
    'utf8'
  );
  assert.equal(merchantOrdersSrc.includes('updateMerchantOrderStatus'), false);
  assert.equal(merchantOrdersSrc.includes('batchShipMerchantOrdersViaRpc'), false);
  assert.match(merchantOrdersSrc, /orderCategories/);

  const m27Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/027_merchant_orders_readonly.sql'),
    'utf8'
  );
  assert.match(m27Sql, /drop policy if exists "orders_merchant_or_super_admin_update"/i);
  assert.match(m27Sql, /create policy "orders_super_admin_only_update"/i);
  assert.match(m27Sql, /public\.get_my_role\(\) = 'super_admin'/i);
  assert.match(m27Sql, /create or replace function public\.merchant_batch_ship_orders/i);
});

test('Sourcing catalog supports unlimited stock without requiring stock entry or deducting catalog stock', () => {
  const m28Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/028_sourcing_unlimited_stock.sql'),
    'utf8'
  );
  assert.match(m28Sql, /create or replace function public\.save_sourcing_product_variants/i);
  assert.match(m28Sql, /create or replace function public\.purchase_sourcing_products/i);
  assert.equal(/v_source_variant\.stock_qty < v_quantity/i.test(m28Sql), false);
  assert.equal(/update public\.sourcing_product_variants\s+set stock_qty = stock_qty -/i.test(m28Sql), false);
  assert.match(m28Sql, /v_wallet\.balance_myr < v_total/i);

  const catalogPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingCatalogPage.jsx'),
    'utf8'
  );
  assert.equal(catalogPage.includes('该规格库存'), false);
  assert.equal(catalogPage.includes('该规格暂无库存'), false);

  const detailPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingProductDetailPage.jsx'),
    'utf8'
  );
  assert.equal(detailPage.includes('该规格暂时缺货'), false);
  assert.match(detailPage, /现货充足/);
});

test('Migration 029 enforces DB-level merchant product insert/stock protection, and App uses lazy route splitting with SEO metadata', () => {
  const m29Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/029_merchant_product_stock_guard_and_ledger_recalibration.sql'),
    'utf8'
  );
  assert.match(m29Sql, /create policy "products_super_admin_only_insert"/i);
  assert.match(m29Sql, /trg_protect_product_stock_from_merchant/i);
  assert.match(m29Sql, /trg_protect_variant_stock_from_merchant/i);

  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /Suspense/);
  assert.match(appJsx, /lazy\(\(\) => import\(/);

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /rel="icon"/);
  assert.match(indexHtml, /property="og:title"/);
  assert.match(indexHtml, /https:\/\/myyoupin\.com\//);
  assert.equal(fs.existsSync(path.join(ROOT, 'public/favicon.svg')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public/robots.txt')), true);

  const sourcingSvc = fs.readFileSync(path.join(ROOT, 'src/services/sourcingService.js'), 'utf8');
  assert.match(sourcingSvc, /downloadSourcingImportTemplateCSV/);
  assert.match(sourcingSvc, /importSourcingProductsFromCSV/);
});

test('Agent Admin can manage team merchant orders with strict team isolation (migration 030 + AgentOrdersPage)', () => {
  const m30Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/030_agent_admin_order_management.sql'),
    'utf8'
  );
  assert.match(m30Sql, /v_role not in \('super_admin', 'agent_admin'\)/);
  assert.match(m30Sql, /v_order\.agent_team_id is distinct from v_my_team_id/);
  assert.match(m30Sql, /create or replace function public\.admin_process_order/i);
  assert.match(m30Sql, /create or replace function public\.settle_order_financials/i);
  assert.match(m30Sql, /create or replace function public\.admin_verify_payment_transaction/i);
  assert.match(m30Sql, /o\.agent_team_id = public\.get_my_agent_team_id\(\)/);
  assert.match(m30Sql, /该合并收款单包含其他团队商家订单/);

  const agentOrders = fs.readFileSync(
    path.join(ROOT, 'src/pages/agent/AgentOrdersPage.jsx'),
    'utf8'
  );
  assert.match(agentOrders, /processOrderAdmin/);
  assert.match(agentOrders, /completeAndSettleOrderAdmin/);
  assert.match(agentOrders, /verifyPaymentTransactionAdmin/);
  assert.match(agentOrders, /审核完成订单并下发款项给卖家/);
  assert.match(agentOrders, /审核通过并保存状态\/物流/);

  const finPanel = fs.readFileSync(
    path.join(ROOT, 'src/components/finance/OrderFinancialsPanel.jsx'),
    'utf8'
  );
  assert.match(finPanel, /role === 'super_admin' \|\| role === 'agent_admin'/);
});

test('Sourcing catalog cards, variant selector, cart rows, and detail page display product/variant SKU', () => {
  const catalogPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingCatalogPage.jsx'),
    'utf8'
  );
  assert.match(catalogPage, /const displaySku = selectedVariant\?\.sku\?\.trim\(\) \|\| product\.sku\?\.trim\(\) \|\| ''/);
  assert.match(catalogPage, /SKU: \{displaySku \|\| '未设置'\}/);
  assert.match(catalogPage, /const itemSku = variant\?\.sku\?\.trim\(\) \|\| product\?\.sku\?\.trim\(\) \|\| ''/);
  assert.match(catalogPage, /SKU: \{itemSku\}/);

  const detailPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingProductDetailPage.jsx'),
    'utf8'
  );
  assert.match(detailPage, /SKU: \{effectiveSku \|\| '未设置'\}/);
  assert.match(detailPage, /SKU: \{itemSku \|\| '未设置'\}/);
  assert.equal(detailPage.includes('/merchant/products'), false);
});

test('Merchant /merchant/products and /merchant/promotions pages are hidden from sidebar navigation and redirect to /merchant', () => {
  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.equal(appJsx.includes("to: '/merchant/products'"), false);
  assert.equal(appJsx.includes("to: '/merchant/promotions'"), false);
  assert.match(appJsx, /<Route path="products" element=\{<Navigate to="\/merchant" replace \/>\} \/>/);
  assert.match(appJsx, /<Route path="products\/\*" element=\{<Navigate to="\/merchant" replace \/>\} \/>/);
  assert.match(appJsx, /<Route path="promotions" element=\{<Navigate to="\/merchant" replace \/>\} \/>/);
  assert.match(appJsx, /<Route path="promotions\/\*" element=\{<Navigate to="\/merchant" replace \/>\} \/>/);
});

test('Agent Admin can review team merchant topups and withdrawals with strict team isolation and anti-self-approval (migration 032)', () => {
  const m32Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/032_agent_admin_topup_withdrawal_review.sql'),
    'utf8'
  );
  assert.match(m32Sql, /create policy "wallet_topups_select_own_or_admin"/i);
  assert.match(m32Sql, /create policy "wallet_withdrawals_select_own_or_admin"/i);
  assert.match(m32Sql, /create or replace function public\.admin_review_wallet_topup/i);
  assert.match(m32Sql, /create or replace function public\.admin_review_wallet_withdrawal/i);
  assert.match(m32Sql, /代理管理员不可审核自己的充值申请/);
  assert.match(m32Sql, /代理管理员不可审核自己的提现申请/);
  assert.match(m32Sql, /代理管理员仅可审核本团队旗下商家的充值申请/);
  assert.match(m32Sql, /代理管理员仅可审核本团队旗下商家的提现申请/);

  const agentSvc = fs.readFileSync(path.join(ROOT, 'src/services/agentService.js'), 'utf8');
  assert.match(agentSvc, /export async function fetchTeamMerchantTopups/);
  assert.match(agentSvc, /export async function fetchTeamMerchantWithdrawals/);
  assert.match(agentSvc, /export async function reviewTeamTopup/);
  assert.match(agentSvc, /export async function reviewTeamWithdrawal/);

  const agentFin = fs.readFileSync(path.join(ROOT, 'src/pages/agent/AgentFinancePage.jsx'), 'utf8');
  assert.match(agentFin, /reviewTeamTopup/);
  assert.match(agentFin, /reviewTeamWithdrawal/);
  assert.match(agentFin, /团队充值审核/);
  assert.match(agentFin, /团队提现审核/);
  assert.match(agentFin, /查看转账截图/);
});

test('Homepage, Navbar, and Login page provide independent Buyer Login and Seller Login options', () => {
  const navbar = fs.readFileSync(path.join(ROOT, 'src/components/layout/Navbar.jsx'), 'utf8');
  assert.match(navbar, /to="\/login\?portal=buyer"/);
  assert.match(navbar, /to="\/login\?portal=merchant"/);
  assert.match(navbar, /t\('buyerLogin'\)/);
  assert.match(navbar, /t\('sellerLogin'\)/);

  const homePage = fs.readFileSync(path.join(ROOT, 'src/pages/public/HomePage.jsx'), 'utf8');
  assert.match(homePage, /to="\/login\?portal=buyer"/);
  assert.match(homePage, /to="\/login\?portal=merchant"/);
  assert.match(homePage, /买家专属通道/);
  assert.match(homePage, /商家 \/ 代理工作台/);

  const loginPage = fs.readFileSync(path.join(ROOT, 'src/pages/auth/BuyerLoginPage.jsx'), 'utf8');
  assert.match(loginPage, /handleSwitchPortal\('buyer'\)/);
  assert.match(loginPage, /handleSwitchPortal\('merchant'\)/);
  assert.match(loginPage, /卖家 \/ 商家工作台登录/);
  assert.match(loginPage, /买家账号登录/);
});

test('Sourcing catalog supports price, margin, SKU, newest, and seeded random sorting', () => {
  const sample = [
    { id: 'p1', sku: 'SP-0010', original_price_myr: 50, suggested_sale_price_myr: 90, created_at: '2026-01-01T00:00:00Z' },
    { id: 'p2', sku: 'SP-0002', original_price_myr: 15, suggested_sale_price_myr: 80, created_at: '2026-01-03T00:00:00Z' },
    { id: 'p3', sku: 'SP-0001', original_price_myr: 30, suggested_sale_price_myr: 45, created_at: '2026-01-02T00:00:00Z' },
  ];

  assert.deepEqual(sortSourcingProducts(sample, 'price_asc').map((p) => p.id), ['p2', 'p3', 'p1']);
  assert.deepEqual(sortSourcingProducts(sample, 'price_desc').map((p) => p.id), ['p1', 'p3', 'p2']);
  assert.deepEqual(sortSourcingProducts(sample, 'suggested_asc').map((p) => p.id), ['p3', 'p2', 'p1']);
  assert.deepEqual(sortSourcingProducts(sample, 'suggested_desc').map((p) => p.id), ['p1', 'p2', 'p3']);
  assert.deepEqual(sortSourcingProducts(sample, 'margin_desc').map((p) => p.id), ['p2', 'p1', 'p3']);
  assert.deepEqual(sortSourcingProducts(sample, 'sku_asc').map((p) => p.id), ['p3', 'p2', 'p1']);
  assert.deepEqual(sortSourcingProducts(sample, 'newest').map((p) => p.id), ['p2', 'p3', 'p1']);

  const randA = sortSourcingProducts(sample, 'random', 42).map((p) => p.id);
  const randASame = sortSourcingProducts(sample, 'random', 42).map((p) => p.id);
  assert.deepEqual(randA, randASame);
  assert.equal(randA.length, 3);

  const catalogPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingCatalogPage.jsx'),
    'utf8'
  );
  assert.match(catalogPage, /SOURCING_SORT_OPTIONS/);
  assert.match(catalogPage, /useState\('price_asc'\)/);
  assert.match(catalogPage, /handleRandomShuffle/);
  assert.match(catalogPage, /随机换一批/);
});

test('Migration 033 simplifies categories into 10 clean flat top-level categories without losing products', () => {
  const m33Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/033_simplify_product_categories.sql'),
    'utf8'
  );
  for (const slug of [
    'nanyang-food',
    'electronics',
    'smartwatches',
    'gadget-acesories',
    'kitchen',
    'home-living',
    'beauty-cosmetics',
    'menswear',
    'womenswear',
    'fashion',
  ]) {
    assert.ok(m33Sql.includes(`'${slug}'`), `033 migration missing ${slug}`);
  }
  assert.match(m33Sql, /update public\.products p/i);
  assert.match(m33Sql, /update public\.sourcing_products sp/i);
  assert.match(m33Sql, /delete from public\.categories/i);
});

test('Migration 034 keeps exact 9 curated categories and adds safe delete_sourcing_product RPC + UI', () => {
  const m34Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/034_curated_nine_categories_and_sourcing_delete.sql'),
    'utf8'
  );
  for (const slug of [
    'beauty-cosmetics',
    'nanyang-food',
    'womenswear',
    'menswear',
    'kids-clothing',
    'baby-products',
    'sports-equipment',
    'office-supplies',
    'home-living',
  ]) {
    assert.ok(m34Sql.includes(`'${slug}'`), `034 migration missing ${slug}`);
  }
  assert.match(m34Sql, /create or replace function public\.delete_sourcing_product/i);
  assert.match(m34Sql, /set_config\('app\.allow_sourcing_purchase', 'true', true\)/i);
  assert.match(m34Sql, /v_role not in \('super_admin', 'agent_admin'\)/i);

  const sourcingSvc = fs.readFileSync(path.join(ROOT, 'src/services/sourcingService.js'), 'utf8');
  assert.match(sourcingSvc, /export async function deleteSourcingProduct/);

  const catalogPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingCatalogPage.jsx'),
    'utf8'
  );
  assert.match(catalogPage, /handleDeleteProduct/);
  assert.match(catalogPage, /deleteSourcingProduct/);

  const detailPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingProductDetailPage.jsx'),
    'utf8'
  );
  assert.match(detailPage, /deleteSourcingProduct/);
  assert.match(detailPage, /删除此选品/);
});

test('Sourcing variant SKU auto-generates Office-0015A, Office-0015B, ... from base SKU', () => {
  assert.equal(buildVariantSku('Office-0015', 0), 'Office-0015A');
  assert.equal(buildVariantSku('Office-0015', 1), 'Office-0015B');
  assert.equal(buildVariantSku('Office-0015', 25), 'Office-0015Z');
  assert.equal(buildVariantSku('Office-0015', 26), 'Office-0015AA');

  // Typing base SKU populates blank/auto variant SKUs while preserving custom SKUs
  const synced = syncVariantSkusOnBaseChange(
    [{ sku: '' }, { sku: 'CUSTOM-99' }],
    '',
    'Office-0015'
  );
  assert.deepEqual(synced.map((v) => v.sku), ['Office-0015A', 'CUSTOM-99']);

  // Editing base SKU updates previously auto-generated variant SKUs
  const updated = syncVariantSkusOnBaseChange(
    [{ sku: 'Office-0015A' }, { sku: 'Office-0015B' }, { sku: 'CUSTOM-99' }],
    'Office-0015',
    'Office-0016'
  );
  assert.deepEqual(updated.map((v) => v.sku), ['Office-0016A', 'Office-0016B', 'CUSTOM-99']);

  // Adding a new variant assigns next letter
  assert.equal(
    getNextAutoVariantSku('Office-0015', [{ sku: 'Office-0015A' }, { sku: 'Office-0015B' }]),
    'Office-0015C'
  );

  // Removing a middle variant cleanly re-sequences remaining auto-generated SKUs
  const afterRemove = removeVariantWithSkuSync(
    [{ sku: 'Office-0015A' }, { sku: 'Office-0015B' }, { sku: 'Office-0015C' }],
    1,
    'Office-0015'
  );
  assert.deepEqual(afterRemove.map((v) => v.sku), ['Office-0015A', 'Office-0015B']);

  const catalogPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingCatalogPage.jsx'),
    'utf8'
  );
  assert.match(catalogPage, /copyFirstVariantPricesTo/);
  assert.match(catalogPage, /同规格 #1 价格/);
  assert.match(catalogPage, /全部套用规格 #1 价格/);
});

test('Migration 035: home-living subdivided into 6 level-2 subcategories and parent filter includes descendants', () => {
  const m35Sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/035_subdivide_home_living_categories.sql'),
    'utf8'
  );
  for (const slug of [
    'home-mattress-sofa',
    'home-bedding-pillows',
    'home-carpets-rugs',
    'home-kitchenware',
    'home-gadgets-appliances',
    'home-daily-care',
  ]) {
    assert.ok(m35Sql.includes(`'${slug}'`), `035 migration missing ${slug}`);
  }

  const langSrc = fs.readFileSync(path.join(ROOT, 'src/contexts/LanguageContext.jsx'), 'utf8');
  for (const slug of [
    'home-mattress-sofa',
    'home-bedding-pillows',
    'home-carpets-rugs',
    'home-kitchenware',
    'home-gadgets-appliances',
    'home-daily-care',
  ]) {
    assert.ok(langSrc.includes(`'${slug}'`), `LanguageContext missing translation for ${slug}`);
  }

  const sampleCats = [
    { id: 'home', parent_id: null, name: '生活用品', sort_order: 9 },
    { id: 'home-k', parent_id: 'home', name: '厨房与餐具', sort_order: 4 },
    { id: 'home-g', parent_id: 'home', name: '数码与小家电', sort_order: 5 },
    { id: 'men', parent_id: null, name: '男装', sort_order: 4 },
  ];
  const homeSet = getDescendantCategoryIds('home', sampleCats);
  assert.equal(homeSet.has('home'), true);
  assert.equal(homeSet.has('home-k'), true);
  assert.equal(homeSet.has('home-g'), true);
  assert.equal(homeSet.has('men'), false);
  assert.equal(getCategoryLabel(sampleCats[1], sampleCats), '生活用品 / 厨房与餐具');
});
