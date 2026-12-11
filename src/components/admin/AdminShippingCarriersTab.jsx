import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  createShippingCarrierAdmin,
  deleteShippingCarrierAdmin,
  fetchAllShippingCarriersAdmin,
  updateShippingCarrierAdmin,
} from '../../services/logisticsService.js';
import { formatMYR } from '../../lib/formatters.js';

const EMPTY_CARRIER_FORM = {
  code: '',
  name: '',
  is_enabled: true,
  west_base_myr: '8.00',
  west_per_kg_myr: '2.50',
  east_base_myr: '15.00',
  east_per_kg_myr: '6.00',
  free_threshold_myr: '',
  estimated_days: '2-4 个工作日',
  tracking_url_template: '',
  sort_order: 20,
};

export default function AdminShippingCarriersTab() {
  const [carriers, setCarriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  // Create or Edit Modal state
  const [modalMode, setModalMode] = useState(null); // 'create' | 'edit' | null
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_CARRIER_FORM);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchAllShippingCarriersAdmin();
      setCarriers(list);
    } catch (err) {
      setError(err.message || '加载物流配置失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreateModal = () => {
    const nextOrder =
      carriers.length > 0
        ? Math.max(...carriers.map((c) => Number(c.sort_order || 0))) + 1
        : 1;
    setEditingId(null);
    setForm({ ...EMPTY_CARRIER_FORM, sort_order: nextOrder });
    setModalError('');
    setModalMode('create');
  };

  const openEditModal = (c) => {
    setEditingId(c.id);
    setForm({
      code: c.code || '',
      name: c.name || '',
      is_enabled: c.is_enabled !== false,
      west_base_myr: String(c.west_base_myr ?? 8),
      west_per_kg_myr: String(c.west_per_kg_myr ?? 2.5),
      east_base_myr: String(c.east_base_myr ?? 15),
      east_per_kg_myr: String(c.east_per_kg_myr ?? 6),
      free_threshold_myr: c.free_threshold_myr == null ? '' : String(c.free_threshold_myr),
      estimated_days: c.estimated_days || '2-5 个工作日',
      tracking_url_template: c.tracking_url_template || '',
      sort_order: c.sort_order ?? 10,
    });
    setModalError('');
    setModalMode('edit');
  };

  const closeModal = () => {
    setModalMode(null);
    setEditingId(null);
    setModalError('');
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    setSaving(true);
    setModalError('');
    setMsg('');
    setError('');
    try {
      if (modalMode === 'create') {
        const created = await createShippingCarrierAdmin(form);
        setMsg(`已新增物流承运商「${created.name}」，结账与商家发货页将同步生效。`);
      } else if (modalMode === 'edit' && editingId) {
        const updated = await updateShippingCarrierAdmin(editingId, form);
        setMsg(`已保存承运商「${updated.name}」的运费与配置修改。`);
      }
      closeModal();
      await load();
    } catch (err) {
      setModalError(err.message || '保存物流配置失败');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (carrier) => {
    setTogglingId(carrier.id);
    setMsg('');
    setError('');
    try {
      const next = !carrier.is_enabled;
      await updateShippingCarrierAdmin(carrier.id, { ...carrier, is_enabled: next });
      setMsg(`已${next ? '启用' : '停用'}物流承运商「${carrier.name}」。`);
      await load();
    } catch (err) {
      setError(err.message || '切换物流渠道状态失败');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (carrier) => {
    if (
      !window.confirm(
        `确定要彻底删除物流承运商「${carrier.name} (${carrier.code})」吗？\n删除后买家结账页和商家发货下拉将不再显示该渠道（不影响历史订单记录）。`
      )
    ) {
      return;
    }
    setDeletingId(carrier.id);
    setMsg('');
    setError('');
    try {
      await deleteShippingCarrierAdmin(carrier.id);
      setMsg(`已删除物流承运商「${carrier.name}」。`);
      await load();
    } catch (err) {
      setError(err.message || '删除物流承运商失败');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-5 h-5 text-brand-500" /> 马来西亚物流承运商与按重运费规则
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            支持新增、编辑、启停与删除物流渠道；下单时按「首重 1kg + 续重/kg」结合东/西马自动核价，实时同步至结账与商家发货页
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
          >
            <Plus className="w-4 h-4" /> 新增物流渠道
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {carriers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500 space-y-3">
          <div>暂无任何物流承运商配置</div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
          >
            <Plus className="w-4 h-4" /> 立即新增第一个物流渠道
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">排序 / 物流名称</th>
                  <th className="px-4 py-3">西马运费 (首重 / 续重)</th>
                  <th className="px-4 py-3">东马运费 (首重 / 续重)</th>
                  <th className="px-4 py-3">免邮门槛 / 时效</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {carriers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-600 font-bold flex items-center justify-center text-[11px] shrink-0">
                          {c.sort_order ?? 0}
                        </span>
                        <div>
                          <div className="font-bold text-slate-900">{c.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {c.code}
                            {c.tracking_url_template ? ' · 已配追踪链接' : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        首重 {formatMYR(c.west_base_myr)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        续重 +{formatMYR(c.west_per_kg_myr)}/kg
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        首重 {formatMYR(c.east_base_myr)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        续重 +{formatMYR(c.east_per_kg_myr)}/kg
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {c.free_threshold_myr != null
                          ? `满 ${formatMYR(c.free_threshold_myr)} 免邮`
                          : '沿用全站默认'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.estimated_days || '2-5 个工作日'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={togglingId === c.id}
                        onClick={() => handleToggleEnabled(c)}
                        className={`px-2.5 py-0.5 rounded-full font-semibold border transition disabled:opacity-50 ${
                          c.is_enabled
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {c.is_enabled ? '已启用' : '已停用'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> 编辑
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === c.id}
                          onClick={() => handleDelete(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />{' '}
                          {deletingId === c.id ? '删除中...' : '删除'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Carrier Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveModal}
            className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Truck className="w-4 h-4 text-brand-500" />
                {modalMode === 'create' ? '新增物流承运商渠道' : `编辑物流承运商 · ${form.name}`}
              </h3>
              <button
                type="button"
                onClick={closeModal}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">承运商名称 *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如：Flash Express / Lalamove"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  渠道代码 Code（英文/数字，留空自动生成）
                </label>
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="例如：flash_express"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  西马首重 1kg 基础运费 (RM) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.west_base_myr}
                  onChange={(e) => setForm({ ...form, west_base_myr: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  西马续重每公斤加价 (RM/kg) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.west_per_kg_myr}
                  onChange={(e) => setForm({ ...form, west_per_kg_myr: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  东马首重 1kg 基础运费 (RM) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.east_base_myr}
                  onChange={(e) => setForm({ ...form, east_base_myr: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  东马续重每公斤加价 (RM/kg) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.east_per_kg_myr}
                  onChange={(e) => setForm({ ...form, east_per_kg_myr: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  渠道专属免邮门槛 (RM，留空沿用系统默认)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.free_threshold_myr}
                  onChange={(e) => setForm({ ...form, free_threshold_myr: e.target.value })}
                  placeholder="留空沿用系统默认免邮门槛"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">预计配送时效</label>
                <input
                  type="text"
                  value={form.estimated_days}
                  onChange={(e) => setForm({ ...form, estimated_days: e.target.value })}
                  placeholder="例如：1-3 个工作日"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">排序权重（越小越靠前）</label>
                <input
                  type="number"
                  value={form.sort_order}
                  onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.is_enabled)}
                    onChange={(e) => setForm({ ...form, is_enabled: e.target.checked })}
                    className="rounded text-brand-500"
                  />
                  启用该物流渠道（前台结账可见）
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  官方物流追踪链接模板（选填，使用 {'{tracking}'} 占位运单号）
                </label>
                <input
                  type="url"
                  value={form.tracking_url_template}
                  onChange={(e) => setForm({ ...form, tracking_url_template: e.target.value })}
                  placeholder="例如：https://tracking.pos.com.my/tracking/{tracking}"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-[11px]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? '保存中...' : modalMode === 'create' ? '确认新增' : '保存修改'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
