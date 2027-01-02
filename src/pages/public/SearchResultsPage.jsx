import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Store, SlidersHorizontal, MapPin, ArrowRight } from 'lucide-react';
import {
  fetchActiveCategories,
  fetchProducts,
  searchMerchants,
} from '../../services/catalogService.js';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { getCategoryLabel } from '../../lib/categoryUtils.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function SearchResultsPage() {
  const { t, categoryName } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') || '';
  const sort = searchParams.get('sort') || 'popular';
  const category = searchParams.get('category') || '';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const minRating = searchParams.get('minRating') || '';

  const [draftQ, setDraftQ] = useState(q);
  const [draftMin, setDraftMin] = useState(minPrice);
  const [draftMax, setDraftMax] = useState(maxPrice);
  const [products, setProducts] = useState([]);
  const [matchedStores, setMatchedStores] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('myyoupin_search_history_v1') || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    setDraftQ(q);
  }, [q]);

  useEffect(() => {
    setDraftMin(minPrice);
    setDraftMax(maxPrice);
  }, [minPrice, maxPrice]);

  useEffect(() => {
    fetchActiveCategories().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetchProducts({
        search: q,
        categorySlug: category,
        sort,
        minPrice,
        maxPrice,
        limit: 100,
      }),
      q.trim() ? searchMerchants(q, 6) : Promise.resolve([]),
    ])
      .then(([prodList, storeList]) => {
        if (!active) return;
        setProducts(prodList || []);
        setMatchedStores(storeList || []);
      })
      .catch(() => {
        if (!active) return;
        setProducts([]);
        setMatchedStores([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [q, category, sort, minPrice, maxPrice]);

  const displayedProducts = useMemo(() => {
    if (!minRating) return products;
    return products.filter((p) => Number(p.rating_avg || 0) >= Number(minRating));
  }, [products, minRating]);

  const updateParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const handleSubmitSearch = (e) => {
    e.preventDefault();
    const domVal = e.currentTarget?.elements?.q?.value;
    const raw = typeof domVal === 'string' && domVal.length > 0 ? domVal : draftQ;
    const cleaned = raw.trim();
    if (cleaned !== draftQ) {
      setDraftQ(cleaned);
    }
    if (cleaned) {
      const nextHist = [cleaned, ...history.filter((h) => h !== cleaned)].slice(0, 6);
      setHistory(nextHist);
      try {
        localStorage.setItem('myyoupin_search_history_v1', JSON.stringify(nextHist));
      } catch {
        // ignore storage quota
      }
    }
    updateParam('q', cleaned);
  };

  const applyPrice = () => {
    const next = new URLSearchParams(searchParams);
    if (draftMin !== '') next.set('minPrice', draftMin);
    else next.delete('minPrice');
    if (draftMax !== '') next.set('maxPrice', draftMax);
    else next.delete('maxPrice');
    setSearchParams(next);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <form onSubmit={handleSubmitSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              name="q"
              enterKeyHint="search"
              autoComplete="off"
              value={draftQ}
              onChange={(e) => setDraftQ(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
          >
            {t('searchBtn')}
          </button>
        </form>

        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-400 mr-1">最近搜索：</span>
            {history.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => updateParam('q', h)}
                className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-brand-50 hover:text-brand-700 text-slate-600 font-medium transition"
              >
                {h}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
            <SlidersHorizontal className="w-3.5 h-3.5" /> 筛选：
          </span>
          <select
            value={category}
            onChange={(e) => updateParam('category', e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white"
          >
            <option value="">{t('allCategories')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {getCategoryLabel(c, categories, categoryName)}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white"
          >
            <option value="popular">{t('sortPopular')}</option>
            <option value="newest">{t('sortNewest')}</option>
            <option value="price_asc">{t('sortPriceAsc')}</option>
            <option value="price_desc">{t('sortPriceDesc')}</option>
          </select>

          <select
            value={minRating}
            onChange={(e) => updateParam('minRating', e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white"
          >
            <option value="">{t('allRatings')}</option>
            <option value="4.5">{t('rating45Plus')}</option>
            <option value="4">{t('rating4Plus')}</option>
            <option value="3">{t('rating3Plus')}</option>
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min="0"
              value={draftMin}
              onChange={(e) => setDraftMin(e.target.value)}
              placeholder="RM Min"
              className="w-20 px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <span className="text-slate-400">-</span>
            <input
              type="number"
              min="0"
              value={draftMax}
              onChange={(e) => setDraftMax(e.target.value)}
              placeholder="RM Max"
              className="w-20 px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <button
              type="button"
              onClick={applyPrice}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800"
            >
              {t('applyFilter')}
            </button>
          </div>
        </div>
      </div>

      {/* Matched Stores */}
      {!loading && matchedStores.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Store className="w-4 h-4 text-brand-500" /> {t('matchingStores')} ({matchedStores.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {matchedStores.map((m) => (
              <Link
                key={m.id}
                to={`/stores/${m.slug}`}
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-brand-300 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-brand-50 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {m.logo_url ? (
                      <img src={m.logo_url} alt={m.store_name} className="w-full h-full object-cover" />
                    ) : (
                      <Store className="w-5 h-5 text-brand-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">{m.store_name}</div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {m.city ? `${m.city}, ` : ''}
                      {m.state || 'Malaysia'}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <div>
        <h1 className="text-xl font-bold text-slate-900">
          {t('searchResultsTitle')}：{q ? `“${q}”` : t('allProducts')}
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          {t('productsFound', { count: displayedProducts.length })}
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, idx) => (
            <div key={idx} className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : displayedProducts.length === 0 ? (
        <EmptyState
          icon={Search}
          title={t('noSearchMatches')}
          description="请尝试更换关键词、放宽筛选条件，或浏览全部分类。"
          action={
            <Link
              to="/products"
              className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold"
            >
              {t('allProducts')}
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {displayedProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
