import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { fetchAllMerchants } from '../../services/adminService.js';
import { toggleScopedAccountStatus } from '../../services/agentService.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AdminMerchantsPage() {
  const [merchants, setMerchants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchAllMerchants();
      setMerchants(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleToggle = async (merchant) => {
    setError('');
    const nextStatus = merchant.status === 'active' ? 'suspended' : 'active';
    try {
      await toggleScopedAccountStatus(merchant.owner_id, nextStatus);
      await load();
    } catch (err) {
      setError(err.message || '操作失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">全平台商家管理</h2>
          <p className="text-xs text-slate-500">管理所有入驻商家账号状态与代理团队归属</p>
        </div>
        <Link
          to="/admin/merchants/new"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" /> 创建商家账号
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
                  <th className="px-4 py-3">店铺名称</th>
                  <th className="px-4 py-3">负责人</th>
                  <th className="px-4 py-3">归属团队</th>
                  <th className="px-4 py-3">地区</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {merchants.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-bold text-slate-900">{m.store_name}</td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{m.profiles?.full_name}</div>
                      <div className="text-[11px] text-slate-400">{m.profiles?.email}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {m.agent_teams ? `${m.agent_teams.name} (${m.agent_teams.code})` : '平台直营'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {m.city}, {m.state}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={m.status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggle(m)}
                        className={`px-3 py-1.5 rounded-lg font-semibold ${
                          m.status === 'active'
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {m.status === 'active' ? '停用' : '激活'}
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
