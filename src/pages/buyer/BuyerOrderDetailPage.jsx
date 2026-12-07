import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Store } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchBuyerOrderById } from '../../services/orderService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function BuyerOrderDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) return;
    fetchBuyerOrderById(user.id, id)
      .then(setOrder)
      .finally(() => setLoading(false));
  }, [user?.id, id]);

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

      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5">
        <div className="flex flex-wrap justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              订单号：{order.order_number}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              下单时间：{formatDateTimeMY(order.created_at)} · 支付方式：{order.payment_method?.toUpperCase()}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Store className="w-4 h-4 text-brand-500" />
            <span>{order.merchants?.store_name}</span>
          </div>
        </div>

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
            {(order.order_items || []).map((item) => (
              <div key={item.id} className="p-3.5 flex justify-between items-center text-xs">
                <div>
                  <div className="font-semibold text-slate-900">{item.product_name_snapshot}</div>
                  <div className="text-slate-500 mt-0.5">
                    单价 {formatMYR(item.unit_price_myr)} × {item.quantity}
                  </div>
                </div>
                <div className="font-bold text-slate-900">{formatMYR(item.line_total_myr)}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs text-right">
          <div className="text-slate-600">商品小计：{formatMYR(order.subtotal_myr)}</div>
          <div className="text-slate-600">运费：{formatMYR(order.shipping_fee_myr)}</div>
          <div className="text-base font-extrabold text-brand-600">
            实付总额：{formatMYR(order.total_myr)}
          </div>
        </div>
      </div>
    </div>
  );
}
