export const CART_STORAGE_PREFIX = 'myyoupin_sourcing_cart_v1';
export const CART_VARIANT_SEPARATOR = '::';
export const SOURCING_CART_UPDATED_EVENT = 'myyoupin:sourcing-cart-updated';

export function getVariantCartKey(productId, variantId) {
  return `${productId}${CART_VARIANT_SEPARATOR}${variantId}`;
}

export function parseSourcingCartKey(cartKey) {
  const raw = String(cartKey || '');
  const idx = raw.indexOf(CART_VARIANT_SEPARATOR);
  if (idx < 0) {
    return { productId: raw, variantId: '' };
  }
  return {
    productId: raw.slice(0, idx),
    variantId: raw.slice(idx + CART_VARIANT_SEPARATOR.length),
  };
}

export function getSourcingCartScopeKey(isSuperAdmin, targetMerchantId = '') {
  if (isSuperAdmin && targetMerchantId) {
    return `merchant_${targetMerchantId}`;
  }
  return 'self';
}

export function getSourcingCartStorageKey(userId) {
  return `${CART_STORAGE_PREFIX}_${userId || 'unknown'}`;
}

export function readSourcingCart(userId) {
  if (!userId) return {};
  try {
    const saved = JSON.parse(localStorage.getItem(getSourcingCartStorageKey(userId)) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        ([id, quantity]) => id && Number.isInteger(quantity) && quantity > 0
      )
    );
  } catch {
    return {};
  }
}

export function writeSourcingCart(userId, cart) {
  if (!userId) return;
  try {
    const key = getSourcingCartStorageKey(userId);
    if (cart && Object.keys(cart).length > 0) {
      localStorage.setItem(key, JSON.stringify(cart));
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or private browsing SecurityError
  }
}

export function getSourcingCartCount(cart) {
  return Object.values(cart || {}).reduce(
    (total, quantity) => total + (Number.isInteger(quantity) && quantity > 0 ? quantity : 0),
    0
  );
}

export function notifySourcingCartUpdated(detail = {}) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(SOURCING_CART_UPDATED_EVENT, { detail }));
  } catch {
    // ignore environments without CustomEvent
  }
}
