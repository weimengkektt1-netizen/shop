import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchMerchantOrders,
  updateMerchantOrderStatus,
} from '../../services/merchantService.js';
import { ORDER_STATUS_FLOW, ORDER_STATUS_LABELS } from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function MerchantOrdersPage() {
  const { merchantInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!merchantInfo?.id) return;
    setLoading(true);
    try {
      const data = await fetchMerchantOrders(merchantInfo.id);
      setOrders(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const handleStatusChange = async (orderId, nextStatus) => {
    await updateMerchantOrderStatus(merchantInfo.id, orderId, nextStatus);
    await load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">店铺订单处理</h2>
        <p className="text-xs text-slate-500">仅显示归属于本店的订单，可在此更新备货与发货状态</p>
      </div>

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
            return (
              <div
                key={order.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {order.order_number}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatDateTimeMY(order.created_at)} · 收件人：{ship.recipient_name} (
                      {ship.state})
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge value={order.order_status} type="order" />
                    <select
                      value={order.order_status}
                      onChange={(e) => handleStatusChange(order.id, e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                    >
                      {ORDER_STATUS_FLOW.map((st) => (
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

                <div className="pt-2 border-t border-slate-100 flex justify-between text-xs text-slate-500">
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
