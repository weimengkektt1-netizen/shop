import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { fetchActiveCategories } from '../../services/catalogService.js';
import { readStorefrontCache, writeStorefrontCache } from '../../lib/storefrontCache.js';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function CategoriesPage() {
  const { t, categoryName } = useLanguage();
  const [initialCategories] = useState(() => {
    const cached = readStorefrontCache('active_categories');
    return Array.isArray(cached) ? cached : [];
  });
  const [categories, setCategories] = useState(initialCategories);
  const [loading, setLoading] = useState(initialCategories.length === 0);

  useEffect(() => {
    let active = true;
    fetchActiveCategories()
      .then((cats) => {
        if (!active) return;
        setCategories(cats);
        writeStorefrontCache('active_categories', cats);
      })
      .catch(() => {
        // Keep warm cached categories if offline
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const topCategories = useMemo(
    () => categories.filter((c) => !c.parent_id),
    [categories]
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <SupabaseNoticeBanner compact />
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('categories')}</h1>
        <p className="text-sm text-slate-500 mt-1">{t('brand')}</p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {topCategories.map((cat) => {
            const subcats = categories.filter((c) => c.parent_id === cat.id);
            return (
              <div
                key={cat.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card hover:shadow-card-hover transition p-4 space-y-3"
              >
                <Link
                  to={`/products?category=${encodeURIComponent(cat.slug)}`}
                  className="group flex items-center gap-4"
                >
                  <div className="w-20 h-20 rounded-2xl bg-slate-100 overflow-hidden shrink-0">
                    {cat.image_url ? (
                      <img
                        src={cat.image_url}
                        alt={cat.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm font-bold">
                        {cat.name.slice(0, 2)}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-base font-bold text-slate-900 group-hover:text-brand-600 transition">
                      {categoryName(cat)}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">{t('viewAll')}</p>
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600">
                      {t('browseProducts')} <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>

                {subcats.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                    {subcats.map((sub) => (
                      <Link
                        key={sub.id}
                        to={`/products?category=${encodeURIComponent(sub.slug)}`}
                        className="px-2.5 py-1 rounded-full bg-slate-50 hover:bg-brand-50 text-slate-600 hover:text-brand-700 border border-slate-200 text-[11px] font-medium transition"
                      >
                        {categoryName(sub)}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
