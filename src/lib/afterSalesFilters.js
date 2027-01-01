export function isAdminAfterSalesRefunded(request) {
  if (!request) return false;
  if (request.status === 'resolved_refunded') return true;
  if (request.orders?.payment_status === 'refunded') return true;
  if (request.orders?.order_status === 'refunded') return true;
  return false;
}

export function filterAdminAfterSalesRequests(
  requests,
  search = '',
  { showRefunded = false } = {}
) {
  const list = Array.isArray(requests) ? requests : [];
  const scoped = showRefunded
    ? list
    : list.filter((r) => !isAdminAfterSalesRefunded(r));
  const q = String(search || '').trim().toLowerCase();
  if (!q) return scoped;
  return scoped.filter((r) => {
    const hay = [
      r.rma_number,
      r.orders?.order_number,
      r.merchants?.store_name,
      r.profiles?.full_name,
      r.profiles?.email,
      r.reason,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}
