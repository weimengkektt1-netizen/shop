import { useEffect, useState } from 'react';
import { Truck, CheckSquare, Search } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchMerchantOrders,
  updateMerchantOrderStatus,
} from '../../services/merchantService.js';
import { batchShipMerchantOrdersViaRpc } from '../../services/csvProductService.js';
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
  const [batchMsg, setBatchMsg] = useState('');
  const [trackingDraft, setTrackingDraft] = useState({});
  const [selectedIds, setSelectedIds] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [batchCourier, setBatchCourier] = useState(MY_COURIERS[0]);
  const [batchShipping, setBatchShipping] = useState(false);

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

  const toggleSelect = (orderId) => {
    setSelectedIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const handleBatchShip = async () => {
    if (selectedIds.length === 0) return;
    setError('');
    setBatchMsg('');
    setBatchShipping(true);
    try {
      const payload = selectedIds.map((oid) => {
        const draft = trackingDraft[oid] || {};
        return {
          order_id: oid,
          courier_name: draft.courier_name || batchCourier,
          tracking_number:
            draft.tracking_number?.trim() ||
            `MY-${Date.now().toString(36).toUpperCase().slice(-5)}-${oid.slice(0, 4).toUpperCase()}`,
        };
      });
      const res = await batchShipMerchantOrdersViaRpc(payload);
      setSelectedIds([]);
      setBatchMsg(`已成功批量发货 ${res?.shipped_count || payload.length} 笔订单。`);
      await load();
    } catch (err) {
      setError(err.message || '批量发货失败（请确认所选订单均为已付款或备货中）');
    } finally {
      setBatchShipping(false);
    }
  };

  const visibleOrders = orders.filter((o) => {
    if (statusFilter !== 'all' && o.order_status !== statusFilter) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      o.order_number?.toLowerCase().includes(q) ||
      o.shipping_snapshot?.recipient_name?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">店铺订单与物流发货管理</h2>
          <p className="text-xs text-slate-500">
            支持按受控流转规则备货、单笔或批量填写物流运单号发货（严禁未付款订单提前发货）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜索订单号/收件人..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
          >
            <option value="all">全部订单状态</option>
            {ORDER_STATUS_FLOW.map((st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="bg-slate-900 text-white rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold flex items-center gap-1.5">
            <CheckSquare className="w-4 h-4 text-brand-400" /> 已勾选 {selectedIds.length} 笔待发货订单
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={batchCourier}
              onChange={(e) => setBatchCourier(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white"
            >
              {MY_COURIERS.map((c) => (
                <option key={c} value={c}>
                  默认物流：{c}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={batchShipping}
              onClick={handleBatchShip}
              className="px-4 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white font-semibold"
            >
              {batchShipping ? '批量处理中...' : '一键批量发货'}
            </button>
          </div>
        </div>
      )}

      {batchMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {batchMsg}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : visibleOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          当前筛选下暂无店铺订单
        </div>
      ) : (
        <div className="space-y-4">
          {visibleOrders.map((order) => {
            const ship = order.shipping_snapshot || {};
            const draft = trackingDraft[order.id] || {
              courier_name: MY_COURIERS[0],
              tracking_number: '',
            };
            const canBatchCheck = ['paid', 'processing'].includes(order.order_status);
            return (
              <div
                key={order.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-start gap-2.5">
                    {canBatchCheck && (
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(order.id)}
                        onChange={() => toggleSelect(order.id)}
                        className="mt-1 rounded text-brand-500"
                      />
                    )}
                    <div>
                      <div className="text-sm font-bold text-slate-900">{order.order_number}</div>
                      <div className="text-xs text-slate-500">
                        {formatDateTimeMY(order.created_at)} · 收件人：{ship.recipient_name} (
                        {ship.state})
                      </div>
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
