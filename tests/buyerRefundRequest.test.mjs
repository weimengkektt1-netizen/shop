import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Migration 047 routes buyer refund requests directly to admin review and notifies admins', () => {
  const sql = read('supabase/migrations/047_buyer_refund_admin_review.sql');
  assert.match(sql, /create or replace function public\.submit_after_sales_request/);
  assert.match(sql, /p_direct_to_admin boolean default true/);
  assert.match(sql, /if v_clean_reason = '' then/);
  assert.match(sql, /'disputed_admin'/);
  assert.match(sql, /新买家退款审核申请：/);
  assert.match(sql, /create or replace function public\.execute_after_sales_refund/);
  assert.match(sql, /earnings_balance_myr/);
  assert.match(sql, /create or replace function public\.admin_resolve_after_sales/);
  assert.match(sql, /退款申请已审核通过：/);
});

test('BuyerOrdersPage, BuyerOrderDetailPage, and BuyerRefundRequestModal allow submitting refund with required reason to admin', () => {
  const ordersPage = read('src/pages/buyer/BuyerOrdersPage.jsx');
  assert.match(ordersPage, /BuyerRefundRequestModal/);
  assert.match(ordersPage, /申请退款/);
  assert.match(ordersPage, /canApplyRefund/);

  const modal = read('src/components/buyer/BuyerRefundRequestModal.jsx');
  assert.match(modal, /directToAdmin: true/);
  assert.match(modal, /trimmedDesc\.length < 2/);
  assert.match(modal, /提交给管理员审核/);

  const detailPage = read('src/pages/buyer/BuyerOrderDetailPage.jsx');
  assert.match(detailPage, /申请退款 \/ 售后/);
  assert.match(detailPage, /directToAdmin: true/);
  assert.match(detailPage, /提交给管理员审核/);

  const adminPage = read('src/pages/admin/AdminAfterSalesPage.jsx');
  assert.match(adminPage, /退款审核与售后仲裁中心/);
  assert.match(adminPage, /待管理员审核（退款\/仲裁）/);
  assert.match(adminPage, /审核通过并退款入买家钱包/);
});
