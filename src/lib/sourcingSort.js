export const SOURCING_SORT_OPTIONS = [
  { value: 'price_asc', label: '价格：从低到高（默认）' },
  { value: 'price_desc', label: '价格：从高到低' },
  { value: 'random', label: '随机排序' },
  { value: 'featured', label: '热门日常精选' },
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

const DAILY_CATEGORY_WEIGHTS = [
  { match: '美食饮品', score: 120, bucket: 'food' },
  { match: '日用清洁与百货', score: 115, bucket: 'daily' },
  { match: '厨房与餐具', score: 105, bucket: 'kitchen' },
  { match: '数码与小家电', score: 85, bucket: 'appliance' },
  { match: '养生与保健品', score: 80, bucket: 'wellness' },
  { match: '生活用品', score: 75, bucket: 'living' },
  { match: '美妆品', score: 65, bucket: 'beauty' },
  { match: '婴儿用品', score: 50, bucket: 'baby' },
];

const HIGH_APPEAL_KEYWORDS = [
  '咖啡', 'coffee', '白咖啡', '茶', 'tea', '饼干', 'biscuit', 'cookie', '零食', 'snack',
  '饮料', 'drink', '果汁', 'juice', '麦片', 'cereal', 'oat', '泡面', '面', 'noodle',
  '巧克力', 'chocolate', '糖', '蜂蜜', 'honey', '酱', '油', '调味',
  '洗洁', '洗衣', 'detergent', 'soap', '香皂', '沐浴', '洗发', 'shampoo', '牙膏', '牙刷',
  '纸巾', 'tissue', '湿巾', '垃圾袋', '保鲜', '收纳', 'storage', '挂钩', '毛巾', 'towel',
  '水杯', '保温杯', 'bottle', 'tumbler', '锅', '炒锅', '汤锅', 'steamer', '餐具', '筷', '碗',
  '风扇', 'fan', '电水壶', 'kettle', '吹风', '拖把', 'mop', '刷', 'brush',
];

const BULKY_OR_NICHE_KEYWORDS = ['床垫', 'mattress', '沙发', 'sofa', '蚊帐', 'tent'];

function scoreFeaturedProduct(product) {
  const categoryName = (product?.categories?.name || '').trim();
  const name = (product?.name || '').toLowerCase();
  const { originalPrice, suggestedPrice, margin } = getSourcingSortMetrics(product);

  let score = 0;
  let bucket = 'other';

  for (const rule of DAILY_CATEGORY_WEIGHTS) {
    if (categoryName.includes(rule.match)) {
      score += rule.score;
      bucket = rule.bucket;
      break;
    }
  }

  // Boost appetizing / high-frequency daily necessity keywords
  let kwHits = 0;
  for (const kw of HIGH_APPEAL_KEYWORDS) {
    if (name.includes(kw)) {
      kwHits += 1;
    }
  }
  score += Math.min(kwHits, 3) * 18;

  // Penalize bulky or niche items on the first page
  if (categoryName.includes('床垫与沙发') || BULKY_OR_NICHE_KEYWORDS.some((kw) => name.includes(kw))) {
    score -= 60;
  }

  // Sweet-spot retail price (RM 6 - RM 65) feels affordable and impulse-friendly
  if (suggestedPrice >= 6 && suggestedPrice <= 65) {
    score += 30;
  } else if (suggestedPrice > 65 && suggestedPrice <= 120) {
    score += 12;
  } else if (suggestedPrice > 180) {
    score -= 20;
  }

  // Healthy merchant profit margin boost
  if (originalPrice > 0 && margin > 0) {
    const ratio = margin / originalPrice;
    score += Math.min(Math.round(ratio * 40), 25);
  }

  // Penalize items without a cover image
  const hasImage = Boolean(
    product?.image_url ||
      (product?.sourcing_product_variants || []).some((v) => v.is_active !== false && v.image_url)
  );
  if (!hasImage) score -= 50;

  return { score, bucket };
}

function sortFeaturedProducts(products, shuffleSeed = 1) {
  const rand = seededRandom(shuffleSeed);
  const scored = products.map((product) => {
    const { score, bucket } = scoreFeaturedProduct(product);
    // Small tie-breaker jitter so items of equal quality mix naturally
    const jitter = rand() * 6;
    return { product, score: score + jitter, bucket };
  });

  scored.sort((a, b) => b.score - a.score);

  // Interleave top everyday buckets on page 1 so food, daily cleaning, kitchenware & gadgets appear in a rich mix
  const topPoolSize = Math.min(scored.length, 48);
  const topPool = scored.slice(0, topPoolSize);
  const rest = scored.slice(topPoolSize).map((item) => item.product);

  const buckets = new Map();
  for (const item of topPool) {
    if (!buckets.has(item.bucket)) buckets.set(item.bucket, []);
    buckets.get(item.bucket).push(item.product);
  }

  const preferredOrder = ['food', 'daily', 'kitchen', 'appliance', 'wellness', 'living', 'beauty', 'baby', 'other'];
  const interleaved = [];
  let added = true;
  while (added) {
    added = false;
    for (const b of preferredOrder) {
      const arr = buckets.get(b);
      if (arr && arr.length > 0) {
        interleaved.push(arr.shift());
        added = true;
      }
    }
  }

  return [...interleaved, ...rest];
}

export function sortSourcingProducts(products, sortBy = 'price_asc', shuffleSeed = 1) {
  const list = [...(products || [])];
  if (list.length <= 1) return list;

  if (sortBy === 'featured') {
    return sortFeaturedProducts(list, shuffleSeed);
  }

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
