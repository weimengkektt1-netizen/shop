import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MapPin, Store, ShieldCheck, Heart, Share2, MessageCircle, Users } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchStoreBySlug } from '../../services/catalogService.js';
import { checkIsFollowingStore, toggleStoreFollow } from '../../services/catalogExtrasService.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function StoreDetailPage() {
  const { slug } = useParams();
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [storeData, setStoreData] = useState(null);
  const [following, setFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchStoreBySlug(slug)
      .then((res) => {
        if (!active) return;
        setStoreData(res);
        setFollowerCount(Number(res?.merchant?.follower_count || 0));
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
      navigate('/login');
      return;
    }
    const next = await toggleStoreFollow(storeData.merchant.id, user.id, following);
    setFollowing(next);
    setFollowerCount((c) => Math.max(0, c + (next ? 1 : -1)));
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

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
              返回首页
            </Link>
          }
        />
      </div>
    );
  }

  const { merchant, products } = storeData;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-8">
      {/* Store Header */}
      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-card">
        <div className="h-36 sm:h-48 bg-gradient-to-r from-slate-800 to-brand-800 relative">
          {merchant.banner_url && (
            <img
              src={merchant.banner_url}
              alt={merchant.store_name}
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
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" /> 认证商家
                </span>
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
              to="/buyer/support"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <MessageCircle className="w-3.5 h-3.5 text-brand-500" /> 联系商家
            </Link>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <Share2 className="w-3.5 h-3.5" /> {copied ? '已复制链接' : '分享店铺'}
            </button>
          </div>
        </div>
        {merchant.description && (
          <div className="px-6 pb-5 text-sm text-slate-600">{merchant.description}</div>
        )}
      </div>

      {/* Store Products */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">店铺全部商品</h2>
        {products.length === 0 ? (
          <EmptyState
            title="该店铺暂未上架商品"
            description="商家正在准备上新商品，请稍后再来看看。"
          />
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
