import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  shouldCompressImageFile,
  computeResizedDimensions,
  buildCompressedFilename,
  compressImageForUpload,
} from '../src/lib/imageCompression.js';
import {
  STOREFRONT_CACHE_PREFIX,
  readStorefrontCache,
  writeStorefrontCache,
  clearStorefrontCache,
} from '../src/lib/storefrontCache.js';

const ROOT = process.cwd();

function createMemoryStorage({ maxItems = 100 } = {}) {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(i) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (!map.has(k) && map.size >= maxItems) {
        throw new Error('QuotaExceededError');
      }
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

test('shouldCompressImageFile accepts large static raster images and skips GIFs, videos, tiny files, and non-images', () => {
  assert.equal(
    shouldCompressImageFile({ name: 'camera.JPG', type: 'image/jpeg', size: 2_500_000 }),
    true
  );
  assert.equal(
    shouldCompressImageFile({ name: 'banner.png', type: 'image/png', size: 800_000 }),
    true
  );
  assert.equal(
    shouldCompressImageFile({ name: 'photo.webp', type: 'image/webp', size: 600_000 }),
    true
  );
  // Skip animated GIFs
  assert.equal(
    shouldCompressImageFile({ name: 'anim.gif', type: 'image/gif', size: 900_000 }),
    false
  );
  // Skip videos
  assert.equal(
    shouldCompressImageFile({ name: 'clip.mp4', type: 'video/mp4', size: 4_000_000 }),
    false
  );
  // Skip malicious / non-image uploads so validateMediaUpload throws security error
  assert.equal(
    shouldCompressImageFile({ name: 'evil.html', type: 'text/html', size: 120_000 }),
    false
  );
  assert.equal(
    shouldCompressImageFile({ name: 'vector.svg', type: 'image/svg+xml', size: 120_000 }),
    false
  );
  // Skip tiny already-lightweight files (< 40 KB)
  assert.equal(
    shouldCompressImageFile({ name: 'icon.png', type: 'image/png', size: 12_000 }),
    false
  );
  // Skip absurd > 25 MB input payloads
  assert.equal(
    shouldCompressImageFile({ name: 'huge.jpg', type: 'image/jpeg', size: 30 * 1024 * 1024 }),
    false
  );
});

test('computeResizedDimensions preserves aspect ratio and never upscales small images', () => {
  assert.deepEqual(computeResizedDimensions(4000, 3000, 1400), {
    width: 1400,
    height: 1050,
    resized: true,
  });
  assert.deepEqual(computeResizedDimensions(1500, 3000, 1200), {
    width: 600,
    height: 1200,
    resized: true,
  });
  assert.deepEqual(computeResizedDimensions(800, 600, 1400), {
    width: 800,
    height: 600,
    resized: false,
  });
  assert.deepEqual(computeResizedDimensions(0, 0, 1400), {
    width: 0,
    height: 0,
    resized: false,
  });
});

test('buildCompressedFilename swaps extension to webp or jpg cleanly', () => {
  assert.equal(buildCompressedFilename('IMG_20270102.JPG', 'image/webp'), 'IMG_20270102.webp');
  assert.equal(buildCompressedFilename('receipt.final.png', 'image/webp'), 'receipt.final.webp');
  assert.equal(buildCompressedFilename('photo.png', 'image/jpeg'), 'photo.jpg');
  assert.equal(buildCompressedFilename('noext', 'image/webp'), 'noext.webp');
});

test('compressImageForUpload safely returns original file in non-DOM Node environment', async () => {
  const mockFile = { name: 'camera.jpg', type: 'image/jpeg', size: 3_000_000 };
  const result = await compressImageForUpload(mockFile);
  assert.equal(result, mockFile);
});

test('all 6 Supabase Storage upload services compress images before validateMediaUpload', () => {
  const uploadServices = [
    'src/services/merchantService.js',
    'src/services/supportService.js',
    'src/services/afterSalesService.js',
    'src/services/buyerService.js',
    'src/services/financeService.js',
    'src/services/reviewService.js',
  ];

  for (const rel of uploadServices) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /compressImageForUpload/, `${rel} must import & call compressImageForUpload`);
    assert.match(src, /validateMediaUpload\(preparedFile/, `${rel} must still validate preparedFile`);
    assert.match(src, /\.upload\([^,]+,\s*preparedFile/, `${rel} must upload preparedFile`);
  }
});

test('storefrontCache reads, writes, expires by TTL, handles corrupt JSON, and evicts on quota errors', () => {
  const storage = createMemoryStorage({ maxItems: 2 });
  const t0 = 1_700_000_000_000;

  assert.equal(writeStorefrontCache('home_snapshot', { products: [{ id: 1 }] }, { storage, now: t0 }), true);
  assert.deepEqual(readStorefrontCache('home_snapshot', { storage, now: t0 + 1000 }), {
    products: [{ id: 1 }],
  });

  // Expired entry returns null
  assert.equal(
    readStorefrontCache('home_snapshot', { maxAgeMs: 5000, storage, now: t0 + 10_000 }),
    null
  );

  // Corrupt JSON returns null without throwing
  storage.setItem(`${STOREFRONT_CACHE_PREFIX}broken`, '{not-valid-json');
  assert.equal(readStorefrontCache('broken', { storage, now: t0 }), null);

  // Quota eviction: storage has maxItems=2 (home_snapshot + broken), writing a 3rd key evicts older prefix entries and succeeds
  assert.equal(writeStorefrontCache('catalog_popular_v1', [{ id: 99 }], { storage, now: t0 }), true);
  assert.deepEqual(readStorefrontCache('catalog_popular_v1', { storage, now: t0 }), [{ id: 99 }]);

  clearStorefrontCache('catalog_popular_v1', { storage });
  assert.equal(readStorefrontCache('catalog_popular_v1', { storage, now: t0 }), null);
});

test('StorefrontLayout, App, HomePage, ProductListPage, Navbar, and ProductCard wire Stage 1 mobile UX upgrades', () => {
  const app = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(app, /import ScrollRestorationManager from/);
  assert.match(app, /<ScrollRestorationManager \/>/);

  const scrollMgr = fs.readFileSync(
    path.join(ROOT, 'src/components/common/ScrollRestorationManager.jsx'),
    'utf8'
  );
  assert.match(scrollMgr, /window\.history\.scrollRestoration\s*=\s*'manual'/);
  assert.match(scrollMgr, /navigationType !== 'POP'/);

  const layout = fs.readFileSync(
    path.join(ROOT, 'src/components/layout/StorefrontLayout.jsx'),
    'utf8'
  );
  assert.match(layout, /className="page-enter-fade"/);
  assert.match(layout, /key=\{location\.pathname\}/);

  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(css, /@keyframes myyoupin-page-enter/);
  assert.match(css, /prefers-reduced-motion/);

  const home = fs.readFileSync(path.join(ROOT, 'src/pages/public/HomePage.jsx'), 'utf8');
  assert.match(home, /readStorefrontCache\('home_snapshot'\)/);
  assert.match(home, /writeStorefrontCache\('home_snapshot'/);
  assert.match(home, /fetchPriority="high"/);
  assert.match(home, /decoding="async"/);

  const list = fs.readFileSync(path.join(ROOT, 'src/pages/public/ProductListPage.jsx'), 'utf8');
  assert.match(list, /readStorefrontCache\('catalog_popular_v1'\)/);
  assert.match(list, /writeStorefrontCache\('catalog_popular_v1'/);

  const navbar = fs.readFileSync(path.join(ROOT, 'src/components/layout/Navbar.jsx'), 'utf8');
  assert.match(navbar, /readStorefrontCache\('platform_settings'/);
  assert.match(navbar, /writeStorefrontCache\('platform_settings'/);

  const card = fs.readFileSync(
    path.join(ROOT, 'src/components/storefront/ProductCard.jsx'),
    'utf8'
  );
  assert.match(card, /decoding="async"/);
  assert.match(card, /nativeHaptic\('success'\)/);
  assert.match(card, /nativeHaptic\('light'\)/);
});
