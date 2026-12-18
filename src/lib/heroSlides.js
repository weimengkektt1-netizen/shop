export const HERO_SLIDE_THEMES = [
  {
    bgClass: 'bg-gradient-to-br from-[#FFF5F2] via-white to-[#FFEAE3] border-brand-100',
    badgeClass: 'bg-brand-50 text-brand-700 border-brand-200',
  },
  {
    bgClass: 'bg-gradient-to-br from-[#FFFBEB] via-white to-[#FEF3C7] border-amber-200/80',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    bgClass: 'bg-gradient-to-br from-[#F0F9FF] via-white to-[#E0F2FE] border-sky-200/80',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
];

function hasProductImage(product) {
  if (!product) return false;
  if (product.image_url) return true;
  if (Array.isArray(product.product_images) && product.product_images.length > 0) return true;
  if (Array.isArray(product.images) && product.images.length > 0) return true;
  return false;
}

/**
 * Picks up to `count` random products from `products` using Fisher-Yates shuffle.
 * Prefers products that have at least one image when enough imaged products exist.
 */
export function pickRandomHeroProducts(products, count = 3, rng = Math.random) {
  if (!Array.isArray(products) || products.length === 0 || count <= 0) {
    return [];
  }

  const valid = products.filter(Boolean);
  const withImages = valid.filter(hasProductImage);
  const pool = [...(withImages.length >= count ? withImages : valid)];

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, count);
}
