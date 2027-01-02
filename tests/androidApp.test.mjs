import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LIVE_APP_URL,
  areNativeNotificationsEnabled,
  classifyNativeLinkAction,
  getNativeAppVersion,
  getNativePlatform,
  isInternalAppUrl,
  isInternalSpaUrl,
  isNativeAndroidApp,
  isNativeApp,
  nativeCopyToClipboard,
  nativePrintPage,
  nativeSaveTextFile,
  nativeShowNotification,
  parseDeepLinkPath,
  resolveAndroidBackAction,
  setNativePullToRefreshEnabled,
} from '../src/lib/nativeApp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

test('Capacitor config points directly to https://myyoupin.com and keeps Supabase storage out of WebView allowNavigation', () => {
  const cfg = JSON.parse(read('capacitor.config.json'));
  assert.equal(cfg.appId, 'com.myyoupin.app');
  assert.equal(cfg.appName, '大马优品');
  assert.equal(cfg.server.url, LIVE_APP_URL);
  assert.equal(cfg.server.cleartext, false);
  assert.equal(cfg.server.errorPath, 'offline.html');
  assert.ok(cfg.server.allowNavigation.includes('myyoupin.com'));
  assert.equal(cfg.server.allowNavigation.includes('*.supabase.co'), false);
  assert.equal(cfg.android.captureInput, false);
  assert.equal(cfg.plugins.StatusBar.overlaysWebView, false);
});

test('Self-contained offline fallback page reconnects to https://myyoupin.com and resets button after timeout', () => {
  const html = read('public/offline.html');
  assert.match(html, /https:\/\/myyoupin\.com/);
  assert.match(html, /重新连接/);
  assert.match(html, /addEventListener\('online'/);
  assert.match(html, /resetButton/);
  assert.match(html, /6000/);
});

test('nativeApp helpers classify SPA links, Supabase media, external URLs, deep links, and back button actions', () => {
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

  // SPA vs Supabase Storage vs external classification
  assert.equal(isInternalSpaUrl('/products/test'), true);
  assert.equal(isInternalSpaUrl('https://myyoupin.com/cart'), true);
  assert.equal(isInternalSpaUrl('https://www.myyoupin.com/merchant'), true);
  assert.equal(isInternalSpaUrl('https://abc.supabase.co/storage/v1/object/public/a.jpg'), false);
  assert.equal(isInternalAppUrl('https://abc.supabase.co/storage/v1/object/public/a.jpg'), true);

  // Anchor routing decisions
  assert.equal(classifyNativeLinkAction('/stores/demo', '_blank', false), 'spa');
  assert.equal(classifyNativeLinkAction('https://myyoupin.com/products/1', '_blank', false), 'spa');
  assert.equal(classifyNativeLinkAction('/products/1', '', false), 'default');
  assert.equal(
    classifyNativeLinkAction('https://abc.supabase.co/storage/v1/object/public/qr.png', '_blank', false),
    'browser'
  );
  assert.equal(classifyNativeLinkAction('https://wa.me/60123456789', '_blank', false), 'browser');
  assert.equal(classifyNativeLinkAction('mailto:cs@myyoupin.com', '', false), 'native');
  assert.equal(classifyNativeLinkAction('tel:+60123456789', '', false), 'native');
  assert.equal(classifyNativeLinkAction('blob:https://myyoupin.com/123', '', true), 'native');

  // Deep link parsing
  assert.equal(parseDeepLinkPath('/merchant/orders'), '/merchant/orders');
  assert.equal(
    parseDeepLinkPath('https://myyoupin.com/products/coffee?ref=app'),
    '/products/coffee?ref=app'
  );
  assert.equal(
    parseDeepLinkPath('myyoupin://products/coffee?ref=share'),
    '/products/coffee?ref=share'
  );
  assert.equal(parseDeepLinkPath('https://example.com/other'), null);

  // Android hardware back button decisions
  assert.equal(
    resolveAndroidBackAction({ pathname: '/', canGoBack: false, historyLength: 1 }),
    'exit_prompt'
  );
  assert.equal(
    resolveAndroidBackAction({ pathname: '/products/demo', canGoBack: true, historyLength: 3 }),
    'back'
  );
  assert.equal(
    resolveAndroidBackAction({ pathname: '/products/demo', canGoBack: false, historyLength: 1 }),
    'home'
  );
});

test('nativeApp bridge wrappers forward calls safely to window.MyYouPinNative', () => {
  const calls = [];
  const fakeWin = {
    MyYouPinNative: {
      copyToClipboard: (t) => {
        calls.push(['copy', t]);
        return true;
      },
      saveTextFile: (name, mime, content) => {
        calls.push(['save', name, mime, content]);
        return true;
      },
      printPage: (job) => {
        calls.push(['print', job]);
        return true;
      },
      showLocalNotification: (title, body, route) => {
        calls.push(['notify', title, body, route]);
        return true;
      },
      areNotificationsEnabled: () => true,
      setPullToRefreshEnabled: (enabled) => {
        calls.push(['ptr', enabled]);
      },
      getAppVersion: () => '1.1.0 (2)',
    },
  };

  assert.equal(nativeCopyToClipboard('123456', fakeWin), true);
  assert.equal(nativeSaveTextFile('orders.csv', 'text/csv', 'a,b\n1,2', fakeWin), true);
  assert.equal(nativePrintPage('订单 #1001', fakeWin), true);
  assert.equal(nativeShowNotification('新订单', '收到一笔新订单', '/merchant/orders', fakeWin), true);
  assert.equal(areNativeNotificationsEnabled(fakeWin), true);
  setNativePullToRefreshEnabled(false, fakeWin);
  assert.equal(getNativeAppVersion(fakeWin), '1.1.0 (2)');
  assert.equal(calls.length, 5);
});

test('Web bridge, CSV service, notifications, and mobile drawers are fully wired for Android', () => {
  const appSrc = read('src/App.jsx');
  assert.match(appSrc, /import NativeAppBridge from '\.\/components\/common\/NativeAppBridge\.jsx'/);
  assert.match(appSrc, /<NativeAppBridge\s*\/>/);

  const bridgeSrc = read('src/components/common/NativeAppBridge.jsx');
  assert.match(bridgeSrc, /__myyoupinSetKeyboardOpen/);
  assert.match(bridgeSrc, /__myyoupinNavigate/);
  assert.match(bridgeSrc, /myyoupin:android-back/);
  assert.match(bridgeSrc, /nativeCopyToClipboard/);
  assert.match(bridgeSrc, /nativePrintPage/);
  assert.match(bridgeSrc, /nativeSaveTextFile/);
  assert.match(bridgeSrc, /当前网络已断开/);

  const csvSrc = read('src/services/csvProductService.js');
  assert.match(csvSrc, /nativeSaveTextFile/);

  const realtimeSrc = read('src/components/notifications/RealtimeNotificationHost.jsx');
  assert.match(realtimeSrc, /nativeShowNotification/);

  const pushCardSrc = read('src/components/notifications/PushNotificationSettingsCard.jsx');
  assert.match(pushCardSrc, /isNativeAndroidApp/);
  assert.match(pushCardSrc, /大马优品 Android App 系统通知/);

  const chatWidgetSrc = read('src/components/support/SupportChatWidget.jsx');
  assert.match(chatWidgetSrc, /myyoupin:android-back/);
  assert.match(chatWidgetSrc, /data-no-pull-refresh/);

  const dashboardSrc = read('src/components/layout/DashboardLayout.jsx');
  assert.match(dashboardSrc, /myyoupin:android-back/);

  const navbarSrc = read('src/components/layout/Navbar.jsx');
  assert.match(navbarSrc, /myyoupin:android-back/);
});

test('Android native shell enforces security, SPA 404 handling, SwipeRefresh, ProgressBar, and media permissions', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/);
  assert.match(manifest, /android\.permission\.INTERNET/);
  assert.match(manifest, /android\.permission\.CAMERA/);
  assert.match(manifest, /android\.permission\.READ_MEDIA_IMAGES/);
  assert.match(manifest, /android\.permission\.READ_MEDIA_VIDEO/);
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/);
  assert.match(manifest, /android:windowSoftInputMode="adjustResize"/);
  assert.match(manifest, /android:host="myyoupin\.com"/);
  assert.match(manifest, /<queries>/);

  const netSec = read('android/app/src/main/res/xml/network_security_config.xml');
  assert.match(netSec, /cleartextTrafficPermitted="false"/);

  const mainActivity = read('android/app/src/main/java/com/myyoupin/app/MainActivity.java');
  assert.match(mainActivity, /setOnApplyWindowInsetsListener/);
  assert.match(mainActivity, /setAcceptThirdPartyCookies/);
  assert.match(mainActivity, /SwipeRefreshLayout/);
  assert.match(mainActivity, /statusCode == 404 && isMyYouPinHost/);
  assert.match(mainActivity, /addJavascriptInterface\(new MyYouPinNativeBridge\(\), "MyYouPinNative"\)/);
  assert.match(mainActivity, /trustedOriginActive/);
  assert.match(mainActivity, /PrintManager/);
  assert.match(mainActivity, /MediaStore\.Downloads/);
  assert.match(mainActivity, /NotificationCompat/);
  assert.match(mainActivity, /setMediaPlaybackRequiresUserGesture\(false\)/);
});

test('Chinese search inputs and all shipping address forms are hardened against IME and autofill bugs', () => {
  const navbar = read('src/components/layout/Navbar.jsx');
  assert.match(navbar, /type="search"/);
  assert.match(navbar, /name="q"/);
  assert.match(navbar, /enterKeyHint="search"/);
  assert.match(navbar, /e\.currentTarget\?\.elements\?\.q\?\.value/);

  const searchPage = read('src/pages/public/SearchResultsPage.jsx');
  assert.match(searchPage, /type="search"/);
  assert.match(searchPage, /name="q"/);
  assert.match(searchPage, /e\.currentTarget\?\.elements\?\.q\?\.value/);

  const catalogSvc = read('src/services/catalogService.js');
  assert.match(catalogSvc, /category_id\.in\./);

  const addressFiles = [
    'src/pages/buyer/BuyerAddressesPage.jsx',
    'src/pages/public/CheckoutPage.jsx',
    'src/pages/admin/AdminBuyersPage.jsx',
    'src/components/support/StoreCatalogOfferModal.jsx',
  ];
  for (const rel of addressFiles) {
    const src = read(rel);
    assert.match(src, /name="phone"/, `${rel} should declare name="phone"`);
    assert.match(src, /autoComplete="tel"/, `${rel} should declare autoComplete="tel"`);
    assert.match(src, /name="city"/, `${rel} should declare name="city"`);
    assert.match(src, /autoComplete="address-level2"/, `${rel} should declare autoComplete="address-level2"`);
    assert.match(src, /\(prev\)\s*=>\s*\(\{\s*\.\.\.prev,\s*city:/, `${rel} should use functional updater for city`);
    assert.match(src, /\(prev\)\s*=>\s*\(\{\s*\.\.\.prev,\s*phone:/, `${rel} should use functional updater for phone`);
  }
});

test('v1.2.0 flagship upgrades: QR gallery save, native share, haptics, barcode scanner, mobile autocomplete, SW cache, FCM, App Links, banner, and crash telemetry', async () => {
  const {
    isAndroidMobileBrowser,
    nativeHaptic,
    nativeSaveImageToGallery,
    nativeScanBarcode,
    nativeShareContent,
    resolveNativeScanCallback,
  } = await import('../src/lib/nativeApp.js');
  const { parseSentryDsn } = await import('../src/lib/errorMonitor.js');

  // Mock Android native bridge round-trip for new v1.2.0 APIs
  const calls = [];
  const fakeWin = {
    MyYouPinNative: {
      saveImageUrlToGallery: (u, f) => {
        calls.push(['saveImg', u, f]);
        return true;
      },
      shareContent: (t, txt, u) => {
        calls.push(['share', t, txt, u]);
        return true;
      },
      hapticFeedback: (s) => calls.push(['haptic', s]),
      scanBarcode: (cbId) => {
        calls.push(['scan', cbId]);
        setTimeout(() => resolveNativeScanCallback(cbId, 'JT601234567890', null), 5);
      },
    },
  };

  assert.equal(await nativeSaveImageToGallery('https://myyoupin.com/qr.png', 'qr.png', fakeWin), true);
  assert.equal(
    await nativeShareContent({ title: '白咖啡', text: 'RM 28.90', url: 'https://myyoupin.com/products/coffee' }, fakeWin),
    'native'
  );
  assert.equal(nativeHaptic('success', fakeWin), true);
  const scanned = await nativeScanBarcode(fakeWin);
  assert.equal(scanned, 'JT601234567890');
  assert.equal(calls.length, 4);

  // Android mobile browser detection (banner shows on Android Chrome, hidden inside native app)
  assert.equal(
    isAndroidMobileBrowser({}, { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130' }),
    true
  );
  assert.equal(
    isAndroidMobileBrowser(
      { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } },
      { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' }
    ),
    false
  );

  // Sentry DSN parser
  const parsed = parseSentryDsn('https://abc123@o12345.ingest.sentry.io/98765');
  assert.ok(parsed?.envelopeUrl.includes('/api/98765/envelope/?sentry_key=abc123'));

  // File wiring checks
  assert.match(read('src/pages/public/PaymentPage.jsx'), /保存二维码到相册/);
  assert.match(read('src/components/wallet/WalletCenterPanel.jsx'), /保存二维码到相册/);
  assert.match(read('src/pages/public/ProductDetailPage.jsx'), /nativeShareContent/);
  assert.match(read('src/pages/public/StoreDetailPage.jsx'), /nativeShareContent/);
  assert.match(read('src/pages/admin/AdminOrdersPage.jsx'), /nativeScanBarcode/);
  assert.match(read('src/pages/agent/AgentOrdersPage.jsx'), /nativeScanBarcode/);
  assert.match(read('src/components/layout/Navbar.jsx'), /热门搜索/);
  assert.match(read('src/components/layout/StorefrontLayout.jsx'), /AppDownloadBanner/);
  assert.match(read('public/sw.js'), /myyoupin-static-v2/);
  assert.match(read('public/sw.js'), /addEventListener\('fetch'/);
  assert.match(read('public/.well-known/assetlinks.json'), /com\.myyoupin\.app/);
  const verMeta = JSON.parse(read('public/android-version.json'));
  assert.equal(verMeta.versionName, '1.3.1');
  assert.equal(verMeta.versionCode, 7);
  assert.equal(
    fs.existsSync(
      path.join(process.cwd(), 'android/app/src/main/res/drawable-nodpi/launch_brand_logo.png')
    ),
    true
  );
  assert.match(read('android/app/src/main/res/values/strings.xml'), /优选好物，品质生活/);
  assert.match(
    read('android/app/src/main/res/drawable/ic_launcher_background.xml'),
    /#FE6D02/
  );
  assert.match(
    read('android/app/src/main/java/com/myyoupin/app/MainActivity.java'),
    /installBrandedLaunchOverlay/
  );
  assert.match(read('supabase/migrations/053_android_fcm_push_tokens.sql'), /android_push_tokens/);
  assert.match(read('supabase/functions/send-web-push/index.ts'), /fcm\.googleapis\.com/);
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /android:autoVerify="true"/);
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /default_notification_channel_id/);
  assert.match(read('android/app/src/main/java/com/myyoupin/app/MainActivity.java'), /saveImageUrlToGallery/);
  assert.match(read('android/app/src/main/java/com/myyoupin/app/MainActivity.java'), /GmsBarcodeScanning/);
  assert.match(read('android/app/src/main/java/com/myyoupin/app/MainActivity.java'), /public boolean isFcmConfigured/);
  assert.match(read('src/services/nativePushService.js'), /if \(!isAndroidFcmConfigured\(\)\)/);
  assert.match(read('.github/workflows/build-android-apk.yml'), /gh release/);

  // Guard regression: isAndroidFcmConfigured must default to false when bridge lacks isFcmConfigured or returns false
  const { isAndroidFcmConfigured } = await import('../src/lib/nativeApp.js');
  assert.equal(isAndroidFcmConfigured({ MyYouPinNative: {} }), false);
  assert.equal(isAndroidFcmConfigured({ MyYouPinNative: { isFcmConfigured: () => false } }), false);
  assert.equal(isAndroidFcmConfigured({ MyYouPinNative: { isFcmConfigured: () => true } }), true);
});


