export function maskPhoneLast4(phone) {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  const digitCount = (raw.match(/\d/g) || []).length;
  if (digitCount === 0) return '';
  if (digitCount <= 4) return '****';
  let remaining = 4;
  const chars = raw.split('');
  for (let i = chars.length - 1; i >= 0 && remaining > 0; i -= 1) {
    if (/\d/.test(chars[i])) {
      chars[i] = '*';
      remaining -= 1;
    }
  }
  return chars.join('');
}

export function sanitizeMerchantOrderShipping(order) {
  if (!order) return order;
  const raw = order.shipping_snapshot || {};
  const country = String(raw.country || '').trim();
  const maskedPhone = maskPhoneLast4(raw.phone || raw.recipient_phone || '');
  const sanitized = {
    recipient_name: String(raw.recipient_name || '').trim(),
    phone: maskedPhone,
    address_line_1: String(raw.address_line_1 || '').trim(),
    address_line_2: String(raw.address_line_2 || '').trim(),
    postcode: String(raw.postcode || '').trim(),
    city: String(raw.city || '').trim(),
    state: String(raw.state || '').trim(),
  };
  if (country) {
    sanitized.country = country;
  }
  return {
    ...order,
    shipping_snapshot: sanitized,
  };
}

export function formatMerchantShippingAddress(shippingSnapshot) {
  const ship = shippingSnapshot || {};
  const lineParts = [ship.address_line_1, ship.address_line_2]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  const cityLine = [ship.postcode, ship.city]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' ');
  const regionParts = [cityLine, ship.state, ship.country]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  return [...lineParts, ...regionParts].join(', ');
}
