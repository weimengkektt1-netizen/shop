import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import { fetchActiveCategories, fetchProducts } from '../../services/catalogService.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function ProductListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const selectedCategory = searchParams.get('category') || '';
  const sort = searchParams.get('sort') || 'popular';
  const minPrice = searchParams.get('min') || '';
  const maxPrice = searchParams.get('max') || '';
  const minRating = searchParams.get('rating') || '';

  useEffect(() => {
    fetchActiveCategories().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchProducts({
      categorySlug: selectedCategory,
      sort,
      minPrice,
      maxPrice,
    })
      .then((data) => {
        if (active) setProducts(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCategory, sort, minPrice, maxPrice]);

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
          <h1 className="text-2xl font-bold text-slate-900">全部严选商品</h1>
          <p className="text-xs text-slate-500 mt-1">
            共找到 {displayedProducts.length} 件在售商品 · 货币单位 MYR (RM)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <SlidersHorizontal className="w-4 h-4" />
            <span>排序：</span>
          </div>
          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:border-brand-500"
          >
            <option value="popular">销量优先</option>
            <option value="newest">最新上架</option>
            <option value="price_asc">价格由低到高</option>
            <option value="price_desc">价格由高到低</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Filter Sidebar */}
        <aside className="bg-white border border-slate-200 rounded-2xl p-5 h-fit space-y-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 mb-3">商品分类</h2>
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
                全部分类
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
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200">
            <h2 className="text-sm font-bold text-slate-900 mb-3">价格区间 (RM)</h2>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                placeholder="最低 RM"
                value={minPrice}
                onChange={(e) => updateParam('min', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
              <input
                type="number"
                min="0"
                placeholder="最高 RM"
                value={maxPrice}
                onChange={(e) => updateParam('max', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
            <div className="mt-3">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">评分筛选</label>
              <select
                value={minRating}
                onChange={(e) => updateParam('rating', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="">全部评分</option>
                <option value="4.5">4.5 分及以上</option>
                <option value="4">4.0 分及以上</option>
                <option value="3">3.0 分及以上</option>
              </select>
            </div>
            {(selectedCategory || minPrice || maxPrice || minRating) && (
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="mt-3 w-full py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
              >
                重置筛选条件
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
              title="没有符合条件的商品"
              description="请尝试切换分类或调整 RM 价格区间。"
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {displayedProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
