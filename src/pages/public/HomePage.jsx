import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ShieldCheck,
  Truck,
  Sparkles,
  Store,
  MapPin,
  CreditCard,
  Ticket,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Flame,
  Star,
  Package,
  User,
} from 'lucide-react';
import {
  fetchActiveCategories,
  fetchFeaturedMerchants,
  fetchProducts,
  getPrimaryProductImage,
} from '../../services/catalogService.js';
import { fetchActiveVouchers } from '../../services/voucherService.js';
import { fetchActiveFlashSales } from '../../services/promotionLoyaltyService.js';
import { formatMYR, calcDiscountPercent } from '../../lib/formatters.js';
import { HERO_SLIDE_THEMES, pickRandomHeroProducts } from '../../lib/heroSlides.js';
import { getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { ROLES } from '../../lib/constants.js';
import { openSupportChatWidget } from '../../components/support/SupportChatWidget.jsx';
import { readStorefrontCache, writeStorefrontCache } from '../../lib/storefrontCache.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function HomePage() {
  const { t, categoryName } = useLanguage();
  const { isAuthenticated, role } = useAuth();
  const canAccessSourcing =
    isAuthenticated && [ROLES.SUPER_ADMIN, ROLES.AGENT_ADMIN, ROLES.MERCHANT].includes(role);
  const showSourcingEntry = !isAuthenticated || canAccessSourcing;
  const HERO_SLIDES = [
    {
      id: 'slide-1',
      badge: t('heroBadge1'),
      title: t('heroTitle1'),
      subtitle: t('heroSub1'),
      ctaLabel: t('heroCta1'),
      ctaTo: '/products',
      secondaryLabel: t('heroSecondary1'),
      secondaryTo: '/categories',
      bgClass: 'bg-gradient-to-br from-[#FFF5F2] via-white to-[#FFEAE3] border-brand-100',
      badgeClass: 'bg-brand-50 text-brand-700 border-brand-200',
      image:
        'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=900&q=80',
      imageCaption: t('heroCaption1'),
    },
    {
      id: 'slide-2',
      badge: t('heroBadge2'),
      title: t('heroTitle2'),
      subtitle: t('heroSub2'),
      ctaLabel: t('heroCta2'),
      ctaTo: '/products?category=nanyang-food',
      secondaryLabel: t('heroSecondary2'),
      secondaryTo: '/products?category=home-living',
      bgClass: 'bg-gradient-to-br from-[#FFFBEB] via-white to-[#FEF3C7] border-amber-200/80',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      image:
        'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=900&q=80',
      imageCaption: t('heroCaption2'),
    },
    {
      id: 'slide-3',
      badge: t('heroBadge3'),
      title: t('heroTitle3'),
      subtitle: t('heroSub3'),
      ctaLabel: t('heroCta3'),
      ctaTo: '/products?category=home-living',
      secondaryLabel: t('heroSecondary3'),
      secondaryTo: '/products?sort=popular',
      bgClass: 'bg-gradient-to-br from-[#F0F9FF] via-white to-[#E0F2FE] border-sky-200/80',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
      image:
        'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80',
      imageCaption: t('heroCaption3'),
    },
  ];
  const [initialCache] = useState(() => readStorefrontCache('home_snapshot'));
  const hasWarmCache = Boolean(
    initialCache &&
      ((Array.isArray(initialCache.products) && initialCache.products.length > 0) ||
        (Array.isArray(initialCache.categories) && initialCache.categories.length > 0))
  );
  const [categories, setCategories] = useState(() =>
    Array.isArray(initialCache?.categories) ? initialCache.categories : []
  );
  const [products, setProducts] = useState(() =>
    Array.isArray(initialCache?.products) ? initialCache.products : []
  );
  const [heroProducts, setHeroProducts] = useState(() =>
    Array.isArray(initialCache?.heroProducts) ? initialCache.heroProducts : []
  );
  const [recentViewed] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('myyoupin_recent_viewed_v1') || '[]').slice(0, 4);
    } catch {
      return [];
    }
  });
  const [merchants, setMerchants] = useState(() =>
    Array.isArray(initialCache?.merchants) ? initialCache.merchants : []
  );
  const [vouchers, setVouchers] = useState(() =>
    Array.isArray(initialCache?.vouchers) ? initialCache.vouchers : []
  );
  const [flashSales, setFlashSales] = useState(() =>
    Array.isArray(initialCache?.flashSales) ? initialCache.flashSales : []
  );
  const [copiedCode, setCopiedCode] = useState('');
  const [loading, setLoading] = useState(!hasWarmCache);
  const [slideIdx, setSlideIdx] = useState(0);
  const [activeSort, setActiveSort] = useState('popular');
  const [productsLoading, setProductsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [cats, prods, merch, vList, fList] = await Promise.all([
          fetchActiveCategories(),
          fetchProducts({ sort: 'popular', limit: 36 }),
          fetchFeaturedMerchants(4),
          fetchActiveVouchers().catch(() => []),
          fetchActiveFlashSales().catch(() => []),
        ]);
        if (!active) return;
        const featuredProducts = prods.slice(0, 8);
        const pickedHero = pickRandomHeroProducts(prods, 3);
        setCategories(cats);
        setProducts(featuredProducts);
        setHeroProducts(pickedHero);
        if (!Array.isArray(initialCache?.heroProducts) || initialCache.heroProducts.length === 0) {
          setSlideIdx(0);
        }
        setMerchants(merch);
        setVouchers(vList);
        setFlashSales(fList);

        writeStorefrontCache('home_snapshot', {
          categories: cats,
          products: featuredProducts,
          heroProducts: pickedHero,
          merchants: merch,
          vouchers: vList,
          flashSales: fList,
        });
        writeStorefrontCache('active_categories', cats);
      } catch {
        // Preserve warm SWR cache on temporary network/offline failure
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const heroSlides =
    heroProducts.length > 0
      ? heroProducts.map((product, idx) => {
          const theme = HERO_SLIDE_THEMES[idx % HERO_SLIDE_THEMES.length];
          const merchant = product.merchants || product.merchant;
          const category = product.categories || product.category;
          const productUrl = `/products/${product.slug || product.id}`;
          const discount = calcDiscountPercent(product.price_myr, product.compare_at_price_myr);

          return {
            id: `hero-product-${product.id}`,
            badge: category
              ? categoryName(category)
              : merchant?.store_name || t('featuredProducts'),
            title: product.name,
            subtitle:
              product.description ||
              (merchant?.store_name ? `${merchant.store_name} · 正品保障直发` : t('heroSub1')),
            priceMyr: product.price_myr,
            compareAtMyr: product.compare_at_price_myr,
            discount,
            ctaLabel: '立即选购',
            ctaTo: productUrl,
            secondaryLabel: t('allProducts'),
            secondaryTo: '/products',
            bgClass: theme.bgClass,
            badgeClass: theme.badgeClass,
            image: getPrimaryProductImage(product),
            imageCaption: `${formatMYR(product.price_myr)}${
              merchant?.store_name ? ` · ${merchant.store_name}` : ''
            }`,
            imageTo: productUrl,
          };
        })
      : HERO_SLIDES;

  const slideCount = heroSlides.length;

  useEffect(() => {
    if (slideCount <= 1) return undefined;
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slideCount);
    }, 6000);
    return () => clearInterval(timer);
  }, [slideCount]);

  const handleSortSwitch = async (nextSort) => {
    setActiveSort(nextSort);
    setProductsLoading(true);
    try {
      const next = await fetchProducts({ sort: nextSort, limit: 8 });
      setProducts(next);
    } finally {
      setProductsLoading(false);
    }
  };

  const handleCopyVoucher = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 1800);
    } catch {
      // fallback ignore
    }
  };

  const currentSlide = heroSlides[slideIdx % slideCount] || heroSlides[0];
  const spotlightProduct = products[0] || null;
  const featuredVoucher = vouchers[0] || null;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-10">
      <SupabaseNoticeBanner />

      {/* Bright Bento Hero Showcase */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Main Interactive Carousel (8 cols) */}
        <div
          className={`lg:col-span-8 relative rounded-3xl border overflow-hidden shadow-card transition-colors duration-500 ${currentSlide.bgClass}`}
        >
          <div className="grid grid-cols-1 md:grid-cols-12 items-center min-h-[340px] sm:min-h-[380px]">
            <div className="md:col-span-7 p-6 sm:p-9 space-y-4">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold ${currentSlide.badgeClass}`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {currentSlide.badge}
              </span>

              <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight text-slate-900 leading-tight line-clamp-2">
                {currentSlide.title}
              </h1>

              {currentSlide.priceMyr != null && (
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="text-2xl sm:text-3xl font-extrabold text-brand-600">
                    {formatMYR(currentSlide.priceMyr)}
                  </span>
                  {currentSlide.compareAtMyr > currentSlide.priceMyr && (
                    <span className="text-sm text-slate-400 line-through">
                      {formatMYR(currentSlide.compareAtMyr)}
                    </span>
                  )}
                  {currentSlide.discount > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-brand-500 text-white text-xs font-bold">
                      -{currentSlide.discount}%
                    </span>
                  )}
                </div>
              )}

              <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                {currentSlide.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to={currentSlide.ctaTo}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-sm transition"
                >
                  {currentSlide.ctaLabel}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to={currentSlide.secondaryTo}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold border border-slate-200 transition"
                >
                  {currentSlide.secondaryLabel}
                </Link>
                {showSourcingEntry && (
                  <Link
                    to={canAccessSourcing ? '/sourcing' : '/login'}
                    state={canAccessSourcing ? undefined : { from: '/sourcing' }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 text-sm font-semibold border border-brand-200 transition"
                  >
                    <Package className="w-4 h-4" />
                    选品库
                  </Link>
                )}
              </div>
            </div>

            <div className="md:col-span-5 p-5 sm:p-6 flex flex-col items-center justify-center">
              {currentSlide.imageTo ? (
                <Link
                  to={currentSlide.imageTo}
                  className="relative w-full aspect-[4/3] md:aspect-square max-w-[290px] rounded-2xl overflow-hidden shadow-md border-4 border-white bg-white block group"
                >
                  <img
                    src={currentSlide.image}
                    alt={currentSlide.title}
                    fetchPriority="high"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src =
                        'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';
                    }}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-white/90 backdrop-blur text-[11px] font-semibold text-slate-800 shadow-sm text-center truncate">
                    {currentSlide.imageCaption}
                  </div>
                </Link>
              ) : (
                <div className="relative w-full aspect-[4/3] md:aspect-square max-w-[290px] rounded-2xl overflow-hidden shadow-md border-4 border-white bg-white">
                  <img
                    src={currentSlide.image}
                    alt={currentSlide.title}
                    fetchPriority="high"
                    decoding="async"
                    className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                  />
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-white/90 backdrop-blur text-[11px] font-semibold text-slate-800 shadow-sm text-center">
                    {currentSlide.imageCaption}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Slide Controls */}
          <div className="px-6 pb-4 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {heroSlides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`切换到第 ${idx + 1} 张轮播`}
                  className={`h-2 rounded-full transition-all ${
                    idx === slideIdx % slideCount
                      ? 'w-6 bg-brand-500'
                      : 'w-2 bg-slate-300 hover:bg-slate-400'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev - 1 + slideCount) % slideCount)}
                aria-label="上一张"
                className="p-1.5 rounded-lg bg-white/80 hover:bg-white border border-slate-200 text-slate-600 transition"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev + 1) % slideCount)}
                aria-label="下一张"
                className="p-1.5 rounded-lg bg-white/80 hover:bg-white border border-slate-200 text-slate-600 transition"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Right Side Bento Cards (4 cols) */}
        <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
          {/* Card 1: Highlighted Voucher */}
          <div className="bg-gradient-to-br from-brand-500 to-brand-600 text-white rounded-3xl p-5 shadow-card flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90">
                <Ticket className="w-4 h-4" /> 平台专享满减券
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-[11px] font-bold">
                全站通用
              </span>
            </div>

            {featuredVoucher ? (
              <div className="space-y-1">
                <div className="text-lg font-extrabold leading-snug">
                  {featuredVoucher.title}
                </div>
                <div className="text-xs text-white/85">
                  优惠码：
                  <span className="font-mono font-bold bg-white/20 px-1.5 py-0.5 rounded ml-1">
                    {featuredVoucher.code}
                  </span>
                  <span className="ml-2">
                    满 {formatMYR(featuredVoucher.min_spend_myr)} 可用
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="text-lg font-extrabold">单店满 RM 69 全马免邮</div>
                <div className="text-xs text-white/85">
                  结账自动减免西马 / 东马标准运费
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              {featuredVoucher ? (
                <button
                  type="button"
                  onClick={() => handleCopyVoucher(featuredVoucher.code)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-brand-600 hover:bg-brand-50 text-xs font-bold transition"
                >
                  {copiedCode === featuredVoucher.code ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> 已复制优惠码
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> 一键复制领券
                    </>
                  )}
                </button>
              ) : (
                <Link
                  to="/products"
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-white text-brand-600 text-xs font-bold"
                >
                  去逛商品 <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
              <Link to="/cart" className="text-xs text-white/90 hover:text-white underline">
                去购物车结算
              </Link>
            </div>
          </div>

          {/* Card 2: Live Spotlight Product */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-card flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Flame className="w-4 h-4 text-brand-500" /> 今日人气严选
              </span>
              <Link
                to="/products?sort=popular"
                className="text-xs font-semibold text-brand-600 hover:text-brand-700"
              >
                榜单 →
              </Link>
            </div>

            {spotlightProduct ? (
              <Link
                to={`/products/${spotlightProduct.slug || spotlightProduct.id}`}
                className="group flex items-center gap-3.5"
              >
                <div className="w-20 h-20 rounded-2xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200">
                  <img
                    src={getPrimaryProductImage(spotlightProduct)}
                    alt={spotlightProduct.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-bold text-slate-900 line-clamp-2 group-hover:text-brand-600 transition">
                    {spotlightProduct.name}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    <span>
                      {Number(spotlightProduct.rating_avg || 0) > 0
                        ? Number(spotlightProduct.rating_avg).toFixed(1)
                        : '5.0'}
                    </span>
                    {(() => {
                      const salesInfo = getSalesDisplayInfo(spotlightProduct);
                      if (!salesInfo.enabled) return null;
                      return (
                        <>
                          <span>·</span>
                          <span>已售 {salesInfo.count}</span>
                        </>
                      );
                    })()}
                  </div>
                  <div className="text-base font-extrabold text-brand-600">
                    {formatMYR(spotlightProduct.price_myr)}
                  </div>
                </div>
              </Link>
            ) : (
              <div className="text-xs text-slate-400 py-4">精选商品加载中...</div>
            )}
          </div>
        </div>
      </section>

      {/* Dedicated Buyer & Seller Login Portals (visible before sign-in) */}
      {!isAuthenticated && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/60 p-4 sm:p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm sm:text-base font-extrabold text-slate-900">
                    {t('buyerLogin')}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                    买家专属通道
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  登录查看购物车、领券下单、钱包支付、追踪物流与售后服务
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/login?portal=buyer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm transition"
              >
                {t('buyerLogin')}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 text-xs sm:text-sm font-semibold transition"
              >
                免费注册
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-brand-200/80 bg-gradient-to-r from-brand-50/90 via-white to-amber-50/70 p-4 sm:p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-brand-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Store className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm sm:text-base font-extrabold text-slate-900">
                    {t('sellerLogin')}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-[11px] font-bold">
                    商家 / 代理工作台
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  进入商家工作台与选品库进货自动上架，管理库存、订单与双钱包收益
                </p>
              </div>
            </div>
            <Link
              to="/login?portal=merchant"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs sm:text-sm font-bold shadow-sm transition shrink-0"
            >
              {t('sellerLogin')}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      )}

      {/* Merchant Sourcing Catalog Quick Entry */}
      {showSourcingEntry && (
        <section className="rounded-2xl border border-brand-200/80 bg-gradient-to-r from-brand-50 via-white to-amber-50/70 p-4 sm:p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-brand-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm sm:text-base font-extrabold text-slate-900">
                  商家供货中心 · 选品库
                </span>
                <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-[11px] font-bold">
                  进货自动上架店铺
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                卖家可使用「进货充值钱包」一键采买官方货源，商品与多规格库存自动同步上架至自己店铺销售
              </p>
            </div>
          </div>
          <Link
            to={canAccessSourcing ? '/sourcing' : '/login'}
            state={canAccessSourcing ? undefined : { from: '/sourcing' }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs sm:text-sm font-bold shadow-sm transition shrink-0"
          >
            <Package className="w-4 h-4" />
            {canAccessSourcing ? '立即进入选品库' : '商家登录进入选品库'}
            <ArrowRight className="w-4 h-4" />
          </Link>
        </section>
      )}

      {/* Clean White 4-Card Trust Bar */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold text-slate-900">{t('trustAuthTitle')}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{t('trustAuthDesc')}</div>
          </div>
        </div>

        <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold text-slate-900">{t('trustShippingTitle')}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{t('trustShippingDesc')}</div>
          </div>
        </div>

        <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold text-slate-900">{t('trustPayTitle')}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{t('trustPayDesc')}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={openSupportChatWidget}
          className="text-left bg-slate-50/80 hover:bg-brand-50/50 border border-slate-200/80 hover:border-brand-200 rounded-2xl p-4 flex items-center gap-3 transition"
        >
          <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold text-slate-900">{t('trustSupportTitle')}</div>
            <div className="text-[11px] text-brand-600 font-medium mt-0.5">{t('trustSupportDesc')}</div>
          </div>
        </button>
      </section>

      {/* Vouchers Strip */}
      {vouchers.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Ticket className="w-4 h-4 text-brand-500" />
              {t('vouchersSection')}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {vouchers.slice(0, 3).map((v) => (
              <div
                key={v.id}
                className="bg-white border border-brand-200/80 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-card hover:border-brand-300 transition"
              >
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-brand-50 text-brand-700 font-mono text-xs font-bold">
                    {v.code}
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-1.5 truncate">{v.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {t('minSpendText', { amount: formatMYR(v.min_spend_myr) })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyVoucher(v.code)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shrink-0 transition"
                >
                  {copiedCode === v.code ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> {t('copied')}
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> {t('copyCode')}
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Categories Strip */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{t('categories')}</h2>
          </div>
          <Link
            to="/categories"
            className="text-sm font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
          >
            {t('allCategories')} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {categories.filter((cat) => !cat.parent_id).slice(0, 12).map((cat) => (
            <Link
              key={cat.id}
              to={`/products?category=${encodeURIComponent(cat.slug)}`}
              className="group bg-white border border-slate-200 rounded-2xl p-3.5 hover:border-brand-300 hover:shadow-card transition flex flex-col items-center text-center gap-2.5"
            >
              <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-100">
                {cat.image_url ? (
                  <img
                    src={cat.image_url}
                    alt={categoryName(cat)}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                    {categoryName(cat).slice(0, 2)}
                  </div>
                )}
              </div>
              <span className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-brand-600 transition">
                {categoryName(cat)}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Tabbed Products Section */}
      {flashSales.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-rose-500 text-white text-xs font-bold">
                HOT
              </span>
              <h2 className="text-xl font-bold text-slate-900">{t('flashSale')}</h2>
            </div>
            <Link
              to="/products"
              className="text-sm font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
            >
              {t('viewAll')} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {flashSales
              .flatMap((promo) =>
                (promo.promotion_items || [])
                  .filter((it) => it.products && it.products.status === 'active')
                  .map((it) => ({
                    ...it,
                    promoTitle: promo.title,
                    endsAt: promo.ends_at,
                  }))
              )
              .slice(0, 4)
              .map((item) => (
                <Link
                  key={item.id}
                  to={`/products/${item.products.slug || item.product_id}`}
                  className="bg-white border border-rose-200 rounded-2xl overflow-hidden shadow-card hover:shadow-card-hover transition flex flex-col"
                >
                  <div className="aspect-[4/3] bg-slate-100 overflow-hidden relative">
                    <img
                      src={getPrimaryProductImage(item.products)}
                      alt={item.products.name}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src =
                          'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';
                      }}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold shadow">
                      {item.promoTitle}
                    </span>
                  </div>
                  <div className="p-3.5 space-y-1.5 flex-1 flex flex-col justify-between">
                    <div className="text-sm font-bold text-slate-900 line-clamp-2">
                      {item.products.name}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-lg font-extrabold text-rose-600">
                          {formatMYR(item.promo_price_myr)}
                        </span>
                        <span className="text-xs text-slate-400 line-through">
                          {formatMYR(item.products.price_myr)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>截止 {new Date(item.endsAt).toLocaleDateString('zh-MY')}</span>
                        {(() => {
                          const salesInfo = getSalesDisplayInfo(item.products);
                          return salesInfo.enabled ? <span>{t('soldCountText', { count: salesInfo.count })}</span> : null;
                        })()}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
          </div>
        </section>
      )}

      {/* Product Grid Tabs */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold text-slate-900">{t('featuredProducts')}</h2>
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl text-xs">
              {[
                { id: 'popular', label: t('sortPopular') },
                { id: 'newest', label: t('sortNewest') },
                { id: 'price_asc', label: t('sortPriceAsc') },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSortSwitch(tab.id)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                    activeSort === tab.id
                      ? 'bg-white text-brand-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <Link
            to="/products"
            className="text-sm font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
          >
            {t('viewAll')} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loading || productsLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[...Array(8)].map((_, idx) => (
              <div
                key={idx}
                className="bg-slate-50 border border-slate-200 rounded-2xl h-72 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {recentViewed.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">{t('recentViewed')}</h2>
            <Link
              to="/products"
              className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
            >
              {t('viewAll')} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {recentViewed.map((product) => (
              <ProductCard key={`recent-${product.id}`} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* Featured Stores */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{t('featuredStores')}</h2>
            <p className="text-xs text-slate-500 mt-0.5">来自马来西亚各地的优质直营好店</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {merchants.map((merchant) => (
            <Link
              key={merchant.id}
              to={`/stores/${merchant.slug}`}
              className="group bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card hover:shadow-card-hover transition"
            >
              <div className="h-24 bg-gradient-to-r from-slate-100 to-brand-50 overflow-hidden">
                {merchant.banner_url && (
                  <img
                    src={merchant.banner_url}
                    alt={merchant.store_name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                )}
              </div>
              <div className="p-4 -mt-7 relative">
                <div className="w-12 h-12 rounded-xl border-2 border-white bg-white shadow-sm overflow-hidden mb-2.5 flex items-center justify-center">
                  {merchant.logo_url ? (
                    <img
                      src={merchant.logo_url}
                      alt={merchant.store_name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Store className="w-5 h-5 text-brand-500" />
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition">
                  {merchant.store_name}
                </h3>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mt-1">
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {merchant.city ? `${merchant.city}, ` : ''}
                      {merchant.state || 'Malaysia'}
                    </span>
                  </span>
                  {Number(merchant.product_count) > 0 && (
                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[11px] font-semibold">
                      {merchant.product_count} 件商品
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-2 line-clamp-2">
                  {merchant.description || '马来西亚严选认证商家'}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
