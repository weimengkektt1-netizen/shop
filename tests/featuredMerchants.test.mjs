import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rankFeaturedMerchants } from '../src/lib/merchantSort.js';

const ROOT = process.cwd();

test('rankFeaturedMerchants prioritizes merchants with more active products over newer empty stores', () => {
  const merchants = [
    { id: 'empty-new', store_name: 'New Empty', created_at: '2026-12-22T10:00:00Z' },
    { id: 'rich-a', store_name: 'Store A', created_at: '2026-12-08T10:00:00Z' },
    { id: 'rich-b', store_name: 'Store B', created_at: '2026-12-09T10:00:00Z' },
    { id: 'mid-c', store_name: 'Store C', created_at: '2026-12-10T10:00:00Z' },
  ];
  const products = [
    { merchant_id: 'rich-a' },
    { merchant_id: 'rich-a' },
    { merchant_id: 'rich-a' },
    { merchant_id: 'rich-b' },
    { merchant_id: 'rich-b' },
    { merchant_id: 'rich-b' },
    { merchant_id: 'mid-c' },
  ];

  const top3 = rankFeaturedMerchants(merchants, products, 3);
  assert.deepEqual(
    top3.map((m) => [m.id, m.product_count]),
    [
      ['rich-b', 3],
      ['rich-a', 3],
      ['mid-c', 1],
    ]
  );
});

test('catalogService fetchFeaturedMerchants uses rankFeaturedMerchants', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/services/catalogService.js'), 'utf8');
  assert.match(src, /rankFeaturedMerchants/);
});
