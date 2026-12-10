import { useEffect, useState } from 'react';
import { Truck, CheckCircle2, Save } from 'lucide-react';
import {
  fetchAllShippingCarriersAdmin,
  updateShippingCarrierAdmin,
} from '../../services/logisticsService.js';

export default function AdminShippingCarriersTab() {
  const [carriers, setCarriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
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

  const updateLocal = (id, field, value) => {
    setCarriers((prev) =>
      prev.map((c) => (c.id === id ? { ...c, [field]: value } : c))
    );
  };

  const handleSave = async (carrier) => {
    setSavingId(carrier.id);
    setMsg('');
    setError('');
    try {
      await updateShippingCarrierAdmin(carrier.id, carrier);
      setMsg(`已保存承运商「${carrier.name}」的东/西马计重运费规则。`);
    } catch (err) {
      setError(err.message || '保存失败');
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Truck className="w-5 h-5 text-brand-500" /> 马来西亚物流承运商与按重运费规则
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          下单时按「首重 1kg 基础运费 + 续重每公斤加价」结合东/西马地区自动核价；留空免邮门槛则沿用系统默认设置
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {carriers.map((c) => (
          <div
            key={c.id}
            className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">
                  {c.code}
                </span>
                <input
                  type="text"
                  value={c.name}
                  onChange={(e) => updateLocal(c.id, 'name', e.target.value)}
                  className="font-bold text-slate-900 border border-slate-200 rounded-lg px-2.5 py-1 text-xs"
                />
              </div>

              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(c.is_enabled)}
                    onChange={(e) => updateLocal(c.id, 'is_enabled', e.target.checked)}
                    className="rounded text-brand-500"
                  />
                  <span className="font-semibold text-slate-700">启用此渠道</span>
                </label>
                <button
                  type="button"
                  disabled={savingId === c.id}
                  onClick={() => handleSave(c)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-brand-600 text-white font-semibold"
                >
                  <Save className="w-3.5 h-3.5" /> {savingId === c.id ? '保存中...' : '保存'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">西马首重1kg (RM)</label>
                <input
                  type="number"
                  step="0.01"
                  value={c.west_base_myr}
                  onChange={(e) => updateLocal(c.id, 'west_base_myr', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">西马续重/kg (RM)</label>
                <input
                  type="number"
                  step="0.01"
                  value={c.west_per_kg_myr}
                  onChange={(e) => updateLocal(c.id, 'west_per_kg_myr', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">东马首重1kg (RM)</label>
                <input
                  type="number"
                  step="0.01"
                  value={c.east_base_myr}
                  onChange={(e) => updateLocal(c.id, 'east_base_myr', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">东马续重/kg (RM)</label>
                <input
                  type="number"
                  step="0.01"
                  value={c.east_per_kg_myr}
                  onChange={(e) => updateLocal(c.id, 'east_per_kg_myr', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">渠道免邮门槛(选填)</label>
                <input
                  type="number"
                  step="0.01"
                  value={c.free_threshold_myr ?? ''}
                  placeholder="默认"
                  onChange={(e) => updateLocal(c.id, 'free_threshold_myr', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">预计时效</label>
                <input
                  type="text"
                  value={c.estimated_days || ''}
                  onChange={(e) => updateLocal(c.id, 'estimated_days', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                官方物流追踪链接模板（使用 {'{tracking}'} 占位运单号）
              </label>
              <input
                type="url"
                value={c.tracking_url_template || ''}
                onChange={(e) => updateLocal(c.id, 'tracking_url_template', e.target.value)}
                placeholder="例如：https://tracking.pos.com.my/tracking/{tracking}"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-[11px]"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
