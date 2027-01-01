import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LIVE_APP_URL,
  getNativePlatform,
  isInternalAppUrl,
  isNativeAndroidApp,
  isNativeApp,
  parseDeepLinkPath,
  resolveAndroidBackAction,
} from '../src/lib/nativeApp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

test('Capacitor config points directly to https://myyoupin.com with offline fallback and safe status bar', () => {
  const cfg = JSON.parse(read('capacitor.config.json'));
  assert.equal(cfg.appId, 'com.myyoupin.app');
  assert.equal(cfg.appName, '大马优品');
  assert.equal(cfg.server.url, LIVE_APP_URL);
  assert.equal(cfg.server.cleartext, false);
  assert.equal(cfg.server.errorPath, 'offline.html');
  assert.ok(cfg.server.allowNavigation.includes('myyoupin.com'));
  assert.ok(cfg.server.allowNavigation.includes('*.supabase.co'));
  assert.equal(cfg.plugins.StatusBar.overlaysWebView, false);
});

test('Self-contained offline fallback page reconnects to https://myyoupin.com', () => {
  const html = read('public/offline.html');
  assert.match(html, /https:\/\/myyoupin\.com/);
  assert.match(html, /重新连接/);
  assert.match(html, /addEventListener\('online'/);
});

test('nativeApp helpers detect platform, parse deep links, classify URLs, and resolve Android back button', () => {
  assert.equal(isNativeApp(undefined), false);
  assert.equal(getNativePlatform(undefined), 'web');

  const fakeAndroidWindow = {
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    },
  };
  assert.equal(isNativeApp(fakeAndroidWindow), true);
  assert.equal(isNativeAndroidApp(fakeAndroidWindow), true);

  // Internal vs external URL classification
  assert.equal(isInternalAppUrl('/products/test'), true);
  assert.equal(isInternalAppUrl('https://myyoupin.com/cart'), true);
  assert.equal(isInternalAppUrl('https://www.myyoupin.com/merchant'), true);
  assert.equal(isInternalAppUrl('https://abc.supabase.co/storage/v1/object/public/a.jpg'), true);
  assert.equal(isInternalAppUrl('https://wa.me/60123456789'), false);
  assert.equal(isInternalAppUrl('https://tracking.my/12345'), false);

  // Deep link parsing
  assert.equal(parseDeepLinkPath('https://myyoupin.com/products/coffee?ref=app'), '/products/coffee?ref=app');
  assert.equal(parseDeepLinkPath('myyoupin://products/coffee?ref=share'), '/products/coffee?ref=share');
  assert.equal(parseDeepLinkPath('https://example.com/other'), null);

  // Android hardware back button decisions
  assert.equal(resolveAndroidBackAction({ pathname: '/', canGoBack: false, historyLength: 1 }), 'exit_prompt');
  assert.equal(resolveAndroidBackAction({ pathname: '/products/demo', canGoBack: true, historyLength: 3 }), 'back');
  assert.equal(resolveAndroidBackAction({ pathname: '/products/demo', canGoBack: false, historyLength: 1 }), 'home');
});

test('App mounts NativeAppBridge and Android native project has required permissions, insets, and deep links', () => {
  const appSrc = read('src/App.jsx');
  assert.match(appSrc, /import NativeAppBridge from '\.\/components\/common\/NativeAppBridge\.jsx'/);
  assert.match(appSrc, /<NativeAppBridge\s*\/>/);

  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android\.permission\.INTERNET/);
  assert.match(manifest, /android\.permission\.CAMERA/);
  assert.match(manifest, /android\.permission\.READ_MEDIA_IMAGES/);
  assert.match(manifest, /android:windowSoftInputMode="adjustResize"/);
  assert.match(manifest, /android:host="myyoupin\.com"/);

  const mainActivity = read('android/app/src/main/java/com/myyoupin/app/MainActivity.java');
  assert.match(mainActivity, /setOnApplyWindowInsetsListener/);
  assert.match(mainActivity, /setAcceptThirdPartyCookies/);
});
