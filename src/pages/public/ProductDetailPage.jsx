import { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { fetchProductBySlugOrId } from '../../services/catalogService.js';
import { calcDiscountPercent, formatMYR } from '../../lib/formatters.js';
import { useCart } from '../../contexts/CartContext.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState('');
  const [qty, setQty] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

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
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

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
            <img
              src={activeImage}
              alt={product.name}
              className="w-full h-full object-cover"
            />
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
            <div className="flex flex-wrap items-center gap-2">
              {category && (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                  {category.name}
                </span>
              )}
              {product.sku && (
                <span className="text-xs text-slate-400 font-mono">SKU: {product.sku}</span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
              {product.name}
            </h1>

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
                已售 {product.sold_count ?? 0} 件 · 库存 {product.stock_qty ?? 0} 件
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

          {/* Quantity & Actions */}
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
                <span className="px-4 text-sm font-semibold min-w-[3rem] text-center">
                  {qty}
                </span>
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
    </div>
  );
}
