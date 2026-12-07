import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ShoppingCart,
  Store,
  MapPin,
  ShieldCheck,
  Truck,
  Minus,
  Plus,
  Check,
  ArrowLeft,
  Heart,
  MessageSquare,
  HeartHandshake,
  Megaphone,
  Calendar,
} from 'lucide-react';
import { fetchProductBySlugOrId } from '../../services/catalogService.js';
import {
  fetchBuyerReviewableOrdersForProduct,
  fetchProductReviews,
  submitProductReview,
} from '../../services/reviewService.js';
import {
  ENTRY_TYPE_LABELS,
  fetchPublicCampaignByProductId,
} from '../../services/campaignService.js';
import { calcDiscountPercent, formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useWishlist } from '../../contexts/WishlistContext.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import StarRating from '../../components/common/StarRating.jsx';

export default function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, isSupabaseConfigured } = useAuth();
  const { addToCart } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();

  const [product, setProduct] = useState(null);
  const [campaign, setCampaign] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [reviewableOrders, setReviewableOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState('');
  const [qty, setQty] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  // Review form state
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');

  const loadReviews = useCallback(
    async (productId) => {
      if (!productId || !isSupabaseConfigured) return;
      try {
        const list = await fetchProductReviews(productId);
        setReviews(list);
        if (isAuthenticated && user?.id) {
          const eligible = await fetchBuyerReviewableOrdersForProduct(user.id, productId);
          setReviewableOrders(eligible);
          if (eligible.length > 0) setSelectedOrderId(eligible[0].id);
        }
      } catch {
        // ignore if migration not yet run
      }
    },
    [isAuthenticated, user?.id, isSupabaseConfigured]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchProductBySlugOrId(slug)
      .then((data) => {
        if (!active) return;
        setProduct(data);
        const imgs = (data?.product_images || []).sort(
          (a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)
        );
        const primary = imgs.find((i) => i.is_primary) || imgs[0];
        setActiveImage(
          primary?.image_url ||
            'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80'
        );
        if (data?.id) {
          loadReviews(data.id);
          fetchPublicCampaignByProductId(data.id)
            .then((c) => {
              if (active) setCampaign(c);
            })
            .catch(() => {});
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, loadReviews]);

  const ratingStats = useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const r of reviews) {
      const k = Math.min(5, Math.max(1, Number(r.rating || 5)));
      counts[k] += 1;
    }
    const avg =
      reviews.length > 0
        ? reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / reviews.length
        : Number(product?.rating_avg || 0);
    return { counts, avg, total: reviews.length };
  }, [reviews, product?.rating_avg]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-10">
        <div className="bg-white border border-slate-200 rounded-3xl h-96 animate-pulse" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <EmptyState
          title="商品不存在或已下架"
          description="该商品可能已被商家下架或链接无效。"
          action={
            <Link
              to="/products"
              className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold"
            >
              返回商品列表
            </Link>
          }
        />
      </div>
    );
  }

  const merchant = product.merchants || product.merchant;
  const category = product.categories || product.category;
  const images = [...(product.product_images || [])].sort(
    (a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)
  );
  const discount = calcDiscountPercent(product.price_myr, product.compare_at_price_myr);
  const outOfStock = (product.stock_qty ?? 0) <= 0;
  const wishlisted = isWishlisted(product.id);

  const handleAdd = async () => {
    if (outOfStock) return;
    await addToCart(product, qty);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1800);
  };

  const handleBuyNow = async () => {
    if (outOfStock) return;
    await addToCart(product, qty);
    navigate('/cart');
  };

  const handleToggleWishlist = async () => {
    const res = await toggleWishlist(product.id);
    if (res?.requiresAuth) navigate('/login');
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!selectedOrderId) return;
    setReviewError('');
    setSubmittingReview(true);
    try {
      await submitProductReview({
        productId: product.id,
        orderId: selectedOrderId,
        buyerId: user.id,
        rating,
        comment,
      });
      setComment('');
      setRating(5);
      await loadReviews(product.id);
    } catch (err) {
      setReviewError(err.message || '提交评价失败');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/" className="hover:text-slate-900 inline-flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" /> 首页
        </Link>
        <span>/</span>
        {category && (
          <>
            <Link
              to={`/products?category=${encodeURIComponent(category.slug)}`}
              className="hover:text-slate-900"
            >
              {category.name}
            </Link>
            <span>/</span>
          </>
        )}
        <span className="text-slate-800 font-medium truncate">{product.name}</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 shadow-card grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Image Gallery */}
        <div className="lg:col-span-5 space-y-3">
          <div className="aspect-square rounded-2xl bg-slate-100 overflow-hidden border border-slate-200">
            <img src={activeImage} alt={product.name} className="w-full h-full object-cover" />
          </div>
          {images.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
              {images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImage(img.image_url)}
                  className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition ${
                    activeImage === img.image_url
                      ? 'border-brand-500'
                      : 'border-slate-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={img.image_url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {category && (
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                    {category.name}
                  </span>
                )}
                {product.sku && (
                  <span className="text-xs text-slate-400 font-mono">SKU: {product.sku}</span>
                )}
              </div>
              <button
                type="button"
                onClick={handleToggleWishlist}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition ${
                  wishlisted
                    ? 'bg-rose-50 border-rose-200 text-rose-600'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-600'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${wishlisted ? 'fill-rose-500' : ''}`} />
                {wishlisted ? '已收藏' : '加入收藏'}
              </button>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
              {product.name}
            </h1>

            <div className="flex items-center gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-1.5">
                <StarRating value={ratingStats.avg} size="sm" />
                <span className="font-bold text-slate-900">
                  {ratingStats.avg > 0 ? ratingStats.avg.toFixed(1) : '5.0'}
                </span>
              </div>
              <span className="text-slate-300">|</span>
              <span>{ratingStats.total} 条买家评价</span>
              <span className="text-slate-300">|</span>
              <span>已售 {product.sold_count ?? 0} 件</span>
            </div>

            <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-extrabold text-brand-600">
                {formatMYR(product.price_myr)}
              </span>
              {Number(product.compare_at_price_myr) > Number(product.price_myr) && (
                <>
                  <span className="text-sm text-slate-400 line-through">
                    {formatMYR(product.compare_at_price_myr)}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-brand-100 text-brand-700 text-xs font-bold">
                    省 {discount}%
                  </span>
                </>
              )}
              <span className="ml-auto text-xs text-slate-500">
                库存 {product.stock_qty ?? 0} 件
              </span>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {product.description || '马来西亚严选认证好物，品质保障。'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/60">
                <Truck className="w-4 h-4 text-sky-600 shrink-0" />
                <span>西马 RM 8 / 东马 RM 15（单店满 RM 69 免邮）</span>
              </div>
              <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/60">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>平台实名认证商家发货 · 正品保障</span>
              </div>
            </div>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-200">
            <div className="flex items-center gap-4">
              <span className="text-sm font-medium text-slate-700">购买数量</span>
              <div className="inline-flex items-center border border-slate-200 rounded-xl overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="p-2.5 text-slate-600 hover:bg-slate-100"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-semibold min-w-[3rem] text-center">{qty}</span>
                <button
                  type="button"
                  onClick={() =>
                    setQty((q) => Math.min(Math.max(1, product.stock_qty ?? 1), q + 1))
                  }
                  className="p-2.5 text-slate-600 hover:bg-slate-100"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={outOfStock}
                onClick={handleAdd}
                className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-brand-500 text-brand-600 hover:bg-brand-50 font-semibold text-sm transition disabled:opacity-50"
              >
                {addedFeedback ? (
                  <>
                    <Check className="w-4 h-4" /> 已加入购物车
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-4 h-4" /> 加入购物车
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={outOfStock}
                onClick={handleBuyNow}
                className="flex-1 px-6 py-3.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
              >
                {outOfStock ? '暂时缺货' : '立即购买'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Store Banner */}
      {merchant && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
              {merchant.logo_url ? (
                <img
                  src={merchant.logo_url}
                  alt={merchant.store_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store className="w-6 h-6 text-brand-500" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{merchant.store_name}</h2>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>
                  {merchant.city ? `${merchant.city}, ` : ''}
                  {merchant.state || 'Malaysia'}
                </span>
              </div>
              {merchant.description && (
                <p className="text-xs text-slate-500 mt-1 max-w-xl line-clamp-1">
                  {merchant.description}
                </p>
              )}
            </div>
          </div>
          <Link
            to={`/stores/${merchant.slug}`}
            className="px-4 py-2.5 rounded-xl border border-slate-200 hover:border-brand-500 hover:text-brand-600 text-sm font-semibold text-slate-700 transition text-center shrink-0"
          >
            进店逛逛
          </Link>
        </div>
      )}

      {/* Official Promotion & Charity Campaign Section (Strictly Separated from Real Orders & Buyer Reviews) */}
      {campaign && (
        <section className="bg-gradient-to-br from-emerald-50/60 via-white to-sky-50/40 border border-emerald-200 rounded-3xl p-6 sm:p-8 shadow-card space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-emerald-200/70">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-bold">
                  <HeartHandshake className="w-3.5 h-3.5" />
                  {campaign.campaign_badge}
                </span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 font-medium">
                  官方运营展示 · 与真实订单及消费者评价独立区分
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">{campaign.campaign_title}</h2>
              {campaign.charity_org_name && (
                <div className="text-xs text-emerald-800 font-medium">
                  授权合作公益机构：<strong>{campaign.charity_org_name}</strong>
                  {campaign.charity_cause ? `（公益用途：${campaign.charity_cause}）` : ''}
                </div>
              )}
            </div>
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>
                {formatDateTimeMY(campaign.starts_at)} ~{' '}
                {campaign.ends_at ? formatDateTimeMY(campaign.ends_at) : '长期有效'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-slate-500">真实交易已售（订单实计）</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">
                {product.sold_count ?? 0} 件
              </div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-2xl p-4">
              <div className="text-emerald-700">活动目标销量（运营目标）</div>
              <div className="text-xl font-extrabold text-emerald-600 mt-1">
                {campaign.target_sales_qty} 件
              </div>
            </div>
            <div className="bg-white border border-sky-200 rounded-2xl p-4">
              <div className="text-sky-700">推广活动目标参与人数</div>
              <div className="text-xl font-extrabold text-sky-600 mt-1">
                {campaign.target_participants} 人次
              </div>
            </div>
          </div>

          {campaign.promo_summary && (
            <div className="bg-white border border-slate-200/80 rounded-2xl p-4 text-sm text-slate-700 leading-relaxed">
              {campaign.promo_summary}
            </div>
          )}

          {(campaign.official_updates || []).length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-brand-500" />
                官方宣传留言与授权公益机构反馈（非消费者评价）
              </h3>
              <div className="space-y-2.5">
                {campaign.official_updates.map((u) => (
                  <div
                    key={u.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.entry_type === 'charity_feedback'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {ENTRY_TYPE_LABELS[u.entry_type] || u.entry_type}
                        </span>
                        <span className="font-bold text-slate-900">{u.author_label}</span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {formatDateTimeMY(u.created_at)}
                      </span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{u.content}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Product Reviews Section */}
      <section className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-card space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">真实买家评价 ({ratingStats.total})</h2>
            <p className="text-xs text-slate-500 mt-1">
              仅已真实下单购买该商品的认证买家可发表评分与评价
            </p>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-center">
              <div className="text-3xl font-extrabold text-brand-600">
                {ratingStats.total > 0 ? ratingStats.avg.toFixed(1) : '-'}
              </div>
              <StarRating value={ratingStats.avg} size="sm" />
            </div>
            <div className="w-44 space-y-1">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = ratingStats.counts[star] || 0;
                const pct =
                  ratingStats.total > 0 ? Math.round((count / ratingStats.total) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="w-6">{star}星</span>
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div style={{ width: `${pct}%` }} className="h-full bg-amber-400 rounded-full" />
                    </div>
                    <span className="w-6 text-right">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Review Submission Form for Verified Buyers */}
        {reviewableOrders.length > 0 && (
          <form
            onSubmit={handleSubmitReview}
            className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-brand-500" />
              撰写您的商品评价
            </h3>
            {reviewError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {reviewError}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">商品评分：</span>
                <StarRating value={rating} size="lg" interactive onChange={setRating} />
              </div>
              {reviewableOrders.length > 1 && (
                <select
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  {reviewableOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      订单 {o.order_number}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <textarea
              rows={3}
              required
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="分享您的开箱体验、品质感受与发货速度，帮助更多马来西亚买家参考..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-brand-500"
            />
            <button
              type="submit"
              disabled={submittingReview}
              className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
            >
              {submittingReview ? '提交中...' : '发布商品评价'}
            </button>
          </form>
        )}

        {/* Reviews List */}
        {reviews.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            暂无买家评价，购买后即可成为首位评价的买家。
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {reviews.map((rev) => (
              <div key={rev.id} className="py-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center">
                      {(rev.profiles?.full_name || 'M').slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {rev.profiles?.full_name || '认证买家'}
                      </div>
                      <StarRating value={rev.rating} size="sm" />
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatDateTimeMY(rev.created_at)}
                  </span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed pl-10">{rev.comment}</p>
                {rev.merchant_reply && (
                  <div className="ml-10 p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs space-y-1">
                    <div className="font-bold text-slate-800">商家回复：</div>
                    <p className="text-slate-600">{rev.merchant_reply}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
