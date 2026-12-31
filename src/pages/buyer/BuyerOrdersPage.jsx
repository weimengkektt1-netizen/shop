import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Package,
  ChevronRight,
  CreditCard,
  Search,
  RotateCcw,
  ShieldAlert,
  Clock,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { fetchBuyerOrders } from '../../services/orderService.js';
import { AFTER_SALES_STATUS_LABELS, fetchBuyerAfterSales } from '../../services/afterSalesService.js';
import { supabase } from '../../lib/supabase.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import BuyerRefundRequestModal from '../../components/buyer/BuyerRefundRequestModal.jsx';

export default function BuyerOrdersPage() {
  const { user } = useAuth();
  const { addToCart } = useCart();
  const { t, orderStatusLabel } = useLanguage();
  const ORDER_TABS = [
    { key: 'all', label: t('ordersTitle') },
    { key: 'pending', label: orderStatusLabel('pending') },
    { key: 'paid_prep', label: `${orderStatusLabel('paid')} / ${orderStatusLabel('processing')}` },
    { key: 'shipped', label: orderStatusLabel('shipped') },
    { key: 'delivered', label: orderStatusLabel('delivered') },
    { key: 'refunded', label: orderStatusLabel('refunded') },
    { key: 'cancelled', label: orderStatusLabel('cancelled') },
  ];
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [paymentRefByOrderId, setPaymentRefByOrderId] = useState({});
  const [afterSalesByOrderId, setAfterSalesByOrderId] = useState({});
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [reorderingId, setReorderingId] = useState(null);
  const [refundTargetOrder, setRefundTargetOrder] = useState(null);
  const [notice, setNotice] = useState('');

  const loadOrders = useCallback(() => {
    if (!user?.id) return;
    Promise.all([
      fetchBuyerOrders(user.id),
      fetchBuyerAfterSales(user.id).catch(() => []),
      supabase
        ? supabase
            .from('payment_transactions')
            .select('payment_ref, order_ids, status, created_at')
            .eq('buyer_id', user.id)
            .order('created_at', { ascending: true })
        : Promise.resolve({ data: [] }),
    ])
      .then(([orderList, rmaList, txRes]) => {
        setOrders(orderList);
        const rmaMap = {};
        (rmaList || []).forEach((r) => {
          if (r.order_id && !rmaMap[r.order_id]) {
            rmaMap[r.order_id] = r;
          }
        });
        setAfterSalesByOrderId(rmaMap);

        const map = {};
        (txRes.data || []).forEach((tx) => {
          if (tx.status === 'expired' || tx.status === 'refunded') return;
          (tx.order_ids || []).forEach((oid) => {
            map[oid] = tx.payment_ref;
          });
        });
        setPaymentRefByOrderId(map);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user?.id]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusTab === 'paid_prep') {
        if (!['paid', 'processing'].includes(o.order_status)) return false;
      } else if (statusTab !== 'all' && o.order_status !== statusTab) {
        return false;
      }
      if (!q) return true;
      const inOrder = o.order_number?.toLowerCase().includes(q);
      const inStore = o.merchants?.store_name?.toLowerCase().includes(q);
      const inItems = (o.order_items || []).some((it) =>
        it.product_name_snapshot?.toLowerCase().includes(q)
      );
      return inOrder || inStore || inItems;
    });
  }, [orders, statusTab, searchTerm]);

  const handleReorder = async (order) => {
    setReorderingId(order.id);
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
          // skip unavailable/deleted products
        }
      }
      if (addedCount > 0) {
        navigate('/cart');
      } else {
        window.alert('原订单商品当前可能已下架或库存不足，无法重新加入购物车。');
      }
    } finally {
      setReorderingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{t('ordersTitle')}</h2>
          <p className="text-xs text-slate-500">{t('myOrders')}</p>
        </div>
        <Link
          to="/buyer/after-sales"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          <ShieldAlert className="w-3.5 h-3.5 text-brand-500" /> {t('trustSupportTitle')}
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {ORDER_TABS.map((tabItem) => (
            <button
              key={tabItem.key}
              type="button"
              onClick={() => setStatusTab(tabItem.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                statusTab === tabItem.key
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[230px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="搜索订单号 / 店铺 / 商品名..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-brand-500"
          />
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={Package}
          title={orders.length === 0 ? '还没有购买记录' : '当前筛选下没有匹配的订单'}
          description="前往商城选购心仪好物，或切换筛选条件查看其他订单。"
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
          {filteredOrders.map((order) => {
            const latestRma = afterSalesByOrderId[order.id] || null;
            const hasActiveRefund =
              latestRma &&
              ['pending_merchant', 'approved_return', 'disputed_admin'].includes(latestRma.status);
            const canApplyRefund =
              ['paid', 'processing', 'shipped', 'delivered'].includes(order.order_status) &&
              !hasActiveRefund;
            return (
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
                    {order.courier_name ? ` · 物流：${order.courier_name}` : ''}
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

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-500">
                  含运费 {formatMYR(order.shipping_fee_myr)} · 实付总额：
                  <strong className="text-sm text-brand-600 ml-1">
                    {formatMYR(order.total_myr)}
                  </strong>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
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
                  {hasActiveRefund && (
                    <Link
                      to="/buyer/after-sales"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 text-xs font-semibold"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {AFTER_SALES_STATUS_LABELS[latestRma.status] || '退款审核中'}
                    </Link>
                  )}
                  {canApplyRefund && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotice('');
                        setRefundTargetOrder(order);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50/60 hover:bg-amber-100 text-xs font-semibold text-amber-800 transition"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" /> 申请退款
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={reorderingId === order.id}
                    onClick={() => handleReorder(order)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {reorderingId === order.id ? '加入中...' : '重新购买'}
                  </button>
                  <Link
                    to={`/buyer/orders/${order.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    订单详情 <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {refundTargetOrder && (
        <BuyerRefundRequestModal
          order={refundTargetOrder}
          userId={user?.id}
          onClose={() => setRefundTargetOrder(null)}
          onSubmitted={(res) => {
            setRefundTargetOrder(null);
            setNotice(
              `退款申请（单号 ${res?.rma_number || ''}）已提交给平台管理员审核，您可随时在「售后维权」查看进度。`
            );
            loadOrders();
          }}
        />
      )}
    </div>
  );
}
