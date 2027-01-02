/**
 * Pure UI helpers for Shopee/Taobao-style mobile navigation and product gallery interactions.
 */

/**
 * Returns true when MobileBottomNav should yield the bottom edge to ProductDetailPage's
 * dedicated sticky purchase bar (buyers viewing /products/:slug).
 */
export function shouldHideMobileBottomNav(pathname = '', { isMerchantAccount = false } = {}) {
  if (isMerchantAccount) return false;
  return /^\/products\/[^/]+\/?$/.test(String(pathname || ''));
}

/**
 * Validates that a prefetched product passed via router state matches the current :slug param.
 */
export function matchPrefetchedProduct(candidate, slugParam) {
  if (!candidate || typeof candidate !== 'object' || !slugParam) return null;
  const target = String(slugParam).trim();
  if (!target) return null;
  if (String(candidate.slug || '') === target || String(candidate.id || '') === target) {
    return candidate;
  }
  return null;
}

/**
 * Wraps gallery swipe index cleanly across [0, total - 1].
 */
export function resolveNextGalleryIndex(currentIndex, delta, total) {
  const count = Number(total) || 0;
  if (count <= 0) return 0;
  const cur = Number(currentIndex) || 0;
  return ((cur + delta) % count + count) % count;
}

/**
 * Determines swipe direction from horizontal & vertical touch deltas.
 * Returns -1 (swipe right -> previous image), +1 (swipe left -> next image), or 0 (ignore).
 */
export function detectHorizontalSwipeDirection(dx, dy, thresholdPx = 42) {
  if (Math.abs(dx) < thresholdPx) return 0;
  // Require horizontal dominance so normal vertical page scrolling never triggers accidental swipes
  if (Math.abs(dx) < Math.abs(dy) * 1.25) return 0;
  return dx < 0 ? 1 : -1;
}
