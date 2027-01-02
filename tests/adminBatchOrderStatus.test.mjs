import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BATCH_AUDIT_ACTIONS,
  BATCH_ORDER_STATUS_OPTIONS,
  isOrderBatchStatusSelectable,
  toggleOrderSelection,
  toggleSelectAllVisibleOrders,
} from '../src/lib/orderBatchUtils.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('BATCH_ORDER_STATUS_OPTIONS defines the exact 5 order progress statuses', () => {
  assert.deepEqual(BATCH_ORDER_STATUS_OPTIONS, [
    'pending',
    'paid',
    'processing',
    'shipped',
    'delivered',
  ]);
});

test('order batch selection helpers toggle individual and visible selectable orders while skipping cancelled/refunded', () => {
  const orders = [
    { id: 'o1', order_status: 'pending' },
    { id: 'o2', order_status: 'paid' },
    { id: 'o3', order_status: 'cancelled' },
    { id: 'o4', order_status: 'refunded' },
    { id: 'o5', order_status: 'shipped' },
  ];

  assert.equal(isOrderBatchStatusSelectable(orders[0]), true);
  assert.equal(isOrderBatchStatusSelectable(orders[2]), false);
  assert.equal(isOrderBatchStatusSelectable(orders[3]), false);

  let selected = toggleOrderSelection([], 'o1');
  assert.deepEqual(selected, ['o1']);
  selected = toggleOrderSelection(selected, 'o1');
  assert.deepEqual(selected, []);

  selected = toggleSelectAllVisibleOrders([], orders);
  assert.deepEqual(selected, ['o1', 'o2', 'o5']);

  // Calling again deselects all visible selectable orders
  selected = toggleSelectAllVisibleOrders(selected, orders);
  assert.deepEqual(selected, []);
});

test('adminService and AdminOrdersPage wire up checkbox selection, 5-status batch update, and one-click batch platform audit', () => {
  assert.deepEqual(BATCH_AUDIT_ACTIONS, ['approve', 'complete_and_settle', 'flag']);

  const svc = read('src/services/adminService.js');
  assert.match(svc, /export async function batchUpdateOrderStatusAdmin/);
  assert.match(svc, /export async function batchAuditOrdersAdmin/);
  assert.match(svc, /action:\s*'update_status_logistics'/);
  assert.match(svc, /ALLOWED_BATCH_ORDER_STATUSES/);
  assert.match(svc, /ALLOWED_BATCH_AUDIT_ACTIONS/);

  const page = read('src/pages/admin/AdminOrdersPage.jsx');
  assert.match(page, /BATCH_ORDER_STATUS_OPTIONS/);
  assert.match(page, /batchUpdateOrderStatusAdmin/);
  assert.match(page, /batchAuditOrdersAdmin/);
  assert.match(page, /全选当前列表订单/);
  assert.match(page, /一键审核通过/);
  assert.match(page, /一键审核完成并下发款项/);
  assert.match(page, /一键标记异常挂起/);
  assert.match(page, /确认批量改为「/);
});
