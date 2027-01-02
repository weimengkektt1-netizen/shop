import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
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
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  MessageSquare,
  ThumbsUp,
  Flag,
  Share2,
  Video,
  ImagePlus,
  Flame,
  Package,
  ShieldAlert,
  X,
  ZoomIn,
} from 'lucide-react';
import { fetchProductBySlugOrId, fetchProducts } from '../../services/catalogService.js';
import { fetchActivePromoPricesMap } from '../../services/promotionLoyaltyService.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import SellerBadge from '../../components/common/SellerBadge.jsx';
import {
  checkIsFollowingStore,
  fetchProductVariants,
  toggleStoreFollow,
  trackProductView,
} from '../../services/catalogExtrasService.js';
import { getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { nativeHaptic, nativeShareContent } from '../../lib/nativeApp.js';
import {
  detectHorizontalSwipeDirection,
  matchPrefetchedProduct,
  resolveNextGalleryIndex,
} from '../../lib/mobileNavUtils.js';
import {
  fetchBuyerReviewableOrdersForProduct,
  fetchProductReviews,
  reportProductReview,
  submitFollowUpReview,
  submitProductReview,
  toggleReviewHelpful,
  uploadReviewMedia,
} from '../../services/reviewService.js';
import { calcDiscountPercent, formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import { ROLES } from '../../lib/constants.js';
import { sendProductInquiryToMerchant } from '../../services/supportService.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useWishlist } from '../../contexts/WishlistContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import StarRating from '../../components/common/StarRating.jsx';
import ProductQnaSection from '../../components/storefront/ProductQnaSection.jsx';

const FALLBACK_PRODUCT_IMAGE =
  'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';

function pickPrimaryImageUrl(prod) {
  const imgs = [...(prod?.product_images || [])].sort(
    (a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)
  );
  const primary = imgs.find((i) => i.is_primary) || imgs[0];
  return primary?.image_url || FALLBACK_PRODUCT_IMAGE;
}

export default function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, role, merchantInfo, isAuthenticated, isSupabaseConfigured } = useAuth();
  const { addToCart, selectOnlyItem } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { t, categoryName } = useLanguage();

  const prefetchedMatch = matchPrefetchedProduct(location.state?.prefetchedProduct, slug);
  const [product, setProduct] = useState(() => prefetchedMatch);
  const [variants, setVariants] = useState([]);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [activePromo, setActivePromo] = useState(null);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [followingStore, setFollowingStore] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [reviewableOrders, setReviewableOrders] = useState([]);
  const [loading, setLoading] = useState(() => !prefetchedMatch);
  const [activeImage, setActiveImage] = useState(() =>
    prefetchedMatch ? pickPrimaryImageUrl(prefetchedMatch) : ''
  );
  const [qty, setQty] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [inquiring, setInquiring] = useState(false);
  const [actionError, setActionError] = useState('');
  const touchStartRef = useRef({ x: 0, y: 0 });

  // Review form state
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMedia, setReviewMedia] = useState([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [followUpDraft, setFollowUpDraft] = useState({});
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
    const warmProduct = matchPrefetchedProduct(location.state?.prefetchedProduct, slug);
    if (warmProduct) {
      setProduct(warmProduct);
      setActiveImage(pickPrimaryImageUrl(warmProduct));
      setLoading(false);
    } else {
      setLoading(true);
    }
    setLightboxOpen(false);
    setShowVideo(false);
    setQty(1);
    setVariants([]);
    setSelectedVariant(null);
    setActivePromo(null);
    setRelatedProducts([]);
    setActionError('');
    fetchProductBySlugOrId(slug)
      .then((data) => {
        if (!active) return;
        setProduct(data);
        setActiveImage(pickPrimaryImageUrl(data));
        setShowVideo(false);
        if (data?.id) {
          trackProductView(data.id);
          try {
            const prev = JSON.parse(localStorage.getItem('myyoupin_recent_viewed_v1') || '[]');
            const next = [data, ...prev.filter((p) => p.id !== data.id)].slice(0, 8);
            localStorage.setItem('myyoupin_recent_viewed_v1', JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
          fetchProductVariants(data.id)
            .then((vList) => {
              if (!active) return;
              setVariants(vList);
              if (vList.length > 0) {
                const firstInStock = vList.find((v) => Number(v.stock_qty || 0) > 0) || vList[0];
                setSelectedVariant(firstInStock);
              }
            })
            .catch(() => {});
          fetchActivePromoPricesMap([data.id])
            .then((promoMap) => {
              if (active) setActivePromo(promoMap[data.id] || null);
            })
            .catch(() => {});
          if (data.categories?.slug) {
            fetchProducts({ categorySlug: data.categories.slug, limit: 6 })
              .then((rel) => {
                if (active) {
                  setRelatedProducts((rel || []).filter((p) => p.id !== data.id).slice(0, 4));
                }
              })
              .catch(() => {});
          }
        }
      })
      .catch(() => {
        if (active && !warmProduct) setProduct(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (product?.id) {
      loadReviews(product.id);
    }
  }, [product?.id, loadReviews]);

  useEffect(() => {
    if (product?.merchant_id && isAuthenticated && user?.id) {
      checkIsFollowingStore(product.merchant_id, user.id)
        .then(setFollowingStore)
        .catch(() => {});
    } else {
      setFollowingStore(false);
    }
  }, [product?.merchant_id, isAuthenticated, user?.id]);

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

  useEffect(() => {
    if (!lightboxOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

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
  const basePrice = Number(selectedVariant?.price_myr ?? product.price_myr);
  const effectivePrice =
    activePromo && Number(activePromo.promo_price_myr) < basePrice
      ? Number(activePromo.promo_price_myr)
      : basePrice;
  const compareAtPrice =
    activePromo && Number(activePromo.promo_price_myr) < basePrice
      ? Math.max(basePrice, Number(product.compare_at_price_myr || 0))
      : Number(product.compare_at_price_myr || 0);
  const effectiveStock = selectedVariant?.stock_qty ?? product.stock_qty ?? 0;
  const effectiveSku = selectedVariant?.sku || product.sku;
  const discount = calcDiscountPercent(effectivePrice, compareAtPrice);
  const outOfStock = effectiveStock <= 0;
  const wishlisted = isWishlisted(product.id);
  const salesInfo = getSalesDisplayInfo(product);
  const filteredReviews =
    reviewFilter === '5'
      ? reviews.filter((r) => Number(r.rating) === 5)
      : reviewFilter === 'media'
        ? reviews.filter((r) => Array.isArray(r.media_urls) && r.media_urls.length > 0)
        : reviews;

  const handleAdd = async () => {
    if (outOfStock) return;
    setActionError('');
    try {
      await addToCart(product, qty, selectedVariant);
      nativeHaptic('success');
      setAddedFeedback(true);
      setTimeout(() => setAddedFeedback(false), 1800);
    } catch (err) {
      setActionError(err.message || '加入购物车失败，请重试');
    }
  };

  const handleBuyNow = async () => {
    if (outOfStock) return;
    setActionError('');
    try {
      nativeHaptic('medium');
      const rowKey = await addToCart(product, qty, selectedVariant);
      if (rowKey) selectOnlyItem(rowKey);
      navigate('/checkout');
    } catch (err) {
      setActionError(err.message || '立即购买失败，请重试');
    }
  };

  const isOwnMerchantProduct = Boolean(
    merchantInfo?.id && product.merchant_id && merchantInfo.id === product.merchant_id
  );
  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;

  const handleInquireProduct = async () => {
    if (!isAuthenticated || !user?.id) {
      navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      return;
    }
    if (!product.merchant_id || isOwnMerchantProduct || inquiring) return;
    setActionError('');
    setInquiring(true);
    try {
      const variantLabel = selectedVariant
        ? `${selectedVariant.option_name}: ${selectedVariant.option_value}`
        : '';
      const coverUrl =
        selectedVariant?.image_url || activeImage || images[0]?.image_url || '';
      const conv = await sendProductInquiryToMerchant({
        buyerId: user.id,
        merchantId: product.merchant_id,
        product: {
          id: product.id,
          slug: product.slug || product.id,
          name: product.name,
          price_myr: effectivePrice,
          variant: variantLabel,
          sku: effectiveSku || '',
          image_url: coverUrl,
          store_name: merchant?.store_name || '',
        },
      });
      const supportBase = role === ROLES.MERCHANT ? '/merchant/support' : '/buyer/support';
      navigate(`${supportBase}?convId=${encodeURIComponent(conv.id)}`);
    } catch (err) {
      setActionError(err.message || '发送商品咨询失败，请稍后重试');
    } finally {
      setInquiring(false);
    }
  };

  const handleToggleWishlist = async () => {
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

  const handleToggleFollow = async () => {
    nativeHaptic('light');
    if (!isAuthenticated || !user?.id) {
      navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      return;
    }
    try {
      const next = await toggleStoreFollow(merchant.id, user.id, followingStore);
      setFollowingStore(next);
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    nativeHaptic('light');
    const priceLabel = product?.price_myr != null ? ` · RM ${Number(product.price_myr).toFixed(2)}` : '';
    const mode = await nativeShareContent({
      title: product?.name || '大马优品好物推荐',
      text: `【大马优品 MYYouPin】${product?.name || ''}${priceLabel}`,
      url: window.location.href,
    });
    if (mode === 'clipboard') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1600);
    }
  };

  const handleUploadReviewMedia = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingMedia(true);
    setReviewError('');
    try {
      const uploaded = await uploadReviewMedia(user.id, file);
      setReviewMedia((prev) => [...prev, uploaded]);
    } catch (err) {
      setReviewError(err.message || '媒体文件上传失败');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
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
        mediaUrls: reviewMedia,
      });
      setComment('');
      setReviewMedia([]);
      setRating(5);
      await loadReviews(product.id);
    } catch (err) {
      setReviewError(err.message || '提交评价失败');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleHelpful = async (rev) => {
    if (!isAuthenticated || !user?.id) {
      navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      return;
    }
    try {
      const voted = (rev.review_helpful_votes || []).some((v) => v.user_id === user.id);
      await toggleReviewHelpful(rev.id, user.id, voted);
      await loadReviews(product.id);
    } catch {
      // ignore
    }
  };

  const handleReportReview = async (rev) => {
    if (!isAuthenticated || !user?.id) {
      navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      return;
    }
    try {
      await reportProductReview(rev.id, user.id, '广告、虚假或不当内容');
      window.alert('已提交举报，平台审核人员将尽快处理。');
      await loadReviews(product.id);
    } catch (err) {
      window.alert(err.message || '举报提交失败');
    }
  };

  const handleFollowUp = async (revId) => {
    const txt = followUpDraft[revId];
    if (!txt?.trim()) return;
    try {
      await submitFollowUpReview(revId, txt);
      setFollowUpDraft((p) => ({ ...p, [revId]: '' }));
      await loadReviews(product.id);
    } catch (err) {
      window.alert(err.message || '追评提交失败');
    }
  };

  const galleryUrls = Array.from(
    new Set(
      [
        ...images.map((img) => img.image_url).filter(Boolean),
        activeImage || FALLBACK_PRODUCT_IMAGE,
      ].filter(Boolean)
    )
  );
  const activeGalleryIndex = Math.max(0, galleryUrls.indexOf(activeImage));
  const hasMultipleImages = galleryUrls.length > 1;

  const stepGallery = (delta) => {
    if (!hasMultipleImages) return;
    const nextIdx = resolveNextGalleryIndex(activeGalleryIndex, delta, galleryUrls.length);
    setShowVideo(false);
    setActiveImage(galleryUrls[nextIdx]);
    nativeHaptic('light');
  };

  const handleGalleryTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleGalleryTouchEnd = (e) => {
    const touch = e.changedTouches?.[0];
    if (!touch || !hasMultipleImages) return;
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    const dir = detectHorizontalSwipeDirection(dx, dy);
    if (dir !== 0) {
      stepGallery(dir);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 pb-20 md:pb-6 space-y-6">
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
              {categoryName(category)}
            </Link>
            <span>/</span>
          </>
        )}
        <span className="text-slate-800 font-medium truncate">{product.name}</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 shadow-card grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Image & Video Gallery */}
        <div className="lg:col-span-5 space-y-3">
          <div
            onTouchStart={!showVideo ? handleGalleryTouchStart : undefined}
            onTouchEnd={!showVideo ? handleGalleryTouchEnd : undefined}
            className="aspect-square rounded-2xl bg-slate-100 overflow-hidden border border-slate-200 relative group select-none"
          >
            {showVideo && product.video_url ? (
              <video
                src={product.video_url}
                controls
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <>
                <img
                  src={activeImage || FALLBACK_PRODUCT_IMAGE}
                  alt={product.name}
                  fetchPriority="high"
                  decoding="async"
                  onClick={() => setLightboxOpen(true)}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                  }}
                  className="w-full h-full object-cover cursor-zoom-in"
                />
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="放大查看商品大图"
                  className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/55 hover:bg-slate-900/75 text-white backdrop-blur transition"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                {hasMultipleImages && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepGallery(-1)}
                      aria-label="上一张图片"
                      className="hidden sm:flex items-center justify-center absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 hover:bg-white text-slate-700 shadow-sm opacity-0 group-hover:opacity-100 transition"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepGallery(1)}
                      aria-label="下一张图片"
                      className="hidden sm:flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 hover:bg-white text-slate-700 shadow-sm opacity-0 group-hover:opacity-100 transition"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-slate-900/65 text-white text-[11px] font-semibold tabular-nums backdrop-blur">
                      {activeGalleryIndex + 1} / {galleryUrls.length}
                    </span>
                  </>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-hide">
            {product.video_url && (
              <button
                type="button"
                onClick={() => setShowVideo(true)}
                className={`w-16 h-16 rounded-xl border-2 shrink-0 flex flex-col items-center justify-center text-[10px] font-bold transition ${
                  showVideo
                    ? 'border-brand-500 bg-brand-50 text-brand-600'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                <Video className="w-5 h-5 mb-0.5" /> 视频
              </button>
            )}
            {images.map((img) => (
              <button
                key={img.id}
                type="button"
                onClick={() => {
                  setShowVideo(false);
                  setActiveImage(img.image_url);
                }}
                className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition ${
                  !showVideo && activeImage === img.image_url
                    ? 'border-brand-500'
                    : 'border-slate-200 opacity-75 hover:opacity-100'
                }`}
              >
                <img
                  src={img.image_url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        </div>

        {/* Details */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {category && (
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                    {categoryName(category)}
                  </span>
                )}
                {effectiveSku && (
                  <span className="text-xs text-slate-400 font-mono">SKU: {effectiveSku}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-xs font-semibold transition"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {copiedLink ? t('copied') : t('share')}
                </button>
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
                  {wishlisted ? t('favorited') : t('favorite')}
                </button>
              </div>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
              {product.name}
            </h1>

            <div className="flex items-center gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-1.5">
                <StarRating value={ratingStats.avg} size="sm" />
                <span className="font-bold text-slate-900">
                  {ratingStats.avg > 0 ? ratingStats.avg.toFixed(1) : t('noRating')}
                </span>
              </div>
              <span className="text-slate-300">|</span>
              <span>{t('reviewCountText', { count: ratingStats.total })}</span>
              {salesInfo.enabled && (
                <>
                  <span className="text-slate-300">|</span>
                  <span>{t('soldCountText', { count: salesInfo.count })}</span>
                </>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 space-y-2">
              {activePromo && Number(activePromo.promo_price_myr) < basePrice && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[11px] font-bold">
                  <Flame className="w-3.5 h-3.5" />
                  {activePromo.title || t('flashSale')}
                  {activePromo.ends_at && (
                    <span className="font-normal opacity-90">
                      · 截止 {new Date(activePromo.ends_at).toLocaleDateString('zh-MY')}
                    </span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-3xl font-extrabold text-brand-600">
                  {formatMYR(effectivePrice)}
                </span>
                {compareAtPrice > effectivePrice && (
                  <>
                    <span className="text-sm text-slate-400 line-through">
                      {formatMYR(compareAtPrice)}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-brand-100 text-brand-700 text-xs font-bold">
                      省 {discount}%
                    </span>
                  </>
                )}
                <span className="ml-auto text-xs text-slate-500">
                  库存 {effectiveStock} 件
                </span>
              </div>
            </div>

            {variants.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  选择{variants[0]?.option_name || '规格'}：
                </div>
                <div className="flex flex-wrap gap-2">
                  {variants.map((v) => {
                    const activeVar = selectedVariant?.id === v.id;
                    const varOos = Number(v.stock_qty || 0) <= 0;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={varOos}
                        onClick={() => {
                          setSelectedVariant(v);
                          setQty((prev) => Math.min(prev, Math.max(1, Number(v.stock_qty || 1))));
                          if (v.image_url) {
                            setShowVideo(false);
                            setActiveImage(v.image_url);
                          }
                        }}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition ${
                          varOos
                            ? 'border-slate-200 bg-slate-100 text-slate-400 line-through cursor-not-allowed'
                            : activeVar
                              ? 'border-brand-500 bg-brand-50 text-brand-700 ring-1 ring-brand-500/20'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {v.option_value} · {formatMYR(v.price_myr)}
                        {varOos ? ` (${t('outOfStock')})` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {product.description || '马来西亚严选认证好物，品质保障。'}
            </p>

            {Array.isArray(product.specs_json) && product.specs_json.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs">
                {product.specs_json.map((sp, i) => (
                  <div key={i}>
                    <span className="text-slate-400">{sp.label}：</span>
                    <span className="font-semibold text-slate-800">{sp.value}</span>
                  </div>
                ))}
              </div>
            )}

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
            {isMerchantAccount ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900">
                      商家账号仅限在选品库进货消费
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      卖家账号与其进货资金仅限用于「选品库」采购进货，不可在零售商城加购或下单；如需个人商城消费请切换买家账号登录。
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to="/sourcing"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
                  >
                    <Package className="w-3.5 h-3.5" /> 前往选品库进货
                  </Link>
                  <Link
                    to="/merchant"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                  >
                    返回商家工作台
                  </Link>
                </div>
              </div>
            ) : (
              <>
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
                        setQty((q) => Math.min(Math.max(1, effectiveStock), q + 1))
                      }
                      className="p-2.5 text-slate-600 hover:bg-slate-100"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {actionError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {actionError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3">
                  {!isOwnMerchantProduct && (
                    <button
                      type="button"
                      disabled={inquiring}
                      onClick={handleInquireProduct}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-600 text-slate-700 font-semibold text-sm transition disabled:opacity-50 shrink-0"
                    >
                      <MessageCircle className="w-4 h-4 text-brand-500" />
                      {inquiring ? '发送中...' : '询问产品'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={handleAdd}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-brand-500 text-brand-600 hover:bg-brand-50 font-semibold text-sm transition disabled:opacity-50"
                  >
                    {addedFeedback ? (
                      <>
                        <Check className="w-4 h-4" /> {t('addedToCart')}
                      </>
                    ) : (
                      <>
                        <ShoppingCart className="w-4 h-4" /> {t('addToCart')}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={handleBuyNow}
                    className="flex-1 px-6 py-3.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
                  >
                    {outOfStock ? t('outOfStock') : t('buyNow')}
                  </button>
                </div>
              </>
            )}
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
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">{merchant.store_name}</h2>
                <SellerBadge value={merchant.seller_badge} size="xs" />
              </div>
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
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isOwnMerchantProduct && (
              <button
                type="button"
                disabled={inquiring}
                onClick={handleInquireProduct}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-semibold transition disabled:opacity-50"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                {inquiring ? '发送中...' : '询问产品'}
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleFollow}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-semibold transition ${
                followingStore
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-brand-500 border-brand-500 text-white hover:bg-brand-600'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${followingStore ? 'fill-rose-500' : ''}`} />
              {followingStore ? '已关注店铺' : '关注店铺'}
            </button>
            <Link
              to={`/stores/${merchant.slug}`}
              className="px-4 py-2.5 rounded-xl border border-slate-200 hover:border-brand-500 hover:text-brand-600 text-sm font-semibold text-slate-700 transition text-center"
            >
              进店逛逛
            </Link>
          </div>
        </div>
      )}

      {/* Product Q&A */}
      <ProductQnaSection productId={product.id} merchantId={product.merchant_id} />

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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-xs font-semibold">
                  <ImagePlus className="w-3.5 h-3.5" />
                  {uploadingMedia ? '上传中...' : '晒图 / 上传开箱视频'}
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm"
                    onChange={handleUploadReviewMedia}
                    disabled={uploadingMedia}
                    className="hidden"
                  />
                </label>
                {reviewMedia.map((m, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-slate-200 text-slate-700"
                  >
                    {m.type === 'video' ? '视频' : '图片'}#{idx + 1}
                    <button
                      type="button"
                      onClick={() =>
                        setReviewMedia((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-500 hover:text-rose-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <button
                type="submit"
                disabled={submittingReview || uploadingMedia}
                className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
              >
                {submittingReview ? '提交中...' : '发布商品评价'}
              </button>
            </div>
          </form>
        )}

        {/* Reviews Filter & List */}
        {reviews.length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs">
            {[
              { id: 'all', label: `全部 (${reviews.length})` },
              {
                id: '5',
                label: `5星好评 (${reviews.filter((r) => Number(r.rating) === 5).length})`,
              },
              {
                id: 'media',
                label: `有图/视频 (${reviews.filter((r) => Array.isArray(r.media_urls) && r.media_urls.length > 0).length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setReviewFilter(tab.id)}
                className={`px-3 py-1 rounded-full font-semibold transition ${
                  reviewFilter === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {filteredReviews.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {reviews.length === 0
              ? '暂无买家评价，购买后即可成为首位评价的买家。'
              : '该筛选条件下暂无评价。'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredReviews.map((rev) => (
              <div key={rev.id} className="py-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center">
                      {(rev.profiles?.full_name || 'M').slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <span>{rev.profiles?.full_name || '认证买家'}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                          已验证购买
                        </span>
                      </div>
                      <StarRating value={rev.rating} size="sm" />
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatDateTimeMY(rev.created_at)}
                  </span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed pl-10">{rev.comment}</p>
                {Array.isArray(rev.media_urls) && rev.media_urls.length > 0 && (
                  <div className="pl-10 flex flex-wrap gap-2">
                    {rev.media_urls.map((m, i) =>
                      m.type === 'video' ? (
                        <video key={i} src={m.url} controls className="w-40 h-28 rounded-lg bg-black" />
                      ) : (
                        <a key={i} href={m.url} target="_blank" rel="noreferrer">
                          <img src={m.url} alt="" className="w-16 h-16 rounded-lg object-cover border border-slate-200" />
                        </a>
                      )
                    )}
                  </div>
                )}
                {rev.follow_up_comment && (
                  <div className="ml-10 p-3 rounded-xl bg-amber-50/70 border border-amber-200/70 text-xs space-y-1">
                    <div className="font-bold text-amber-800">买家追评：</div>
                    <p className="text-slate-700">{rev.follow_up_comment}</p>
                  </div>
                )}
                {rev.buyer_id === user?.id && !rev.follow_up_comment && (
                  <div className="ml-10 flex gap-2 text-xs">
                    <input
                      type="text"
                      value={followUpDraft[rev.id] || ''}
                      onChange={(e) => setFollowUpDraft((p) => ({ ...p, [rev.id]: e.target.value }))}
                      placeholder="补充使用追评..."
                      className="flex-1 px-3 py-1 rounded-lg border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => handleFollowUp(rev.id)}
                      className="px-3 py-1 rounded-lg bg-slate-900 text-white font-semibold"
                    >
                      发布追评
                    </button>
                  </div>
                )}
                <div className="pl-10 flex items-center gap-4 text-[11px] text-slate-500">
                  <button
                    type="button"
                    onClick={() => handleHelpful(rev)}
                    className="inline-flex items-center gap-1 hover:text-brand-600"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" /> 有用 ({rev.helpful_count || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReportReview(rev)}
                    className="inline-flex items-center gap-1 hover:text-rose-600"
                  >
                    <Flag className="w-3.5 h-3.5" /> 举报评价
                  </button>
                </div>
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

      {relatedProducts.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">{t('relatedProducts')}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {relatedProducts.map((rp) => (
              <ProductCard key={rp.id} product={rp} />
            ))}
          </div>
        </section>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="商品大图预览"
          onClick={() => setLightboxOpen(false)}
          onTouchStart={handleGalleryTouchStart}
          onTouchEnd={handleGalleryTouchEnd}
          className="fixed inset-0 z-[70] bg-slate-950/95 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <div className="absolute top-4 inset-x-4 pt-safe flex items-center justify-between text-white">
            <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-semibold tabular-nums">
              {activeGalleryIndex + 1} / {galleryUrls.length}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxOpen(false);
              }}
              aria-label="关闭大图预览"
              className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <img
            src={activeImage || FALLBACK_PRODUCT_IMAGE}
            alt={product.name}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl select-none"
          />

          {hasMultipleImages && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stepGallery(-1);
                }}
                aria-label="上一张"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stepGallery(1);
                }}
                aria-label="下一张"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Shopee / Taobao-style Fixed Mobile Purchase Bar */}
      {!isMerchantAccount && (
        <div
          aria-label="商品快捷购买栏"
          className="mobile-product-buy-bar md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 pb-safe shadow-[0_-6px_20px_rgba(15,23,42,0.08)]"
        >
          <div className="h-14 px-2.5 flex items-center gap-2">
            <div className="flex items-center shrink-0">
              {merchant?.slug && (
                <Link
                  to={`/stores/${merchant.slug}`}
                  onClick={() => nativeHaptic('light')}
                  className="w-11 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-600 active:text-brand-600"
                >
                  <Store className="w-4 h-4" />
                  <span>店铺</span>
                </Link>
              )}
              {!isOwnMerchantProduct && (
                <button
                  type="button"
                  disabled={inquiring}
                  onClick={handleInquireProduct}
                  className="w-11 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-600 active:text-brand-600 disabled:opacity-50"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{inquiring ? '发送中' : '聊聊'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleWishlist}
                className={`w-11 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  wishlisted ? 'text-rose-600' : 'text-slate-600'
                }`}
              >
                <Heart className={`w-4 h-4 ${wishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
                <span>{wishlisted ? '已收藏' : '收藏'}</span>
              </button>
            </div>

            <div className="flex-1 flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={outOfStock}
                onClick={handleAdd}
                className="flex-1 h-10 px-2.5 rounded-full border border-brand-500 bg-brand-50 text-brand-700 active:scale-[0.97] text-xs font-bold inline-flex items-center justify-center gap-1 transition disabled:opacity-45 truncate"
              >
                {addedFeedback ? (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" /> 已加购
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-3.5 h-3.5 shrink-0" /> {t('addToCart')}
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={outOfStock}
                onClick={handleBuyNow}
                className="flex-1 h-10 px-3 rounded-full bg-gradient-to-r from-brand-500 to-orange-500 text-white active:scale-[0.97] text-xs font-bold shadow-sm inline-flex items-center justify-center transition disabled:opacity-45 truncate"
              >
                {outOfStock ? t('outOfStock') : t('buyNow')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
