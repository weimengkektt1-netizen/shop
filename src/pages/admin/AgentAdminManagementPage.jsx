import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { fetchAllAgentTeams } from '../../services/adminService.js';
import { toggleScopedAccountStatus } from '../../services/agentService.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AgentAdminManagementPage() {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAllAgentTeams();
      setTeams(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleToggle = async (team) => {
    setError('');
    const nextStatus = team.status === 'active' ? 'suspended' : 'active';
    try {
      await toggleScopedAccountStatus(team.agent_admin_id, nextStatus);
      await load();
    } catch (err) {
      setError(err.message || '操作失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">代理管理员与团队管理</h2>
          <p className="text-xs text-slate-500">仅超级管理员可创建、激活或停用代理管理员账号</p>
        </div>
        <Link
          to="/admin/agents/new"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" /> 创建代理管理员
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">团队名称 / 编号</th>
                  <th className="px-4 py-3">负责区域</th>
                  <th className="px-4 py-3">代理管理员</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teams.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{t.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{t.code}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t.region}</td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{t.profiles?.full_name}</div>
                      <div className="text-[11px] text-slate-400">{t.profiles?.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={t.status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggle(t)}
                        className={`px-3 py-1.5 rounded-lg font-semibold ${
                          t.status === 'active'
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {t.status === 'active' ? '停用代理' : '激活代理'}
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
