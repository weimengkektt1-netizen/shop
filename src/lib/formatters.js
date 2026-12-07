import { EAST_MALAYSIA_STATES, DEFAULT_PLATFORM_SETTINGS } from './constants.js';

/**
 * Format numeric amounts consistently in Malaysian Ringgit (RM).
 */
export function formatMYR(amount) {
  const numeric = Number(amount ?? 0);
  if (!Number.isFinite(numeric)) return 'RM 0.00';
  return `RM ${numeric.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Compute discount percentage from compare-at price and current price.
 */
export function calcDiscountPercent(price, compareAtPrice) {
  const p = Number(price);
  const c = Number(compareAtPrice);
  if (!Number.isFinite(p) || !Number.isFinite(c) || c <= p || c <= 0) return 0;
  return Math.round(((c - p) / c) * 100);
}

/**
 * Calculate Malaysia shipping fee for a single merchant order subtotal.
 */
export function calcShippingFeeMYR(subtotal, state, settings = DEFAULT_PLATFORM_SETTINGS) {
  const sub = Number(subtotal ?? 0);
  const threshold = Number(settings?.free_shipping_threshold_myr ?? 69);
  if (sub >= threshold && threshold > 0) return 0;
  if (EAST_MALAYSIA_STATES.has(state)) {
    return Number(settings?.east_my_shipping_fee_myr ?? 15);
  }
  return Number(settings?.west_my_shipping_fee_myr ?? 8);
}

/**
 * Validate Malaysian 5-digit postcode.
 */
export function isValidMalaysiaPostcode(postcode) {
  return /^\d{5}$/.test(String(postcode ?? '').trim());
}

/**
 * Format ISO timestamp into readable Malaysian local date-time.
 */
export function formatDateTimeMY(isoString) {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('zh-MY', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Build URL-safe slug with short random suffix if needed.
 */
export function slugify(text) {
  const base = String(text ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `item-${Date.now().toString(36)}`;
}
