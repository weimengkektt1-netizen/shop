import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getVariantCartKey,
  parseSourcingCartKey,
  getSourcingCartScopeKey,
  getSourcingCartCount,
} from '../src/lib/sourcingCart.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('sourcingCart helpers parse keys, compute scope keys, and sum quantities safely', () => {
  const key = getVariantCartKey('prod-1', 'var-2');
  assert.equal(key, 'prod-1::var-2');
  assert.deepEqual(parseSourcingCartKey(key), { productId: 'prod-1', variantId: 'var-2' });
  assert.deepEqual(parseSourcingCartKey('prod-only'), { productId: 'prod-only', variantId: '' });

  assert.equal(getSourcingCartScopeKey(false, ''), 'self');
  assert.equal(getSourcingCartScopeKey(true, 'merch-123'), 'merchant_merch-123');
  assert.equal(getSourcingCartCount({ a: 2, b: 5, bad: -1, zero: 0 }), 7);
});

test('Migration 052 creates cloud sourcing_cart_items table with strict RLS and Realtime', () => {
  const sql = read('supabase/migrations/052_sourcing_cart_cloud_sync.sql');
  assert.match(sql, /create table if not exists public\.sourcing_cart_items/i);
  assert.match(sql, /unique \(user_id, scope_key, product_id, variant_id\)/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /user_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /public\.get_my_role\(\) in \('merchant', 'super_admin'\)/i);
  assert.match(sql, /alter publication supabase_realtime add table public\.sourcing_cart_items/i);
});

test('SourcingCatalogPage, SourcingProductDetailPage, and Navbar wire up cloud cart sync, floating cart bar, and merchant top-right cart link', () => {
  const catalog = read('src/pages/sourcing/SourcingCatalogPage.jsx');
  assert.match(catalog, /loadAndSyncSourcingCart/);
  assert.match(catalog, /upsertCloudSourcingCartItem/);
  assert.match(catalog, /removeCloudSourcingCartItem/);
  assert.match(catalog, /clearCloudSourcingCart/);
  assert.match(catalog, /id="sourcing-cart"/);
  assert.match(catalog, /查看进货车/);

  const detail = read('src/pages/sourcing/SourcingProductDetailPage.jsx');
  assert.match(detail, /loadAndSyncSourcingCart/);
  assert.match(detail, /upsertCloudSourcingCartItem/);
  assert.match(detail, /\/sourcing\?cart=1#sourcing-cart/);

  const navbar = read('src/components/layout/Navbar.jsx');
  assert.match(navbar, /fetchSourcingCartCountForUser/);
  assert.match(navbar, /to="\/sourcing\?cart=1#sourcing-cart"/);
  assert.match(navbar, /aria-label="选品库进货车"/);
});
