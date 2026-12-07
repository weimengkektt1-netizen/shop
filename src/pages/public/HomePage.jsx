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
} from 'lucide-react';
import {
  fetchActiveCategories,
  fetchFeaturedMerchants,
  fetchProducts,
} from '../../services/catalogService.js';
import { fetchActiveVouchers } from '../../services/voucherService.js';
import { formatMYR } from '../../lib/formatters.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function HomePage() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [merchants, setMerchants] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [copiedCode, setCopiedCode] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [cats, prods, merch, vList] = await Promise.all([
          fetchActiveCategories(),
          fetchProducts({ sort: 'popular', limit: 8 }),
          fetchFeaturedMerchants(4),
          fetchActiveVouchers().catch(() => []),
        ]);
        if (!active) return;
        setCategories(cats);
        setProducts(prods);
        setMerchants(merch);
        setVouchers(vList);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleCopyVoucher = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 1800);
    } catch {
      // fallback ignore
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-10">
      <SupabaseNoticeBanner />

      {/* Hero Banner */}
      <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-brand-900 text-white p-7 sm:p-10 lg:p-12 shadow-card">
        <div className="max-w-2xl space-y-5 relative z-10">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-amber-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            马来西亚华人首选严选多商家平台 · MYR 全场直购
          </span>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
            大马优品 <span className="text-brand-400">MYYouPin</span>
            <br />
            把地道好物与品质生活带回家
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            严选雪隆、槟城、怡保、新山与东马优质商家。正品保障、透明马币标价，单店满 RM 69 即享全马免邮优惠。
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/products"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-sm transition"
            >
              立即逛逛好物
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/categories"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold border border-white/15 transition"
            >
              浏览全部类目
            </Link>
          </div>
        </div>

        {/* Decorative Trust Pills */}
        <div className="mt-8 pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-200">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <div className="font-semibold text-white">实名严选入驻商家</div>
              <div className="text-slate-400">由平台与区域代理团队审核开通</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Truck className="w-5 h-5 text-sky-400 shrink-0" />
            <div>
              <div className="font-semibold text-white">东西马快速配送</div>
              <div className="text-slate-400">西马 RM 8 起 · 东马 RM 15 起</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <div className="font-semibold text-white">大马本地主流支付</div>
              <div className="text-slate-400">FPX · TNG eWallet · GrabPay · COD</div>
            </div>
          </div>
        </div>
      </section>

      {/* Vouchers Strip */}
      {vouchers.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <Ticket className="w-4 h-4 text-brand-500" />
              限时平台优惠券 · 结账立减
            </h2>
            <span className="text-xs text-slate-500">点击复制优惠码，结账页输入即可使用</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {vouchers.slice(0, 3).map((v) => (
              <div
                key={v.id}
                className="bg-white border border-brand-200/80 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-card"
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

      {/* Popular Products */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">全马热销严选</h2>
            <p className="text-xs text-slate-500 mt-0.5">人气口碑好物 · 明码实价 MYR</p>
          </div>
          <Link
            to="/products"
            className="text-sm font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
          >
            查看更多 <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[...Array(8)].map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200 rounded-2xl h-72 animate-pulse"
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
              <div className="h-24 bg-slate-100 overflow-hidden">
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
