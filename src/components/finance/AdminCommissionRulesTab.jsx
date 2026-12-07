import { useEffect, useState } from 'react';
import { Percent, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  deleteCommissionRuleAdmin,
  fetchCommissionRules,
  saveCommissionRuleAdmin,
} from '../../services/financeService.js';
import { fetchAllAgentTeams, fetchAllMerchants } from '../../services/adminService.js';

export default function AdminCommissionRulesTab() {
  const { user } = useAuth();
  const [rules, setRules] = useState([]);
  const [teams, setTeams] = useState([]);
  const [merchants, setMerchants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState({
    scope_type: 'agent_team',
    agent_team_id: '',
    merchant_id: '',
    platform_commission_pct: '5',
    agent_commission_pct: '3',
    note: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [rList, tList, mList] = await Promise.all([
        fetchCommissionRules(),
        fetchAllAgentTeams(),
        fetchAllMerchants(),
      ]);
      setRules(rList);
      setTeams(tList);
      setMerchants(mList);
      if (tList.length > 0 && !form.agent_team_id) {
        setForm((prev) => ({ ...prev, agent_team_id: tList[0].id }));
      }
      if (mList.length > 0 && !form.merchant_id) {
        setForm((prev) => ({ ...prev, merchant_id: mList[0].id }));
      }
    } catch (err) {
      setError(err.message || '加载佣金规则失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await saveCommissionRuleAdmin(form, user?.id);
      setNotice('佣金比例规则已保存，新订单及未结算订单将按管理员配置的规则核算分账。');
      setForm((prev) => ({ ...prev, note: '' }));
      await load();
    } catch (err) {
      setError(err.message || '保存佣金规则失败（注意同一商家/团队不可重复创建规则）');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('确定删除这条佣金规则吗？删除后将回退到上级或平台默认比例。')) return;
    await deleteCommissionRuleAdmin(id);
    await load();
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4 text-xs"
      >
        <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
          <Percent className="w-4 h-4 text-brand-500" />
          新增商家 / 代理团队差异化佣金比例规则
        </div>
        <p className="text-slate-500">
          优先级：<strong>指定商家专属规则</strong> &gt; <strong>代理团队规则</strong> &gt; <strong>系统设置默认平台比例</strong>。所有佣金比例仅可由超级管理员配置。
        </p>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">规则适用对象</label>
            <select
              value={form.scope_type}
              onChange={(e) => setForm({ ...form, scope_type: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
            >
              <option value="agent_team">按代理团队</option>
              <option value="merchant">按指定商家</option>
            </select>
          </div>

          {form.scope_type === 'agent_team' ? (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">选择代理团队 *</label>
              <select
                required
                value={form.agent_team_id}
                onChange={(e) => setForm({ ...form, agent_team_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">选择商家店铺 *</label>
              <select
                required
                value={form.merchant_id}
                onChange={(e) => setForm({ ...form, merchant_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.store_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">平台佣金 (%) *</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="50"
              required
              value={form.platform_commission_pct}
              onChange={(e) =>
                setForm({ ...form, platform_commission_pct: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">代理佣金 (%) *</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="50"
              required
              value={form.agent_commission_pct}
              onChange={(e) => setForm({ ...form, agent_commission_pct: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> 添加规则
          </button>
        </div>

        <div>
          <input
            type="text"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            placeholder="规则说明备注（选填，例如：KL 区域核心代理阶梯佣金协议）"
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
      </form>

      {loading ? (
        <div className="h-36 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            {rules.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                暂未创建专属佣金规则，当前所有订单均使用“系统设置”中的默认平台服务费比例
              </div>
            ) : (
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">规则类型</th>
                    <th className="px-4 py-3">目标对象</th>
                    <th className="px-4 py-3">平台佣金</th>
                    <th className="px-4 py-3">代理佣金</th>
                    <th className="px-4 py-3">备注</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-semibold text-slate-800">
                        {r.scope_type === 'merchant' ? '商家专属' : '代理团队'}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {r.scope_type === 'merchant'
                          ? r.merchants?.store_name
                          : `${r.agent_teams?.name} (${r.agent_teams?.code})`}
                      </td>
                      <td className="px-4 py-3 font-bold text-brand-600">
                        {Number(r.platform_commission_pct)}%
                      </td>
                      <td className="px-4 py-3 font-bold text-purple-600">
                        {Number(r.agent_commission_pct)}%
                      </td>
                      <td className="px-4 py-3 text-slate-500">{r.note || '-'}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                          title="删除规则"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
