import { formatMYR } from './formatters.js';

export const PRODUCT_CARD_PREFIX = '[[PRODUCT_CARD:';
export const PRODUCT_CARD_SUFFIX = ']]';

export const OFFER_CARD_PREFIX = '[[OFFER_CARD:';
export const OFFER_CARD_SUFFIX = ']]';

const CARD_PATTERN = /\[\[PRODUCT_CARD:(\{[\s\S]*?\})\]\]/;
const OFFER_CARD_PATTERN = /\[\[OFFER_CARD:(\{[\s\S]*?\})\]\]/;

export const OFFER_STATUS_LABELS = {
  pending: '协商中',
  accepted: '双方已同意',
  rejected: '已拒绝（已退冻结款）',
  cancelled: '已撤回（已退冻结款）',
  ordered: '已接单生效（托管中）',
};

export const OFFER_ESCROW_LABELS = {
  unpaid: '待买家预付冻结',
  frozen: '平台已冻结货款',
  released_to_order: '货款托管中（收货后放款）',
  refunded: '冻结款已原路退回',
};

export function sanitizeCardUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) {
    return raw;
  }
  return '';
}

export function calculateOfferSummary(originalPrice, offeredPrice, quantity) {
  const originalUnit = Math.max(0, Number(originalPrice) || 0);
  const offeredUnit = Math.max(0, Number(offeredPrice) || 0);
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const originalTotal = Math.round(originalUnit * qty * 100) / 100;
  const offeredTotal = Math.round(offeredUnit * qty * 100) / 100;
  const savingsTotal = Math.round((originalTotal - offeredTotal) * 100) / 100;
  const discountPct =
    originalUnit > 0 && offeredUnit < originalUnit
      ? Math.round(((originalUnit - offeredUnit) / originalUnit) * 100)
      : 0;
  const foldRaw =
    originalUnit > 0 && offeredUnit > 0 && offeredUnit < originalUnit
      ? Math.round((offeredUnit / originalUnit) * 100) / 10
      : null;
  const discountFoldLabel =
    foldRaw != null && foldRaw > 0 && foldRaw < 10
      ? `${Number.isInteger(foldRaw) ? foldRaw : foldRaw.toFixed(1)}折`
      : '';

  return {
    originalUnit,
    offeredUnit,
    quantity: qty,
    originalTotal,
    offeredTotal,
    savingsTotal,
    discountPct,
    discountFoldLabel,
  };
}

export function buildProductInquiryMessage(
  product = {},
  introText = '你好，我想询问这款商品的详情。'
) {
  const name = String(product.name || '商品').trim().slice(0, 120);
  const price = Number(product.price_myr || 0);
  const variant = String(product.variant || '').trim().slice(0, 80);
  const sku = String(product.sku || '').trim().slice(0, 60);
  const slug = String(product.slug || product.id || '').trim();
  const imageUrl = sanitizeCardUrl(product.image_url);
  const storeName = String(product.store_name || '').trim().slice(0, 80);

  const payload = {
    id: product.id || '',
    slug,
    name,
    price_myr: Number.isFinite(price) ? price : 0,
    variant,
    sku,
    image_url: imageUrl,
    store_name: storeName,
  };

  const variantTag = variant ? `（${variant}）` : '';
  const priceTag = Number.isFinite(price) && price > 0 ? ` · ${formatMYR(price)}` : '';
  const cleanIntro = String(introText || '').trim() || '你好，我想询问这款商品的详情。';
  const headline = `【询问产品】${name}${variantTag}${priceTag} — ${cleanIntro}`;

  return `${headline}\n${PRODUCT_CARD_PREFIX}${JSON.stringify(payload)}${PRODUCT_CARD_SUFFIX}`;
}

export function parseProductCardMessage(body) {
  const raw = String(body || '');
  const match = raw.match(CARD_PATTERN);
  if (!match) {
    return { card: null, text: raw };
  }

  let card = null;
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed === 'object' && parsed.name) {
      card = {
        id: String(parsed.id || ''),
        slug: String(parsed.slug || parsed.id || ''),
        name: String(parsed.name || ''),
        price_myr: Number(parsed.price_myr || 0),
        variant: String(parsed.variant || ''),
        sku: String(parsed.sku || ''),
        image_url: sanitizeCardUrl(parsed.image_url),
        store_name: String(parsed.store_name || ''),
      };
    }
  } catch {
    card = null;
  }

  const stripped = raw.replace(CARD_PATTERN, '').trim();
  if (!card) {
    return { card: null, text: raw };
  }

  const dashIdx = stripped.indexOf(' — ');
  const displayText =
    stripped.startsWith('【询问产品】') && dashIdx >= 0
      ? stripped.slice(dashIdx + 3).trim()
      : stripped;

  return { card, text: displayText };
}

export function parseOfferCardMessage(body) {
  const raw = String(body || '');
  const match = raw.match(OFFER_CARD_PATTERN);
  if (!match) {
    return { offerCard: null, text: raw };
  }

  let offerCard = null;
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed === 'object' && parsed.offer_id && parsed.name) {
      offerCard = {
        offer_id: String(parsed.offer_id || ''),
        product_id: String(parsed.product_id || ''),
        variant_id: parsed.variant_id ? String(parsed.variant_id) : null,
        slug: String(parsed.slug || parsed.product_id || ''),
        name: String(parsed.name || ''),
        variant: String(parsed.variant || ''),
        image_url: sanitizeCardUrl(parsed.image_url),
        proposer_side: parsed.proposer_side === 'merchant' ? 'merchant' : 'buyer',
        original_unit_price_myr: Number(parsed.original_unit_price_myr || 0),
        offered_unit_price_myr: Number(parsed.offered_unit_price_myr || 0),
        quantity: Math.max(1, Math.floor(Number(parsed.quantity || 1))),
        total_myr: Number(parsed.total_myr || 0),
        escrow_amount_myr: Number(parsed.escrow_amount_myr || 0),
        escrow_status: String(parsed.escrow_status || 'unpaid'),
        note: String(parsed.note || ''),
      };
    }
  } catch {
    offerCard = null;
  }

  if (!offerCard) {
    return { offerCard: null, text: raw };
  }

  const stripped = raw.replace(OFFER_CARD_PATTERN, '').trim();
  const dashIdx = stripped.indexOf(' — ');
  const displayText =
    (stripped.startsWith('【买家开价】') ||
      stripped.startsWith('【买家已预付冻结开价】') ||
      stripped.startsWith('【商家报价】')) &&
    dashIdx >= 0
      ? stripped.slice(dashIdx + 3).trim()
      : offerCard.note || '';

  return { offerCard, text: displayText };
}

export function formatChatPreview(preview) {
  const raw = String(preview || '');
  for (const marker of [PRODUCT_CARD_PREFIX, '[[PRODUCT_CARD', OFFER_CARD_PREFIX, '[[OFFER_CARD']) {
    const idx = raw.indexOf(marker);
    if (idx >= 0) {
      return raw.slice(0, idx).trim();
    }
  }
  return raw;
}
