import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Migration 041 enables super_admin Q&A/merchant chat replies and proxy sourcing purchases', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/041_super_admin_qna_and_sourcing_proxy.sql'),
    'utf8'
  );

  // 1. product_questions RLS allows super_admin & merchant
  assert.match(sql, /create policy "product_questions_reply_update"[\s\S]*with check/i);
  assert.match(sql, /get_my_role\(\)\s*=\s*'super_admin'/i);

  // 2. buyer_merchant support chat allows super_admin to reply as merchant safely
  assert.match(sql, /create or replace function public\.support_message_before_insert/i);
  assert.match(sql, /create or replace function public\.handle_new_support_message/i);
  assert.match(sql, /v_role = 'super_admin' and new\.sender_role = 'merchant'/i);
  assert.match(sql, /v_conv_type = 'buyer_merchant'/i);

  // 3. purchase_sourcing_products supports p_target_merchant_id for super_admin only
  assert.match(sql, /drop function if exists public\.purchase_sourcing_products\(jsonb, uuid\)/i);
  assert.match(
    sql,
    /create or replace function public\.purchase_sourcing_products\([\s\S]*p_target_merchant_id uuid default null/i
  );
  assert.match(sql, /v_role not in \('merchant', 'super_admin'\)/i);
  assert.match(sql, /仅网站总管理可代其他商家进货/);
  assert.match(sql, /where user_id = v_wallet_owner_id[\s\S]*for update/i);
  assert.match(sql, /insert into public\.admin_audit_logs/i);
  assert.match(sql, /admin_proxy_sourcing_purchase/);
  assert.match(sql, /purchased_by/);
});

test('Super Admin UI supports replying to buyer Q&A, reviews, and buyer-merchant chats for merchants', () => {
  const adminService = fs.readFileSync(path.join(ROOT, 'src/services/adminService.js'), 'utf8');
  assert.match(adminService, /export async function answerQuestionAdmin/);
  assert.match(adminService, /export async function replyReviewAdmin/);

  const adminProducts = fs.readFileSync(
    path.join(ROOT, 'src/pages/admin/AdminProductsPage.jsx'),
    'utf8'
  );
  assert.match(adminProducts, /handleAnswerQuestion/);
  assert.match(adminProducts, /handleReplyReview/);
  assert.match(adminProducts, /代商家发布回复/);
  assert.match(adminProducts, /unansweredQnaOnly/);

  const qnaSection = fs.readFileSync(
    path.join(ROOT, 'src/components/storefront/ProductQnaSection.jsx'),
    'utf8'
  );
  assert.match(qnaSection, /profile\?\.role === 'super_admin'/);
  assert.match(qnaSection, /修改回复/);

  const adminSupport = fs.readFileSync(
    path.join(ROOT, 'src/pages/admin/AdminSupportPage.jsx'),
    'utf8'
  );
  assert.match(adminSupport, /replyAsMerchant/);
  assert.match(adminSupport, /senderRole: 'merchant'/);
});

test('Super Admin UI supports proxy sourcing purchases on behalf of any active merchant', () => {
  const sourcingService = fs.readFileSync(
    path.join(ROOT, 'src/services/sourcingService.js'),
    'utf8'
  );
  assert.match(sourcingService, /export async function fetchActiveMerchantsForSourcingProxy/);
  assert.match(sourcingService, /p_target_merchant_id/);
  assert.equal(/\.from\('wallets'\)\s*\.update/i.test(sourcingService), false);

  const catalogPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingCatalogPage.jsx'),
    'utf8'
  );
  assert.match(catalogPage, /isSuperAdmin = role === ROLES\.SUPER_ADMIN/);
  assert.match(catalogPage, /canPurchase = isMerchant \|\| isSuperAdmin/);
  assert.match(catalogPage, /代卖家选品库进货/);
  assert.match(catalogPage, /selectedProxyMerchant\.id/);

  const detailPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/sourcing/SourcingProductDetailPage.jsx'),
    'utf8'
  );
  assert.match(detailPage, /isSuperAdmin = role === ROLES\.SUPER_ADMIN/);
  assert.match(detailPage, /canPurchase = isMerchant \|\| isSuperAdmin/);
  assert.match(detailPage, /立即代商家采购/);
  assert.match(detailPage, /selectedProxyMerchant\.id/);

  const merchantsPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/admin/AdminMerchantsPage.jsx'),
    'utf8'
  );
  assert.match(merchantsPage, /\/sourcing\?merchantId=/);
  assert.match(merchantsPage, /代进货/);

  assert.match(catalogPage, /ProxyMerchantSelector/);
  assert.match(detailPage, /ProxyMerchantSelector/);
});

test('ProxyMerchantSelector filters merchants by store name, owner name, email, and phone', () => {
  const selectorSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/sourcing/ProxyMerchantSelector.jsx'),
    'utf8'
  );
  assert.match(selectorSrc, /export function filterProxyMerchants/);
  assert.match(selectorSrc, /搜索店铺名、卖家姓名、邮箱或手机号/);
  assert.match(selectorSrc, /m\.store_name/);
  assert.match(selectorSrc, /m\.profiles\?\.email/);
  assert.match(selectorSrc, /m\.profiles\?\.phone/);
});
