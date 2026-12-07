import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { useAuth } from './AuthContext.jsx';

const WishlistContext = createContext(null);

export function WishlistProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const [wishlistItems, setWishlistItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchWishlist = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || !user?.id) {
      setWishlistItems([]);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('wishlists')
        .select(
          `
          id,
          product_id,
          created_at,
          products (
            *,
            merchants ( id, store_name, slug, state, status ),
            product_images ( id, image_url, is_primary, sort_order )
          )
        `
        )
        .eq('buyer_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setWishlistItems((data || []).filter((row) => row.products));
    } catch (err) {
      console.error('加载收藏夹失败:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (isAuthenticated && user?.id) {
      fetchWishlist();
    } else {
      setWishlistItems([]);
    }
  }, [isAuthenticated, user?.id, fetchWishlist]);

  const isWishlisted = useCallback(
    (productId) => wishlistItems.some((item) => item.product_id === productId),
    [wishlistItems]
  );

  const toggleWishlist = useCallback(
    async (productId) => {
      if (!isSupabaseConfigured || !supabase || !isAuthenticated || !user?.id) {
        return { requiresAuth: true };
      }

      const existing = wishlistItems.find((item) => item.product_id === productId);
      if (existing) {
        const { error } = await supabase
          .from('wishlists')
          .delete()
          .eq('id', existing.id)
          .eq('buyer_id', user.id);
        if (error) throw error;
        setWishlistItems((prev) => prev.filter((item) => item.id !== existing.id));
        return { wishlisted: false };
      }

      const { error } = await supabase.from('wishlists').insert({
        buyer_id: user.id,
        product_id: productId,
      });
      if (error) throw error;
      await fetchWishlist();
      return { wishlisted: true };
    },
    [isAuthenticated, user?.id, wishlistItems, fetchWishlist]
  );

  return (
    <WishlistContext.Provider
      value={{
        wishlistItems,
        loading,
        isWishlisted,
        toggleWishlist,
        refreshWishlist: fetchWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) {
    throw new Error('useWishlist 必须在 WishlistProvider 内部使用');
  }
  return ctx;
}
