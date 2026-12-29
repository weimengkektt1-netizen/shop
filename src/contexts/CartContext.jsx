import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { ROLES } from '../lib/constants.js';
import { useAuth } from './AuthContext.jsx';

const CartContext = createContext(null);
const GUEST_CART_STORAGE_KEY = 'myyoupin_guest_cart_v1';
const CART_UNSELECTED_STORAGE_KEY = 'myyoupin_cart_unselected_v1';
export const MERCHANT_MALL_BLOCKED_MSG =
  '商家账号及进货资金仅限在选品库进货消费，不可在零售商城加购或下单；如需个人购物请使用买家账号登录。';

const getItemRowKey = (item) => item?.id || item?.product_id;

export function CartProvider({ children }) {
  const { user, role, isAuthenticated } = useAuth();
  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;
  const [items, setItems] = useState([]);
  const [cartId, setCartId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [unselectedKeys, setUnselectedKeys] = useState(() => {
    try {
      const raw = localStorage.getItem(CART_UNSELECTED_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const persistUnselected = useCallback((nextList) => {
    try {
      localStorage.setItem(CART_UNSELECTED_STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const loadGuestCart = useCallback(() => {
    try {
      const raw = localStorage.getItem(GUEST_CART_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }, []);

  const saveGuestCart = useCallback((nextItems) => {
    try {
      localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(nextItems));
    } catch {
      // ignore storage quota error
    }
  }, []);

  const fetchDbCart = useCallback(async () => {
    if (!supabase || !user || isMerchantAccount) return;
    setLoading(true);
    try {
      let { data: cartRow } = await supabase
        .from('carts')
        .select('id')
        .eq('buyer_id', user.id)
        .maybeSingle();

      if (!cartRow) {
        const { data: created, error: createErr } = await supabase
          .from('carts')
          .insert({ buyer_id: user.id })
          .select('id')
          .single();
        if (createErr) throw createErr;
        cartRow = created;
      }

      setCartId(cartRow.id);

      // Merge any guest cart items upon login (variant-aware)
      const guestItems = loadGuestCart();
      if (guestItems.length > 0) {
        for (const gItem of guestItems) {
          if (!gItem.product_id) continue;
          const gVariantId = gItem.variant_id || null;
          let existingQuery = supabase
            .from('cart_items')
            .select('id, quantity')
            .eq('cart_id', cartRow.id)
            .eq('product_id', gItem.product_id);
          existingQuery = gVariantId
            ? existingQuery.eq('variant_id', gVariantId)
            : existingQuery.is('variant_id', null);
          const { data: existing } = await existingQuery.maybeSingle();

          if (existing) {
            await supabase
              .from('cart_items')
              .update({ quantity: existing.quantity + (gItem.quantity || 1) })
              .eq('id', existing.id);
          } else {
            await supabase.from('cart_items').insert({
              cart_id: cartRow.id,
              product_id: gItem.product_id,
              variant_id: gVariantId,
              variant_label: gItem.variant_label || '',
              quantity: gItem.quantity || 1,
            });
          }
        }
        localStorage.removeItem(GUEST_CART_STORAGE_KEY);
      }

      const { data: rows, error: rowsErr } = await supabase
        .from('cart_items')
        .select(
          `
          id,
          quantity,
          product_id,
          variant_id,
          variant_label,
          product_variants ( id, option_name, option_value, price_myr, stock_qty, weight_grams, image_url ),
          products (
            id,
            name,
            slug,
            price_myr,
            stock_qty,
            status,
            weight_grams,
            merchant_id,
            merchants ( id, store_name, slug, state, status ),
            product_images ( id, image_url, is_primary, sort_order )
          )
        `
        )
        .eq('cart_id', cartRow.id)
        .order('created_at', { ascending: false });

      if (rowsErr) throw rowsErr;

      const normalized = (rows || [])
        .filter((r) => r.products)
        .map((r) => {
          const pv = r.product_variants;
          const vLabel =
            r.variant_label || (pv ? `${pv.option_name}: ${pv.option_value}` : '');
          return {
            id: r.id,
            product_id: r.product_id,
            variant_id: r.variant_id || null,
            variant_label: vLabel,
            quantity: r.quantity,
            product: {
              ...r.products,
              price_myr: pv?.price_myr ?? r.products.price_myr,
              stock_qty: pv?.stock_qty ?? r.products.stock_qty,
              weight_grams: pv?.weight_grams ?? r.products.weight_grams,
              variant_label: vLabel,
            },
          };
        });
      setItems(normalized);
    } catch (err) {
      console.error('加载购物车失败:', err);
    } finally {
      setLoading(false);
    }
  }, [user, isMerchantAccount, loadGuestCart]);

  useEffect(() => {
    if (isMerchantAccount) {
      setCartId(null);
      setItems([]);
      return;
    }
    if (isSupabaseConfigured && isAuthenticated && user) {
      fetchDbCart();
    } else {
      setCartId(null);
      setItems(loadGuestCart());
    }
  }, [isAuthenticated, isMerchantAccount, user, fetchDbCart, loadGuestCart]);

  const addToCart = useCallback(
    async (product, quantity = 1, variant = null) => {
      if (isMerchantAccount) {
        throw new Error(MERCHANT_MALL_BLOCKED_MSG);
      }
      const qty = Math.max(1, Number(quantity) || 1);
      const variantId = variant?.id || null;
      const variantLabel = variant
        ? `${variant.option_name || '规格'}: ${variant.option_value}`
        : '';
      const rawStock = variant?.stock_qty ?? product?.stock_qty;
      if (rawStock !== undefined && rawStock !== null && Number(rawStock) <= 0) {
        throw new Error('该商品或所选规格目前库存不足');
      }
      const effectiveStock = Math.max(1, Number(rawStock ?? 99));

      if (isSupabaseConfigured && isAuthenticated && user && cartId) {
        const existing = items.find(
          (i) => i.product_id === product.id && (i.variant_id || null) === variantId
        );
        const nextQty = (existing?.quantity || 0) + qty;
        const maxQty = Math.min(nextQty, effectiveStock);

        let targetRowId = existing?.id || null;
        if (existing) {
          const { error } = await supabase
            .from('cart_items')
            .update({ quantity: maxQty })
            .eq('id', existing.id);
          if (error) throw error;
        } else {
          const { data: inserted, error } = await supabase
            .from('cart_items')
            .insert({
              cart_id: cartId,
              product_id: product.id,
              variant_id: variantId,
              variant_label: variantLabel,
              quantity: maxQty,
            })
            .select('id')
            .single();
          if (error) throw error;
          targetRowId = inserted?.id || null;
        }
        if (targetRowId) {
          setUnselectedKeys((prev) => {
            if (!prev.includes(targetRowId)) return prev;
            const next = prev.filter((k) => k !== targetRowId);
            persistUnselected(next);
            return next;
          });
        }
        try {
          await supabase.rpc('track_product_cart_add', { p_product_id: product.id });
        } catch {
          // non-blocking analytics counter
        }
        await fetchDbCart();
        return targetRowId;
      }

      // Guest or offline UI preview cart (variant-aware)
      const guestRowId = `guest-${product.id}-${variantId || 'base'}`;
      const guestProductSnapshot = {
        ...product,
        price_myr: variant?.price_myr ?? product.price_myr,
        stock_qty: effectiveStock,
        weight_grams: variant?.weight_grams ?? product.weight_grams,
        variant_label: variantLabel,
      };
      setItems((prev) => {
        const existing = prev.find(
          (i) =>
            i.id === guestRowId ||
            (i.product_id === product.id && (i.variant_id || null) === variantId)
        );
        let next;
        if (existing) {
          next = prev.map((i) =>
            i.id === existing.id
              ? {
                  ...i,
                  quantity: Math.min(i.quantity + qty, effectiveStock),
                  product: guestProductSnapshot,
                }
              : i
          );
        } else {
          next = [
            {
              id: guestRowId,
              product_id: product.id,
              variant_id: variantId,
              variant_label: variantLabel,
              quantity: Math.min(qty, effectiveStock),
              product: guestProductSnapshot,
            },
            ...prev,
          ];
        }
        saveGuestCart(next);
        return next;
      });
      setUnselectedKeys((prev) => {
        if (!prev.includes(guestRowId)) return prev;
        const next = prev.filter((k) => k !== guestRowId);
        persistUnselected(next);
        return next;
      });
      return guestRowId;
    },
    [isAuthenticated, isMerchantAccount, user, cartId, items, fetchDbCart, saveGuestCart, persistUnselected]
  );

  const updateQuantity = useCallback(
    async (itemKey, nextQty) => {
      const qty = Math.max(1, Number(nextQty) || 1);
      if (isSupabaseConfigured && isAuthenticated && cartId) {
        const target = items.find((i) => i.id === itemKey || i.product_id === itemKey);
        if (!target) return;
        const capped = Math.min(qty, Math.max(1, target.product?.stock_qty ?? 99));
        const { error } = await supabase
          .from('cart_items')
          .update({ quantity: capped })
          .eq('id', target.id);
        if (error) throw error;
        await fetchDbCart();
        return;
      }

      setItems((prev) => {
        const next = prev.map((i) =>
          i.id === itemKey || i.product_id === itemKey
            ? { ...i, quantity: Math.min(qty, Math.max(1, i.product?.stock_qty ?? 99)) }
            : i
        );
        saveGuestCart(next);
        return next;
      });
    },
    [isAuthenticated, cartId, items, fetchDbCart, saveGuestCart]
  );

  const removeFromCart = useCallback(
    async (itemKey) => {
      if (isSupabaseConfigured && isAuthenticated && cartId) {
        const target = items.find((i) => i.id === itemKey || i.product_id === itemKey);
        if (!target) return;
        const { error } = await supabase.from('cart_items').delete().eq('id', target.id);
        if (error) throw error;
        await fetchDbCart();
        return;
      }

      setItems((prev) => {
        const next = prev.filter((i) => i.id !== itemKey && i.product_id !== itemKey);
        saveGuestCart(next);
        return next;
      });
    },
    [isAuthenticated, cartId, items, fetchDbCart, saveGuestCart]
  );

  const clearCart = useCallback(async () => {
    if (isSupabaseConfigured && isAuthenticated && cartId) {
      await supabase.from('cart_items').delete().eq('cart_id', cartId);
      setItems([]);
      setUnselectedKeys([]);
      persistUnselected([]);
      return;
    }
    localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    setItems([]);
    setUnselectedKeys([]);
    persistUnselected([]);
  }, [isAuthenticated, cartId, persistUnselected]);

  const unselectedSet = useMemo(() => new Set(unselectedKeys), [unselectedKeys]);

  const isItemSelected = useCallback(
    (itemOrKey) => {
      const key = typeof itemOrKey === 'string' ? itemOrKey : getItemRowKey(itemOrKey);
      return Boolean(key) && !unselectedSet.has(key);
    },
    [unselectedSet]
  );

  const selectOnlyItem = useCallback(
    (rowKey) => {
      if (!rowKey) return;
      const others = items.map(getItemRowKey).filter((k) => k && k !== rowKey);
      setUnselectedKeys(others);
      persistUnselected(others);
    },
    [items, persistUnselected]
  );

  const toggleSelectItem = useCallback(
    (rowKey) => {
      if (!rowKey) return;
      setUnselectedKeys((prev) => {
        const has = prev.includes(rowKey);
        const next = has ? prev.filter((k) => k !== rowKey) : [...prev, rowKey];
        persistUnselected(next);
        return next;
      });
    },
    [persistUnselected]
  );

  const toggleSelectMerchant = useCallback(
    (merchantId) => {
      const storeItems = items.filter((item) => {
        const m = item.product?.merchants || item.product?.merchant;
        const mId = item.product?.merchant_id || m?.id || 'unknown';
        return mId === merchantId;
      });
      const storeKeys = storeItems.map(getItemRowKey).filter(Boolean);
      const allStoreSelected = storeKeys.length > 0 && storeKeys.every((k) => !unselectedSet.has(k));
      setUnselectedKeys((prev) => {
        const nextSet = new Set(prev);
        for (const k of storeKeys) {
          if (allStoreSelected) nextSet.add(k);
          else nextSet.delete(k);
        }
        const next = Array.from(nextSet);
        persistUnselected(next);
        return next;
      });
    },
    [items, unselectedSet, persistUnselected]
  );

  const isAllSelected = useMemo(
    () => items.length > 0 && items.every((it) => !unselectedSet.has(getItemRowKey(it))),
    [items, unselectedSet]
  );

  const toggleSelectAll = useCallback(() => {
    setUnselectedKeys((prev) => {
      const prevSet = new Set(prev);
      const allSelectedNow = items.length > 0 && items.every((it) => !prevSet.has(getItemRowKey(it)));
      const next = allSelectedNow ? items.map(getItemRowKey).filter(Boolean) : [];
      persistUnselected(next);
      return next;
    });
  }, [items, persistUnselected]);

  const totalCount = useMemo(
    () => items.reduce((sum, item) => sum + (item.quantity || 0), 0),
    [items]
  );

  const subtotalMYR = useMemo(
    () =>
      items.reduce(
        (sum, item) => sum + Number(item.product?.price_myr || 0) * (item.quantity || 0),
        0
      ),
    [items]
  );

  const selectedItems = useMemo(
    () => items.filter((it) => !unselectedSet.has(getItemRowKey(it))),
    [items, unselectedSet]
  );

  const selectedTotalCount = useMemo(
    () => selectedItems.reduce((sum, item) => sum + (item.quantity || 0), 0),
    [selectedItems]
  );

  const selectedSubtotalMYR = useMemo(
    () =>
      selectedItems.reduce(
        (sum, item) => sum + Number(item.product?.price_myr || 0) * (item.quantity || 0),
        0
      ),
    [selectedItems]
  );

  const selectedCartItemIds = useMemo(
    () =>
      selectedItems
        .map((it) => it.id)
        .filter((id) => typeof id === 'string' && !id.startsWith('guest-')),
    [selectedItems]
  );

  const groupItemsList = useCallback((list) => {
    const groups = new Map();
    for (const item of list) {
      const merchant = item.product?.merchants || item.product?.merchant;
      const mId = item.product?.merchant_id || merchant?.id || 'unknown';
      if (!groups.has(mId)) {
        groups.set(mId, {
          merchantId: mId,
          merchantName: merchant?.store_name || '入驻商家',
          merchantSlug: merchant?.slug || '',
          merchantState: merchant?.state || '',
          items: [],
          subtotal: 0,
        });
      }
      const group = groups.get(mId);
      group.items.push(item);
      group.subtotal += Number(item.product?.price_myr || 0) * (item.quantity || 0);
    }
    return Array.from(groups.values());
  }, []);

  // Group cart items by merchant for multi-vendor display
  const groupedByMerchant = useMemo(() => groupItemsList(items), [items, groupItemsList]);
  const selectedGroupedByMerchant = useMemo(
    () => groupItemsList(selectedItems),
    [selectedItems, groupItemsList]
  );

  const value = {
    items,
    selectedItems,
    selectedCartItemIds,
    cartId,
    loading,
    totalCount,
    selectedTotalCount,
    subtotalMYR,
    selectedSubtotalMYR,
    groupedByMerchant,
    selectedGroupedByMerchant,
    isAllSelected,
    isItemSelected,
    selectOnlyItem,
    toggleSelectItem,
    toggleSelectMerchant,
    toggleSelectAll,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    refreshCart: fetchDbCart,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart 必须在 CartProvider 内部使用');
  }
  return ctx;
}
