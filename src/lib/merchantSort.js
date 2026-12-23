/**
 * Ranks active merchants by active product count descending (tie-breaker: created_at desc).
 */
export function rankFeaturedMerchants(merchants = [], activeProducts = [], limit = 8) {
  if (!Array.isArray(merchants) || merchants.length === 0) return [];

  const counts = new Map();
  for (const prod of activeProducts || []) {
    const mid = prod?.merchant_id || prod?.merchant?.id;
    if (!mid) continue;
    counts.set(mid, (counts.get(mid) || 0) + 1);
  }

  return merchants
    .map((m) => ({
      ...m,
      product_count: counts.get(m.id) ?? Number(m.product_count || 0),
    }))
    .sort((a, b) => {
      const diff = (b.product_count || 0) - (a.product_count || 0);
      if (diff !== 0) return diff;
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return timeB - timeA;
    })
    .slice(0, limit);
}
