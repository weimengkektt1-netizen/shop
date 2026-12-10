import { useEffect, useMemo, useState } from 'react';
import { Download, LogIn, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import {
  fetchAdminAuditLogs,
  fetchAllLoginLogsAdmin,
} from '../../services/adminService.js';
import { downloadCSVFile } from '../../services/csvProductService.js';
import { ROLE_LABELS } from '../../lib/constants.js';
import { formatDateTimeMY } from '../../lib/formatters.js';

export default function AdminAuditLogsPage() {
  const [tab, setTab] = useState('audit');
  const [logs, setLogs] = useState([]);
  const [loginLogs, setLoginLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [auditList, loginList] = await Promise.all([
        fetchAdminAuditLogs(120),
        fetchAllLoginLogsAdmin(120),
      ]);
      setLogs(auditList);
      setLoginLogs(loginList);
    } catch (err) {
      setError(err.message || '加载安全审计日志失败');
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

  const filteredLogins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loginLogs.filter((l) => {
      if (roleFilter !== 'all' && l.role !== roleFilter) return false;
      if (!q) return true;
      const hay = [l.email, l.role, l.profile?.full_name, l.user_agent]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [loginLogs, search, roleFilter]);

  const handleExportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    if (tab === 'audit') {
      const headers = ['时间', '管理员', '邮箱', '动作', '目标类型', '摘要'];
      const rows = filtered.map((l) =>
        [
          formatDateTimeMY(l.created_at),
          l.adminProfile?.full_name || 'Super Admin',
          l.adminProfile?.email || '',
          l.action,
          l.target_type,
          l.summary,
        ]
          .map(esc)
          .join(',')
      );
      downloadCSVFile(
        `admin-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
        `\uFEFF${headers.map(esc).join(',')}\r\n${rows.join('\r\n')}`
      );
    } else {
      const headers = ['登录时间', '姓名', '邮箱', '角色', '客户端'];
      const rows = filteredLogins.map((l) =>
        [
          formatDateTimeMY(l.created_at),
          l.profile?.full_name || '',
          l.email || l.profile?.email || '',
          ROLE_LABELS[l.role] || l.role,
          l.user_agent || '',
        ]
          .map(esc)
          .join(',')
      );
      downloadCSVFile(
        `platform-login-logs-${new Date().toISOString().slice(0, 10)}.csv`,
        `\uFEFF${headers.map(esc).join(',')}\r\n${rows.join('\r\n')}`
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-brand-500" />
            平台安全审计与登录日志
          </h2>
          <p className="text-xs text-slate-500">
            自动记录超级管理员审核订单、调账资金、审批充值/提现轨迹及全站账号登录审计
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg transition ${
                tab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" /> 管理员操作 ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('logins')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg transition ${
                tab === 'logins' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" /> 全站登录记录 ({loginLogs.length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> 导出 CSV
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新日志
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'audit'
                ? '搜索操作类型、目标类型、操作摘要或管理员邮箱...'
                : '搜索登录用户姓名、邮箱、角色或客户端设备信息...'
            }
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        {tab === 'logins' && (
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
          >
            <option value="all">全部角色</option>
            {Object.entries(ROLE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : tab === 'audit' ? (
        filtered.length === 0 ? (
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
        )
      ) : filteredLogins.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          暂无全站登录记录
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">登录时间</th>
                  <th className="px-4 py-3">账号 / 邮箱</th>
                  <th className="px-4 py-3">身份角色</th>
                  <th className="px-4 py-3">客户端环境 (User-Agent)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogins.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatDateTimeMY(l.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {l.profile?.full_name || '平台用户'}
                      </div>
                      <div className="text-[11px] text-slate-500">{l.email || l.profile?.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold text-[11px]">
                        {ROLE_LABELS[l.role] || l.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500 max-w-md truncate" title={l.user_agent}>
                      {l.user_agent || 'Web Client'}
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
