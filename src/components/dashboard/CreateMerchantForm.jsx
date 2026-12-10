import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Store, ShieldCheck, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { createMerchantAccount } from '../../services/agentService.js';
import { MALAYSIA_STATES } from '../../lib/constants.js';

export default function CreateMerchantForm({
  isSuperAdmin = false,
  agentTeams = [],
  lockedTeam = null,
  redirectTo = '/agent/merchants',
}) {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    store_name: '',
    ssm_registration_no: '',
    state: 'W.P. Kuala Lumpur',
    city: 'Kuala Lumpur',
    description: '',
    agent_team_id: '',
  });
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const teamBlocked = !isSuperAdmin && (!lockedTeam?.id || lockedTeam.status !== 'active');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) {
      setError('商家登录密码至少需要 8 位字符。');
      return;
    }

    setLoading(true);
    try {
      const payload = { ...form };
      if (!isSuperAdmin) {
        delete payload.agent_team_id;
      }
      await createMerchantAccount(payload);
      navigate(redirectTo);
    } catch (err) {
      setError(err.message || '创建商家账号失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">开通新商家账号</h2>
            <p className="text-xs text-slate-500">
              通过受保护的 Edge Function 在服务端直接创建认证账号与店铺档案
            </p>
          </div>
        </div>
        <Link
          to={redirectTo}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" /> 返回列表
        </Link>
      </div>

      {teamBlocked && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
          当前代理团队状态异常或尚未激活，暂无法开通新商家，请联系平台管理员核查。
        </div>
      )}

      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2 text-xs text-slate-600">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        {isSuperAdmin ? (
          <span>超级管理员可创建平台直营商家，或将其分配至指定代理团队。</span>
        ) : (
          <span>
            当前商家将由服务端自动绑定至您的团队：
            <strong className="text-slate-900 ml-1">
              {lockedTeam?.name || '当前代理团队'} ({lockedTeam?.code || '-'})
            </strong>
          </span>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              商家负责人姓名 *
            </label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              商家登录邮箱 *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              初始登录密码（至少 8 位）*
            </label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              联系电话
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="012-3456789"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              店铺名称 *
            </label>
            <input
              type="text"
              required
              value={form.store_name}
              onChange={(e) => setForm({ ...form, store_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              SSM 商业注册号（选填）
            </label>
            <input
              type="text"
              value={form.ssm_registration_no}
              onChange={(e) => setForm({ ...form, ssm_registration_no: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">所在州属</label>
            <select
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
            >
              {MALAYSIA_STATES.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">所在城市</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          {isSuperAdmin && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                分配所属代理团队（选填，不选则为平台直营商家）
              </label>
              <select
                value={form.agent_team_id}
                onChange={(e) => setForm({ ...form, agent_team_id: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
              >
                <option value="">平台直营商家（不归属代理团队）</option>
                {agentTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code}) - {t.region}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">店铺简介</label>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
          />
        </div>

        <button
          type="submit"
          disabled={loading || teamBlocked}
          className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition disabled:opacity-50"
        >
          {loading ? '正在开通商家账号...' : '确认创建并激活商家'}
        </button>
      </form>
    </div>
  );
}
