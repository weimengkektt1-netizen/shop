import test from 'node:test';
import assert from 'node:assert/strict';
import { SOURCING_SORT_OPTIONS, sortSourcingProducts } from '../src/lib/sourcingSort.js';

test('SOURCING_SORT_OPTIONS defaults to price_asc', () => {
  assert.equal(SOURCING_SORT_OPTIONS[0].value, 'price_asc');
});

test('featured sort prioritizes everyday food, drinks, and household items over bulky or niche items', () => {
  const products = [
    {
      id: 'mattress',
      name: 'MISO Mattress Thicker Tilam Soft Tatami',
      categories: { name: '床垫与沙发' },
      original_price_myr: 95,
      suggested_sale_price_myr: 114,
      image_url: 'https://example.com/1.jpg',
    },
    {
      id: 'coffee',
      name: 'Ipoh White Coffee 怡保白咖啡 3in1',
      categories: { name: '美食饮品' },
      original_price_myr: 18,
      suggested_sale_price_myr: 25,
      image_url: 'https://example.com/2.jpg',
    },
    {
      id: 'detergent',
      name: 'Concentrated Laundry Detergent 洗衣液',
      categories: { name: '日用清洁与百货' },
      original_price_myr: 12,
      suggested_sale_price_myr: 19.9,
      image_url: 'https://example.com/3.jpg',
    },
    {
      id: 'pan',
      name: 'Non-stick Frying Pan 不粘炒锅',
      categories: { name: '厨房与餐具' },
      original_price_myr: 28,
      suggested_sale_price_myr: 42,
      image_url: 'https://example.com/4.jpg',
    },
  ];

  const sorted = sortSourcingProducts(products, 'featured', 42);
  assert.equal(sorted.length, 4);
  assert.equal(sorted[sorted.length - 1].id, 'mattress');
  assert.ok(['coffee', 'detergent', 'pan'].includes(sorted[0].id));
});
