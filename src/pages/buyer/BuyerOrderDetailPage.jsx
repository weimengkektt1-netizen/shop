import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  MapPin,
  Store,
  Truck,
  CheckCircle2,
  XCircle,
  Star,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
  ImagePlus,
  CreditCard,
  Printer,
  MessageCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import {
  cancelBuyerOrderViaRpc,
  confirmBuyerDeliveryViaRpc,
  fetchBuyerOrderById,
  fetchPaymentTransactionForOrder,
} from '../../services/orderService.js';
import { PAYMENT_STATUS_LABELS } from '../../lib/constants.js';
import {
  AFTER_SALES_REASONS,
  AFTER_SALES_TYPE_LABELS,
  submitAfterSalesRequest,
  uploadAfterSalesEvidence,
} from '../../services/afterSalesService.js';
import {
  buildCarrierTrackingUrl,
  fetchEnabledShippingCarriers,
} from '../../services/logisticsService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function BuyerOrderDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { addToCart } = useCart();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [paymentTx, setPaymentTx] = useState(null);
  const [carriers, setCarriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [showRma, setShowRma] = useState(false);
  const [rmaType, setRmaType] = useState('refund_only');
  const [rmaReason, setRmaReason] = useState(AFTER_SALES_REASONS[0]);
  const [rmaDesc, setRmaDesc] = useState('');
  const [rmaAmount, setRmaAmount] = useState('');
  const [rmaEvidence, setRmaEvidence] = useState([]);
  const [uploadingRma, setUploadingRma] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [data, carrierList, txRow] = await Promise.all([
        fetchBuyerOrderById(user.id, id),
        fetchEnabledShippingCarriers().catch(() => []),
        fetchPaymentTransactionForOrder(id).catch(() => null),
      ]);
      setOrder(data);
      setCarriers(carrierList);
      setPaymentTx(txRow);
      if (data?.total_myr != null) {
        setRmaAmount(String(data.total_myr));
      }
    } catch (err) {
      setError(err.message || '加载订单详情失败');
    } finally {
      setLoading(false);
    }
  }, [user?.id, id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const handleCancelOrder = async () => {
    if (!window.confirm('确定要取消此订单吗？取消后商品库存将自动退回。')) return;
    setError('');
    setActionLoading(true);
    try {
      await cancelBuyerOrderViaRpc(order.id);
      await loadOrder();
    } catch (err) {
      setError(err.message || '取消订单失败');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmDelivery = async () => {
    if (!window.confirm('确认已收到包裹并验收无误吗？')) return;
    setError('');
    setActionLoading(true);
    try {
      await confirmBuyerDeliveryViaRpc(order.id);
      await loadOrder();
    } catch (err) {
      setError(err.message || '确认收货失败');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  if (!order) {
    return (
      <EmptyState
        title="未找到该订单"
        description="您只能查看自己账号名下的订单。"
        action={
          <Link to="/buyer/orders" className="text-xs font-semibold text-brand-600">
            返回订单列表
          </Link>
        }
      />
    );
  }

  const ship = order.shipping_snapshot || {};
  const canCancel = ['pending', 'paid'].includes(order.order_status);
  const canConfirm = order.order_status === 'shipped';
  const canAfterSales = ['paid', 'processing', 'shipped', 'delivered'].includes(
    order.order_status
  );
  const matchedCarrier = carriers.find(
    (c) => c.code === order.courier_code || c.name === order.courier_name
  );
  const trackingUrl = buildCarrierTrackingUrl(matchedCarrier, order.tracking_number);

  const handleReorder = async () => {
    setError('');
    setActionLoading(true);
    let addedCount = 0;
    try {
      for (const item of order.order_items || []) {
        if (!item.product_id) continue;
        try {
          const variantObj = item.variant_id
            ? {
                id: item.variant_id,
                option_name: (item.variant_label || '').split(':')[0] || '规格',
                option_value:
                  (item.variant_label || '').split(':').slice(1).join(':').trim() ||
                  item.variant_label ||
                  '',
                price_myr: item.unit_price_myr,
              }
            : null;
          await addToCart(
            {
              id: item.product_id,
              name: item.product_name_snapshot,
              price_myr: item.unit_price_myr,
              merchant_id: order.merchant_id,
              merchants: order.merchants,
            },
            item.quantity,
            variantObj
          );
          addedCount += 1;
        } catch {
          // skip unavailable items
        }
      }
      if (addedCount > 0) {
        navigate('/cart');
      } else {
        setError('原订单商品当前可能已下架或库存不足，无法重新加入购物车。');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleUploadEvidence = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingRma(true);
    setError('');
    try {
      const url = await uploadAfterSalesEvidence(user.id, file);
      setRmaEvidence((prev) => [...prev, url]);
    } catch (err) {
      setError(err.message || '凭证图片上传失败');
    } finally {
      setUploadingRma(false);
      e.target.value = '';
    }
  };

  const handleSubmitRma = async (e) => {
    e.preventDefault();
    setError('');
    if (rmaDesc.trim().length < 2) {
      setError('请填写具体的申请退款 / 售后理由，以便管理员审核。');
      return;
    }
    setActionLoading(true);
    try {
      await submitAfterSalesRequest({
        orderId: order.id,
        requestType: rmaType,
        reason: rmaReason,
        description: rmaDesc.trim(),
        requestedAmountMYR: rmaType === 'exchange' ? 0 : Number(rmaAmount || order.total_myr),
        evidenceUrls: rmaEvidence,
        directToAdmin: true,
      });
      navigate('/buyer/after-sales');
    } catch (err) {
      setError(err.message || '提交退款/售后申请失败');
    } finally {
      setActionLoading(false);
    }
  };

  const timelineSteps = [
    { key: 'pending', label: '提交订单', time: order.created_at },
    { key: 'paid', label: '付款完成', time: null },
    { key: 'processing', label: '商家备货', time: null },
    { key: 'shipped', label: '物流发货', time: order.shipped_at },
    { key: 'delivered', label: '确认收货', time: order.delivered_at },
  ];
  const stepOrder = ['pending', 'paid', 'processing', 'shipped', 'delivered'];
  const currentStepIdx = stepOrder.indexOf(order.order_status);
  const canPayNow =
    order.order_status === 'pending' &&
    order.payment_status === 'unpaid' &&
    paymentTx?.payment_ref &&
    paymentTx?.status !== 'expired' &&
    paymentTx?.status !== 'paid';

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          to="/buyer/orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" /> 返回我的订单
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <Printer className="w-3.5 h-3.5" /> {t('printReceipt')}
          </button>
          <StatusBadge value={order.order_status} type="order" />
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5">
        <div className="flex flex-wrap justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              订单号：{order.order_number}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              下单时间：{formatDateTimeMY(order.created_at)} · 支付方式：
              {order.payment_method?.toUpperCase()} · 支付状态：
              <strong>{PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Store className="w-4 h-4 text-brand-500" />
            {order.merchants?.slug ? (
              <Link to={`/stores/${order.merchants.slug}`} className="font-semibold hover:text-brand-600">
                {order.merchants?.store_name}
              </Link>
            ) : (
              <span>{order.merchants?.store_name}</span>
            )}
            {order.merchant_id && (
              <Link
                to={`/buyer/support?merchantId=${order.merchant_id}`}
                className="ml-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-brand-50 hover:text-brand-700 text-slate-700 font-semibold print:hidden"
              >
                <MessageCircle className="w-3.5 h-3.5" /> {t('contactMerchant')}
              </Link>
            )}
          </div>
        </div>

        {/* Visual Order Progress Timeline */}
        {currentStepIdx >= 0 && (
          <div className="grid grid-cols-5 gap-2 py-2">
            {timelineSteps.map((st, idx) => {
              const reached = idx <= currentStepIdx;
              return (
                <div key={st.key} className="text-center space-y-1">
                  <div
                    className={`h-1.5 rounded-full ${
                      reached ? 'bg-brand-500' : 'bg-slate-200'
                    }`}
                  />
                  <div
                    className={`text-[11px] font-semibold ${
                      reached ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {st.label}
                  </div>
                  {st.time && (
                    <div className="text-[10px] text-slate-400">
                      {new Date(st.time).toLocaleDateString('zh-MY')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {order.admin_audit_note && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
            <strong>平台审核备注：</strong>
            {order.admin_audit_note}
          </div>
        )}

        {/* Tracking Info */}
        {(order.courier_name || order.tracking_number) && (
          <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-indigo-900">
              <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <div className="font-bold">
                  物流配送：{order.courier_name || '标准快递'} · 运单号：
                  <span className="font-mono ml-1">{order.tracking_number || '-'}</span>
                </div>
                {order.shipped_at && (
                  <div className="text-indigo-700 mt-0.5">
                    发货时间：{formatDateTimeMY(order.shipped_at)}
                  </div>
                )}
              </div>
            </div>
            {trackingUrl && (
              <a
                href={trackingUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
              >
                官方物流查询 <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1 text-xs">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-brand-500" />
            收货地址快照
          </div>
          <div className="text-slate-700">
            {ship.recipient_name} · {ship.phone}
          </div>
          <div className="text-slate-600">
            {[
              ship.address_line_1,
              ship.address_line_2,
              [ship.postcode, ship.city].filter(Boolean).join(' '),
              ship.state,
            ]
              .filter(Boolean)
              .join(', ')}
          </div>
          {order.notes && (
            <div className="text-slate-500 pt-1 border-t border-slate-200/70">
              买家留言：{order.notes}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-slate-900">商品清单</h3>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {(order.order_items || []).map((item) => {
              const productSlug = item.products?.slug || item.product_id;
              return (
                <div
                  key={item.id}
                  className="p-3.5 flex flex-wrap justify-between items-center gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {item.product_name_snapshot}
                    </div>
                    {item.variant_label && (
                      <div className="text-[11px] text-brand-700 mt-0.5">{item.variant_label}</div>
                    )}
                    <div className="text-slate-500 mt-0.5">
                      单价 {formatMYR(item.unit_price_myr)} × {item.quantity}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-slate-900">
                      {formatMYR(item.line_total_myr)}
                    </span>
                    {!['cancelled', 'pending'].includes(order.order_status) && (
                      <Link
                        to={`/products/${productSlug}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 font-semibold transition print:hidden"
                      >
                        <Star className="w-3 h-3" /> 去评价
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex flex-wrap gap-2 print:hidden">
            {canPayNow && (
              <Link
                to={`/payment/${paymentTx.payment_ref}`}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
              >
                <CreditCard className="w-4 h-4" /> {t('payNowBtn')}
              </Link>
            )}
            {canCancel && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleCancelOrder}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold transition"
              >
                <XCircle className="w-4 h-4" /> 取消订单
              </button>
            )}
            {canConfirm && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleConfirmDelivery}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
              >
                <CheckCircle2 className="w-4 h-4" /> 确认收货
              </button>
            )}
            <button
              type="button"
              disabled={actionLoading}
              onClick={handleReorder}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition"
            >
              <RotateCcw className="w-4 h-4" /> 重新购买
            </button>
            {canAfterSales && (
              <button
                type="button"
                onClick={() => setShowRma((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50/70 text-amber-800 hover:bg-amber-100 text-xs font-semibold transition"
              >
                <ShieldAlert className="w-4 h-4" /> {showRma ? '收起退款表单' : '申请退款 / 售后'}
              </button>
            )}
          </div>

          <div className="space-y-1 text-xs text-right">
            <div className="text-slate-600">商品小计：{formatMYR(order.subtotal_myr)}</div>
            {Number(order.discount_myr || 0) > 0 && (
              <div className="text-emerald-600">
                优惠券抵扣 ({order.voucher_code})：-{formatMYR(order.discount_myr)}
              </div>
            )}
            <div className="text-slate-600">运费：{formatMYR(order.shipping_fee_myr)}</div>
            <div className="text-base font-extrabold text-brand-600">
              实付总额：{formatMYR(order.total_myr)}
            </div>
          </div>
        </div>

        {showRma && canAfterSales && (
          <form
            onSubmit={handleSubmitRma}
            className="p-5 rounded-2xl bg-amber-50/50 border border-amber-200 space-y-3 text-xs"
          >
            <div className="font-bold text-slate-900 text-sm">
              申请退款 / 售后（提交后由平台管理员审核）
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">售后类型</label>
                <select
                  value={rmaType}
                  onChange={(e) => setRmaType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  {Object.entries(AFTER_SALES_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">申请原因</label>
                <select
                  value={rmaReason}
                  onChange={(e) => setRmaReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  {AFTER_SALES_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              {rmaType !== 'exchange' && (
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    申请退款金额 (上限 {formatMYR(order.total_myr)})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={order.total_myr}
                    required
                    value={rmaAmount}
                    onChange={(e) => setRmaAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  />
                </div>
              )}
            </div>
            <textarea
              rows={3}
              required
              value={rmaDesc}
              onChange={(e) => setRmaDesc(e.target.value)}
              placeholder="请填写具体的退款/售后理由（必填，供管理员审核）..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer font-semibold">
                  <ImagePlus className="w-3.5 h-3.5" />
                  {uploadingRma ? '上传中...' : '上传凭证图片'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadEvidence}
                    disabled={uploadingRma}
                    className="hidden"
                  />
                </label>
                {rmaEvidence.map((u, i) => (
                  <img key={i} src={u} alt="" className="w-8 h-8 rounded object-cover border" />
                ))}
              </div>
              <button
                type="submit"
                disabled={actionLoading || uploadingRma}
                className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
              >
                {actionLoading ? '提交中...' : '提交给管理员审核'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
