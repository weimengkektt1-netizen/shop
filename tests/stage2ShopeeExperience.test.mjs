import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  shouldHideMobileBottomNav,
  matchPrefetchedProduct,
  resolveNextGalleryIndex,
  detectHorizontalSwipeDirection,
} from '../src/lib/mobileNavUtils.js';

const ROOT = process.cwd();

test('shouldHideMobileBottomNav hides bottom nav on buyer /products/:slug pages only', () => {
  assert.equal(shouldHideMobileBottomNav('/products/kopi-white-123'), true);
  assert.equal(shouldHideMobileBottomNav('/products/uuid-1234/'), true);
  assert.equal(shouldHideMobileBottomNav('/products'), false);
  assert.equal(shouldHideMobileBottomNav('/'), false);
  assert.equal(shouldHideMobileBottomNav('/categories'), false);
  // Merchant accounts keep MobileBottomNav since they don't see buyer sticky buy bar
  assert.equal(shouldHideMobileBottomNav('/products/kopi-white-123', { isMerchantAccount: true }), false);
});

test('matchPrefetchedProduct matches by slug or id and rejects mismatched products', () => {
  const prod = { id: 'p-100', slug: 'musang-king-coffee', name: '白咖啡' };
  assert.equal(matchPrefetchedProduct(prod, 'musang-king-coffee'), prod);
  assert.equal(matchPrefetchedProduct(prod, 'p-100'), prod);
  assert.equal(matchPrefetchedProduct(prod, 'other-item'), null);
  assert.equal(matchPrefetchedProduct(null, 'musang-king-coffee'), null);
});

test('resolveNextGalleryIndex wraps forward and backward cleanly', () => {
  assert.equal(resolveNextGalleryIndex(0, 1, 4), 1);
  assert.equal(resolveNextGalleryIndex(3, 1, 4), 0);
  assert.equal(resolveNextGalleryIndex(0, -1, 4), 3);
  assert.equal(resolveNextGalleryIndex(2, -1, 4), 1);
  assert.equal(resolveNextGalleryIndex(0, 1, 0), 0);
});

test('detectHorizontalSwipeDirection requires horizontal dominance and threshold', () => {
  assert.equal(detectHorizontalSwipeDirection(-60, 10), 1); // swipe left -> next
  assert.equal(detectHorizontalSwipeDirection(65, -8), -1); // swipe right -> prev
  assert.equal(detectHorizontalSwipeDirection(-20, 0), 0); // too short
  assert.equal(detectHorizontalSwipeDirection(-50, 80), 0); // mostly vertical scroll
});

test('Service Worker caches immutable Supabase public product images with bounded LRU eviction', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /const MEDIA_CACHE = 'myyoupin-media-v1'/);
  assert.match(sw, /MAX_MEDIA_CACHE_ENTRIES/);
  assert.match(sw, /isCacheableProductImage/);
  assert.match(sw, /\/storage\/v1\/object\/public\//);
  assert.match(sw, /trimMediaCache/);
  // Still keeps static v2 cache intact
  assert.match(sw, /const STATIC_CACHE = 'myyoupin-static-v2'/);
});

test('Stage 2 Shopee UX wiring across ProductCard, ProductDetailPage, MobileBottomNav, CategoriesPage, and index.css', () => {
  const card = fs.readFileSync(path.join(ROOT, 'src/components/storefront/ProductCard.jsx'), 'utf8');
  assert.match(card, /state=\{\{\s*prefetchedProduct:\s*product\s*\}\}/);

  const detail = fs.readFileSync(path.join(ROOT, 'src/pages/public/ProductDetailPage.jsx'), 'utf8');
  assert.match(detail, /matchPrefetchedProduct/);
  assert.match(detail, /mobile-product-buy-bar/);
  assert.match(detail, /aria-label="商品大图预览"/);
  assert.match(detail, /handleGalleryTouchStart/);
  assert.match(detail, /handleGalleryTouchEnd/);
  assert.match(detail, /nativeHaptic\('success'\)/);

  const nav = fs.readFileSync(path.join(ROOT, 'src/components/layout/MobileBottomNav.jsx'), 'utf8');
  assert.match(nav, /shouldHideMobileBottomNav/);
  assert.match(nav, /prefetchRouteChunk/);
  assert.match(nav, /window\.scrollTo\(\{\s*top:\s*0,\s*behavior:\s*'smooth'\s*\}\)/);

  const cats = fs.readFileSync(path.join(ROOT, 'src/pages/public/CategoriesPage.jsx'), 'utf8');
  assert.match(cats, /readStorefrontCache\('active_categories'\)/);
  assert.match(cats, /writeStorefrontCache\('active_categories'/);

  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(css, /\.mobile-product-buy-bar/);
});
