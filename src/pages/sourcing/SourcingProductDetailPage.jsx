import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Edit3,
  Layers,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Store,
  Trash2,
  TrendingUp,
  Video,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import {
  deleteSourcingProduct,
  fetchActiveMerchantsForSourcingProxy,
  fetchSourcingProductById,
  fetchSourcingProducts,
  purchaseSourcingProducts,
  readSelectedProxyMerchantId,
  writeSelectedProxyMerchantId,
} from '../../services/sourcingService.js';
import {
  loadAndSyncSourcingCart,
  upsertCloudSourcingCartItem,
} from '../../services/sourcingCartService.js';
import { fetchMyWallet } from '../../services/walletService.js';
import {
  getSourcingCartCount,
  getSourcingCartScopeKey,
  getVariantCartKey,
  notifySourcingCartUpdated,
  readSourcingCart,
  writeSourcingCart,
} from '../../lib/sourcingCart.js';
import { formatMYR } from '../../lib/formatters.js';
import { ROLES } from '../../lib/constants.js';
import ProxyMerchantSelector from '../../components/sourcing/ProxyMerchantSelector.jsx';

function getSortedProductImages(product) {
  return [...(product?.sourcing_product_images || [])].sort((a, b) => {
    if (a.is_primary && !b.is_primary) return -1;
    if (!a.is_primary && b.is_primary) return 1;
    return (a.sort_order ?? 99) - (b.sort_order ?? 99);
  });
}

function getCardCoverImage(product) {
  const firstVariantImg = (product?.sourcing_product_variants || []).find(
    (variant) => variant.is_active && variant.image_url
  )?.image_url;
  const sorted = getSortedProductImages(product);
  return sorted[0]?.image_url || firstVariantImg || '';
}

export default function SourcingProductDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, role } = useAuth();
  const isSuperAdmin = role === ROLES.SUPER_ADMIN;
  const isStaff = isSuperAdmin || role === ROLES.AGENT_ADMIN;
  const isMerchant = role === ROLES.MERCHANT;
  const canPurchase = isMerchant || isSuperAdmin;

  const [product, setProduct] = useState(null);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [proxyMerchants, setProxyMerchants] = useState([]);
  const [targetMerchantId, setTargetMerchantId] = useState(
    () => searchParams.get('merchantId') || readSelectedProxyMerchantId() || ''
  );
  const cartScopeKey = getSourcingCartScopeKey(isSuperAdmin, targetMerchantId);
  const cartStorageKeyId = isSuperAdmin
    ? user?.id && targetMerchantId
      ? `${user.id}__merchant_${targetMerchantId}`
      : ''
    : user?.id || '';
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [activeImage, setActiveImage] = useState('');
  const [showVideo, setShowVideo] = useState(false);
  const [qty, setQty] = useState(1);
  const [cartCount, setCartCount] = useState(() =>
    getSourcingCartCount(readSourcingCart(cartStorageKeyId))
  );
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const purchaseRequestId = useRef(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [item, catalogList, walletData, merchantList] = await Promise.all([
        fetchSourcingProductById(id, { includeInactive: isStaff }),
        fetchSourcingProducts({ includeInactive: isStaff }).catch(() => []),
        isMerchant && user?.id ? fetchMyWallet(user.id) : Promise.resolve(null),
        isSuperAdmin ? fetchActiveMerchantsForSourcingProxy() : Promise.resolve([]),
      ]);

      setProduct(item);
      setWallet(walletData);
      if (isSuperAdmin) {
        setProxyMerchants(merchantList);
        const paramMerchantId = searchParams.get('merchantId') || '';
        setTargetMerchantId((prev) => {
          const preferred = paramMerchantId || prev || readSelectedProxyMerchantId();
          if (preferred && merchantList.some((m) => m.id === preferred)) {
            writeSelectedProxyMerchantId(preferred);
            return preferred;
          }
          const fallback = merchantList[0]?.id || '';
          writeSelectedProxyMerchantId(fallback);
          return fallback;
        });
      }

      if (item) {
        const activeVariants = (item.sourcing_product_variants || []).filter((v) => v.is_active);
        const preferredVariant =
          activeVariants.find((v) => v.id === selectedVariantId) ||
          activeVariants[0] ||
          null;
        setSelectedVariantId(preferredVariant?.id || '');

        const sortedImages = getSortedProductImages(item);
        const defaultImg = preferredVariant?.image_url || sortedImages[0]?.image_url || '';
        setActiveImage(defaultImg);
        setShowVideo(false);
        setQty((prev) => Math.min(99999, Math.max(1, prev)));

        const others = (catalogList || []).filter((candidate) => candidate.id !== item.id);
        const sameCategory = others.filter(
          (candidate) => item.category_id && candidate.category_id === item.category_id
        );
        const fallbackOthers = others.filter(
          (candidate) => !item.category_id || candidate.category_id !== item.category_id
        );
        setRelatedProducts([...sameCategory, ...fallbackOthers].slice(0, 4));
      } else {
        setRelatedProducts([]);
      }
    } catch (loadError) {
      setError(loadError.message || '加载选品商品详情失败');
    } finally {
      setLoading(false);
    }
  }, [id, isStaff, isSuperAdmin, isMerchant, user?.id]);

  useEffect(() => {
    setSelectedVariantId('');
    setQty(1);
    setNotice('');
    setError('');
    purchaseRequestId.current = null;
    loadData();
  }, [id, loadData]);

  useEffect(() => {
    if (!canPurchase || !user?.id || !cartStorageKeyId) {
      setCartCount(0);
      return;
    }
    let cancelled = false;
    setCartCount(getSourcingCartCount(readSourcingCart(cartStorageKeyId)));
    loadAndSyncSourcingCart({
      userId: user.id,
      scopeKey: cartScopeKey,
      storageKeyId: cartStorageKeyId,
    })
      .then((synced) => {
        if (!cancelled) setCartCount(getSourcingCartCount(synced));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canPurchase, user?.id, cartScopeKey, cartStorageKeyId]);

  const selectedProxyMerchant = useMemo(
    () => (isSuperAdmin ? proxyMerchants.find((m) => m.id === targetMerchantId) || null : null),
    [isSuperAdmin, proxyMerchants, targetMerchantId]
  );

  const effectiveWallet = isSuperAdmin ? selectedProxyMerchant?.wallet || null : wallet;

  const activeVariants = useMemo(
    () => (product?.sourcing_product_variants || []).filter((variant) => variant.is_active),
    [product]
  );

  const selectedVariant = useMemo(
    () =>
      activeVariants.find((variant) => variant.id === selectedVariantId) ||
      activeVariants[0] ||
      null,
    [activeVariants, selectedVariantId]
  );

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const seen = new Set();
    const list = [];
    getSortedProductImages(product).forEach((img) => {
      if (img.image_url && !seen.has(img.image_url)) {
        seen.add(img.image_url);
        list.push({ id: img.id || img.image_url, image_url: img.image_url, alt: img.alt_text || product.name });
      }
    });
    activeVariants.forEach((variant) => {
      if (variant.image_url && !seen.has(variant.image_url)) {
        seen.add(variant.image_url);
        list.push({
          id: `variant-${variant.id}`,
          image_url: variant.image_url,
          alt: `${product.name} - ${variant.option_value}`,
        });
      }
    });
    return list;
  }, [product, activeVariants]);

  const handleSelectVariant = (variant) => {
    setSelectedVariantId(variant.id);
    if (variant.image_url) {
      setShowVideo(false);
      setActiveImage(variant.image_url);
    }
    purchaseRequestId.current = null;
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="h-[480px] rounded-3xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
          <Package className="w-8 h-8" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">未找到该选品商品</h1>
        <p className="text-sm text-slate-500">该供货商品可能已下架或不存在。</p>
        <Link
          to="/sourcing"
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" /> 返回选品库
        </Link>
      </div>
    );
  }

  const originalPrice = Number(selectedVariant?.original_price_myr ?? product.original_price_myr ?? 0);
  const suggestedPrice = Number(
    selectedVariant?.suggested_sale_price_myr ?? product.suggested_sale_price_myr ?? 0
  );
  const margin = Math.max(0, suggestedPrice - originalPrice);
  const marginPercent =
    originalPrice > 0 ? Math.round((margin / originalPrice) * 100) : 0;
  const noVariant = !selectedVariant;
  const effectiveSku = selectedVariant?.sku || product.sku || '';
  const subtotal = originalPrice * qty;
  const rechargeBalance = Number(effectiveWallet?.balance_myr || 0);
  const insufficientBalance =
    canPurchase && (!isSuperAdmin || Boolean(selectedProxyMerchant)) && subtotal > rechargeBalance;

  const handleAddToSourcingCart = () => {
    if (!canPurchase || !user?.id || noVariant || !selectedVariant) return;
    if (isSuperAdmin && !selectedProxyMerchant) {
      setError('请先选择要代为进货的目标商家店铺');
      return;
    }
    setError('');
    setNotice('');
    const currentCart = readSourcingCart(cartStorageKeyId);
    const cartKey = getVariantCartKey(product.id, selectedVariant.id);
    const existingQty = Number(currentCart[cartKey] || 0);
    const nextQty = Math.min(99999, existingQty + qty);
    const nextCart = { ...currentCart, [cartKey]: nextQty };
    writeSourcingCart(cartStorageKeyId, nextCart);
    const nextCount = getSourcingCartCount(nextCart);
    setCartCount(nextCount);
    notifySourcingCartUpdated({ count: nextCount, scopeKey: cartScopeKey });
    upsertCloudSourcingCartItem(
      user.id,
      cartScopeKey,
      product.id,
      selectedVariant.id,
      nextQty
    ).catch(() => {});
    setAddedFeedback(true);
    setNotice(
      isSuperAdmin
        ? `已加入商家「${selectedProxyMerchant.store_name}」的代进货车：「${product.name} · ${selectedVariant.option_name}: ${selectedVariant.option_value}」× ${qty}（共 ${nextQty} 件）。`
        : `已加入进货车：「${product.name} · ${selectedVariant.option_name}: ${selectedVariant.option_value}」× ${qty}（进货车中该规格共 ${nextQty} 件）。`
    );
    setTimeout(() => setAddedFeedback(false), 1800);
  };

  const handleDirectPurchase = async () => {
    if (!canPurchase || !user?.id || noVariant || !selectedVariant) return;
    if (isSuperAdmin && !selectedProxyMerchant) {
      setError('请先选择要代为进货的目标商家店铺');
      return;
    }
    if (rechargeBalance < subtotal) {
      setError(
        isSuperAdmin
          ? `商家「${selectedProxyMerchant.store_name}」进货充值钱包余额不足（当前 ${formatMYR(rechargeBalance)}，需付 ${formatMYR(subtotal)}），请先在商家管理为其进货钱包充值。`
          : `进货充值钱包余额不足（当前 ${formatMYR(rechargeBalance)}，需付 ${formatMYR(subtotal)}），请先充值进货钱包。`
      );
      return;
    }
    const confirmText = isSuperAdmin
      ? `确认以网站总管理身份代商家「${selectedProxyMerchant.store_name}」使用其进货充值钱包采购「${product.name}（${selectedVariant.option_name}: ${selectedVariant.option_value}）」× ${qty} 件，合计 ${formatMYR(subtotal)}？\n\n采购成功后商品及库存将自动同步到该商家店铺。`
      : `确认使用进货充值钱包直接采购「${product.name}（${selectedVariant.option_name}: ${selectedVariant.option_value}）」× ${qty} 件，合计 ${formatMYR(subtotal)}？\n\n采购成功后商品及库存将自动同步到你的店铺。`;
    if (!window.confirm(confirmText)) {
      return;
    }

    setPurchasing(true);
    setError('');
    setNotice('');
    try {
      const requestId =
        purchaseRequestId.current ||
        globalThis.crypto?.randomUUID?.() ||
        `sourcing-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      purchaseRequestId.current = requestId;

      const result = await purchaseSourcingProducts(
        [
          {
            product_id: product.id,
            variant_id: selectedVariant.id,
            quantity: qty,
            expected_unit_price_myr: originalPrice,
          },
        ],
        requestId,
        isSuperAdmin ? selectedProxyMerchant.id : null
      );
      purchaseRequestId.current = null;
      setNotice(
        isSuperAdmin
          ? `已代商家「${result.store_name || selectedProxyMerchant.store_name}」进货成功！订单号 ${result.order_number}，已扣除其进货钱包 ${formatMYR(result.total_myr)}，商品与库存已自动上架到该商家店铺。`
          : `进货成功！订单号 ${result.order_number}，已从进货钱包扣除 ${formatMYR(result.total_myr)}，商品与库存已自动加入你的店铺。`
      );
      setQty(1);
      await loadData();
    } catch (purchaseError) {
      const message = purchaseError.message || '进货失败，请稍后重试';
      if (
        message.includes('库存') ||
        message.includes('余额') ||
        message.includes('价格已更新') ||
        message.includes('不存在')
      ) {
        purchaseRequestId.current = null;
      }
      setError(message);
    } finally {
      setPurchasing(false);
    }
  };

  const displayedImage = activeImage || galleryImages[0]?.image_url || '';

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Breadcrumb & Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
          <Link
            to="/sourcing"
            className="hover:text-slate-900 inline-flex items-center gap-1 font-semibold text-slate-700 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> 返回选品库
          </Link>
          <span>/</span>
          {product.categories?.name && (
            <>
              <span className="shrink-0">{product.categories.name}</span>
              <span>/</span>
            </>
          )}
          <span className="text-slate-800 font-medium truncate">{product.name}</span>
        </div>

        <div className="flex items-center gap-2">
          {canPurchase && (
            <Link
              to={
                isSuperAdmin && targetMerchantId
                  ? `/sourcing?merchantId=${encodeURIComponent(targetMerchantId)}&cart=1#sourcing-cart`
                  : '/sourcing?cart=1#sourcing-cart'
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-brand-600" />
              {isSuperAdmin ? '代进货车' : '进货车'} ({cartCount})
            </Link>
          )}
          {isStaff && (
            <>
              <Link
                to={`/sourcing?edit=${encodeURIComponent(product.id)}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Edit3 className="w-3.5 h-3.5" /> 编辑此选品商品
              </Link>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  if (
                    !window.confirm(
                      `确定要从选品库删除「${product.name}」吗？\n删除后将从选品库永久移除，不会影响商家此前已采购上架的店铺商品与历史进货记录。`
                    )
                  ) {
                    return;
                  }
                  setDeleting(true);
                  setError('');
                  try {
                    await deleteSourcingProduct(product.id);
                    navigate('/sourcing', { replace: true });
                  } catch (delError) {
                    setError(delError.message || '删除选品商品失败，请稍后重试');
                    setDeleting(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? '删除中...' : '删除此选品'}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700 flex flex-wrap items-center justify-between gap-2">
          <span>{notice}</span>
          {canPurchase && (
            <div className="flex items-center gap-3 font-semibold">
              <Link
                to={
                  isSuperAdmin && targetMerchantId
                    ? `/sourcing?merchantId=${encodeURIComponent(targetMerchantId)}&cart=1#sourcing-cart`
                    : '/sourcing?cart=1#sourcing-cart'
                }
                className="underline hover:text-emerald-900"
              >
                去进货车结算
              </Link>
              <Link
                to={isSuperAdmin ? '/admin/products' : '/merchant/inventory'}
                className="underline hover:text-emerald-900"
              >
                {isSuperAdmin ? '查看全站商品' : '查看我的店铺库存'}
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Main Product Detail Card (Storefront-like 12-col layout) */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 shadow-card grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Image & Video Gallery */}
        <div className="lg:col-span-5 space-y-3">
          <div className="aspect-square rounded-2xl bg-slate-100 overflow-hidden border border-slate-200 relative">
            {showVideo && product.video_url ? (
              <video
                src={product.video_url}
                controls
                className="w-full h-full object-contain bg-black"
              />
            ) : displayedImage ? (
              <img
                src={displayedImage}
                alt={
                  selectedVariant
                    ? `${product.name} - ${selectedVariant.option_value}`
                    : product.name
                }
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-slate-300">
                <Package className="h-16 w-16" />
              </div>
            )}
            {product.status !== 'active' && isStaff && (
              <span className="absolute left-3 top-3 rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-white">
                {product.status === 'draft' ? '草稿（仅管理员可见）' : '已下架'}
              </span>
            )}
            {noVariant && (
              <span className="absolute bottom-3 left-3 rounded-full bg-slate-900/80 px-3 py-1 text-xs font-semibold text-white">
                暂无可售规格
              </span>
            )}
          </div>

          {(galleryImages.length > 1 || product.video_url) && (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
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
              {galleryImages.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => {
                    setShowVideo(false);
                    setActiveImage(img.image_url);
                  }}
                  className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition ${
                    !showVideo && displayedImage === img.image_url
                      ? 'border-brand-500'
                      : 'border-slate-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={img.image_url} alt={img.alt} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Sourcing Details & Procurement Actions */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 text-xs font-semibold">
                <Layers className="w-3.5 h-3.5" /> 选品库供货商品
              </span>
              {product.categories?.name && (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                  {product.categories.name}
                </span>
              )}
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-mono font-semibold">
                SKU: {effectiveSku || '未设置'}
              </span>
              {Number(product.weight_grams || 0) > 0 && (
                <span className="text-xs text-slate-400">重量: {product.weight_grams}g</span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
              {product.name}
            </h1>

            {/* Sourcing Pricing & Profit Box */}
            <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 font-medium">商家进货价（原价）</div>
                  <div className="flex flex-wrap items-baseline gap-3 mt-1">
                    <span className="text-3xl font-extrabold text-brand-600">
                      {formatMYR(originalPrice)}
                    </span>
                    <span className="text-sm text-slate-500">
                      建议售价：
                      <strong className="text-slate-900">{formatMYR(suggestedPrice)}</strong>
                    </span>
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                    <TrendingUp className="w-3.5 h-3.5" />
                    预计毛利 {formatMYR(margin)} ({marginPercent}%)
                  </span>
                  <div className="text-xs text-emerald-700 font-semibold">
                    现货充足 · 不限采购数量
                  </div>
                </div>
              </div>
            </div>

            {/* Variant Pills */}
            {activeVariants.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  选择{selectedVariant?.option_name || activeVariants[0]?.option_name || '规格'}：
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeVariants.map((variant) => {
                    const isSelected = selectedVariant?.id === variant.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => handleSelectVariant(variant)}
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition ${
                          isSelected
                            ? 'border-brand-500 bg-brand-50 text-brand-700 ring-1 ring-brand-500/20'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {variant.image_url && (
                          <img
                            src={variant.image_url}
                            alt=""
                            className="w-5 h-5 rounded object-cover shrink-0"
                          />
                        )}
                        <span>
                          {variant.option_value} · {formatMYR(variant.original_price_myr)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Summary / Specs */}
            {Array.isArray(product.specs_json) && product.specs_json.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs">
                {product.specs_json.map((spec, index) => (
                  <div key={index}>
                    <span className="text-slate-400">{spec.label}：</span>
                    <span className="font-semibold text-slate-800">{spec.value}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/60">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>采购后自动同步商品、规格、图片与库存到你的店铺</span>
              </div>
              <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/60">
                <Wallet className="w-4 h-4 text-brand-600 shrink-0" />
                <span>仅使用进货充值钱包扣款 · 与卖货收益钱包完全独立</span>
              </div>
            </div>
          </div>

          {/* Procurement Controls */}
          <div className="space-y-4 pt-3 border-t border-slate-200">
            {canPurchase ? (
              <>
                {isSuperAdmin && (
                  <div className="rounded-2xl border border-brand-200 bg-brand-50/50 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                        <Store className="w-4 h-4 text-brand-600" />
                        总管理代卖家进货 · 选择目标商家店铺
                      </span>
                      <Link
                        to="/admin/merchants"
                        className="text-brand-600 font-semibold hover:underline"
                      >
                        去商家管理调账
                      </Link>
                    </div>
                    <ProxyMerchantSelector
                      compact
                      merchants={proxyMerchants}
                      value={targetMerchantId}
                      onChange={(nextId) => {
                        setTargetMerchantId(nextId);
                        writeSelectedProxyMerchantId(nextId);
                        purchaseRequestId.current = null;
                        const nextParams = new URLSearchParams(searchParams);
                        if (nextId) nextParams.set('merchantId', nextId);
                        else nextParams.delete('merchantId');
                        setSearchParams(nextParams, { replace: true });
                      }}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <span className="text-sm font-medium text-slate-700">采购数量</span>
                    <div className="inline-flex items-center border border-slate-200 rounded-xl overflow-hidden bg-white">
                      <button
                        type="button"
                        disabled={noVariant || qty <= 1}
                        onClick={() => setQty((current) => Math.max(1, current - 1))}
                        className="p-2.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min="1"
                        max={99999}
                        disabled={noVariant}
                        value={qty}
                        aria-label="采购数量"
                        onChange={(event) => {
                          const parsed = Number(event.target.value);
                          if (!Number.isFinite(parsed)) return;
                          setQty(Math.min(Math.max(1, Math.floor(parsed)), 99999));
                        }}
                        className="w-20 text-center text-sm font-semibold focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={noVariant || qty >= 99999}
                        onClick={() =>
                          setQty((current) => Math.min(99999, current + 1))
                        }
                        className="p-2.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="text-right text-xs">
                    <div className="text-slate-500">
                      本次采购小计：
                      <strong className="text-base text-brand-600 ml-1">
                        {formatMYR(subtotal)}
                      </strong>
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {isSuperAdmin ? '该商家进货钱包余额：' : '进货钱包余额：'}
                      <strong className={insufficientBalance ? 'text-rose-600' : 'text-slate-900'}>
                        {formatMYR(rechargeBalance)}
                      </strong>
                      {insufficientBalance && (
                        <Link
                          to={isSuperAdmin ? '/admin/merchants' : '/merchant/wallet'}
                          className="ml-2 text-brand-600 font-semibold underline"
                        >
                          {isSuperAdmin ? '去调账充值' : '去充值'}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    disabled={noVariant || (isSuperAdmin && !selectedProxyMerchant)}
                    onClick={handleAddToSourcingCart}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-brand-500 text-brand-600 hover:bg-brand-50 font-semibold text-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {addedFeedback ? (
                      <>
                        <Check className="w-4 h-4" /> 已加入进货车
                      </>
                    ) : (
                      <>
                        <ShoppingCart className="w-4 h-4" />
                        {isSuperAdmin ? '代加入进货车' : '加入进货车'}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={
                      noVariant ||
                      purchasing ||
                      insufficientBalance ||
                      (isSuperAdmin && !selectedProxyMerchant)
                    }
                    onClick={handleDirectPurchase}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Wallet className="w-4 h-4" />
                    {noVariant
                      ? '暂无可售规格'
                      : isSuperAdmin && !selectedProxyMerchant
                        ? '请先选择目标商家'
                        : purchasing
                          ? '进货钱包支付中...'
                          : insufficientBalance
                            ? '进货钱包余额不足'
                            : isSuperAdmin
                              ? `立即代商家采购 ${formatMYR(subtotal)}`
                              : `立即采购 ${formatMYR(subtotal)}`}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                <span>当前为代理预览视图，商家或网站总管理可在此页面选择规格并下单进货。</span>
                <Link
                  to={`/sourcing?edit=${encodeURIComponent(product.id)}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
                >
                  <Edit3 className="w-3.5 h-3.5" /> 编辑商品与规格
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Product Description & Detailed Variants Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-6 shadow-card space-y-4">
          <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            商品详情介绍
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
            {product.description || '平台精选供货商品，采购后即可在你的店铺展示销售。'}
          </p>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-6 shadow-card space-y-4">
          <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            全部规格与进货价一览 ({activeVariants.length})
          </h2>
          {activeVariants.length === 0 ? (
            <p className="text-xs text-slate-500">暂无可用规格</p>
          ) : (
            <div className="space-y-2">
              {activeVariants.map((variant) => {
                const isSelected = selectedVariant?.id === variant.id;
                const vOrig = Number(variant.original_price_myr || 0);
                const vSugg = Number(variant.suggested_sale_price_myr || 0);
                const vMargin = Math.max(0, vSugg - vOrig);
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => handleSelectVariant(variant)}
                    className={`w-full text-left flex items-center justify-between gap-3 p-3 rounded-2xl border transition text-xs ${
                      isSelected
                        ? 'border-brand-500 bg-brand-50/50'
                        : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {variant.image_url ? (
                        <img
                          src={variant.image_url}
                          alt=""
                          className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate-200"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-300 shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {variant.option_name}: {variant.option_value}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          <span className="font-mono text-slate-500">
                            SKU: {variant.sku?.trim() || product.sku?.trim() || '未设置'}
                          </span>{' '}
                          · <span className="text-emerald-700 font-medium">现货充足</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-slate-900">进货 {formatMYR(vOrig)}</div>
                      <div className="text-[11px] text-emerald-700">
                        建议 {formatMYR(vSugg)} (+{formatMYR(vMargin)})
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Related Sourcing Products */}
      {relatedProducts.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">更多选品库推荐</h2>
            <Link to="/sourcing" className="text-xs font-semibold text-brand-600 hover:underline">
              查看全部选品 →
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {relatedProducts.map((item) => {
              const cover = getCardCoverImage(item);
              const itemOrig = Number(item.original_price_myr || 0);
              const itemSugg = Number(item.suggested_sale_price_myr || 0);
              const itemSku =
                item.sourcing_product_variants?.find((v) => v.is_active && v.sku?.trim())?.sku?.trim() ||
                item.sku?.trim() ||
                '';
              return (
                <Link
                  key={item.id}
                  to={`/sourcing/${item.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-brand-300 hover:shadow-md transition"
                >
                  <div className="aspect-square bg-slate-100 overflow-hidden">
                    {cover ? (
                      <img
                        src={cover}
                        alt={item.name}
                        loading="lazy"
                        className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-300">
                        <Package className="h-10 w-10" />
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1.5 flex-1 flex flex-col">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] text-slate-400">
                        {item.categories?.name || '未分类'}
                      </span>
                      <span className="max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                        SKU: {itemSku || '未设置'}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 line-clamp-2 group-hover:text-brand-600 transition">
                      {item.name}
                    </div>
                    <div className="mt-auto pt-2 flex items-baseline justify-between text-xs">
                      <span className="font-bold text-brand-600">进货 {formatMYR(itemOrig)}</span>
                      <span className="text-slate-400">建议 {formatMYR(itemSugg)}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
