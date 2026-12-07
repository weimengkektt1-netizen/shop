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
  HeartHandshake,
} from 'lucide-react';
import {
  fetchActiveCategories,
  fetchFeaturedMerchants,
  fetchProducts,
  getPrimaryProductImage,
} from '../../services/catalogService.js';
import { fetchActiveVouchers } from '../../services/voucherService.js';
import { fetchActivePublicCampaigns } from '../../services/campaignService.js';
import { formatMYR } from '../../lib/formatters.js';
import { openSupportChatWidget } from '../../components/support/SupportChatWidget.jsx';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

const HERO_SLIDES = [
  {
    id: 'slide-1',
    badge: '大马华人首选 · MYR 全场明码直购',
    title: '严选大马好物，轻松带回家',
    subtitle:
      '汇聚雪隆、槟城、怡保、新山及东马认证好店。单店满 RM 69 即享全马免邮，正品保障更省心。',
    ctaLabel: '立即逛严选好物',
    ctaTo: '/products',
    secondaryLabel: '全部分类',
    secondaryTo: '/categories',
    bgClass: 'bg-gradient-to-br from-[#FFF5F2] via-white to-[#FFEAE3] border-brand-100',
    badgeClass: 'bg-brand-50 text-brand-700 border-brand-200',
    image:
      'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=900&q=80',
    imageCaption: '全马本地直发 · 次日闪电出库',
  },
  {
    id: 'slide-2',
    badge: '南洋风味馆 · 老字号产地直发',
    title: '怡保炭烧白咖啡与功夫茶具',
    subtitle:
      '地道南洋茶室伴手礼、金马伦高原好茶与品质居家器具，送礼自用皆体面。',
    ctaLabel: '逛美食与茶叶',
    ctaTo: '/products?category=nanyang-food',
    secondaryLabel: '逛居家好物',
    secondaryTo: '/products?category=home-living',
    bgClass: 'bg-gradient-to-br from-[#FFFBEB] via-white to-[#FEF3C7] border-amber-200/80',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    image:
      'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=900&q=80',
    imageCaption: '地道风味 · 马来西亚现货直发',
  },
  {
    id: 'slide-3',
    badge: '数码生活节 · 原厂保修保障',
    title: '高效办公桌面与 SIRIM 快充装备',
    subtitle:
      '专为马来西亚三脚插头与日常通勤打造的无线键盘、快充头及防泼水收纳好物。',
    ctaLabel: '逛数码与家电',
    ctaTo: '/products?category=electronics',
    secondaryLabel: '看热销榜单',
    secondaryTo: '/products?sort=popular',
    bgClass: 'bg-gradient-to-br from-[#F0F9FF] via-white to-[#E0F2FE] border-sky-200/80',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    image:
      'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80',
    imageCaption: '本地保修 · 支持 FPX 与 eWallet',
  },
];

export default function HomePage() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [merchants, setMerchants] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [copiedCode, setCopiedCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [slideIdx, setSlideIdx] = useState(0);
  const [activeSort, setActiveSort] = useState('popular');
  const [productsLoading, setProductsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [cats, prods, merch, vList, cList] = await Promise.all([
          fetchActiveCategories(),
          fetchProducts({ sort: 'popular', limit: 8 }),
          fetchFeaturedMerchants(4),
          fetchActiveVouchers().catch(() => []),
          fetchActivePublicCampaigns(4).catch(() => []),
        ]);
        if (!active) return;
        setCategories(cats);
        setProducts(prods);
        setMerchants(merch);
        setVouchers(vList);
        setCampaigns(cList);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => clearInterval(timer);
  }, []);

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

  const currentSlide = HERO_SLIDES[slideIdx];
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

              <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight text-slate-900 leading-tight">
                {currentSlide.title}
              </h1>

              <p className="text-sm text-slate-600 leading-relaxed">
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
              </div>
            </div>

            <div className="md:col-span-5 p-5 sm:p-6 flex flex-col items-center justify-center">
              <div className="relative w-full aspect-[4/3] md:aspect-square max-w-[290px] rounded-2xl overflow-hidden shadow-md border-4 border-white bg-white">
                <img
                  src={currentSlide.image}
                  alt={currentSlide.title}
                  className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                />
                <div className="absolute bottom-2.5 left-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-white/90 backdrop-blur text-[11px] font-semibold text-slate-800 shadow-sm text-center">
                  {currentSlide.imageCaption}
                </div>
              </div>
            </div>
          </div>

          {/* Slide Controls */}
          <div className="px-6 pb-4 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {HERO_SLIDES.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`切换到第 ${idx + 1} 张轮播`}
                  className={`h-2 rounded-full transition-all ${
                    idx === slideIdx ? 'w-6 bg-brand-500' : 'w-2 bg-slate-300 hover:bg-slate-400'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)
                }
                aria-label="上一张"
                className="p-1.5 rounded-lg bg-white/80 hover:bg-white border border-slate-200 text-slate-600 transition"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length)}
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
                    <span>·</span>
                    <span>已售 {spotlightProduct.sold_count ?? 0}</span>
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

      {/* Clean White 4-Card Trust Bar */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold text-slate-900">实名严选商家</div>
            <div className="text-[11px] text-slate-500 mt-0.5">平台与区域团队审核开通</div>
          </div>
        </div>

        <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold text-slate-900">东西马全境直达</div>
            <div className="text-[11px] text-slate-500 mt-0.5">西马 RM 8 · 东马 RM 15</div>
          </div>
        </div>

        <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold text-slate-900">本地主流支付</div>
            <div className="text-[11px] text-slate-500 mt-0.5">FPX · TNG · GrabPay · COD</div>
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
            <div className="text-xs sm:text-sm font-bold text-slate-900">站内在线客服</div>
            <div className="text-[11px] text-brand-600 font-medium mt-0.5">点击立即咨询 →</div>
          </div>
        </button>
      </section>

      {/* Active Charity / Promotion Campaigns */}
      {campaigns.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <HeartHandshake className="w-5 h-5 text-emerald-600" />
                公益扶持与官方推广专场
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                真实订单销量与官方活动目标透明展示 · 支持马来西亚公益合作商家
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {campaigns.map((camp) => {
              const p = camp.products;
              if (!p) return null;
              const realSold = p.sold_count ?? 0;
              const target = Math.max(1, camp.target_sales_qty ?? 1);
              const pct = Math.min(100, Math.round((realSold / target) * 100));

              return (
                <Link
                  key={camp.id}
                  to={`/products/${p.slug || p.id}`}
                  className="group bg-white border border-emerald-200/80 rounded-2xl p-4 shadow-card hover:shadow-card-hover transition flex gap-4 items-center"
                >
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200">
                    <img
                      src={getPrimaryProductImage(p)}
                      alt={p.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                        {camp.campaign_badge}
                      </span>
                      {camp.charity_org_name && (
                        <span className="text-[11px] font-medium text-emerald-800 truncate">
                          合作：{camp.charity_org_name}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition line-clamp-1">
                      {camp.campaign_title}
                    </h3>
                    <p className="text-xs text-slate-500 line-clamp-1">
                      {p.name} · {formatMYR(p.price_myr)}
                    </p>
                    <div className="space-y-1 pt-1">
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>真实已售 {realSold} 件</span>
                        <span>
                          目标 {camp.target_sales_qty} 件 · 目标支持 {camp.target_participants} 人次
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          style={{ width: `${Math.max(4, pct)}%` }}
                          className="h-full bg-emerald-500 rounded-full"
                        />
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Vouchers Strip */}
      {vouchers.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Ticket className="w-4 h-4 text-brand-500" />
              限时平台优惠券 · 结账立减
            </h2>
            <span className="text-xs text-slate-500">点击复制优惠码，结账页输入即可使用</span>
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
                    最低消费 {formatMYR(v.min_spend_myr)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyVoucher(v.code)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shrink-0 transition"
                >
                  {copiedCode === v.code ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> 已复制
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> 复制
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
            <h2 className="text-xl font-bold text-slate-900">精选分类</h2>
            <p className="text-xs text-slate-500 mt-0.5">按生活场景快速挑选心仪商品</p>
          </div>
          <Link
            to="/categories"
            className="text-sm font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
          >
            全部分类 <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {categories.slice(0, 6).map((cat) => (
            <Link
              key={cat.id}
              to={`/products?category=${encodeURIComponent(cat.slug)}`}
              className="group bg-white border border-slate-200 rounded-2xl p-3.5 hover:border-brand-300 hover:shadow-card transition flex flex-col items-center text-center gap-2.5"
            >
              <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-100">
                {cat.image_url ? (
                  <img
                    src={cat.image_url}
                    alt={cat.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                    {cat.name.slice(0, 2)}
                  </div>
                )}
              </div>
              <span className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-brand-600 transition">
                {cat.name}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Tabbed Products Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold text-slate-900">精选好物推荐</h2>
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl text-xs">
              {[
                { id: 'popular', label: '全马热销' },
                { id: 'newest', label: '最新上架' },
                { id: 'price_asc', label: '实惠优选' },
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
            查看更多 <ArrowRight className="w-4 h-4" />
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

      {/* Featured Stores */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">精选认证店铺</h2>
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
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Store className="w-5 h-5 text-brand-500" />
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition">
                  {merchant.store_name}
                </h3>
                <div className="flex items-center gap-1 text-xs text-slate-500 mt-1">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>
                    {merchant.city ? `${merchant.city}, ` : ''}
                    {merchant.state || 'Malaysia'}
                  </span>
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
