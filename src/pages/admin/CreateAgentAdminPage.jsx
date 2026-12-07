import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck, ShieldCheck } from 'lucide-react';
import { createAgentAdminAccount } from '../../services/adminService.js';

const MALAYSIA_REGIONS = [
  'Klang Valley (雪隆区)',
  'Northern Region (北马 · 槟城/怡保/吉打)',
  'Southern Region (南马 · 柔佛/马六甲)',
  'East Coast (东海岸 · 彭亨/登嘉楼/吉兰丹)',
  'East Malaysia (东马 · 沙巴/砂拉越)',
];

export default function CreateAgentAdminPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    team_name: '',
    team_code: '',
    region: MALAYSIA_REGIONS[0],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) {
      setError('初始密码至少需要 8 位字符。');
      return;
    }

    setLoading(true);
    try {
      await createAgentAdminAccount(form);
      navigate('/admin/agents');
    } catch (err) {
      setError(err.message || '创建代理管理员账号失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center">
          <UserCheck className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900">创建代理管理员账号</h2>
          <p className="text-xs text-slate-500">
            同时为该代理管理员初始化唯一代理团队（agent_teams）
          </p>
        </div>
      </div>

      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          该账号由服务端 Edge Function <code className="font-mono">create-agent-admin</code> 鉴权后创建，仅超级管理员可执行。
        </span>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">管理员姓名 *</label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">登录邮箱 *</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">联系电话</label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              初始密码（至少 8 位）*
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">代理团队名称 *</label>
            <input
              type="text"
              required
              value={form.team_name}
              onChange={(e) => setForm({ ...form, team_name: e.target.value })}
              placeholder="例如：雪隆招商一队"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">团队唯一编号 *</label>
            <input
              type="text"
              required
              value={form.team_code}
              onChange={(e) => setForm({ ...form, team_code: e.target.value.toUpperCase() })}
              placeholder="例如：TEAM-KL-01"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">负责区域</label>
            <select
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
            >
              {MALAYSIA_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
        >
          {loading ? '正在创建...' : '创建代理管理员与团队'}
        </button>
      </form>
    </div>
  );
}
