import { useEffect, useState } from 'react';
import {
  fetchAllOrdersAdmin,
  updateOrderStatusAdmin,
} from '../../services/adminService.js';
import { ORDER_STATUS_FLOW, ORDER_STATUS_LABELS } from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAllOrdersAdmin();
      setOrders(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleStatus = async (orderId, nextStatus) => {
    await updateOrderStatusAdmin(orderId, nextStatus);
    await load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">全平台订单管理</h2>
        <p className="text-xs text-slate-500">管理所有商家与代理团队的订单流水</p>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">订单号</th>
                  <th className="px-4 py-3">商家店铺</th>
                  <th className="px-4 py-3">归属团队</th>
                  <th className="px-4 py-3">下单时间</th>
                  <th className="px-4 py-3">金额 (MYR)</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">调整状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-bold text-slate-900">{o.order_number}</td>
                    <td className="px-4 py-3 text-slate-700">{o.merchants?.store_name}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {o.agent_teams ? o.agent_teams.name : '平台直营'}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDateTimeMY(o.created_at)}
                    </td>
                    <td className="px-4 py-3 font-bold text-brand-600">
                      {formatMYR(o.total_myr)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={o.order_status} type="order" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <select
                        value={o.order_status}
                        onChange={(e) => handleStatus(o.id, e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-semibold"
                      >
                        {ORDER_STATUS_FLOW.map((st) => (
                          <option key={st} value={st}>
                            {ORDER_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
