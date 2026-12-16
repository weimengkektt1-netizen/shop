/**
 * Convert a zero-based index to Excel-style uppercase letter suffix:
 * 0 -> 'A', 1 -> 'B', ..., 25 -> 'Z', 26 -> 'AA', 27 -> 'AB', ...
 */
export function getVariantSkuSuffix(index) {
  let n = Math.max(0, Math.floor(Number(index) || 0));
  let suffix = '';
  do {
    suffix = String.fromCharCode(65 + (n % 26)) + suffix;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return suffix;
}

export function buildVariantSku(baseSku, index) {
  const clean = String(baseSku || '').trim();
  if (!clean) return '';
  return `${clean}${getVariantSkuSuffix(index)}`;
}

/**
 * When the product's base SKU changes, update any variant SKU that is blank
 * or still matches the previous auto-generated pattern, while keeping
 * manually customized variant SKUs untouched.
 */
export function syncVariantSkusOnBaseChange(variants, prevBaseSku, nextBaseSku) {
  return (variants || []).map((variant, index) => {
    const currentSku = String(variant?.sku || '').trim();
    const prevAuto = buildVariantSku(prevBaseSku, index);
    if (!currentSku || (prevAuto && currentSku === prevAuto)) {
      return {
        ...variant,
        sku: buildVariantSku(nextBaseSku, index),
      };
    }
    return variant;
  });
}

/**
 * Generate the next unused alphabetical variant SKU when adding a new variant row.
 */
export function getNextAutoVariantSku(baseSku, existingVariants = []) {
  const clean = String(baseSku || '').trim();
  if (!clean) return '';
  const used = new Set(
    (existingVariants || [])
      .map((v) => String(v?.sku || '').trim().toLowerCase())
      .filter(Boolean)
  );
  let idx = existingVariants.length;
  let candidate = buildVariantSku(clean, idx);
  while (used.has(candidate.toLowerCase())) {
    idx += 1;
    candidate = buildVariantSku(clean, idx);
  }
  return candidate;
}

/**
 * Remove a variant row and re-sequence remaining auto-generated variant SKUs
 * without altering manually customized variant SKUs.
 */
export function removeVariantWithSkuSync(variants, removeIndex, baseSku) {
  const clean = String(baseSku || '').trim();
  const tagged = (variants || []).map((variant, oldIndex) => {
    const currentSku = String(variant?.sku || '').trim();
    const oldAuto = buildVariantSku(clean, oldIndex);
    return {
      variant,
      isAuto: Boolean(clean) && currentSku === oldAuto,
    };
  });

  return tagged
    .filter((_, idx) => idx !== removeIndex)
    .map((entry, newIndex) =>
      entry.isAuto
        ? { ...entry.variant, sku: buildVariantSku(clean, newIndex) }
        : entry.variant
    );
}
