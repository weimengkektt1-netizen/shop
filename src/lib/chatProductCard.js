import { formatMYR } from './formatters.js';

export const PRODUCT_CARD_PREFIX = '[[PRODUCT_CARD:';
export const PRODUCT_CARD_SUFFIX = ']]';

const CARD_PATTERN = /\[\[PRODUCT_CARD:(\{[\s\S]*?\})\]\]/;

export function sanitizeCardUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) {
    return raw;
  }
  return '';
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

  // Extract the trailing buyer inquiry message after " — " when auto-generated
  const dashIdx = stripped.indexOf(' — ');
  const displayText =
    stripped.startsWith('【询问产品】') && dashIdx >= 0
      ? stripped.slice(dashIdx + 3).trim()
      : stripped;

  return { card, text: displayText };
}

export function formatChatPreview(preview) {
  const raw = String(preview || '');
  const idx = raw.indexOf(PRODUCT_CARD_PREFIX);
  if (idx >= 0) {
    return raw.slice(0, idx).trim();
  }
  const partialIdx = raw.indexOf('[[PRODUCT_CARD');
  if (partialIdx >= 0) {
    return raw.slice(0, partialIdx).trim();
  }
  return raw;
}
