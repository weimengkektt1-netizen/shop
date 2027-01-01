export const LIVE_APP_URL = 'https://myyoupin.com';

const INTERNAL_HOSTS = new Set(['myyoupin.com', 'www.myyoupin.com', 'localhost', '127.0.0.1']);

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

/**
 * Determines whether a URL belongs to the MYYouPin site (should stay inside the app WebView)
 * versus an external link (should open in system browser / custom tab).
 */
export function isInternalAppUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return true;
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('?')
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'myyoupin:') return true;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      INTERNAL_HOSTS.has(host) ||
      host.endsWith('.myyoupin.com') ||
      host.endsWith('.supabase.co')
    );
  } catch {
    return false;
  }
}

/**
 * Extracts an in-app React Router path (+ query + hash) from an incoming deep link or universal link.
 * Returns null if the URL does not belong to MYYouPin.
 */
export function parseDeepLinkPath(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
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
 * or 'back' when there is navigation history to return to.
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
