import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Store, ShoppingBag, Wallet, Users } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchAgentTeamOverview } from '../../services/agentService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatCard from '../../components/common/StatCard.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AgentTeamOverviewPage() {
  const { agentTeamInfo } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    setError('');
    fetchAgentTeamOverview(agentTeamInfo.id)
      .then(setData)
      .catch((err) => setError(err.message || '加载团队概览数据失败'))
      .finally(() => setLoading(false));
  }, [agentTeamInfo?.id]);

  if (!agentTeamInfo) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600">
        未检测到您负责的代理团队记录，请联系超级管理员核实。
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {agentTeamInfo.name}（{agentTeamInfo.code}）
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            负责区域：{agentTeamInfo.region} · 仅可查看和管理归属于本团队的商家与交易
          </p>
        </div>
        <Link
          to="/agent/merchants/new"
          className="px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          + 开通团队商家
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              title="团队累计销售额"
              value={formatMYR(data?.totalSalesMYR)}
              subtitle="本团队名下商家有效订单总额"
              icon={Wallet}
              accent="brand"
            />
            <StatCard
              title="团队入驻商家"
              value={`${data?.activeMerchantCount ?? 0} / ${data?.merchantCount ?? 0}`}
              subtitle="启用中 / 团队总商家数"
              icon={Store}
              accent="emerald"
            />
            <StatCard
              title="团队累计订单"
              value={`${data?.totalOrders ?? 0} 笔`}
              subtitle="含所有订单状态"
              icon={ShoppingBag}
              accent="sky"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-brand-500" />
                最新入驻团队商家
              </h3>
              <Link to="/agent/merchants" className="text-xs font-semibold text-brand-600">
                管理全部商家
              </Link>
            </div>
            {data?.merchants?.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">团队暂未开通任何商家。</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data?.merchants?.slice(0, 6).map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <Link
                        to={`/agent/merchants/${m.id}`}
                        className="font-bold text-slate-900 hover:text-brand-600"
                      >
                        {m.store_name}
                      </Link>
                      <div className="text-slate-400 mt-0.5">
                        {m.city}, {m.state} · {formatDateTimeMY(m.created_at)}
                      </div>
                    </div>
                    <StatusBadge value={m.status} type="account" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
