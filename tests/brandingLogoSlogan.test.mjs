import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_SITE_LOGO_URL,
  DEFAULT_SITE_SLOGAN,
} from '../src/lib/constants.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Site logo assets exist and are non-empty PNG/SVG files', () => {
  const expectedFiles = [
    'public/logo.png',
    'public/favicon.svg',
    'public/icons/favicon-64.png',
    'public/icons/icon-192.png',
    'public/icons/icon-512.png',
    'public/icons/apple-touch-icon.png',
  ];

  for (const rel of expectedFiles) {
    const full = path.join(ROOT, rel);
    assert.equal(fs.existsSync(full), true, `Missing asset: ${rel}`);
    assert.ok(fs.statSync(full).size > 1000, `Asset too small: ${rel}`);
  }

  const favSvg = read('public/favicon.svg');
  assert.match(favSvg, /data:image\/png;base64,/);
});

test('Site slogan and logo are wired consistently across constants, i18n, HTML, manifest, offline page, and layouts', () => {
  assert.equal(DEFAULT_SITE_LOGO_URL, '/logo.png');
  assert.equal(DEFAULT_SITE_SLOGAN, '优选好物，品质生活');
  assert.equal(DEFAULT_PLATFORM_SETTINGS.logo_url, '/logo.png');
  assert.match(DEFAULT_PLATFORM_SETTINGS.seo_title, /优选好物，品质生活/);

  const html = read('index.html');
  assert.match(html, /<title>大马优品 MYYouPin · 优选好物，品质生活<\/title>/);
  assert.match(html, /\/icons\/favicon-64\.png/);
  assert.match(html, /https:\/\/myyoupin\.com\/logo\.png/);

  const manifest = read('public/manifest.webmanifest');
  assert.match(manifest, /优选好物，品质生活/);

  const offlineHtml = read('public/offline.html');
  assert.match(offlineHtml, /优选好物，品质生活/);
  assert.match(offlineHtml, /data:image\/png;base64,/);

  const langCtx = read('src/contexts/LanguageContext.jsx');
  assert.match(langCtx, /brandSub:\s*'优选好物，品质生活'/);

  const navbar = read('src/components/layout/Navbar.jsx');
  assert.match(navbar, /DEFAULT_SITE_LOGO_URL/);

  const dashboard = read('src/components/layout/DashboardLayout.jsx');
  assert.match(dashboard, /DEFAULT_SITE_LOGO_URL/);

  const footer = read('src/components/layout/Footer.jsx');
  assert.match(footer, /DEFAULT_SITE_LOGO_URL/);
  assert.match(footer, /t\('brandSub'\)/);
});
