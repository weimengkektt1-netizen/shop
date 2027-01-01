import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  getNativePlatform,
  isInternalAppUrl,
  isNativeApp,
  parseDeepLinkPath,
  resolveAndroidBackAction,
} from '../../lib/nativeApp.js';

const DOUBLE_BACK_EXIT_WINDOW_MS = 2000;

/**
 * Bridges native Android Capacitor capabilities (StatusBar, SplashScreen,
 * hardware back button with double-tap exit, deep links, external browser)
 * when running inside the MYYouPin Android app. No-op on standard web browsers.
 */
export default function NativeAppBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationRef = useRef(location);
  const lastBackPressRef = useRef(0);
  const toastTimerRef = useRef(null);
  const [exitToastVisible, setExitToastVisible] = useState(false);

  locationRef.current = location;

  useEffect(() => {
    if (!isNativeApp()) return undefined;

    const platform = getNativePlatform();
    const html = document.documentElement;
    html.classList.add('native-mobile-app');
    if (platform === 'android') {
      html.classList.add('native-android-app');
    }

    let disposed = false;
    const listenerHandles = [];

    const setupNativeShell = async () => {
      try {
        const [{ App: CapApp }, { StatusBar, Style }, { SplashScreen }, { Browser }] =
          await Promise.all([
            import('@capacitor/app'),
            import('@capacitor/status-bar'),
            import('@capacitor/splash-screen'),
            import('@capacitor/browser'),
          ]);

        if (disposed) return;

        // Configure Android status bar to blend cleanly with the dark top announcement bar
        try {
          await StatusBar.setOverlaysWebView({ overlay: false });
          await StatusBar.setBackgroundColor({ color: '#0f172a' });
          await StatusBar.setStyle({ style: Style.Dark });
        } catch {
          // Ignore status bar errors on unsupported devices
        }

        // Hide splash screen smoothly after initial render
        try {
          await SplashScreen.hide();
        } catch {
          // Ignore if already hidden
        }

        // Handle Android hardware / gesture back button
        const backHandle = await CapApp.addListener('backButton', ({ canGoBack }) => {
          const action = resolveAndroidBackAction({
            pathname: locationRef.current?.pathname || '/',
            canGoBack,
            historyLength: window.history.length,
          });

          if (action === 'back') {
            window.history.back();
            return;
          }

          if (action === 'home') {
            navigate('/', { replace: true });
            return;
          }

          const now = Date.now();
          if (now - lastBackPressRef.current < DOUBLE_BACK_EXIT_WINDOW_MS) {
            CapApp.exitApp();
            return;
          }

          lastBackPressRef.current = now;
          setExitToastVisible(true);
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
          toastTimerRef.current = setTimeout(() => {
            setExitToastVisible(false);
          }, DOUBLE_BACK_EXIT_WINDOW_MS);
        });
        listenerHandles.push(backHandle);

        // Handle incoming deep links (https://myyoupin.com/... or myyoupin://...)
        const urlHandle = await CapApp.addListener('appUrlOpen', ({ url }) => {
          const targetPath = parseDeepLinkPath(url);
          if (targetPath) {
            navigate(targetPath);
          }
        });
        listenerHandles.push(urlHandle);

        // Open external target="_blank" HTTP(S) links in Android Custom Tabs instead of trapping WebView
        const onDocumentClick = (event) => {
          const anchor = event.target?.closest?.('a[href]');
          if (!anchor) return;
          const href = anchor.getAttribute('href');
          if (!href) return;
          const target = anchor.getAttribute('target');
          if (
            (target === '_blank' || !isInternalAppUrl(href)) &&
            /^https?:\/\//i.test(href) &&
            !isInternalAppUrl(href)
          ) {
            event.preventDefault();
            Browser.open({ url: href }).catch(() => {
              window.open(href, '_system');
            });
          }
        };
        document.addEventListener('click', onDocumentClick);
        listenerHandles.push({
          remove: () => document.removeEventListener('click', onDocumentClick),
        });
      } catch (err) {
        console.warn('NativeAppBridge initialization skipped:', err);
      }
    };

    setupNativeShell();

    return () => {
      disposed = true;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      html.classList.remove('native-mobile-app', 'native-android-app');
      for (const handle of listenerHandles) {
        try {
          handle?.remove?.();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, [navigate]);

  if (!exitToastVisible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full bg-slate-900/90 text-white text-xs font-medium shadow-lg pointer-events-none whitespace-nowrap"
    >
      再按一次返回键退出大马优品
    </div>
  );
}
