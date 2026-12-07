import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchTeamOrders } from '../../services/agentService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AgentOrdersPage() {
  const { agentTeamInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!agentTeamInfo?.id) return;
    fetchTeamOrders(agentTeamInfo.id)
      .then(setOrders)
      .finally(() => setLoading(false));
  }, [agentTeamInfo?.id]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">团队订单总览</h2>
        <p className="text-xs text-slate-500">查看本团队旗下商家的全部订单交易流水</p>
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
                  <th className="px-4 py-3">所属商家</th>
                  <th className="px-4 py-3">下单时间</th>
                  <th className="px-4 py-3">订单金额</th>
                  <th className="px-4 py-3">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{o.order_number}</td>
                    <td className="px-4 py-3 text-slate-600">{o.merchants?.store_name}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDateTimeMY(o.created_at)}
                    </td>
                    <td className="px-4 py-3 font-bold text-brand-600">
                      {formatMYR(o.total_myr)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={o.order_status} type="order" />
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
