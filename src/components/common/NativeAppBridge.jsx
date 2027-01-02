import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { WifiOff, Wifi } from 'lucide-react';
import {
  classifyNativeLinkAction,
  getNativeAndroidBridge,
  getNativePlatform,
  isNativeApp,
  nativeCopyToClipboard,
  nativePrintPage,
  nativeSaveTextFile,
  parseDeepLinkPath,
  resolveAndroidBackAction,
  setNativePullToRefreshEnabled,
} from '../../lib/nativeApp.js';

const DOUBLE_BACK_EXIT_WINDOW_MS = 2000;

/**
 * Checks whether the touch target resides inside a scrollable inner container
 * (such as a modal, chat history, or sidebar drawer) so SwipeRefreshLayout
 * does not accidentally trigger while the user scrolls inside that element.
 */
function isInsideScrolledInnerContainer(startEl) {
  let el = startEl;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.dataset?.noPullRefresh === 'true') return true;
    const role = el.getAttribute?.('role');
    if (role === 'dialog' || el.getAttribute?.('aria-modal') === 'true') {
      return true;
    }
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const overflowX = style.overflowX;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight + 2 &&
      el.scrollTop > 0
    ) {
      return true;
    }
    if (
      (overflowX === 'auto' || overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 4
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Bridges native Android Capacitor capabilities (StatusBar, SplashScreen,
 * hardware back button with double-tap exit, deep links, Chrome Custom Tabs
 * for external & Supabase media links, native Clipboard / Print / CSV Downloads,
 * keyboard-aware bottom nav, smart pull-to-refresh guard, and offline banner).
 * No-op on standard web browsers.
 */
export default function NativeAppBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  const navigateRef = useRef(navigate);
  const locationRef = useRef(location);
  const lastBackPressRef = useRef(0);
  const toastTimerRef = useRef(null);
  const onlineBannerTimerRef = useRef(null);

  const [exitToastVisible, setExitToastVisible] = useState(false);
  const [networkState, setNetworkState] = useState('online'); // 'online' | 'offline' | 'reconnected'

  navigateRef.current = navigate;
  locationRef.current = location;

  useEffect(() => {
    if (!isNativeApp()) return undefined;

    const platform = getNativePlatform();
    const html = document.documentElement;
    html.classList.add('native-mobile-app');
    if (platform === 'android') {
      html.classList.add('native-android-app');
    }

    const nativeBridge = getNativeAndroidBridge();
    let disposed = false;
    const cleanups = [];

    // 1. Register keyboard visibility hook called by MainActivity inset listener
    window.__myyoupinSetKeyboardOpen = (isOpen) => {
      html.classList.toggle('android-keyboard-open', Boolean(isOpen));
    };
    cleanups.push(() => {
      delete window.__myyoupinSetKeyboardOpen;
      html.classList.remove('android-keyboard-open');
    });

    // 2. Register notification tap navigation hook called by MainActivity
    window.__myyoupinNavigate = (rawRoute) => {
      const target = parseDeepLinkPath(rawRoute);
      if (target) {
        navigateRef.current(target);
        return true;
      }
      return false;
    };
    cleanups.push(() => {
      delete window.__myyoupinNavigate;
    });

    // Consume any pending notification route that launched the app cold
    if (nativeBridge && typeof nativeBridge.consumePendingRoute === 'function') {
      try {
        const pending = nativeBridge.consumePendingRoute();
        const parsedPending = parseDeepLinkPath(pending);
        if (parsedPending && parsedPending !== locationRef.current?.pathname) {
          navigateRef.current(parsedPending);
        }
      } catch {
        // ignore
      }
    }

    // 3. Patch navigator.clipboard.writeText to guarantee reliable copying on Android WebView
    if (nativeBridge && typeof nativeBridge.copyToClipboard === 'function') {
      const originalClipboard = navigator.clipboard;
      const originalWriteText = originalClipboard?.writeText?.bind(originalClipboard);
      const patchedWriteText = async (text) => {
        if (nativeCopyToClipboard(text)) return;
        if (originalWriteText) {
          return originalWriteText(text);
        }
        throw new Error('Clipboard unavailable');
      };
      try {
        if (originalClipboard) {
          Object.defineProperty(originalClipboard, 'writeText', {
            configurable: true,
            writable: true,
            value: patchedWriteText,
          });
          cleanups.push(() => {
            if (originalWriteText) {
              Object.defineProperty(originalClipboard, 'writeText', {
                configurable: true,
                writable: true,
                value: originalWriteText,
              });
            }
          });
        } else {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            writable: true,
            value: { writeText: patchedWriteText },
          });
        }
      } catch {
        // fallback if clipboard object is non-configurable
      }
    }

    // 4. Patch window.print() to open native Android Print / Save-as-PDF dialog
    if (nativeBridge && typeof nativeBridge.printPage === 'function') {
      const originalPrint = window.print?.bind(window);
      window.print = () => {
        const handled = nativePrintPage(document.title || '大马优品订单单据');
        if (!handled && originalPrint) {
          originalPrint();
        }
      };
      cleanups.push(() => {
        if (originalPrint) window.print = originalPrint;
      });
    }

    // 5. Real-time online / offline banner while browsing inside the app
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setNetworkState('offline');
    }
    const handleOffline = () => {
      if (onlineBannerTimerRef.current) clearTimeout(onlineBannerTimerRef.current);
      setNetworkState('offline');
    };
    const handleOnline = () => {
      setNetworkState('reconnected');
      if (onlineBannerTimerRef.current) clearTimeout(onlineBannerTimerRef.current);
      onlineBannerTimerRef.current = setTimeout(() => {
        setNetworkState('online');
      }, 2600);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    cleanups.push(() => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (onlineBannerTimerRef.current) clearTimeout(onlineBannerTimerRef.current);
    });

    // 6. Smart Pull-to-Refresh guard so scrolling inside modals/chats/sliders never triggers reload
    const handleTouchStart = (event) => {
      const target = event.target;
      const atTop = (window.scrollY || document.documentElement.scrollTop || 0) <= 1;
      const blockedByInner = isInsideScrolledInnerContainer(target);
      setNativePullToRefreshEnabled(atTop && !blockedByInner);
    };
    const handleScroll = () => {
      const atTop = (window.scrollY || document.documentElement.scrollTop || 0) <= 1;
      setNativePullToRefreshEnabled(atTop);
    };
    document.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    cleanups.push(() => {
      document.removeEventListener('touchstart', handleTouchStart, { capture: true });
      window.removeEventListener('scroll', handleScroll);
      setNativePullToRefreshEnabled(true);
    });

    // 7. Initialize Capacitor plugins (StatusBar, SplashScreen, App back/deeplink, Browser)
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

        try {
          await StatusBar.setOverlaysWebView({ overlay: false });
          await StatusBar.setBackgroundColor({ color: '#0f172a' });
          await StatusBar.setStyle({ style: Style.Dark });
        } catch {
          // Ignore on unsupported devices
        }

        try {
          await SplashScreen.hide();
        } catch {
          // Ignore if already hidden
        }

        // Hardware / gesture back button with modal close -> history back -> double-tap exit
        const backHandle = await CapApp.addListener('backButton', ({ canGoBack }) => {
          // Allow active overlays/modals to consume Back first
          const backEvent = new CustomEvent('myyoupin:android-back', { cancelable: true });
          window.dispatchEvent(backEvent);
          if (backEvent.defaultPrevented) return;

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
            navigateRef.current('/', { replace: true });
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
        cleanups.push(() => backHandle?.remove?.());

        // Deep links (https://myyoupin.com/... or myyoupin://...)
        const urlHandle = await CapApp.addListener('appUrlOpen', ({ url }) => {
          const targetPath = parseDeepLinkPath(url);
          if (targetPath) {
            navigateRef.current(targetPath);
          }
        });
        cleanups.push(() => urlHandle?.remove?.());

        // Intercept anchor clicks:
        // - Blob download links (<a download href="blob:...">) -> save natively to Downloads
        // - Internal SPA target="_blank" links (/stores/..., myyoupin.com/...) -> React Router navigate
        // - External HTTP(S) & Supabase Storage images/proofs -> Android Chrome Custom Tabs
        const onDocumentClick = (event) => {
          const anchor = event.target?.closest?.('a[href]');
          if (!anchor) return;
          const href = anchor.getAttribute('href') || '';
          const target = anchor.getAttribute('target') || '';
          const downloadAttr = anchor.getAttribute('download');
          const hasDownload = anchor.hasAttribute('download');

          if (hasDownload && href.startsWith('blob:') && nativeBridge) {
            event.preventDefault();
            const filename = downloadAttr || 'myyoupin-export.csv';
            fetch(href)
              .then((res) => res.text())
              .then((text) => {
                nativeSaveTextFile(filename, 'text/csv;charset=utf-8', text);
              })
              .catch(() => {
                // ignore blob read error
              });
            return;
          }

          const linkAction = classifyNativeLinkAction(href, target, hasDownload);
          if (linkAction === 'spa') {
            const path = parseDeepLinkPath(href);
            if (path) {
              event.preventDefault();
              navigateRef.current(path);
            }
            return;
          }
          if (linkAction === 'browser') {
            event.preventDefault();
            Browser.open({ url: href, toolbarColor: '#0f172a' }).catch(() => {
              window.location.href = href;
            });
          }
        };
        document.addEventListener('click', onDocumentClick, true);
        cleanups.push(() => document.removeEventListener('click', onDocumentClick, true));

        // Patch window.open so programmatic popups route cleanly inside Android
        const originalOpen = window.open?.bind(window);
        window.open = (url, target, features) => {
          if (typeof url === 'string' && url.trim()) {
            const linkAction = classifyNativeLinkAction(url, '_blank', false);
            if (linkAction === 'spa') {
              const path = parseDeepLinkPath(url);
              if (path) navigateRef.current(path);
              return null;
            }
            if (linkAction === 'browser') {
              Browser.open({ url, toolbarColor: '#0f172a' }).catch(() => {});
              return null;
            }
          }
          return originalOpen ? originalOpen(url, target, features) : null;
        };
        cleanups.push(() => {
          if (originalOpen) window.open = originalOpen;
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
      for (const cleanup of cleanups) {
        try {
          cleanup();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, []);

  return (
    <>
      {networkState === 'offline' && (
        <div
          role="alert"
          className="fixed top-2 left-1/2 -translate-x-1/2 z-[110] max-w-[92vw] px-3.5 py-2 rounded-full bg-rose-600 text-white text-xs font-semibold shadow-lg flex items-center gap-1.5"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>当前网络已断开，请检查 Wi-Fi 或移动数据</span>
        </div>
      )}
      {networkState === 'reconnected' && (
        <div
          role="status"
          className="fixed top-2 left-1/2 -translate-x-1/2 z-[110] max-w-[92vw] px-3.5 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold shadow-lg flex items-center gap-1.5"
        >
          <Wifi className="w-3.5 h-3.5 shrink-0" />
          <span>网络已恢复连接</span>
        </div>
      )}
      {exitToastVisible && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[110] px-4 py-2 rounded-full bg-slate-900/90 text-white text-xs font-medium shadow-lg pointer-events-none whitespace-nowrap"
        >
          再按一次返回键退出大马优品
        </div>
      )}
    </>
  );
}
