export function sanitizeMerchantOrderShipping(order) {
  if (!order) return order;
  const raw = order.shipping_snapshot || {};
  const country = String(raw.country || '').trim();
  const sanitized = {
    recipient_name: String(raw.recipient_name || '').trim(),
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
