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
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import {
  cancelBuyerOrderViaRpc,
  confirmBuyerDeliveryViaRpc,
  fetchBuyerOrderById,
} from '../../services/orderService.js';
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
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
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
      const [data, carrierList] = await Promise.all([
        fetchBuyerOrderById(user.id, id),
        fetchEnabledShippingCarriers().catch(() => []),
      ]);
      setOrder(data);
      setCarriers(carrierList);
      if (data?.total_myr != null) {
        setRmaAmount(String(data.total_myr));
      }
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
    setActionLoading(true);
    try {
      for (const item of order.order_items || []) {
        if (!item.product_id) continue;
        await addToCart(
          {
            id: item.product_id,
            name: item.product_name_snapshot,
            price_myr: item.unit_price_myr,
            merchant_id: order.merchant_id,
            merchants: order.merchants,
          },
          item.quantity
        );
      }
      navigate('/cart');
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
    setActionLoading(true);
    try {
      await submitAfterSalesRequest({
        orderId: order.id,
        requestType: rmaType,
        reason: rmaReason,
        description: rmaDesc,
        requestedAmountMYR: rmaType === 'exchange' ? 0 : Number(rmaAmount || order.total_myr),
        evidenceUrls: rmaEvidence,
      });
      navigate('/buyer/after-sales');
    } catch (err) {
      setError(err.message || '提交售后申请失败');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <Link
          to="/buyer/orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" /> 返回我的订单
        </Link>
        <StatusBadge value={order.order_status} type="order" />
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
              {order.payment_method?.toUpperCase()}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Store className="w-4 h-4 text-brand-500" />
            <span>{order.merchants?.store_name}</span>
          </div>
        </div>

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
            {ship.address_line_1}, {ship.postcode} {ship.city}, {ship.state}, Malaysia
          </div>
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
                    <div className="text-slate-500 mt-0.5">
                      单价 {formatMYR(item.unit_price_myr)} × {item.quantity}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-slate-900">
                      {formatMYR(item.line_total_myr)}
                    </span>
                    {order.order_status !== 'cancelled' && (
                      <Link
                        to={`/products/${productSlug}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 font-semibold transition"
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
          <div className="flex flex-wrap gap-2">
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 text-amber-700 hover:bg-amber-50 text-xs font-semibold transition"
              >
                <ShieldAlert className="w-4 h-4" /> {showRma ? '收起售后表单' : '申请售后 / 退换货'}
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
            <div className="font-bold text-slate-900 text-sm">提交售后 / 退换货申请</div>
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
              rows={2}
              value={rmaDesc}
              onChange={(e) => setRmaDesc(e.target.value)}
              placeholder="请详细描述商品问题或退换说明..."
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
                {actionLoading ? '提交中...' : '确认提交售后申请'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
