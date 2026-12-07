import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Store } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchTeamMerchants,
  toggleScopedAccountStatus,
} from '../../services/agentService.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function AgentMerchantsPage() {
  const { agentTeamInfo } = useAuth();
  const [merchants, setMerchants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    if (!agentTeamInfo?.id) return;
    setLoading(true);
    try {
      const list = await fetchTeamMerchants(agentTeamInfo.id);
      setMerchants(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [agentTeamInfo?.id]);

  const handleToggleStatus = async (merchant) => {
    setError('');
    const nextStatus = merchant.status === 'active' ? 'suspended' : 'active';
    try {
      await toggleScopedAccountStatus(merchant.owner_id, nextStatus);
      await load();
    } catch (err) {
      setError(err.message || '状态更新失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">团队商家管理</h2>
          <p className="text-xs text-slate-500">仅列出归属于您代理团队的商家，不可访问其他代理团队数据</p>
        </div>
        <Link
          to="/agent/merchants/new"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" /> 创建新商家
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : merchants.length === 0 ? (
        <EmptyState
          icon={Store}
          title="本团队暂无商家"
          description="点击上方按钮为您的团队开通第一家商家。"
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">店铺名称</th>
                  <th className="px-4 py-3">负责人</th>
                  <th className="px-4 py-3">地区</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {merchants.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      <Link
                        to={`/agent/merchants/${m.id}`}
                        className="font-bold text-slate-900 hover:text-brand-600"
                      >
                        {m.store_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{m.profiles?.full_name}</div>
                      <div className="text-[11px] text-slate-400">{m.profiles?.email}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {m.city}, {m.state}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={m.status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <Link
                        to={`/agent/merchants/${m.id}`}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                      >
                        详情
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(m)}
                        className={`px-2.5 py-1 rounded-lg font-semibold ${
                          m.status === 'active'
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {m.status === 'active' ? '停用' : '启用'}
                      </button>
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
