import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { fetchAdminAuditLogs } from '../../services/adminService.js';
import { formatDateTimeMY } from '../../lib/formatters.js';

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAdminAuditLogs(120);
      setLogs(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) => {
      const hay = [
        l.action,
        l.target_type,
        l.summary,
        l.adminProfile?.full_name,
        l.adminProfile?.email,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [logs, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-brand-500" />
            管理员操作审计日志
          </h2>
          <p className="text-xs text-slate-500">
            自动记录超级管理员审核订单、调账资金、审批充值与提现等高敏操作轨迹
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" /> 刷新日志
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card text-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索操作类型、目标类型、操作摘要或管理员邮箱..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          暂无管理员操作记录
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">操作时间</th>
                  <th className="px-4 py-3">执行管理员</th>
                  <th className="px-4 py-3">动作 / 目标</th>
                  <th className="px-4 py-3">操作摘要</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatDateTimeMY(l.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {l.adminProfile?.full_name || 'Super Admin'}
                      </div>
                      <div className="text-[11px] text-slate-400">{l.adminProfile?.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]">
                        {l.action}
                      </span>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {l.target_type} · {l.target_id.slice(0, 12)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{l.summary}</td>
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
