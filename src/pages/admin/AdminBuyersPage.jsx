import { useEffect, useState } from 'react';
import { fetchAllBuyers } from '../../services/adminService.js';
import { toggleScopedAccountStatus } from '../../services/agentService.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AdminBuyersPage() {
  const [buyers, setBuyers] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAllBuyers();
      setBuyers(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleToggle = async (buyer) => {
    const nextStatus = buyer.account_status === 'active' ? 'suspended' : 'active';
    await toggleScopedAccountStatus(buyer.id, nextStatus);
    await load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">全平台买家管理</h2>
        <p className="text-xs text-slate-500">查看公开注册的买家列表并管理账号状态</p>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">买家姓名</th>
                  <th className="px-4 py-3">邮箱</th>
                  <th className="px-4 py-3">手机号码</th>
                  <th className="px-4 py-3">注册时间</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {buyers.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{b.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{b.email}</td>
                    <td className="px-4 py-3 text-slate-600">{b.phone || '-'}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTimeMY(b.created_at)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={b.account_status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggle(b)}
                        className={`px-3 py-1.5 rounded-lg font-semibold ${
                          b.account_status === 'active'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {b.account_status === 'active' ? '停用' : '启用'}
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
