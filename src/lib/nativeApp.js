export const LIVE_APP_URL = 'https://myyoupin.com';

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
