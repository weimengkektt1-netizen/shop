import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isAdminAfterSalesRefunded,
  filterAdminAfterSalesRequests,
} from '../src/lib/afterSalesFilters.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('AdminAfterSalesPage filters out already-refunded orders so the window stays focused on refund reviews', () => {
  const sample = [
    {
      id: '1',
      rma_number: 'RMA-001',
      status: 'disputed_admin',
      reason: '拍错了',
      orders: { order_number: 'MY-001', payment_status: 'paid', order_status: 'processing' },
    },
    {
      id: '2',
      rma_number: 'RMA-002',
      status: 'disputed_admin',
      reason: '已退款但残留工单',
      orders: { order_number: 'MY-002', payment_status: 'refunded', order_status: 'refunded' },
    },
    {
      id: '3',
      rma_number: 'RMA-003',
      status: 'resolved_refunded',
      reason: '已完成退款',
      orders: { order_number: 'MY-003', payment_status: 'paid', order_status: 'processing' },
    },
    {
      id: '4',
      rma_number: 'RMA-004',
      status: 'disputed_admin',
      reason: '等待退款审核',
      orders: { order_number: 'MY-004', payment_status: 'refund_pending', order_status: 'paid' },
    },
  ];

  assert.equal(isAdminAfterSalesRefunded(sample[0]), false);
  assert.equal(isAdminAfterSalesRefunded(sample[1]), true);
  assert.equal(isAdminAfterSalesRefunded(sample[2]), true);
  assert.equal(isAdminAfterSalesRefunded(sample[3]), false);

  const visibleDefault = filterAdminAfterSalesRequests(sample);
  assert.deepEqual(
    visibleDefault.map((r) => r.id),
    ['1', '4']
  );

  const visibleWithRefunded = filterAdminAfterSalesRequests(sample, '', { showRefunded: true });
  assert.deepEqual(
    visibleWithRefunded.map((r) => r.id),
    ['1', '2', '3', '4']
  );

  const searched = filterAdminAfterSalesRequests(sample, 'MY-004');
  assert.deepEqual(
    searched.map((r) => r.id),
    ['4']
  );

  const searchedRefundedShown = filterAdminAfterSalesRequests(sample, 'MY-002', {
    showRefunded: true,
  });
  assert.deepEqual(
    searchedRefundedShown.map((r) => r.id),
    ['2']
  );

  const adminPage = read('src/pages/admin/AdminAfterSalesPage.jsx');
  assert.match(adminPage, /filterAdminAfterSalesRequests/);
  assert.match(adminPage, /useState\(false\)/);
  assert.match(adminPage, /role="switch"/);
  assert.match(adminPage, /显示已退款订单/);
  assert.match(adminPage, /!alreadyRefunded/);
});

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
