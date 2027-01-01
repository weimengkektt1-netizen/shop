import { assertSupabaseConfigured, isSupabaseConfigured } from '../lib/supabase.js';
import {
  getVariantCartKey,
  getSourcingCartCount,
  notifySourcingCartUpdated,
  parseSourcingCartKey,
  readSourcingCart,
  writeSourcingCart,
} from '../lib/sourcingCart.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v) {
  return UUID_RE.test(String(v || ''));
}

export async function fetchCloudSourcingCart(userId, scopeKey = 'self') {
  if (!userId || !isSupabaseConfigured) return null;
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('sourcing_cart_items')
    .select('product_id, variant_id, quantity')
    .eq('user_id', userId)
    .eq('scope_key', scopeKey);
  if (error) throw error;
  const map = {};
  (data || []).forEach((row) => {
    const qty = Math.floor(Number(row.quantity || 0));
    if (row.product_id && row.variant_id && qty > 0) {
      map[getVariantCartKey(row.product_id, row.variant_id)] = Math.min(99999, qty);
    }
  });
  return map;
}

export async function upsertCloudSourcingCartItem(
  userId,
  scopeKey = 'self',
  productId,
  variantId,
  quantity
) {
  if (!userId || !isSupabaseConfigured || !isUuid(productId) || !isUuid(variantId)) return;
  const client = assertSupabaseConfigured();
  const cleanQty = Math.min(99999, Math.floor(Number(quantity || 0)));
  if (cleanQty <= 0) {
    const { error } = await client
      .from('sourcing_cart_items')
      .delete()
      .eq('user_id', userId)
      .eq('scope_key', scopeKey)
      .eq('product_id', productId)
      .eq('variant_id', variantId);
    if (error) throw error;
    return;
  }
  const { error } = await client.from('sourcing_cart_items').upsert(
    {
      user_id: userId,
      scope_key: scopeKey,
      product_id: productId,
      variant_id: variantId,
      quantity: cleanQty,
    },
    { onConflict: 'user_id,scope_key,product_id,variant_id' }
  );
  if (error) throw error;
}

export async function removeCloudSourcingCartItem(
  userId,
  scopeKey = 'self',
  productId,
  variantId
) {
  if (!userId || !isSupabaseConfigured || !isUuid(productId) || !isUuid(variantId)) return;
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('sourcing_cart_items')
    .delete()
    .eq('user_id', userId)
    .eq('scope_key', scopeKey)
    .eq('product_id', productId)
    .eq('variant_id', variantId);
  if (error) throw error;
}

export async function clearCloudSourcingCart(userId, scopeKey = 'self') {
  if (!userId || !isSupabaseConfigured) return;
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('sourcing_cart_items')
    .delete()
    .eq('user_id', userId)
    .eq('scope_key', scopeKey);
  if (error) throw error;
}

export async function loadAndSyncSourcingCart({
  userId,
  scopeKey = 'self',
  storageKeyId = '',
}) {
  const localKey = storageKeyId || (scopeKey === 'self' ? userId : `${userId}__${scopeKey}`);
  const localCart = readSourcingCart(localKey);
  if (!userId || !isSupabaseConfigured) {
    return localCart;
  }
  try {
    const cloudCart = await fetchCloudSourcingCart(userId, scopeKey);
    const cloudKeys = Object.keys(cloudCart || {});
    const localEntries = Object.entries(localCart || {}).filter(([k, q]) => {
      const { productId, variantId } = parseSourcingCartKey(k);
      return isUuid(productId) && isUuid(variantId) && Number.isInteger(q) && q > 0;
    });

    // Migrate legacy local-only cart items to cloud once when cloud cart is still empty
    if (cloudKeys.length === 0 && localEntries.length > 0) {
      const rows = localEntries.map(([k, q]) => {
        const { productId, variantId } = parseSourcingCartKey(k);
        return {
          user_id: userId,
          scope_key: scopeKey,
          product_id: productId,
          variant_id: variantId,
          quantity: Math.min(99999, q),
        };
      });
      const client = assertSupabaseConfigured();
      await client
        .from('sourcing_cart_items')
        .upsert(rows, { onConflict: 'user_id,scope_key,product_id,variant_id' });
      const migrated = Object.fromEntries(localEntries);
      writeSourcingCart(localKey, migrated);
      notifySourcingCartUpdated({ count: getSourcingCartCount(migrated), scopeKey });
      return migrated;
    }

    const resolved = cloudCart || {};
    writeSourcingCart(localKey, resolved);
    notifySourcingCartUpdated({ count: getSourcingCartCount(resolved), scopeKey });
    return resolved;
  } catch {
    return localCart;
  }
}

export async function fetchSourcingCartCountForUser(userId, scopeKey = 'self') {
  if (!userId) return 0;
  const localKey = scopeKey === 'self' ? userId : `${userId}__${scopeKey}`;
  if (!isSupabaseConfigured) {
    return getSourcingCartCount(readSourcingCart(localKey));
  }
  try {
    const cloudCart = await fetchCloudSourcingCart(userId, scopeKey);
    const resolved = cloudCart || {};
    writeSourcingCart(localKey, resolved);
    return getSourcingCartCount(resolved);
  } catch {
    return getSourcingCartCount(readSourcingCart(localKey));
  }
}
