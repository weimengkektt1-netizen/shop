export const LIVE_APP_URL = 'https://myyoupin.com';
export const ANDROID_APK_DIRECT_URL =
  'https://github.com/weimengkektt1-netizen/shop/releases/latest/download/MYYouPin-Android.apk';

const INTERNAL_SPA_HOSTS = new Set([
  'myyoupin.com',
  'www.myyoupin.com',
  'localhost',
  '127.0.0.1',
]);

const ROOT_EXIT_PATHS = new Set(['/', '/index.html']);

/**
 * Safely checks whether the current runtime is inside a native Capacitor container.
 */
export function isNativeApp(win = typeof window !== 'undefined' ? window : undefined) {
  if (!win) return false;
  const cap = win.Capacitor;
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      return false;
    }
  }
  return cap.getPlatform?.() === 'android' || cap.getPlatform?.() === 'ios';
}

export function getNativePlatform(win = typeof window !== 'undefined' ? window : undefined) {
  if (!isNativeApp(win)) return 'web';
  try {
    return win.Capacitor?.getPlatform?.() || 'web';
  } catch {
    return 'web';
  }
}

export function isNativeAndroidApp(win = typeof window !== 'undefined' ? window : undefined) {
  return getNativePlatform(win) === 'android';
}

export function isAndroidMobileBrowser(
  win = typeof window !== 'undefined' ? window : undefined,
  nav = typeof navigator !== 'undefined' ? navigator : undefined
) {
  if (!win || !nav) return false;
  if (isNativeApp(win)) return false;
  const ua = nav.userAgent || '';
  return /Android/i.test(ua);
}

export function getNativeAndroidBridge(win = typeof window !== 'undefined' ? window : undefined) {
  if (!win || !win.MyYouPinNative) return null;
  return win.MyYouPinNative;
}

/**
 * Determines whether a URL is an internal MYYouPin SPA route (should navigate inside React Router).
 * Note: Supabase Storage URLs (*.supabase.co) are NOT SPA pages — they are media/documents
 * that should open cleanly in Custom Tabs when tapped with target="_blank".
 */
export function isInternalSpaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('#') || trimmed.startsWith('?')) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'myyoupin:') return true;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return INTERNAL_SPA_HOSTS.has(host) || host.endsWith('.myyoupin.com');
  } catch {
    return false;
  }
}

/**
 * Determines whether a URL belongs to MYYouPin infrastructure (kept for backwards compatibility).
 */
export function isInternalAppUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return true;
  if (isInternalSpaUrl(rawUrl)) return true;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname.toLowerCase().endsWith('.supabase.co');
  } catch {
    return false;
  }
}

/**
 * Classifies how an anchor click should behave inside the native Android app:
 * - 'spa'      -> navigate inside React Router (including target="_blank" links to /stores/... or myyoupin.com/...)
 * - 'browser'  -> open in Android Chrome Custom Tab (external HTTPS sites & Supabase storage images/proofs)
 * - 'native'   -> pass through to Android WebView/OS (tel:, mailto:, sms:, whatsapp:, blob:, download)
 * - 'default'  -> standard browser/Router behavior
 */
export function classifyNativeLinkAction(href, target = '', hasDownload = false) {
  if (!href || typeof href !== 'string') return 'default';
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('javascript:')) return 'default';
  if (hasDownload || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return 'native';
  }
  if (/^(tel|mailto|sms|whatsapp):/i.test(trimmed)) {
    return 'native';
  }
  if (isInternalSpaUrl(trimmed)) {
    return target === '_blank' ? 'spa' : 'default';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return 'browser';
  }
  return 'default';
}

/**
 * Extracts an in-app React Router path (+ query + hash) from an incoming deep link or internal URL.
 * Returns null if the URL does not belong to MYYouPin SPA.
 */
export function parseDeepLinkPath(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'myyoupin:') {
      const hostPart = parsed.hostname ? `/${parsed.hostname}` : '';
      const pathPart = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
      const combined = `${hostPart}${pathPart}` || '/';
      return `${combined}${parsed.search || ''}${parsed.hash || ''}`;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'myyoupin.com' || host === 'www.myyoupin.com') {
      const path = parsed.pathname || '/';
      return `${path}${parsed.search || ''}${parsed.hash || ''}`;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Decides what action the Android hardware back button should perform.
 * Returns 'exit_prompt' when on the root home screen (double-tap to exit),
 * 'back' when there is navigation history to return to, or 'home' otherwise.
 */
export function resolveAndroidBackAction({ pathname = '/', canGoBack = false, historyLength = 1 }) {
  const normalizedPath = String(pathname || '/').replace(/\/+$/, '') || '/';
  if (ROOT_EXIT_PATHS.has(normalizedPath)) {
    return 'exit_prompt';
  }
  if (canGoBack || historyLength > 1) {
    return 'back';
  }
  return 'home';
}

export function nativeCopyToClipboard(text, win = typeof window !== 'undefined' ? window : undefined) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.copyToClipboard === 'function') {
    try {
      return Boolean(bridge.copyToClipboard(String(text ?? '')));
    } catch {
      return false;
    }
  }
  return false;
}

export function nativeSaveTextFile(
  filename,
  mimeType,
  content,
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.saveTextFile === 'function') {
    try {
      return Boolean(
        bridge.saveTextFile(
          String(filename || 'myyoupin-export.csv'),
          String(mimeType || 'text/csv'),
          String(content ?? '')
        )
      );
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Saves an HTTPS image (such as a DuitNow / TNG / bank payment QR code) directly into
 * the phone's Pictures/MYYouPin gallery on Android, or triggers a clean browser download on web.
 */
export async function nativeSaveImageToGallery(
  imageUrl,
  filename = 'MYYouPin-QR.png',
  win = typeof window !== 'undefined' ? window : undefined
) {
  if (!imageUrl) return false;
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.saveImageUrlToGallery === 'function') {
    try {
      return Boolean(bridge.saveImageUrlToGallery(String(imageUrl), String(filename || 'MYYouPin-QR.png')));
    } catch {
      return false;
    }
  }
  if (!win || typeof document === 'undefined') return false;
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) throw new Error('Image fetch failed');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename || 'MYYouPin-QR.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    return true;
  } catch {
    win.open?.(imageUrl, '_blank', 'noopener,noreferrer');
    return true;
  }
}

/**
 * Shares a product or store using Android's native share sheet (WhatsApp / WeChat / Telegram),
 * falling back to Web Share API and then clipboard copy.
 * Returns 'native' | 'web_share' | 'clipboard' | 'failed'.
 */
export async function nativeShareContent(
  { title = '大马优品 MYYouPin', text = '', url = '' } = {},
  win = typeof window !== 'undefined' ? window : undefined,
  nav = typeof navigator !== 'undefined' ? navigator : undefined
) {
  const shareUrl = url || (win?.location?.href ?? LIVE_APP_URL);
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.shareContent === 'function') {
    try {
      const ok = Boolean(bridge.shareContent(String(title || ''), String(text || ''), String(shareUrl)));
      if (ok) return 'native';
    } catch {
      // fall through
    }
  }
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({ title, text, url: shareUrl });
      return 'web_share';
    } catch (err) {
      if (err?.name === 'AbortError') return 'web_share';
    }
  }
  try {
    const copyText = text ? `${text}\n${shareUrl}` : shareUrl;
    if (nativeCopyToClipboard(copyText, win)) return 'clipboard';
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(copyText);
      return 'clipboard';
    }
  } catch {
    // ignore
  }
  return 'failed';
}

export function nativeHaptic(
  style = 'light',
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.hapticFeedback === 'function') {
    try {
      bridge.hapticFeedback(String(style || 'light'));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function hasNativeBarcodeScanner(win = typeof window !== 'undefined' ? window : undefined) {
  const bridge = getNativeAndroidBridge(win);
  return Boolean(bridge && typeof bridge.scanBarcode === 'function');
}

const pendingScanResolvers = new Map();

export function resolveNativeScanCallback(callbackId, code, errorMessage) {
  const entry = pendingScanResolvers.get(callbackId);
  if (!entry) return false;
  pendingScanResolvers.delete(callbackId);
  clearTimeout(entry.timer);
  if (code) {
    entry.resolve(String(code));
  } else {
    entry.reject(new Error(errorMessage || 'CANCELLED'));
  }
  return true;
}

/**
 * Launches Android's native Google ML Kit Barcode/QR scanner for courier waybills & SKUs.
 * Resolves to the scanned string, or rejects with Error('CANCELLED' | 'SCANNER_UNAVAILABLE').
 */
export function nativeScanBarcode(win = typeof window !== 'undefined' ? window : undefined) {
  const bridge = getNativeAndroidBridge(win);
  if (!bridge || typeof bridge.scanBarcode !== 'function') {
    return Promise.reject(new Error('SCANNER_UNAVAILABLE'));
  }
  return new Promise((resolve, reject) => {
    const callbackId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const timer = setTimeout(() => {
      if (pendingScanResolvers.has(callbackId)) {
        pendingScanResolvers.delete(callbackId);
        reject(new Error('SCAN_TIMEOUT'));
      }
    }, 60000);
    pendingScanResolvers.set(callbackId, { resolve, reject, timer });
    try {
      bridge.scanBarcode(callbackId);
    } catch (err) {
      pendingScanResolvers.delete(callbackId);
      clearTimeout(timer);
      reject(err);
    }
  });
}

export function nativePrintPage(
  jobName,
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.printPage === 'function') {
    try {
      return Boolean(bridge.printPage(String(jobName || '大马优品订单单据')));
    } catch {
      return false;
    }
  }
  return false;
}

export function nativeShowNotification(
  title,
  body,
  route = '/notifications',
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.showLocalNotification === 'function') {
    try {
      return Boolean(
        bridge.showLocalNotification(
          String(title || '大马优品新提醒'),
          String(body || ''),
          String(route || '/notifications')
        )
      );
    } catch {
      return false;
    }
  }
  return false;
}

export function areNativeNotificationsEnabled(
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.areNotificationsEnabled === 'function') {
    try {
      return Boolean(bridge.areNotificationsEnabled());
    } catch {
      return false;
    }
  }
  return false;
}

export function isAndroidFcmConfigured(
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.isFcmConfigured === 'function') {
    try {
      return Boolean(bridge.isFcmConfigured());
    } catch {
      return false;
    }
  }
  return false;
}

export function requestNativeNotificationPermission(
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.requestNotificationPermission === 'function') {
    try {
      bridge.requestNotificationPermission();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function openNativeNotificationSettings(
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.openNotificationSettings === 'function') {
    try {
      bridge.openNotificationSettings();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function setNativePullToRefreshEnabled(
  enabled,
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.setPullToRefreshEnabled === 'function') {
    try {
      bridge.setPullToRefreshEnabled(Boolean(enabled));
    } catch {
      // ignore
    }
  }
}

export function getNativeAppVersion(win = typeof window !== 'undefined' ? window : undefined) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.getAppVersion === 'function') {
    try {
      return String(bridge.getAppVersion() || '');
    } catch {
      return '';
    }
  }
  return '';
}

export function getNativeAppVersionCode(win = typeof window !== 'undefined' ? window : undefined) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.getAppVersionCode === 'function') {
    try {
      const code = Number(bridge.getAppVersionCode());
      return Number.isFinite(code) ? code : 0;
    } catch {
      return 0;
    }
  }
  return 0;
}

export function reportNativeJsError(
  payload,
  win = typeof window !== 'undefined' ? window : undefined
) {
  const bridge = getNativeAndroidBridge(win);
  if (bridge && typeof bridge.reportJsError === 'function') {
    try {
      bridge.reportJsError(typeof payload === 'string' ? payload : JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
