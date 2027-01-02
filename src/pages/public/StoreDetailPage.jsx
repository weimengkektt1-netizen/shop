import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  MapPin,
  Store,
  ShieldCheck,
  Heart,
  Share2,
  MessageCircle,
  Users,
  Ticket,
  Search,
  Star,
  Check,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { fetchStoreBySlug } from '../../services/catalogService.js';
import { checkIsFollowingStore, toggleStoreFollow } from '../../services/catalogExtrasService.js';
import { fetchActiveVouchers } from '../../services/voucherService.js';
import { formatMYR } from '../../lib/formatters.js';
import { nativeHaptic, nativeShareContent } from '../../lib/nativeApp.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import SellerBadge from '../../components/common/SellerBadge.jsx';

export default function StoreDetailPage() {
  const { slug } = useParams();
  const { user, isAuthenticated } = useAuth();
  const { t, categoryName } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [storeData, setStoreData] = useState(null);
  const [storeVouchers, setStoreVouchers] = useState([]);
  const [following, setFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [inStoreQuery, setInStoreQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState('all');
  const [sortBy, setSortBy] = useState('popular');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([fetchStoreBySlug(slug), fetchActiveVouchers().catch(() => [])])
      .then(([res, allVouchers]) => {
        if (!active) return;
        setStoreData(res);
        setFollowerCount(Number(res?.merchant?.follower_count || 0));
        if (res?.merchant?.id) {
          setStoreVouchers(
            (allVouchers || []).filter(
              (v) => v.scope_type === 'merchant' && v.merchant_id === res.merchant.id
            )
          );
        } else {
          setStoreVouchers([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (storeData?.merchant?.id && isAuthenticated && user?.id) {
      checkIsFollowingStore(storeData.merchant.id, user.id)
        .then(setFollowing)
        .catch(() => {});
    }
  }, [storeData?.merchant?.id, isAuthenticated, user?.id]);

  const handleToggleFollow = async () => {
    if (!isAuthenticated || !user?.id) {
      navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      return;
    }
    try {
      const next = await toggleStoreFollow(storeData.merchant.id, user.id, following);
      setFollowing(next);
      setFollowerCount((c) => Math.max(0, c + (next ? 1 : -1)));
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    nativeHaptic('light');
    const storeName = storeData?.merchant?.store_name || '大马优品精选店铺';
    const mode = await nativeShareContent({
      title: storeName,
      text: `【大马优品 MYYouPin 精选好店】${storeName}`,
      url: window.location.href,
    });
    if (mode === 'clipboard') {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleCopyVoucher = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 1800);
    } catch {
      // ignore
    }
  };

  const storeCategories = useMemo(() => {
    const map = new Map();
    for (const p of storeData?.products || []) {
      if (p.categories?.slug && !map.has(p.categories.slug)) {
        map.set(p.categories.slug, p.categories);
      }
    }
    return Array.from(map.values());
  }, [storeData?.products]);

  const avgRating = useMemo(() => {
    const rated = (storeData?.products || []).filter((p) => Number(p.rating_avg || 0) > 0);
    if (rated.length === 0) return 0;
    return rated.reduce((s, p) => s + Number(p.rating_avg || 0), 0) / rated.length;
  }, [storeData?.products]);

  const filteredProducts = useMemo(() => {
    const q = inStoreQuery.trim().toLowerCase();
    const list = (storeData?.products || []).filter((p) => {
      if (selectedCat !== 'all' && p.categories?.slug !== selectedCat) return false;
      if (q && !(p.name || '').toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    const sorted = [...list];
    if (sortBy === 'price_asc') sorted.sort((a, b) => Number(a.price_myr) - Number(b.price_myr));
    else if (sortBy === 'price_desc') sorted.sort((a, b) => Number(b.price_myr) - Number(a.price_myr));
    else if (sortBy === 'newest') sorted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    else sorted.sort((a, b) => Number(b.sold_count || 0) - Number(a.sold_count || 0));
    return sorted;
  }, [storeData?.products, inStoreQuery, selectedCat, sortBy]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-10">
        <div className="h-52 rounded-3xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!storeData) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <EmptyState
          icon={Store}
          title="店铺不存在或已暂停营业"
          description="请检查店铺链接，或返回商城首页浏览其他认证商家。"
          action={
            <Link
              to="/"
              className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold"
            >
              {t('backHome')}
            </Link>
          }
        />
      </div>
    );
  }

  const { merchant, products } = storeData;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Store Header */}
      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-card">
        <div className="h-36 sm:h-48 bg-gradient-to-r from-slate-800 to-brand-800 relative">
          {merchant.banner_url && (
            <img
              src={merchant.banner_url}
              alt={merchant.store_name}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="w-full h-full object-cover opacity-85"
            />
          )}
        </div>
        <div className="p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 relative">
          <div className="flex items-end gap-4">
            <div className="w-20 h-20 rounded-2xl bg-white border-4 border-white shadow-md overflow-hidden flex items-center justify-center shrink-0">
              {merchant.logo_url ? (
                <img
                  src={merchant.logo_url}
                  alt={merchant.store_name}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store className="w-8 h-8 text-brand-500" />
              )}
            </div>
            <div className="pt-8 sm:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  {merchant.store_name}
                </h1>
                <SellerBadge value={merchant.seller_badge} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {merchant.city ? `${merchant.city}, ` : ''}
                  {merchant.state || 'Malaysia'}
                </span>
                <span>·</span>
                <span>共 {products.length} 件在售商品</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> {followerCount} 位粉丝关注
                </span>
                {avgRating > 0 && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-amber-600 font-semibold">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {avgRating.toFixed(1)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
            <button
              type="button"
              onClick={handleToggleFollow}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition ${
                following
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-brand-500 border-brand-500 text-white hover:bg-brand-600'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${following ? 'fill-rose-500' : ''}`} />
              {following ? '已关注店铺' : '关注店铺'}
            </button>
            <Link
              to={`/buyer/support?merchantId=${merchant.id}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <MessageCircle className="w-3.5 h-3.5 text-brand-500" /> {t('contactMerchant')}
            </Link>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <Share2 className="w-3.5 h-3.5" /> {copied ? t('copied') : '分享店铺'}
            </button>
          </div>
        </div>
        {merchant.description && (
          <div className="px-6 pb-5 text-sm text-slate-600">{merchant.description}</div>
        )}
      </div>

      {/* Store Vouchers */}
      {storeVouchers.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2.5">
          <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
            <Ticket className="w-4 h-4 text-amber-600" /> {t('storeVouchers')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {storeVouchers.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white border border-amber-200"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{v.title}</div>
                  <div className="text-[11px] text-amber-700">
                    {v.voucher_category === 'free_shipping'
                      ? '免运费券'
                      : v.discount_type === 'fixed'
                        ? `立减 ${formatMYR(v.discount_value)}`
                        : `${v.discount_value}% OFF`}{' '}
                    · 满 {formatMYR(v.min_spend_myr)} 可用
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyVoucher(v.code)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-bold"
                >
                  {copiedCode === v.code ? (
                    <>
                      <Check className="w-3 h-3" /> {t('copied')}
                    </>
                  ) : (
                    v.code
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Store Products Filter & Grid */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            店铺全部商品 ({filteredProducts.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inStoreQuery}
                onChange={(e) => setInStoreQuery(e.target.value)}
                placeholder={t('inStoreSearch')}
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs w-48"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
            >
              <option value="popular">{t('sortPopular')}</option>
              <option value="newest">{t('sortNewest')}</option>
              <option value="price_asc">{t('sortPriceAsc')}</option>
              <option value="price_desc">{t('sortPriceDesc')}</option>
            </select>
          </div>
        </div>

        {storeCategories.length > 1 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                selectedCat === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-brand-300'
              }`}
            >
              {t('allCategories')}
            </button>
            {storeCategories.map((c) => (
              <button
                key={c.slug}
                type="button"
                onClick={() => setSelectedCat(c.slug)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                  selectedCat === c.slug
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:border-brand-300'
                }`}
              >
                {categoryName(c)}
              </button>
            ))}
          </div>
        )}

        {filteredProducts.length === 0 ? (
          <EmptyState
            title="未找到匹配的店内商品"
            description="请尝试清除店内搜索词或切换其他分类。"
          />
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
