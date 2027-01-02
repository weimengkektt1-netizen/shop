import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Search,
  Store,
  Tag,
  Package,
  Send,
  Handshake,
  ArrowLeft,
  ShieldCheck,
  Wallet,
  MapPin,
  AlertTriangle,
} from 'lucide-react';
import { fetchMerchantStoreProductsForChat } from '../../services/supportService.js';
import { fetchMyWallet } from '../../services/walletService.js';
import { fetchBuyerAddresses } from '../../services/buyerService.js';
import { calculateOfferSummary } from '../../lib/chatProductCard.js';
import { formatMYR, isValidMalaysiaPostcode } from '../../lib/formatters.js';

const QUICK_QTY_OPTIONS = [10, 30, 50, 100, 200];
const QUICK_DISCOUNT_OPTIONS = [
  { label: '95折', ratio: 0.95 },
  { label: '9折', ratio: 0.9 },
  { label: '85折', ratio: 0.85 },
  { label: '8折', ratio: 0.8 },
  { label: '7折', ratio: 0.7 },
];

const EMPTY_TEMP_ADDRESS = {
  recipient_name: '',
  phone: '',
  address_line_1: '',
  address_line_2: '',
  postcode: '',
  city: '',
  state: '',
};

export default function StoreCatalogOfferModal({
  open,
  onClose,
  merchantId,
  storeName = '当前店铺',
  viewerSide = 'buyer',
  buyerUserId = null,
  initialMode = 'catalog',
  initialProductId = '',
  initialVariantId = '',
  initialQuantity = '',
  initialPrice = '',
  payEscrowOffer = null,
  onSendProductInquiry,
  onSubmitOffer,
  onPayEscrowOffer,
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
  const [walletBalance, setWalletBalance] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [useTempAddress, setUseTempAddress] = useState(false);
  const [tempAddress, setTempAddress] = useState(EMPTY_TEMP_ADDRESS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(payEscrowOffer ? 'pay_escrow' : initialMode || 'catalog');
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
  }, [
    open,
    payEscrowOffer,
    initialMode,
    initialProductId,
    initialVariantId,
    initialQuantity,
    initialPrice,
    viewerSide,
  ]);

  // Load merchant's active products
  useEffect(() => {
    if (!open || !merchantId || payEscrowOffer) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchMerchantStoreProductsForChat(merchantId)
      .then((list) => {
        if (!cancelled) setProducts(list);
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
  }, [open, merchantId, payEscrowOffer]);

  // Load buyer wallet & shipping addresses when buyer is funding an offer
  useEffect(() => {
    if (!open || viewerSide !== 'buyer' || !buyerUserId) return;
    let cancelled = false;
    Promise.all([
      fetchMyWallet(buyerUserId).catch(() => null),
      fetchBuyerAddresses(buyerUserId).catch(() => []),
    ]).then(([w, addrList]) => {
      if (cancelled) return;
      setWalletBalance(Number(w?.balance_myr || 0));
      const list = addrList || [];
      setAddresses(list);
      if (list.length > 0) {
        const def = list.find((a) => a.is_default) || list[0];
        setSelectedAddressId(def.id);
        setUseTempAddress(false);
      } else {
        setSelectedAddressId('');
        setUseTempAddress(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, viewerSide, buyerUserId]);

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

  const payEscrowSummary = useMemo(() => {
    if (!payEscrowOffer) return null;
    return calculateOfferSummary(
      payEscrowOffer.original_unit_price_myr,
      payEscrowOffer.offered_unit_price_myr,
      payEscrowOffer.quantity
    );
  }, [payEscrowOffer]);

  if (!open) return null;

  const requiredEscrowMYR =
    mode === 'pay_escrow'
      ? payEscrowSummary?.offeredTotal || 0
      : viewerSide === 'buyer'
        ? summary.offeredTotal
        : 0;
  const hasInsufficientWallet =
    viewerSide === 'buyer' &&
    walletBalance !== null &&
    requiredEscrowMYR > 0 &&
    walletBalance < requiredEscrowMYR;

  const merchantStockShort =
    viewerSide === 'merchant' &&
    mode === 'offer' &&
    Boolean(selectedProduct) &&
    Number(quantity) > availableStock;

  const resolveBuyerShippingPayload = () => {
    if (useTempAddress || addresses.length === 0) {
      if (
        !tempAddress.recipient_name.trim() ||
        !tempAddress.phone.trim() ||
        !tempAddress.address_line_1.trim() ||
        !tempAddress.city.trim() ||
        !isValidMalaysiaPostcode(tempAddress.postcode)
      ) {
        return { error: '请完整填写收货信息（含 5 位数字邮编）后再预付冻结。' };
      }
      return {
        addressId: null,
        shippingSnapshot: {
          recipient_name: tempAddress.recipient_name.trim(),
          phone: tempAddress.phone.trim(),
          address_line_1: tempAddress.address_line_1.trim(),
          address_line_2: tempAddress.address_line_2.trim(),
          postcode: tempAddress.postcode.trim(),
          city: tempAddress.city.trim(),
          state: '',
        },
      };
    }

    const picked = addresses.find((a) => a.id === selectedAddressId) || addresses[0];
    if (!picked) {
      return { error: '请先选择或填写一个收货地址。' };
    }
    return {
      addressId: picked.id,
      shippingSnapshot: {
        recipient_name: picked.recipient_name || '',
        phone: picked.phone || '',
        address_line_1: picked.address_line_1 || '',
        address_line_2: picked.address_line_2 || '',
        postcode: picked.postcode || '',
        city: picked.city || '',
        state: picked.state || '',
      },
    };
  };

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
    if (merchantStockShort) {
      setError(`当前店铺现货库存不足（仅剩 ${availableStock} 件），请先补货后再发起该数量报价。`);
      return;
    }

    let addressPayload = { addressId: null, shippingSnapshot: {} };
    if (viewerSide === 'buyer') {
      if (hasInsufficientWallet) {
        setError(`钱包可用余额不足（需预付冻结 ${formatMYR(summary.offeredTotal)}），请先前往钱包充值。`);
        return;
      }
      addressPayload = resolveBuyerShippingPayload();
      if (addressPayload.error) {
        setError(addressPayload.error);
        return;
      }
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
        addressId: addressPayload.addressId,
        shippingSnapshot: addressPayload.shippingSnapshot,
      });
      onClose();
    } catch (err) {
      setError(err.message || '发起开价失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPayEscrow = async (e) => {
    e.preventDefault();
    if (!payEscrowOffer || !onPayEscrowOffer) return;
    if (hasInsufficientWallet) {
      setError(
        `钱包可用余额不足（当前 ${formatMYR(walletBalance)}，需预付冻结 ${formatMYR(payEscrowSummary?.offeredTotal || 0)}），请先充值。`
      );
      return;
    }
    const addressPayload = resolveBuyerShippingPayload();
    if (addressPayload.error) {
      setError(addressPayload.error);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onPayEscrowOffer({
        offerId: payEscrowOffer.id,
        addressId: addressPayload.addressId,
        shippingSnapshot: addressPayload.shippingSnapshot,
      });
      onClose();
    } catch (err) {
      setError(err.message || '预付冻结失败');
    } finally {
      setSubmitting(false);
    }
  };

  const renderBuyerEscrowSection = (escrowAmount) => (
    <div className="space-y-3 pt-1">
      {/* Wallet Balance & Escrow Rule */}
      <div
        className={`p-3.5 rounded-xl border space-y-1.5 ${
          hasInsufficientWallet
            ? 'bg-rose-50 border-rose-200 text-rose-900'
            : 'bg-sky-50/80 border-sky-200 text-sky-900'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold">
            <Wallet className="w-3.5 h-3.5 shrink-0" />
            钱包可用余额：{walletBalance === null ? '读取中...' : formatMYR(walletBalance)}
          </span>
          <span className="font-bold">
            需预付冻结：{formatMYR(escrowAmount)}
          </span>
        </div>
        {hasInsufficientWallet ? (
          <div className="text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span>可用余额不足，无法预付冻结此协商订货金额。</span>
            <Link
              to="/buyer/wallet"
              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700"
            >
              前往充值
            </Link>
          </div>
        ) : (
          <div className="text-[11px] leading-relaxed flex items-start gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
            <span>
              <strong>平台担保冻结规则：</strong>
              提交后将先从钱包扣除并由平台冻结 {formatMYR(escrowAmount)}；商家需具备充足现货库存方可同意接单，确认接单后自动生成订单并在您<strong>确认收货后</strong>才下放货款；若商家不同意或您撤回开价，冻结资金将<strong>立即全额退回钱包</strong>。
            </span>
          </div>
        )}
      </div>

      {/* Buyer Shipping Address Picker */}
      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-slate-800 inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-brand-500" /> 收货地址（商家接单后自动用于发货）*
          </span>
          {addresses.length > 0 && (
            <button
              type="button"
              onClick={() => setUseTempAddress((v) => !v)}
              className="text-[11px] font-semibold text-brand-600 hover:underline"
            >
              {useTempAddress ? '选择已保存地址' : '+ 填写其他地址'}
            </button>
          )}
        </div>

        {!useTempAddress && addresses.length > 0 ? (
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {addresses.map((addr) => (
              <label
                key={addr.id}
                className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
                  selectedAddressId === addr.id
                    ? 'bg-white border-brand-500 ring-1 ring-brand-500/20'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="offerAddressId"
                  checked={selectedAddressId === addr.id}
                  onChange={() => setSelectedAddressId(addr.id)}
                  className="mt-0.5 text-brand-500"
                />
                <div className="text-[11px] text-slate-700 min-w-0">
                  <div className="font-bold text-slate-900">
                    {addr.recipient_name} · {addr.phone}
                  </div>
                  <div className="truncate">
                    {[
                      addr.address_line_1,
                      addr.address_line_2,
                      [addr.postcode, addr.city].filter(Boolean).join(' '),
                      addr.state,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                </div>
              </label>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              name="recipient_name"
              autoComplete="name"
              required
              placeholder="收件人姓名 *"
              value={tempAddress.recipient_name}
              onChange={(e) =>
                setTempAddress((prev) => ({ ...prev, recipient_name: e.target.value }))
              }
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
            <input
              type="tel"
              name="phone"
              autoComplete="tel"
              inputMode="tel"
              required
              placeholder="联系电话 *"
              value={tempAddress.phone}
              onChange={(e) =>
                setTempAddress((prev) => ({ ...prev, phone: e.target.value }))
              }
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
            <input
              type="text"
              name="address_line_1"
              autoComplete="address-line1"
              required
              placeholder="详细地址 1 *"
              value={tempAddress.address_line_1}
              onChange={(e) =>
                setTempAddress((prev) => ({ ...prev, address_line_1: e.target.value }))
              }
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
            <input
              type="text"
              name="address_line_2"
              autoComplete="address-line2"
              placeholder="详细地址 2（选填）"
              value={tempAddress.address_line_2}
              onChange={(e) =>
                setTempAddress((prev) => ({ ...prev, address_line_2: e.target.value }))
              }
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
            <input
              type="text"
              name="postcode"
              autoComplete="postal-code"
              inputMode="numeric"
              required
              maxLength={5}
              placeholder="邮编 (5位数字) *"
              value={tempAddress.postcode}
              onChange={(e) =>
                setTempAddress((prev) => ({ ...prev, postcode: e.target.value }))
              }
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
            <input
              type="text"
              name="city"
              autoComplete="address-level2"
              required
              placeholder="城市 *"
              value={tempAddress.city}
              onChange={(e) =>
                setTempAddress((prev) => ({ ...prev, city: e.target.value }))
              }
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl overflow-hidden text-xs">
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
                {mode === 'pay_escrow' ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>预付并由平台冻结协商货款</span>
                  </>
                ) : mode === 'catalog' ? (
                  <>
                    <Store className="w-4 h-4 text-brand-500 shrink-0" />
                    <span>{storeName} · 店铺在售商品</span>
                  </>
                ) : (
                  <>
                    <Handshake className="w-4 h-4 text-brand-500 shrink-0" />
                    <span>{viewerSide === 'buyer' ? '预付冻结并向商家开价' : '向买家发送优惠报价'}</span>
                  </>
                )}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {mode === 'pay_escrow'
                  ? '先由平台冻结订货金额，待商家确认库存接单并收货完成后放款；拒绝则立即原路退回'
                  : mode === 'catalog'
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

        {/* Mode Switch Tabs (hidden during pay_escrow) */}
        {mode !== 'pay_escrow' && (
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
        )}

        {error && (
          <div className="mx-5 mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          {mode === 'pay_escrow' && payEscrowOffer && payEscrowSummary ? (
            <form onSubmit={handleConfirmPayEscrow} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1.5">
                <div className="font-bold text-slate-900 text-sm">
                  {payEscrowOffer.product_name_snapshot}
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-slate-700">
                  <div>
                    协商单价：
                    <span className="line-through text-slate-400 mr-1.5">
                      {formatMYR(payEscrowSummary.originalUnit)}
                    </span>
                    <strong className="text-brand-600 text-sm">
                      {formatMYR(payEscrowSummary.offeredUnit)}
                    </strong>
                    <span> × {payEscrowSummary.quantity} 件</span>
                  </div>
                  <div>
                    需冻结订货总价：
                    <strong className="text-emerald-800 text-base">
                      {formatMYR(payEscrowSummary.offeredTotal)}
                    </strong>
                  </div>
                </div>
              </div>

              {renderBuyerEscrowSection(payEscrowSummary.offeredTotal)}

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
                  disabled={submitting || hasInsufficientWallet}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {submitting
                    ? '冻结处理中...'
                    : `确认支付并冻结 ${formatMYR(payEscrowSummary.offeredTotal)}`}
                </button>
              </div>
            </form>
          ) : loading ? (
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
                        {' · '}当前库存：<strong className="text-slate-900">{availableStock} 件</strong>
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

              {/* Variant Selector */}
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
                    <span className="font-bold text-emerald-900">协商总价预览</span>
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
                      协商订货总价：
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
                </div>
              )}

              {/* Merchant Stock Check Warning */}
              {merchantStockShort && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    店铺当前现货库存不足（仅剩 <strong>{availableStock}</strong> 件，报价数量为{' '}
                    <strong>{quantity}</strong> 件）。请先前往选品库补充库存，再发起该数量报价。
                  </span>
                </div>
              )}

              {viewerSide === 'merchant' && !merchantStockShort && (
                <div className="p-3 rounded-xl bg-sky-50/80 border border-sky-200 text-sky-900 text-[11px] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <span>
                    发出报价后，买家需先支付并由平台冻结订货金额，再由您校验库存点击「同意接单」生成托管订单；资金将在买家确认收货后下放至您的收益钱包。
                  </span>
                </div>
              )}

              {viewerSide === 'buyer' &&
                selectedProduct &&
                summary.offeredTotal > 0 &&
                renderBuyerEscrowSection(summary.offeredTotal)}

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
                      ? '例如：打算买100个，先预付冻结 RM 4500，请问可以接单吗？'
                      : '例如：满100件给您专属批发价 RM 45/件，预付冻结后立即为您锁货接单'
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
                  disabled={
                    submitting ||
                    !selectedProduct ||
                    hasInsufficientWallet ||
                    merchantStockShort
                  }
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
                >
                  <Handshake className="w-4 h-4" />
                  {submitting
                    ? '处理中...'
                    : viewerSide === 'buyer'
                      ? `预付冻结 ${formatMYR(summary.offeredTotal)} 发起开价`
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
