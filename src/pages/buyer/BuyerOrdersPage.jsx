import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, ChevronRight, CreditCard } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchBuyerOrders } from '../../services/orderService.js';
import { supabase } from '../../lib/supabase.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function BuyerOrdersPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [paymentRefByOrderId, setPaymentRefByOrderId] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) return;
    Promise.all([
      fetchBuyerOrders(user.id),
      supabase
        ? supabase
            .from('payment_transactions')
            .select('payment_ref, order_ids, status')
            .eq('buyer_id', user.id)
        : Promise.resolve({ data: [] }),
    ])
      .then(([orderList, txRes]) => {
        setOrders(orderList);
        const map = {};
        (txRes.data || []).forEach((tx) => {
          (tx.order_ids || []).forEach((oid) => {
            map[oid] = tx.payment_ref;
          });
        });
        setPaymentRefByOrderId(map);
      })
      .finally(() => setLoading(false));
  }, [user?.id]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">我的订单记录</h2>
        <p className="text-xs text-slate-500">查看历史下单记录、运费与商家发货进度</p>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={Package}
          title="还没有购买记录"
          description="前往商城选购心仪好物吧。"
          action={
            <Link
              to="/products"
              className="px-4 py-2 rounded-xl bg-brand-500 text-white text-xs font-semibold"
            >
              去逛商城
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-slate-900">
                    订单号：{order.order_number}
                  </div>
                  <div className="text-xs text-slate-500">
                    店铺：{order.merchants?.store_name || '-'} · 下单时间：
                    {formatDateTimeMY(order.created_at)}
                  </div>
                </div>
                <StatusBadge value={order.order_status} type="order" />
              </div>

              <div className="space-y-1.5">
                {(order.order_items || []).map((item) => (
                  <div key={item.id} className="flex justify-between text-xs text-slate-700">
                    <span>
                      {item.product_name_snapshot} × {item.quantity}
                    </span>
                    <span className="font-semibold">{formatMYR(item.line_total_myr)}</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <div className="text-xs text-slate-500">
                  含运费 {formatMYR(order.shipping_fee_myr)} · 实付总额：
                  <strong className="text-sm text-brand-600 ml-1">
                    {formatMYR(order.total_myr)}
                  </strong>
                </div>
                <div className="flex items-center gap-3">
                  {order.order_status === 'pending' &&
                    order.payment_status === 'unpaid' &&
                    paymentRefByOrderId[order.id] && (
                      <Link
                        to={`/payment/${paymentRefByOrderId[order.id]}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold"
                      >
                        <CreditCard className="w-3.5 h-3.5" /> 前往付款
                      </Link>
                    )}
                  <Link
                    to={`/buyer/orders/${order.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    订单详情 <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
