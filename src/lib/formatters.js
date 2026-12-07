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
 * Calculate weight- and carrier-based Malaysia shipping fee (matches SQL place_order logic).
 */
export function calcCarrierShippingFeeMYR({
  subtotal = 0,
  weightGrams = 500,
  state = 'W.P. Kuala Lumpur',
  carrier = null,
  settings = DEFAULT_PLATFORM_SETTINGS,
}) {
  if (carrier?.code === 'self_pickup') return 0;
  const sub = Number(subtotal ?? 0);
  const threshold = Number(
    carrier?.free_threshold_myr ?? settings?.free_shipping_threshold_myr ?? 69
  );
  if (threshold > 0 && sub >= threshold) return 0;
  const totalGrams = Math.max(1, Number(weightGrams || 500));
  const extraKg = Math.max(0, Math.ceil(Math.max(0, totalGrams - 1000) / 1000));
  const isEast = EAST_MALAYSIA_STATES.has(state);
  const base = isEast
    ? Number(carrier?.east_base_myr ?? settings?.east_my_shipping_fee_myr ?? 15)
    : Number(carrier?.west_base_myr ?? settings?.west_my_shipping_fee_myr ?? 8);
  const perKg = isEast
    ? Number(carrier?.east_per_kg_myr ?? 6)
    : Number(carrier?.west_per_kg_myr ?? 2.5);
  return Number((base + extraKg * perKg).toFixed(2));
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
