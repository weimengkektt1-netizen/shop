import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { DEFAULT_PLATFORM_SETTINGS } from '../lib/constants.js';
import {
  PREVIEW_CATEGORIES,
  PREVIEW_MERCHANTS,
  PREVIEW_PRODUCTS,
} from '../data/previewCatalog.js';
import { sortCategoriesHierarchically } from '../lib/categoryUtils.js';
import { rankFeaturedMerchants } from '../lib/merchantSort.js';

export function getPrimaryProductImage(product) {
  const images = product?.product_images || [];
  if (images.length === 0) {
    return 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';
  }
  const sorted = [...images].sort((a, b) => {
    if (a.is_primary && !b.is_primary) return -1;
    if (!a.is_primary && b.is_primary) return 1;
    return (a.sort_order ?? 99) - (b.sort_order ?? 99);
  });
  return sorted[0].image_url;
}

export async function fetchPlatformSettings() {
  if (!isSupabaseConfigured || !supabase) {
    return DEFAULT_PLATFORM_SETTINGS;
  }
  const { data, error } = await supabase
    .from('platform_settings')
    .select('*')
    .limit(1)
    .maybeSingle();
  if (error || !data) return DEFAULT_PLATFORM_SETTINGS;
  return data;
}

export async function fetchActiveCategories() {
  if (!isSupabaseConfigured || !supabase) {
    return PREVIEW_CATEGORIES;
  }
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return sortCategoriesHierarchically(data || []);
}

export async function fetchProducts({
  search = '',
  categorySlug = '',
  merchantSlug = '',
  sort = 'popular',
  minPrice = '',
  maxPrice = '',
  limit = 60,
} = {}) {
  if (!isSupabaseConfigured || !supabase) {
    let list = [...PREVIEW_PRODUCTS];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.merchant?.store_name.toLowerCase().includes(q)
      );
    }
    if (categorySlug) {
      list = list.filter((p) => p.category?.slug === categorySlug);
    }
    if (merchantSlug) {
      list = list.filter((p) => p.merchant?.slug === merchantSlug);
    }
    if (minPrice !== '' && !Number.isNaN(Number(minPrice))) {
      list = list.filter((p) => p.price_myr >= Number(minPrice));
    }
    if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
      list = list.filter((p) => p.price_myr <= Number(maxPrice));
    }
    if (sort === 'price_asc') list.sort((a, b) => a.price_myr - b.price_myr);
    else if (sort === 'price_desc') list.sort((a, b) => b.price_myr - a.price_myr);
    else if (sort === 'newest') list.reverse();
    else list.sort((a, b) => b.sold_count - a.sold_count);
    return list.slice(0, limit);
  }

  let query = supabase
    .from('products')
    .select(
      `
      *,
      merchants!inner ( id, store_name, slug, logo_url, state, city, status, seller_badge ),
      categories ( id, name, slug ),
      product_images ( id, image_url, alt_text, is_primary, sort_order ),
      product_sales_counters ( * )
    `
    )
    .eq('status', 'active')
    .eq('merchants.status', 'active')
    .limit(limit);

  if (search.trim()) {
    const safeQ = search.trim().replace(/[,%()*"\\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (safeQ) {
      let matchedCatIds = [];
      try {
        const { data: matchedCats } = await supabase
          .from('categories')
          .select('id')
          .eq('is_active', true)
          .ilike('name', `%${safeQ}%`);
        if (matchedCats?.length) {
          const parentIds = matchedCats.map((c) => c.id);
          const { data: childCats } = await supabase
            .from('categories')
            .select('id')
            .in('parent_id', parentIds)
            .eq('is_active', true);
          matchedCatIds = [...new Set([...parentIds, ...(childCats || []).map((c) => c.id)])];
        }
      } catch {
        // non-blocking category keyword lookup
      }
      const orClauses = [
        `name.ilike.%${safeQ}%`,
        `description.ilike.%${safeQ}%`,
        `sku.ilike.%${safeQ}%`,
      ];
      if (matchedCatIds.length > 0) {
        orClauses.push(`category_id.in.(${matchedCatIds.join(',')})`);
      }
      query = query.or(orClauses.join(','));
    }
  }
  if (minPrice !== '' && !Number.isNaN(Number(minPrice))) {
    query = query.gte('price_myr', Number(minPrice));
  }
  if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
    query = query.lte('price_myr', Number(maxPrice));
  }
  if (categorySlug) {
    const { data: cat } = await supabase
      .from('categories')
      .select('id')
      .eq('slug', categorySlug)
      .maybeSingle();
    if (!cat) return [];
    const { data: children } = await supabase
      .from('categories')
      .select('id')
      .eq('parent_id', cat.id)
      .eq('is_active', true);
    const catIds = [cat.id, ...(children || []).map((c) => c.id)];
    query = catIds.length > 1 ? query.in('category_id', catIds) : query.eq('category_id', cat.id);
  }
  if (merchantSlug) {
    query = query.eq('merchants.slug', merchantSlug);
  }

  if (sort === 'price_asc') query = query.order('price_myr', { ascending: true });
  else if (sort === 'price_desc') query = query.order('price_myr', { ascending: false });
  else if (sort === 'newest') query = query.order('created_at', { ascending: false });
  else query = query.order('sold_count', { ascending: false });

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function fetchProductBySlugOrId(slugOrId) {
  if (!isSupabaseConfigured || !supabase) {
    return (
      PREVIEW_PRODUCTS.find((p) => p.slug === slugOrId || p.id === slugOrId) || null
    );
  }

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);

  const { data, error } = await supabase
    .from('products')
    .select(
      `
      *,
      merchants ( id, store_name, slug, description, logo_url, banner_url, state, city, status, seller_badge ),
      categories ( id, name, slug ),
      product_images ( id, image_url, alt_text, is_primary, sort_order ),
      product_sales_counters ( * )
    `
    )
    .eq(isUuid ? 'id' : 'slug', slugOrId)
    .eq('status', 'active')
    .maybeSingle();

  if (error) throw error;
  if (data?.id) {
    const rawCounter = Array.isArray(data.product_sales_counters)
      ? data.product_sales_counters[0]
      : data.product_sales_counters;
    if (
      rawCounter?.auto_increment &&
      rawCounter?.enable_sales_counter &&
      rawCounter?.sales_display_mode !== 'actual'
    ) {
      try {
        const { data: ticked } = await supabase.rpc('sync_due_sales_counters', {
          p_product_id: data.id,
        });
        if (Number(ticked || 0) > 0) {
          const { data: refreshed } = await supabase
            .from('product_sales_counters')
            .select('*')
            .eq('product_id', data.id)
            .maybeSingle();
          if (refreshed) data.product_sales_counters = refreshed;
        }
      } catch {
        // non-blocking auto-increment sync
      }
    }
  }
  return data;
}

export async function fetchFeaturedMerchants(limit = 8) {
  if (!isSupabaseConfigured || !supabase) {
    return rankFeaturedMerchants(PREVIEW_MERCHANTS, PREVIEW_PRODUCTS, limit);
  }
  const [{ data: merchants, error: merchErr }, { data: products, error: prodErr }] =
    await Promise.all([
      supabase
        .from('merchants')
        .select('id, store_name, slug, description, logo_url, banner_url, state, city, status, seller_badge, created_at')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('products')
        .select('merchant_id')
        .eq('status', 'active')
        .limit(5000),
    ]);
  if (merchErr) throw merchErr;
  if (prodErr) {
    return (merchants || []).slice(0, limit);
  }
  return rankFeaturedMerchants(merchants || [], products || [], limit);
}

export async function searchMerchants(searchQuery = '', limit = 6) {
  const q = String(searchQuery || '').trim();
  if (!q) return [];
  if (!isSupabaseConfigured || !supabase) {
    const lower = q.toLowerCase();
    return PREVIEW_MERCHANTS.filter(
      (m) =>
        m.store_name.toLowerCase().includes(lower) ||
        (m.description || '').toLowerCase().includes(lower)
    ).slice(0, limit);
  }
  const safeQ = q.replace(/[,%()]/g, ' ');
  const { data, error } = await supabase
    .from('merchants')
    .select('id, store_name, slug, description, logo_url, state, city, status, seller_badge')
    .eq('status', 'active')
    .or(`store_name.ilike.%${safeQ}%,description.ilike.%${safeQ}%`)
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function fetchStoreBySlug(slug) {
  if (!isSupabaseConfigured || !supabase) {
    const merchant = PREVIEW_MERCHANTS.find((m) => m.slug === slug || m.id === slug) || null;
    if (!merchant) return null;
    const products = PREVIEW_PRODUCTS.filter((p) => p.merchant_id === merchant.id);
    return { merchant, products };
  }

  const { data: merchant, error: mErr } = await supabase
    .from('merchants')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();

  if (mErr) throw mErr;
  if (!merchant) return null;

  const { data: products, error: pErr } = await supabase
    .from('products')
    .select(
      `
      *,
      merchants ( id, store_name, slug, state, city, status, seller_badge ),
      categories ( id, name, slug ),
      product_images ( id, image_url, alt_text, is_primary, sort_order ),
      product_sales_counters ( * )
    `
    )
    .eq('merchant_id', merchant.id)
    .eq('status', 'active')
    .order('sold_count', { ascending: false });

  if (pErr) throw pErr;
  return { merchant, products: products || [] };
}
