import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Store, Truck, CheckCircle2, XCircle, Star } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  cancelBuyerOrderViaRpc,
  confirmBuyerDeliveryViaRpc,
  fetchBuyerOrderById,
} from '../../services/orderService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function BuyerOrderDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');

  const loadOrder = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const data = await fetchBuyerOrderById(user.id, id);
      setOrder(data);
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
      </div>
    </div>
  );
}
