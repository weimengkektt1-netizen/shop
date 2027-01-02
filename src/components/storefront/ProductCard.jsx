import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShoppingCart, Store, MapPin, Heart, Star } from 'lucide-react';
import { formatMYR, calcDiscountPercent } from '../../lib/formatters.js';
import { getPrimaryProductImage } from '../../services/catalogService.js';
import { getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useWishlist } from '../../contexts/WishlistContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { ROLES } from '../../lib/constants.js';
import { nativeHaptic } from '../../lib/nativeApp.js';

export default function ProductCard({ product }) {
  const { isAuthenticated, role } = useAuth();
  const { addToCart } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [added, setAdded] = useState(false);
  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;

  const merchant = product.merchants || product.merchant;
  const imageUrl = getPrimaryProductImage(product);
  const discount = calcDiscountPercent(product.price_myr, product.compare_at_price_myr);
  const outOfStock = (product.stock_qty ?? 0) <= 0;
  const wishlisted = isWishlisted(product.id);
  const salesInfo = getSalesDisplayInfo(product);

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (outOfStock) return;
    try {
      await addToCart(product, 1);
      nativeHaptic('success');
      setAdded(true);
      setTimeout(() => setAdded(false), 1200);
    } catch {
      // handled silently
    }
  };

  const handleToggleWishlist = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    nativeHaptic('light');
    try {
      const res = await toggleWishlist(product.id);
      if (res?.requiresAuth) {
        navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      }
    } catch {
      // ignore
    }
  };

  return (
    <Link
      to={`/products/${product.slug || product.id}`}
      state={{ prefetchedProduct: product }}
      className="group bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-card hover:shadow-card-hover hover:-translate-y-0.5 active:scale-[0.985] transition-all duration-200 flex flex-col"
    >
      <div className="relative aspect-square bg-slate-100 overflow-hidden">
        <img
          src={imageUrl}
          alt={product.name}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src =
              'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';
          }}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
        {discount > 0 && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-brand-500 text-white text-[11px] font-bold shadow-sm">
            -{discount}%
          </span>
        )}
        <button
          type="button"
          onClick={handleToggleWishlist}
          aria-label="收藏商品"
          className={`absolute top-2.5 right-2.5 p-2 rounded-full shadow-sm backdrop-blur transition ${
            wishlisted
              ? 'bg-rose-500 text-white'
              : 'bg-white/90 text-slate-600 hover:text-rose-500'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${wishlisted ? 'fill-white' : ''}`} />
        </button>
        {outOfStock && (
          <div className="absolute inset-0 bg-slate-900/45 flex items-center justify-center pointer-events-none">
            <span className="px-3 py-1 rounded-full bg-white text-slate-900 text-xs font-bold">
              {t('outOfStock')}
            </span>
          </div>
        )}
      </div>

      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
        <div>
          <h3 className="text-sm font-medium text-slate-900 line-clamp-2 leading-snug group-hover:text-brand-600 transition-colors min-h-[2.5rem]">
            {product.name}
          </h3>
          {merchant && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
              <Store className="w-3 h-3 shrink-0 text-slate-400" />
              <span className="truncate">{merchant.store_name}</span>
              {merchant.state && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5 shrink-0">
                    <MapPin className="w-2.5 h-2.5" />
                    {merchant.state.replace('W.P. ', '')}
                  </span>
                </>
              )}
            </div>
          )}
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
            <span className="font-semibold text-slate-700">
              {Number(product.rating_avg || 0) > 0 ? Number(product.rating_avg).toFixed(1) : t('noRating')}
            </span>
            {(product.review_count ?? 0) > 0 && (
              <span className="text-slate-400">
                {t('reviewCountText', { count: product.review_count })}
              </span>
            )}
          </div>
        </div>

        <div className="pt-1 flex items-end justify-between gap-2">
          <div>
            <div className="text-base font-bold text-brand-600 leading-none">
              {formatMYR(product.price_myr)}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
              {Number(product.compare_at_price_myr) > Number(product.price_myr) && (
                <span className="line-through">
                  {formatMYR(product.compare_at_price_myr)}
                </span>
              )}
              {salesInfo.enabled && (
                <span>{t('soldCountText', { count: salesInfo.count })}</span>
              )}
            </div>
          </div>

          {!isMerchantAccount && (
            <button
              type="button"
              disabled={outOfStock}
              onClick={handleQuickAdd}
              title={t('addToCart')}
              className={`p-2 rounded-xl border transition-all ${
                outOfStock
                  ? 'bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed'
                  : added
                  ? 'bg-emerald-500 text-white border-emerald-500'
                  : 'bg-brand-50 text-brand-600 border-brand-100 hover:bg-brand-500 hover:text-white'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </Link>
  );
}
