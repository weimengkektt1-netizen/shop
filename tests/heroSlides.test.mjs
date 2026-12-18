import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HERO_SLIDE_THEMES, pickRandomHeroProducts } from '../src/lib/heroSlides.js';

const ROOT = process.cwd();

test('HERO_SLIDE_THEMES provides 3 theme presets', () => {
  assert.equal(HERO_SLIDE_THEMES.length, 3);
  for (const theme of HERO_SLIDE_THEMES) {
    assert.ok(theme.bgClass && theme.badgeClass);
  }
});

test('pickRandomHeroProducts returns up to 3 distinct products and prefers imaged items', () => {
  const products = [
    { id: '1', name: 'No image A' },
    { id: '2', name: 'Imaged B', product_images: [{ image_url: 'https://example.com/b.jpg' }] },
    { id: '3', name: 'Imaged C', image_url: 'https://example.com/c.jpg' },
    { id: '4', name: 'Imaged D', images: ['https://example.com/d.jpg'] },
    { id: '5', name: 'No image E' },
  ];

  const picked = pickRandomHeroProducts(products, 3, () => 0.42);
  assert.equal(picked.length, 3);
  const ids = new Set(picked.map((p) => p.id));
  assert.equal(ids.size, 3);
  assert.ok(!ids.has('1') && !ids.has('5'), 'Should prefer products with images when >= 3 exist');
});

test('pickRandomHeroProducts handles empty or small product lists safely', () => {
  assert.deepEqual(pickRandomHeroProducts([], 3), []);
  assert.deepEqual(pickRandomHeroProducts(null, 3), []);
  const single = [{ id: 'only', name: 'Only Product' }];
  assert.equal(pickRandomHeroProducts(single, 3).length, 1);
});

test('HomePage uses pickRandomHeroProducts for the hero slideshow', () => {
  const homePage = fs.readFileSync(path.join(ROOT, 'src/pages/public/HomePage.jsx'), 'utf8');
  assert.match(homePage, /pickRandomHeroProducts\(prods,\s*3\)/);
  assert.match(homePage, /heroProducts\.map\(/);
  assert.match(homePage, /\/products\/\$\{product\.slug \|\| product\.id\}/);
});
