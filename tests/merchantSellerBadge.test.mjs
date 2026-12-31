import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { SELLER_BADGES, SELLER_BADGE_LABELS } from '../src/lib/constants.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('SELLER_BADGES defines standard (普通卖家) and verified (认证卖家)', () => {
  assert.equal(SELLER_BADGES.STANDARD, 'standard');
  assert.equal(SELLER_BADGES.VERIFIED, 'verified');
  assert.equal(SELLER_BADGE_LABELS.standard, '普通卖家');
  assert.equal(SELLER_BADGE_LABELS.verified, '认证卖家');
});

test('Migration 046 adds seller_badge column and blocks non-super_admin tampering', () => {
  const sql = read('supabase/migrations/046_merchant_seller_badge.sql');
  assert.match(sql, /add column if not exists seller_badge text not null default 'standard'/);
  assert.match(sql, /check \(seller_badge in \('standard', 'verified'\)\)/);
  assert.match(sql, /create trigger trg_protect_merchant_seller_badge/);
  assert.match(sql, /public\.get_my_role\(\) <> 'super_admin'/);
});

test('AdminMerchantsPage supports filtering, quick inline edit, and modal edit for seller_badge', () => {
  const page = read('src/pages/admin/AdminMerchantsPage.jsx');
  assert.match(page, /updateMerchantSellerBadgeAdmin/);
  assert.match(page, /handleQuickBadgeChange/);
  assert.match(page, /seller_badge/);
  assert.match(page, /普通卖家/);
  assert.match(page, /认证卖家/);

  const adminSvc = read('src/services/adminService.js');
  assert.match(adminSvc, /export async function updateMerchantSellerBadgeAdmin/);
  assert.match(adminSvc, /updateBody\.seller_badge/);
});

test('Seller badge syncs across merchant account header, dashboard, profile, and public storefront', () => {
  assert.match(read('src/components/layout/DashboardLayout.jsx'), /<SellerBadge value=\{merchantInfo\.seller_badge\}/);
  assert.match(read('src/components/layout/Navbar.jsx'), /<SellerBadge value=\{merchantInfo\.seller_badge\}/);
  assert.match(read('src/pages/merchant/MerchantOverviewPage.jsx'), /<SellerBadge value=\{merchantInfo\.seller_badge\}/);
  assert.match(read('src/pages/merchant/StoreProfilePage.jsx'), /<SellerBadge value=\{merchantInfo\?\.seller_badge\}/);
  assert.match(read('src/pages/public/StoreDetailPage.jsx'), /<SellerBadge value=\{merchant\.seller_badge\}/);
  assert.match(read('src/pages/public/ProductDetailPage.jsx'), /<SellerBadge value=\{merchant\.seller_badge\}/);
  assert.match(read('src/services/catalogService.js'), /seller_badge/);
});
