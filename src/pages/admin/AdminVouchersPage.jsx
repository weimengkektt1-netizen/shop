import { useEffect, useState } from 'react';
import { Edit3, Plus, Trash2, Ticket, Flame, X } from 'lucide-react';
import {
  deleteVoucherAdmin,
  fetchAllVouchersAdmin,
  saveVoucherAdmin,
} from '../../services/voucherService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import PromotionsManagePanel from '../../components/promotions/PromotionsManagePanel.jsx';

const EMPTY_FORM = {
  code: '',
  title: '',
  description: '',
  voucher_category: 'discount',
  discount_type: 'fixed',
  discount_value: 10,
  min_spend_myr: 50,
  max_discount_myr: '',
  usage_limit: '',
  starts_at: '',
  expires_at: '',
  is_active: true,
};

function toDateTimeLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function AdminVouchersPage() {
  const [subTab, setSubTab] = useState('vouchers');
  const [vouchers, setVouchers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingVoucher, setEditingVoucher] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    const list = await fetchAllVouchersAdmin();
    setVouchers(list);
  };

  useEffect(() => {
    load().catch((err) => setError(err.message || '加载优惠券列表失败'));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await saveVoucherAdmin(form);
      setForm(EMPTY_FORM);
      setNotice('优惠券已创建并生效。');
      await load();
    } catch (err) {
      setError(err.message || '创建优惠券失败');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (v) => {
    setError('');
    setModalError('');
    setNotice('');
    setEditingVoucher({
      ...v,
      voucher_category: v.voucher_category || 'discount',
      max_discount_myr: v.max_discount_myr ?? '',
      usage_limit: v.usage_limit ?? '',
      starts_at: toDateTimeLocalInput(v.starts_at),
      expires_at: toDateTimeLocalInput(v.expires_at),
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingVoucher) return;
    setModalError('');
    setNotice('');
    setSavingEdit(true);
    try {
      await saveVoucherAdmin(editingVoucher);
      setNotice(`优惠码 ${editingVoucher.code} 修改已保存。`);
      setEditingVoucher(null);
      await load();
    } catch (err) {
      setModalError(err.message || '保存优惠券修改失败');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggle = async (v) => {
    setError('');
    try {
      await saveVoucherAdmin({ ...v, is_active: !v.is_active });
      await load();
    } catch (err) {
      setError(err.message || '切换优惠券状态失败');
    }
  };

  const handleDelete = async (id, code) => {
    if (!window.confirm(`确定要删除优惠码 ${code} 吗？`)) return;
    setError('');
    try {
      await deleteVoucherAdmin(id);
      setNotice(`优惠码 ${code} 已删除。`);
      await load();
    } catch (err) {
      setError(err.message || '删除优惠券失败');
    }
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
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {notice}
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
          <label className="block font-semibold text-slate-700 mb-1">券种 / 优惠方式</label>
          <div className="flex gap-1">
            <select
              value={form.voucher_category}
              onChange={(e) =>
                setForm({
                  ...form,
                  voucher_category: e.target.value,
                  discount_value: e.target.value === 'free_shipping' ? 0 : form.discount_value || 10,
                })
              }
              className="w-1/2 px-2 py-2 rounded-xl border border-slate-200 bg-white"
            >
              <option value="discount">满减/折扣</option>
              <option value="free_shipping">免运费券</option>
              <option value="first_order">首单券</option>
            </select>
            <select
              value={form.discount_type}
              disabled={form.voucher_category === 'free_shipping'}
              onChange={(e) => setForm({ ...form, discount_type: e.target.value })}
              className="w-1/2 px-2 py-2 rounded-xl border border-slate-200 bg-white disabled:opacity-50"
            >
              <option value="fixed">RM</option>
              <option value="percent">%</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            {form.voucher_category === 'free_shipping'
              ? '面额（免邮自动 0）'
              : form.discount_type === 'fixed'
                ? '减免金额 (RM) *'
                : '折扣比例 (%) *'}
          </label>
          <input
            type="number"
            step="0.01"
            min={form.voucher_category === 'free_shipping' ? '0' : '0.01'}
            max={form.discount_type === 'percent' ? '100' : undefined}
            required
            disabled={form.voucher_category === 'free_shipping'}
            value={form.voucher_category === 'free_shipping' ? 0 : form.discount_value}
            onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 disabled:bg-slate-100"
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
        <div>
          <label className="block font-semibold text-slate-700 mb-1">生效时间 (选填)</label>
          <input
            type="datetime-local"
            value={form.starts_at}
            onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">截止时间 (选填)</label>
          <input
            type="datetime-local"
            value={form.expires_at}
            onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="sm:col-span-3 lg:col-span-2 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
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
                <th className="px-4 py-3">有效期</th>
                <th className="px-4 py-3">已核销</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vouchers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    暂无优惠券记录，请在上方表单创建。
                  </td>
                </tr>
              ) : (
                vouchers.map((v) => (
                <tr key={v.id}>
                  <td className="px-4 py-3">
                    <div className="font-mono font-bold text-brand-600">{v.code}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {v.voucher_category === 'free_shipping' && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 text-[10px] font-semibold">
                          免运费券
                        </span>
                      )}
                      {v.voucher_category === 'first_order' && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 text-[10px] font-semibold">
                          首单券
                        </span>
                      )}
                      {v.scope_type && v.scope_type !== 'platform' && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">
                          {v.scope_type === 'merchant' ? '定向店铺' : '代理团队'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{v.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {v.voucher_category === 'free_shipping'
                        ? '免除订单运费'
                        : v.discount_type === 'fixed'
                          ? `减 ${formatMYR(v.discount_value)}`
                          : `优惠 ${v.discount_value}%${
                              v.max_discount_myr ? ` (封顶 ${formatMYR(v.max_discount_myr)})` : ''
                            }`}
                    </div>
                  </td>
                  <td className="px-4 py-3">满 {formatMYR(v.min_spend_myr)}</td>
                  <td className="px-4 py-3 text-[11px] text-slate-500">
                    {v.starts_at || v.expires_at ? (
                      <>
                        <div>起：{v.starts_at ? formatDateTimeMY(v.starts_at) : '立即生效'}</div>
                        <div>止：{v.expires_at ? formatDateTimeMY(v.expires_at) : '长期有效'}</div>
                      </>
                    ) : (
                      '长期有效'
                    )}
                  </td>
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
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(v)}
                        title="编辑优惠券"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> 编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(v.id, v.code)}
                        title="删除优惠券"
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>

      {editingVoucher && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-lg p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                编辑优惠券 · {editingVoucher.code}
              </h3>
              <button
                type="button"
                onClick={() => setEditingVoucher(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">优惠码 *</label>
                <input
                  type="text"
                  required
                  value={editingVoucher.code}
                  onChange={(e) =>
                    setEditingVoucher({
                      ...editingVoucher,
                      code: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">优惠券标题 *</label>
                <input
                  type="text"
                  required
                  value={editingVoucher.title}
                  onChange={(e) =>
                    setEditingVoucher({ ...editingVoucher, title: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">券种 / 优惠方式</label>
                <div className="flex gap-1.5">
                  <select
                    value={editingVoucher.voucher_category || 'discount'}
                    onChange={(e) =>
                      setEditingVoucher({
                        ...editingVoucher,
                        voucher_category: e.target.value,
                        discount_value:
                          e.target.value === 'free_shipping'
                            ? 0
                            : editingVoucher.discount_value || 10,
                      })
                    }
                    className="w-1/2 px-2 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="discount">满减/折扣</option>
                    <option value="free_shipping">免运费券</option>
                    <option value="first_order">首单券</option>
                  </select>
                  <select
                    value={editingVoucher.discount_type}
                    disabled={editingVoucher.voucher_category === 'free_shipping'}
                    onChange={(e) =>
                      setEditingVoucher({ ...editingVoucher, discount_type: e.target.value })
                    }
                    className="w-1/2 px-2 py-2 rounded-xl border border-slate-200 bg-white disabled:opacity-50"
                  >
                    <option value="fixed">固定减免 (RM)</option>
                    <option value="percent">百分比折扣 (%)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {editingVoucher.voucher_category === 'free_shipping'
                    ? '面额（免邮自动 0）'
                    : editingVoucher.discount_type === 'fixed'
                      ? '减免金额 (RM) *'
                      : '折扣比例 (%) *'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={editingVoucher.voucher_category === 'free_shipping' ? '0' : '0.01'}
                  max={editingVoucher.discount_type === 'percent' ? '100' : undefined}
                  required
                  disabled={editingVoucher.voucher_category === 'free_shipping'}
                  value={
                    editingVoucher.voucher_category === 'free_shipping'
                      ? 0
                      : editingVoucher.discount_value
                  }
                  onChange={(e) =>
                    setEditingVoucher({ ...editingVoucher, discount_value: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">最低消费 (RM)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editingVoucher.min_spend_myr}
                  onChange={(e) =>
                    setEditingVoucher({ ...editingVoucher, min_spend_myr: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  最高立减 (RM, 选填)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editingVoucher.max_discount_myr}
                  onChange={(e) =>
                    setEditingVoucher({ ...editingVoucher, max_discount_myr: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  总发放次数 (选填)
                </label>
                <input
                  type="number"
                  min="1"
                  value={editingVoucher.usage_limit}
                  onChange={(e) =>
                    setEditingVoucher({ ...editingVoucher, usage_limit: e.target.value })
                  }
                  placeholder="不限"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingVoucher.is_active)}
                    onChange={(e) =>
                      setEditingVoucher({ ...editingVoucher, is_active: e.target.checked })
                    }
                    className="rounded text-brand-500"
                  />
                  启用该优惠券
                </label>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">生效时间 (选填)</label>
                <input
                  type="datetime-local"
                  value={editingVoucher.starts_at}
                  onChange={(e) =>
                    setEditingVoucher({ ...editingVoucher, starts_at: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">截止时间 (选填)</label>
                <input
                  type="datetime-local"
                  value={editingVoucher.expires_at}
                  onChange={(e) =>
                    setEditingVoucher({ ...editingVoucher, expires_at: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingVoucher(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
              >
                {savingEdit ? '保存中...' : '保存优惠券'}
              </button>
            </div>
          </form>
        </div>
      )}
        </>
      )}
    </div>
  );
}
