export const SOURCING_SORT_OPTIONS = [
  { value: 'newest', label: '最新上架（默认）' },
  { value: 'price_asc', label: '进货价：从低到高' },
  { value: 'price_desc', label: '进货价：从高到低' },
  { value: 'suggested_asc', label: '建议售价：从低到高' },
  { value: 'suggested_desc', label: '建议售价：从高到低' },
  { value: 'margin_desc', label: '预计毛利：从高到低' },
  { value: 'random', label: '随机排序' },
  { value: 'sku_asc', label: 'SKU 编码：由小到大' },
];

export function getSourcingSortMetrics(product) {
  const activeVariants = (product?.sourcing_product_variants || []).filter(
    (variant) => variant.is_active !== false
  );
  const firstVariant = activeVariants[0] || null;
  const originalPrice = Number(
    firstVariant?.original_price_myr ?? product?.original_price_myr ?? 0
  );
  const suggestedPrice = Number(
    firstVariant?.suggested_sale_price_myr ?? product?.suggested_sale_price_myr ?? 0
  );
  const margin = suggestedPrice - originalPrice;
  const sku = (firstVariant?.sku || product?.sku || '').trim();
  const createdAt = product?.created_at ? Date.parse(product.created_at) || 0 : 0;
  return { originalPrice, suggestedPrice, margin, sku, createdAt };
}

function seededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function sortSourcingProducts(products, sortBy = 'newest', shuffleSeed = 1) {
  const list = [...(products || [])];
  if (list.length <= 1) return list;

  if (sortBy === 'random') {
    const rand = seededRandom(shuffleSeed);
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  return list.sort((a, b) => {
    const ma = getSourcingSortMetrics(a);
    const mb = getSourcingSortMetrics(b);

    switch (sortBy) {
      case 'price_asc':
        return ma.originalPrice - mb.originalPrice || mb.createdAt - ma.createdAt;
      case 'price_desc':
        return mb.originalPrice - ma.originalPrice || mb.createdAt - ma.createdAt;
      case 'suggested_asc':
        return ma.suggestedPrice - mb.suggestedPrice || mb.createdAt - ma.createdAt;
      case 'suggested_desc':
        return mb.suggestedPrice - ma.suggestedPrice || mb.createdAt - ma.createdAt;
      case 'margin_desc':
        return mb.margin - ma.margin || ma.originalPrice - mb.originalPrice;
      case 'sku_asc': {
        if (!ma.sku && !mb.sku) return mb.createdAt - ma.createdAt;
        if (!ma.sku) return 1;
        if (!mb.sku) return -1;
        return ma.sku.localeCompare(mb.sku, undefined, { numeric: true, sensitivity: 'base' });
      }
      case 'newest':
      default:
        return mb.createdAt - ma.createdAt;
    }
  });
}
