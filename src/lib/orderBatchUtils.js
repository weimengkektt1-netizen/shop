export const BATCH_ORDER_STATUS_OPTIONS = [
  'pending',
  'paid',
  'processing',
  'shipped',
  'delivered',
];

export const BATCH_AUDIT_ACTIONS = ['approve', 'complete_and_settle', 'flag'];

export function isOrderBatchStatusSelectable(order) {
  if (!order || !order.id) return false;
  return !['cancelled', 'refunded'].includes(order.order_status);
}

export function toggleOrderSelection(selectedIds, orderId) {
  const list = Array.isArray(selectedIds) ? selectedIds : [];
  if (!orderId) return list;
  if (list.includes(orderId)) {
    return list.filter((id) => id !== orderId);
  }
  return [...list, orderId];
}

export function toggleSelectAllVisibleOrders(selectedIds, visibleOrders) {
  const list = Array.isArray(selectedIds) ? selectedIds : [];
  const selectableIds = (Array.isArray(visibleOrders) ? visibleOrders : [])
    .filter(isOrderBatchStatusSelectable)
    .map((o) => o.id);

  if (selectableIds.length === 0) return list;

  const allSelected = selectableIds.every((id) => list.includes(id));
  if (allSelected) {
    const removeSet = new Set(selectableIds);
    return list.filter((id) => !removeSet.has(id));
  }

  const next = new Set(list);
  selectableIds.forEach((id) => next.add(id));
  return Array.from(next);
}
