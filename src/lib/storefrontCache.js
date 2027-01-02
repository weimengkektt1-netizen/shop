export const STOREFRONT_CACHE_PREFIX = 'myyoupin_swr_v1:';
export const DEFAULT_STOREFRONT_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours

function getDefaultStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * Reads a versioned stale-while-revalidate snapshot from localStorage.
 * Returns null if missing, expired, or corrupted.
 */
export function readStorefrontCache(
  key,
  { maxAgeMs = DEFAULT_STOREFRONT_CACHE_MAX_AGE_MS, storage = getDefaultStorage(), now = Date.now() } = {}
) {
  if (!key || !storage) return null;
  const fullKey = `${STOREFRONT_CACHE_PREFIX}${key}`;
  try {
    const raw = storage.getItem(fullKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const savedAt = Number(parsed.savedAt);
    if (!Number.isFinite(savedAt)) return null;
    if (maxAgeMs > 0 && now - savedAt > maxAgeMs) {
      return null;
    }
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

/**
 * Persists a storefront snapshot for instant cold-open hydration.
 * Quota-safe: evicts older storefront cache keys if localStorage is full.
 */
export function writeStorefrontCache(
  key,
  data,
  { storage = getDefaultStorage(), now = Date.now() } = {}
) {
  if (!key || !storage) return false;
  const fullKey = `${STOREFRONT_CACHE_PREFIX}${key}`;
  const payload = JSON.stringify({ savedAt: now, data });
  try {
    storage.setItem(fullKey, payload);
    return true;
  } catch {
    // Evict older SWR cache entries and retry once if storage quota is tight
    try {
      const keysToRemove = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k && k.startsWith(STOREFRONT_CACHE_PREFIX) && k !== fullKey) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => storage.removeItem(k));
      storage.setItem(fullKey, payload);
      return true;
    } catch {
      return false;
    }
  }
}

export function clearStorefrontCache(key, { storage = getDefaultStorage() } = {}) {
  if (!storage) return;
  try {
    if (key) {
      storage.removeItem(`${STOREFRONT_CACHE_PREFIX}${key}`);
      return;
    }
    const keysToRemove = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && k.startsWith(STOREFRONT_CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => storage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}
