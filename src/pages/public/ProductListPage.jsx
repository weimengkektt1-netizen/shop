import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { getCategoryLabel } from '../../lib/categoryUtils.js';
import { fetchActiveCategories, fetchProducts } from '../../services/catalogService.js';
import { readStorefrontCache, writeStorefrontCache } from '../../lib/storefrontCache.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function ProductListPage() {
  const { t, categoryName } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedCategory = searchParams.get('category') || '';
  const sort = searchParams.get('sort') || 'popular';
  const minPrice = searchParams.get('min') || '';
  const maxPrice = searchParams.get('max') || '';
  const minRating = searchParams.get('rating') || '';
  const isDefaultUnfiltered = !selectedCategory && sort === 'popular' && !minPrice && !maxPrice;

  const [categories, setCategories] = useState(() => {
    const cached = readStorefrontCache('active_categories');
    return Array.isArray(cached) ? cached : [];
  });
  const [products, setProducts] = useState(() => {
    if (!isDefaultUnfiltered) return [];
    const cached = readStorefrontCache('catalog_popular_v1');
    return Array.isArray(cached) ? cached : [];
  });
  const [loading, setLoading] = useState(() => {
    if (!isDefaultUnfiltered) return true;
    const cached = readStorefrontCache('catalog_popular_v1');
    return !(Array.isArray(cached) && cached.length > 0);
  });
  const [limit, setLimit] = useState(60);
  const [draftMin, setDraftMin] = useState(minPrice);
  const [draftMax, setDraftMax] = useState(maxPrice);

  useEffect(() => {
    setDraftMin(minPrice);
    setDraftMax(maxPrice);
  }, [minPrice, maxPrice]);

  useEffect(() => {
    setLimit(60);
  }, [selectedCategory, sort, minPrice, maxPrice]);

  useEffect(() => {
    fetchActiveCategories()
      .then((cats) => {
        setCategories(cats);
        writeStorefrontCache('active_categories', cats);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const cacheable = !selectedCategory && sort === 'popular' && !minPrice && !maxPrice && limit === 60;
    const cachedDefault = cacheable ? readStorefrontCache('catalog_popular_v1') : null;
    if (Array.isArray(cachedDefault) && cachedDefault.length > 0) {
      setProducts(cachedDefault);
      setLoading(false);
    } else {
      setLoading(true);
    }
    fetchProducts({
      categorySlug: selectedCategory,
      sort,
      minPrice,
      maxPrice,
      limit,
    })
      .then((data) => {
        if (active) {
          setProducts(data);
          if (cacheable) {
            writeStorefrontCache('catalog_popular_v1', data);
          }
        }
      })
      .catch(() => {
        if (active && !(Array.isArray(cachedDefault) && cachedDefault.length > 0)) {
          setProducts([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCategory, sort, minPrice, maxPrice, limit]);

  const displayedProducts = minRating
    ? products.filter((p) => Number(p.rating_avg || 0) >= Number(minRating))
    : products;

  const updateParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <SupabaseNoticeBanner compact />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('allProductsTitle')}</h1>
          <p className="text-xs text-slate-500 mt-1">
            {t('foundProductsCount', { count: displayedProducts.length })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <SlidersHorizontal className="w-4 h-4" />
            <span>{t('sortLabel')}</span>
          </div>
          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:border-brand-500"
          >
            <option value="popular">{t('sortPopular')}</option>
            <option value="newest">{t('sortNewest')}</option>
            <option value="price_asc">{t('sortPriceAsc')}</option>
            <option value="price_desc">{t('sortPriceDesc')}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Filter Sidebar */}
        <aside className="bg-white border border-slate-200 rounded-2xl p-5 h-fit space-y-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 mb-3">{t('categories')}</h2>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => updateParam('category', '')}
                className={`w-full text-left px-3 py-2 rounded-xl text-sm transition ${
                  !selectedCategory
                    ? 'bg-brand-50 text-brand-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t('allCategories')}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => updateParam('category', cat.slug)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-sm transition ${
                    selectedCategory === cat.slug
                      ? 'bg-brand-50 text-brand-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {getCategoryLabel(cat, categories, categoryName)}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200">
            <h2 className="text-sm font-bold text-slate-900 mb-3">{t('priceRange')}</h2>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                placeholder={t('minPricePh')}
                value={draftMin}
                onChange={(e) => setDraftMin(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const next = new URLSearchParams(searchParams);
                    if (draftMin) next.set('min', draftMin);
                    else next.delete('min');
                    if (draftMax) next.set('max', draftMax);
                    else next.delete('max');
                    setSearchParams(next);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
              <input
                type="number"
                min="0"
                placeholder={t('maxPricePh')}
                value={draftMax}
                onChange={(e) => setDraftMax(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const next = new URLSearchParams(searchParams);
                    if (draftMin) next.set('min', draftMin);
                    else next.delete('min');
                    if (draftMax) next.set('max', draftMax);
                    else next.delete('max');
                    setSearchParams(next);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                if (draftMin) next.set('min', draftMin);
                else next.delete('min');
                if (draftMax) next.set('max', draftMax);
                else next.delete('max');
                setSearchParams(next);
              }}
              className="mt-2 w-full py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
            >
              {t('applyFilter')}
            </button>
            <div className="mt-3">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                {t('ratingFilter')}
              </label>
              <select
                value={minRating}
                onChange={(e) => updateParam('rating', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="">{t('allRatings')}</option>
                <option value="4.5">{t('rating45Plus')}</option>
                <option value="4">{t('rating4Plus')}</option>
                <option value="3">{t('rating3Plus')}</option>
              </select>
            </div>
            {(selectedCategory || minPrice || maxPrice || minRating) && (
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="mt-3 w-full py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
              >
                {t('resetFilters')}
              </button>
            )}
          </div>
        </aside>

        {/* Grid */}
        <div className="lg:col-span-3">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {[...Array(6)].map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 rounded-2xl h-72 animate-pulse"
                />
              ))}
            </div>
          ) : displayedProducts.length === 0 ? (
            <EmptyState
              title={t('noMatchingProducts')}
              description={t('noMatchingProductsDesc')}
            />
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {displayedProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {products.length >= limit && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setLimit((prev) => prev + 60)}
                    className="px-6 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-brand-400 text-xs font-semibold text-slate-700 transition"
                  >
                    {t('loadMore')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
