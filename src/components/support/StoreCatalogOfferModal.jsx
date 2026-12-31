import { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  Store,
  Tag,
  Package,
  Send,
  Handshake,
  ArrowLeft,
} from 'lucide-react';
import { fetchMerchantStoreProductsForChat } from '../../services/supportService.js';
import { calculateOfferSummary } from '../../lib/chatProductCard.js';
import { formatMYR } from '../../lib/formatters.js';

const QUICK_QTY_OPTIONS = [10, 30, 50, 100, 200];
const QUICK_DISCOUNT_OPTIONS = [
  { label: '95折', ratio: 0.95 },
  { label: '9折', ratio: 0.9 },
  { label: '85折', ratio: 0.85 },
  { label: '8折', ratio: 0.8 },
  { label: '7折', ratio: 0.7 },
];

export default function StoreCatalogOfferModal({
  open,
  onClose,
  merchantId,
  storeName = '当前店铺',
  viewerSide = 'buyer',
  initialMode = 'catalog',
  initialProductId = '',
  initialVariantId = '',
  initialQuantity = '',
  initialPrice = '',
  onSendProductInquiry,
  onSubmitOffer,
}) {
  const [mode, setMode] = useState(initialMode);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [inquiryNote, setInquiryNote] = useState('');
  const [selectedProductId, setSelectedProductId] = useState(initialProductId || '');
  const [selectedVariantId, setSelectedVariantId] = useState(initialVariantId || '');
  const [quantity, setQuantity] = useState(initialQuantity ? String(initialQuantity) : '10');
  const [offeredPrice, setOfferedPrice] = useState(initialPrice ? String(initialPrice) : '');
  const [offerNote, setOfferNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode || 'catalog');
    setSelectedProductId(initialProductId || '');
    setSelectedVariantId(initialVariantId || '');
    setQuantity(initialQuantity ? String(initialQuantity) : '10');
    setOfferedPrice(initialPrice ? String(initialPrice) : '');
    setOfferNote('');
    setError('');
    setInquiryNote(
      viewerSide === 'buyer'
        ? '你好，我想询问这款商品，如果买多一点可以给折扣吗？'
        : '您好，欢迎了解这款商品，批量采购可以为您协商专属优惠价！'
    );
  }, [open, initialMode, initialProductId, initialVariantId, initialQuantity, initialPrice, viewerSide]);

  useEffect(() => {
    if (!open || !merchantId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchMerchantStoreProductsForChat(merchantId)
      .then((list) => {
        if (cancelled) return;
        setProducts(list);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || '加载店铺商品失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, merchantId]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name?.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q)
    );
  }, [products, search]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const selectedVariant = useMemo(() => {
    if (!selectedProduct || !selectedVariantId) return null;
    return (selectedProduct.active_variants || []).find((v) => v.id === selectedVariantId) || null;
  }, [selectedProduct, selectedVariantId]);

  const originalUnitPrice = Number(
    selectedVariant?.price_myr ?? selectedProduct?.price_myr ?? 0
  );
  const availableStock = Number(
    selectedVariant?.stock_qty ?? selectedProduct?.stock_qty ?? 0
  );

  const summary = useMemo(
    () => calculateOfferSummary(originalUnitPrice, offeredPrice, quantity),
    [originalUnitPrice, offeredPrice, quantity]
  );

  if (!open) return null;

  const openOfferForProduct = (product) => {
    const defaultVar = product.active_variants?.[0] || null;
    const basePrice = Number(defaultVar?.price_myr ?? product.price_myr ?? 0);
    setSelectedProductId(product.id);
    setSelectedVariantId(defaultVar?.id || '');
    setQuantity('10');
    setOfferedPrice(basePrice > 0 ? (Math.round(basePrice * 0.9 * 100) / 100).toFixed(2) : '');
    setOfferNote('');
    setError('');
    setMode('offer');
  };

  const handleInquiry = async (product) => {
    if (!onSendProductInquiry) return;
    setSubmitting(true);
    setError('');
    try {
      const defaultVar = product.active_variants?.[0] || null;
      await onSendProductInquiry(
        {
          id: product.id,
          slug: product.slug || product.id,
          name: product.name,
          price_myr: Number(defaultVar?.price_myr ?? product.price_myr ?? 0),
          variant: defaultVar ? `${defaultVar.option_name}: ${defaultVar.option_value}` : '',
          sku: product.sku || '',
          image_url: defaultVar?.image_url || product.primary_image || '',
          store_name: storeName,
        },
        inquiryNote
      );
      onClose();
    } catch (err) {
      setError(err.message || '发送商品咨询失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitOffer = async (e) => {
    e.preventDefault();
    if (!selectedProduct) {
      setError('请先选择一款店铺商品');
      return;
    }
    const qtyNum = Math.floor(Number(quantity));
    const priceNum = Math.round(Number(offeredPrice) * 100) / 100;
    if (!Number.isFinite(qtyNum) || qtyNum < 1 || qtyNum > 100000) {
      setError('请输入有效的购买数量（1 ~ 100,000 件）');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0.1) {
      setError('请输入有效的开价单价（最低 RM 0.10）');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmitOffer({
        productId: selectedProduct.id,
        variantId: selectedVariantId || null,
        quantity: qtyNum,
        offeredUnitPriceMYR: priceNum,
        note: offerNote.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message || '发起开价失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2 min-w-0">
            {mode === 'offer' && !initialProductId && (
              <button
                type="button"
                onClick={() => setMode('catalog')}
                className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-600"
                title="返回选择商品"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                {mode === 'catalog' ? (
                  <>
                    <Store className="w-4 h-4 text-brand-500 shrink-0" />
                    <span>{storeName} · 店铺在售商品</span>
                  </>
                ) : (
                  <>
                    <Handshake className="w-4 h-4 text-brand-500 shrink-0" />
                    <span>{viewerSide === 'buyer' ? '向商家发起开价协商' : '向买家发送优惠报价'}</span>
                  </>
                )}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {mode === 'catalog'
                  ? '挑选店铺商品直接发到聊天询问，或直接发起批量采购开价'
                  : '例如：原价 RM 50，买 100 个按每个 RM 45 协商成交'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="px-5 pt-3 flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <button
            type="button"
            onClick={() => setMode('catalog')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition ${
              mode === 'catalog'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            <Store className="w-3.5 h-3.5" /> 浏览店铺商品 ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('offer')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition ${
              mode === 'offer'
                ? 'bg-brand-500 text-white'
                : 'bg-brand-50 text-brand-700 hover:bg-brand-100'
            }`}
          >
            <Tag className="w-3.5 h-3.5" /> 发起商品开价
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-12 text-center text-slate-400">正在加载店铺在售商品...</div>
          ) : mode === 'catalog' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索店铺商品名称 / SKU..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <input
                  type="text"
                  value={inquiryNote}
                  onChange={(e) => setInquiryNote(e.target.value)}
                  placeholder="发送商品咨询时附带的话..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>

              {filteredProducts.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  {products.length === 0 ? '该店铺当前暂无在售商品' : '未找到匹配的店铺商品'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredProducts.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl border border-slate-200 hover:border-brand-300 bg-white flex flex-col sm:flex-row sm:items-center gap-3 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {p.primary_image ? (
                            <img
                              src={p.primary_image}
                              alt={p.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 line-clamp-2 leading-snug">
                            {p.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                            <span className="font-extrabold text-brand-600 text-xs">
                              {formatMYR(p.price_myr)}
                            </span>
                            <span>现货：{p.stock_qty ?? 0} 件</span>
                            {p.active_variants?.length > 0 && (
                              <span>{p.active_variants.length} 个规格</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 justify-end">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleInquiry(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" /> 询问商品
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => openOfferForProduct(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
                        >
                          <Handshake className="w-3.5 h-3.5" /> 发起开价
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmitOffer} className="space-y-4">
              {/* Product Selection */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  选择协商商品 *
                </label>
                {selectedProduct ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                    <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                      {selectedVariant?.image_url || selectedProduct.primary_image ? (
                        <img
                          src={selectedVariant?.image_url || selectedProduct.primary_image}
                          alt={selectedProduct.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 line-clamp-1">
                        {selectedProduct.name}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        商品原价：<strong className="text-slate-900">{formatMYR(originalUnitPrice)}</strong>
                        {' · '}当前库存：{availableStock} 件
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMode('catalog')}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0"
                    >
                      更换商品
                    </button>
                  </div>
                ) : (
                  <select
                    required
                    value={selectedProductId}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === e.target.value);
                      if (prod) {
                        openOfferForProduct(prod);
                      } else {
                        setSelectedProductId('');
                        setSelectedVariantId('');
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="">-- 请选择该店铺的在售商品 --</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}（原价 {formatMYR(p.price_myr)} · 库存 {p.stock_qty}）
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Variant Selector when product has variants */}
              {selectedProduct?.active_variants?.length > 0 && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    商品规格
                  </label>
                  <select
                    value={selectedVariantId}
                    onChange={(e) => {
                      const vid = e.target.value;
                      setSelectedVariantId(vid);
                      const vObj = selectedProduct.active_variants.find((v) => v.id === vid);
                      const nextOrig = Number(vObj?.price_myr ?? selectedProduct.price_myr ?? 0);
                      if (nextOrig > 0 && !offeredPrice) {
                        setOfferedPrice((Math.round(nextOrig * 0.9 * 100) / 100).toFixed(2));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="">默认规格（原价 {formatMYR(selectedProduct.price_myr)}）</option>
                    {selectedProduct.active_variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.option_name}: {v.option_value}（原价 {formatMYR(v.price_myr)} · 库存 {v.stock_qty}）
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Quantity & Offered Unit Price */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    采购数量 (件) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100000"
                    step="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="例如：100"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {QUICK_QTY_OPTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuantity(String(q))}
                        className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold transition ${
                          Number(quantity) === q
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {q}件
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {viewerSide === 'buyer' ? '期望单价 (RM / 件) *' : '优惠报价单价 (RM / 件) *'}
                  </label>
                  <input
                    type="number"
                    min="0.10"
                    max="999999.99"
                    step="0.01"
                    required
                    value={offeredPrice}
                    onChange={(e) => setOfferedPrice(e.target.value)}
                    placeholder="例如：45.00"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-brand-600"
                  />
                  {originalUnitPrice > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {QUICK_DISCOUNT_OPTIONS.map((opt) => {
                        const targetPrice = Math.max(
                          0.1,
                          Math.round(originalUnitPrice * opt.ratio * 100) / 100
                        );
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => setOfferedPrice(targetPrice.toFixed(2))}
                            className="px-2 py-0.5 rounded-lg border border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100 text-[11px] font-semibold"
                          >
                            {opt.label} ({targetPrice.toFixed(2)})
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Live Price Comparison Card */}
              {selectedProduct && summary.offeredUnit > 0 && (
                <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900">开价总览</span>
                    {summary.discountFoldLabel && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                        约 {summary.discountFoldLabel} · 省 {summary.discountPct}%
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-slate-700">
                    <div>
                      单价：
                      <span className="line-through text-slate-400 mr-1.5">
                        {formatMYR(summary.originalUnit)}
                      </span>
                      <strong className="text-brand-600 text-sm">
                        {formatMYR(summary.offeredUnit)}
                      </strong>
                      <span className="text-slate-500"> × {summary.quantity} 件</span>
                    </div>
                    <div className="text-right">
                      协商总价：
                      <strong className="text-emerald-800 text-base">
                        {formatMYR(summary.offeredTotal)}
                      </strong>
                    </div>
                  </div>
                  {summary.savingsTotal > 0 && (
                    <div className="text-[11px] text-emerald-700">
                      相比原总价 {formatMYR(summary.originalTotal)}，共立省{' '}
                      <strong>{formatMYR(summary.savingsTotal)}</strong>
                    </div>
                  )}
                  {availableStock > 0 && summary.quantity > availableStock && (
                    <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                      提示：当前店铺现货为 {availableStock} 件，若达成 {summary.quantity} 件大单协议，请确保商家在下单前补充库存。
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  协商留言（选填）
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={offerNote}
                  onChange={(e) => setOfferNote(e.target.value)}
                  placeholder={
                    viewerSide === 'buyer'
                      ? '例如：打算买100个，请问每个 RM 45 可以吗？'
                      : '例如：满100件给您专属批发价 RM 45/件，同意后可直接下单'
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedProduct}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
                >
                  <Handshake className="w-4 h-4" />
                  {submitting
                    ? '发送中...'
                    : viewerSide === 'buyer'
                      ? '发送开价给商家'
                      : '发送报价给买家'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
