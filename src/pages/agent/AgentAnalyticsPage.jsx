import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchTeamOrders } from '../../services/agentService.js';
import { formatMYR } from '../../lib/formatters.js';
import SalesAnalyticsPanel from '../../components/common/SalesAnalyticsPanel.jsx';

export default function AgentAnalyticsPage() {
  const { agentTeamInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    fetchTeamOrders(agentTeamInfo.id)
      .then(setOrders)
      .catch((err) => setError(err.message || '加载团队分析数据失败'))
      .finally(() => setLoading(false));
  }, [agentTeamInfo?.id]);

  const merchantLeaderboard = useMemo(() => {
    const map = new Map();
    orders
      .filter((o) => !['cancelled', 'refunded', 'pending'].includes(o.order_status))
      .forEach((o) => {
        const mId = o.merchant_id || o.merchants?.id || 'unknown';
        const prev = map.get(mId) || {
          id: mId,
          storeName: o.merchants?.store_name || '团队商家',
          orderCount: 0,
          gmvMYR: 0,
        };
        prev.orderCount += 1;
        prev.gmvMYR += Number(o.total_myr || 0);
        map.set(mId, prev);
      });
    return Array.from(map.values()).sort((a, b) => b.gmvMYR - a.gmvMYR);
  }, [orders]);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <SalesAnalyticsPanel orders={orders} title="代理团队销售统计分析" />

      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Trophy className="w-4 h-4 text-amber-500" /> 旗下商家业绩排行榜
        </div>
        {merchantLeaderboard.length === 0 ? (
          <p className="text-xs text-slate-400">暂无已付款的有效成交业绩数据。</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {merchantLeaderboard.map((m, idx) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <Link
                    to={`/agent/merchants/${m.id}`}
                    className="font-semibold text-slate-900 hover:text-brand-600"
                  >
                    {m.storeName}
                  </Link>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-slate-500">{m.orderCount} 笔有效单</span>
                  <span className="font-extrabold text-brand-600">{formatMYR(m.gmvMYR)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
