import { useEffect, useState } from 'react';
import { Truck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchMerchantOrders,
  updateMerchantOrderStatus,
} from '../../services/merchantService.js';
import {
  MY_COURIERS,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
} from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function MerchantOrdersPage() {
  const { merchantInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [trackingDraft, setTrackingDraft] = useState({});

  const load = async () => {
    if (!merchantInfo?.id) return;
    setLoading(true);
    try {
      const data = await fetchMerchantOrders(merchantInfo.id);
      setOrders(data);
      const map = {};
      data.forEach((o) => {
        map[o.id] = {
          courier_name: o.courier_name || MY_COURIERS[0],
          tracking_number: o.tracking_number || '',
        };
      });
      setTrackingDraft(map);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const handleStatusChange = async (orderId, nextStatus) => {
    setError('');
    try {
      const draft = trackingDraft[orderId];
      await updateMerchantOrderStatus(merchantInfo.id, orderId, nextStatus, draft);
      await load();
    } catch (err) {
      setError(err.message || '更新订单状态失败');
    }
  };

  const handleShipWithTracking = async (orderId) => {
    setError('');
    try {
      const draft = trackingDraft[orderId];
      await updateMerchantOrderStatus(merchantInfo.id, orderId, 'shipped', draft);
      await load();
    } catch (err) {
      setError(err.message || '发货保存失败');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">店铺订单与物流发货管理</h2>
        <p className="text-xs text-slate-500">
          仅显示归属于本店的订单，支持按受控流转规则备货、填写物流运单号发货或合规取消退库存
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : orders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          暂无店铺订单
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const ship = order.shipping_snapshot || {};
            const draft = trackingDraft[order.id] || {
              courier_name: MY_COURIERS[0],
              tracking_number: '',
            };
            return (
              <div
                key={order.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{order.order_number}</div>
                    <div className="text-xs text-slate-500">
                      {formatDateTimeMY(order.created_at)} · 收件人：{ship.recipient_name} (
                      {ship.state})
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge value={order.order_status} type="order" />
                    <select
                      value={order.order_status}
                      disabled={order.order_status === 'cancelled' || order.order_status === 'delivered'}
                      onChange={(e) => handleStatusChange(order.id, e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white disabled:opacity-60"
                    >
                      {ORDER_STATUS_FLOW.filter(
                        (st) => st === order.order_status || ['processing', 'shipped', 'cancelled'].includes(st)
                      ).map((st) => (
                        <option key={st} value={st}>
                          设为：{ORDER_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-slate-700">
                  {(order.order_items || []).map((item) => (
                    <div key={item.id} className="flex justify-between">
                      <span>
                        {item.product_name_snapshot} × {item.quantity}
                      </span>
                      <span className="font-semibold">{formatMYR(item.line_total_myr)}</span>
                    </div>
                  ))}
                </div>

                {/* Courier & Tracking Dispatch Bar */}
                {order.order_status !== 'cancelled' && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex flex-wrap items-center gap-2 text-xs">
                    <Truck className="w-4 h-4 text-slate-500 shrink-0" />
                    <select
                      value={draft.courier_name}
                      onChange={(e) =>
                        setTrackingDraft({
                          ...trackingDraft,
                          [order.id]: { ...draft, courier_name: e.target.value },
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                    >
                      {MY_COURIERS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={draft.tracking_number}
                      onChange={(e) =>
                        setTrackingDraft({
                          ...trackingDraft,
                          [order.id]: { ...draft, tracking_number: e.target.value },
                        })
                      }
                      placeholder="输入运单号 (Tracking No.)"
                      className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => handleShipWithTracking(order.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                    >
                      {order.order_status === 'shipped' ? '更新运单' : '保存运单并发货'}
                    </button>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                  <span>
                    地址：{ship.address_line_1}, {ship.postcode} {ship.city}, {ship.state}
                  </span>
                  <span className="font-bold text-brand-600 text-sm">
                    总额：{formatMYR(order.total_myr)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
