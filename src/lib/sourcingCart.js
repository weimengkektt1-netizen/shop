export const CART_STORAGE_PREFIX = 'myyoupin_sourcing_cart_v1';
export const CART_VARIANT_SEPARATOR = '::';

export function getVariantCartKey(productId, variantId) {
  return `${productId}${CART_VARIANT_SEPARATOR}${variantId}`;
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
  const key = getSourcingCartStorageKey(userId);
  if (cart && Object.keys(cart).length > 0) {
    localStorage.setItem(key, JSON.stringify(cart));
  } else {
    localStorage.removeItem(key);
  }
}

export function getSourcingCartCount(cart) {
  return Object.values(cart || {}).reduce(
    (total, quantity) => total + (Number.isInteger(quantity) && quantity > 0 ? quantity : 0),
    0
  );
}
