import { useEffect, useState } from 'react';
import { Plus, Trash2, Ticket, Flame } from 'lucide-react';
import {
  deleteVoucherAdmin,
  fetchAllVouchersAdmin,
  saveVoucherAdmin,
} from '../../services/voucherService.js';
import { formatMYR } from '../../lib/formatters.js';
import PromotionsManagePanel from '../../components/promotions/PromotionsManagePanel.jsx';

const EMPTY_FORM = {
  code: '',
  title: '',
  description: '',
  discount_type: 'fixed',
  discount_value: 10,
  min_spend_myr: 50,
  max_discount_myr: '',
  usage_limit: '',
  is_active: true,
};

export default function AdminVouchersPage() {
  const [subTab, setSubTab] = useState('vouchers');
  const [vouchers, setVouchers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    const list = await fetchAllVouchersAdmin();
    setVouchers(list);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await saveVoucherAdmin(form);
      setForm(EMPTY_FORM);
      await load();
    } catch (err) {
      setError(err.message || '创建优惠券失败');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (v) => {
    await saveVoucherAdmin({ ...v, is_active: !v.is_active });
    await load();
  };

  const handleDelete = async (id, code) => {
    if (!window.confirm(`确定要删除优惠码 ${code} 吗？`)) return;
    await deleteVoucherAdmin(id);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Ticket className="w-5 h-5 text-brand-500" />
            全平台优惠券与限时闪购营销中心
          </h2>
          <p className="text-xs text-slate-500">
            创建满减券、折扣券、免邮券及全站限时闪购活动，结账时由 `place_order` 事务自动核销
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSubTab('vouchers')}
            className={`px-3.5 py-1.5 rounded-lg transition ${
              subTab === 'vouchers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            全平台优惠券列表
          </button>
          <button
            type="button"
            onClick={() => setSubTab('flash')}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg transition ${
              subTab === 'flash' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-brand-500" /> 限时闪购与定向发券
          </button>
        </div>
      </div>

      {subTab === 'flash' ? (
        <PromotionsManagePanel roleMode="super_admin" />
      ) : (
        <>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end text-xs"
      >
        <div>
          <label className="block font-semibold text-slate-700 mb-1">优惠码 *</label>
          <input
            type="text"
            required
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            placeholder="MY2026"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono uppercase"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold text-slate-700 mb-1">优惠券标题 *</label>
          <input
            type="text"
            required
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="例如：双十二满 RM 100 减 RM 15"
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">优惠类型</label>
          <select
            value={form.discount_type}
            onChange={(e) => setForm({ ...form, discount_type: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="fixed">固定减免 (RM)</option>
            <option value="percent">百分比折扣 (%)</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            {form.discount_type === 'fixed' ? '减免金额 (RM) *' : '折扣比例 (%) *'}
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={form.discount_value}
            onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">最低消费 (RM)</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={form.min_spend_myr}
            onChange={(e) => setForm({ ...form, min_spend_myr: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">最高立减 (RM, 选填)</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={form.max_discount_myr}
            onChange={(e) => setForm({ ...form, max_discount_myr: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">总发放次数 (选填)</label>
          <input
            type="number"
            min="1"
            value={form.usage_limit}
            onChange={(e) => setForm({ ...form, usage_limit: e.target.value })}
            placeholder="不限"
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="sm:col-span-2 lg:col-span-2 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
        >
          <Plus className="w-4 h-4" /> {saving ? '创建中...' : '创建优惠券'}
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
              <tr>
                <th className="px-4 py-3">优惠码</th>
                <th className="px-4 py-3">优惠内容</th>
                <th className="px-4 py-3">门槛</th>
                <th className="px-4 py-3">已核销</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vouchers.map((v) => (
                <tr key={v.id}>
                  <td className="px-4 py-3 font-mono font-bold text-brand-600">{v.code}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{v.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {v.discount_type === 'fixed'
                        ? `减 ${formatMYR(v.discount_value)}`
                        : `优惠 ${v.discount_value}%${
                            v.max_discount_myr ? ` (封顶 ${formatMYR(v.max_discount_myr)})` : ''
                          }`}
                    </div>
                  </td>
                  <td className="px-4 py-3">满 {formatMYR(v.min_spend_myr)}</td>
                  <td className="px-4 py-3">
                    {v.used_count} / {v.usage_limit ?? '不限'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggle(v)}
                      className={`px-2.5 py-0.5 rounded-full font-semibold ${
                        v.is_active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {v.is_active ? '生效中' : '已停用'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(v.id, v.code)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
