import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { useAuth } from './AuthContext.jsx';

const CartContext = createContext(null);
const GUEST_CART_STORAGE_KEY = 'myyoupin_guest_cart_v1';

export function CartProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const [items, setItems] = useState([]);
  const [cartId, setCartId] = useState(null);
  const [loading, setLoading] = useState(false);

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
    if (!supabase || !user) return;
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

      // Merge any guest cart items upon login
      const guestItems = loadGuestCart();
      if (guestItems.length > 0) {
        for (const gItem of guestItems) {
          if (!gItem.product_id) continue;
          const { data: existing } = await supabase
            .from('cart_items')
            .select('id, quantity')
            .eq('cart_id', cartRow.id)
            .eq('product_id', gItem.product_id)
            .maybeSingle();

          if (existing) {
            await supabase
              .from('cart_items')
              .update({ quantity: existing.quantity + gItem.quantity })
              .eq('id', existing.id);
          } else {
            await supabase.from('cart_items').insert({
              cart_id: cartRow.id,
              product_id: gItem.product_id,
              quantity: gItem.quantity,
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
        .map((r) => ({
          id: r.id,
          product_id: r.product_id,
          quantity: r.quantity,
          product: r.products,
        }));
      setItems(normalized);
    } catch (err) {
      console.error('加载购物车失败:', err);
    } finally {
      setLoading(false);
    }
  }, [user, loadGuestCart]);

  useEffect(() => {
    if (isSupabaseConfigured && isAuthenticated && user) {
      fetchDbCart();
    } else {
      setCartId(null);
      setItems(loadGuestCart());
    }
  }, [isAuthenticated, user, fetchDbCart, loadGuestCart]);

  const addToCart = useCallback(
    async (product, quantity = 1) => {
      const qty = Math.max(1, Number(quantity) || 1);
      if (isSupabaseConfigured && isAuthenticated && user && cartId) {
        const existing = items.find((i) => i.product_id === product.id);
        const nextQty = (existing?.quantity || 0) + qty;
        const maxQty = Math.min(nextQty, Math.max(1, product.stock_qty ?? 99));

        if (existing) {
          const { error } = await supabase
            .from('cart_items')
            .update({ quantity: maxQty })
            .eq('id', existing.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('cart_items').insert({
            cart_id: cartId,
            product_id: product.id,
            quantity: maxQty,
          });
          if (error) throw error;
        }
        await fetchDbCart();
        return;
      }

      // Guest or offline UI preview cart
      setItems((prev) => {
        const existing = prev.find((i) => i.product_id === product.id);
        let next;
        if (existing) {
          next = prev.map((i) =>
            i.product_id === product.id
              ? {
                  ...i,
                  quantity: Math.min(i.quantity + qty, Math.max(1, product.stock_qty ?? 99)),
                }
              : i
          );
        } else {
          next = [
            {
              id: `guest-${product.id}`,
              product_id: product.id,
              quantity: Math.min(qty, Math.max(1, product.stock_qty ?? 99)),
              product,
            },
            ...prev,
          ];
        }
        saveGuestCart(next);
        return next;
      });
    },
    [isAuthenticated, user, cartId, items, fetchDbCart, saveGuestCart]
  );

  const updateQuantity = useCallback(
    async (productId, nextQty) => {
      const qty = Math.max(1, Number(nextQty) || 1);
      if (isSupabaseConfigured && isAuthenticated && cartId) {
        const target = items.find((i) => i.product_id === productId);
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
          i.product_id === productId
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
    async (productId) => {
      if (isSupabaseConfigured && isAuthenticated && cartId) {
        const target = items.find((i) => i.product_id === productId);
        if (!target) return;
        const { error } = await supabase.from('cart_items').delete().eq('id', target.id);
        if (error) throw error;
        await fetchDbCart();
        return;
      }

      setItems((prev) => {
        const next = prev.filter((i) => i.product_id !== productId);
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
      return;
    }
    localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    setItems([]);
  }, [isAuthenticated, cartId]);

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

  // Group cart items by merchant for multi-vendor checkout display
  const groupedByMerchant = useMemo(() => {
    const groups = new Map();
    for (const item of items) {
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
  }, [items]);

  const value = {
    items,
    cartId,
    loading,
    totalCount,
    subtotalMYR,
    groupedByMerchant,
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
