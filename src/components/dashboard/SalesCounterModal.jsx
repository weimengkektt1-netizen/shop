import { useEffect, useState } from 'react';
import {
  Activity,
  History,
  Lock,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  SALES_DISPLAY_MODES,
  extractSalesCounter,
} from '../../lib/salesCounter.js';
import {
  fetchSalesCounterLogs,
  saveProductSalesCounter,
  syncDueSalesCounters,
} from '../../services/salesCounterService.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import StatusBadge from '../common/StatusBadge.jsx';

export default function SalesCounterModal({ product, onClose, onSaved }) {
  const counter = extractSalesCounter(product);
  const actualCount = Number(product?.actual_sold_count ?? product?.sold_count ?? 0);

  const [form, setForm] = useState({
    enableSalesCounter: counter ? Boolean(counter.enable_sales_counter) : true,
    salesDisplayMode: counter?.sales_display_mode || 'actual',
    displaySoldCount: String(counter?.display_sold_count ?? 0),
    autoIncrement: Boolean(counter?.auto_increment),
    incrementInterval: String(counter?.increment_interval ?? 60),
    incrementAmount: String(counter?.increment_amount ?? 1),
    note: '',
  });
  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadLogs = async () => {
    if (!product?.id) return;
    setLoadingLogs(true);
    try {
      const list = await fetchSalesCounterLogs(product.id, 30);
      setLogs(list);
    } catch {
      setLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, [product?.id]);

  if (!product) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await saveProductSalesCounter({
        productId: product.id,
        displaySoldCount: form.displaySoldCount,
        salesDisplayMode: form.salesDisplayMode,
        enableSalesCounter: form.enableSalesCounter,
        autoIncrement: form.autoIncrement,
        incrementInterval: form.incrementInterval,
        incrementAmount: form.incrementAmount,
        note: form.note,
      });
      setNotice('自定义销量展示设置已保存，并写入审计修改记录。');
      setForm((prev) => ({ ...prev, note: '' }));
      await loadLogs();
      await onSaved?.();
    } catch (err) {
      setError(err.message || '保存销量设置失败');
    } finally {
      setSaving(false);
    }
  };

  const handleManualTick = async () => {
    setSyncing(true);
    setError('');
    setNotice('');
    try {
      const updated = await syncDueSalesCounters(product.id);
      if (updated > 0) {
        setNotice('已触发到期自动递增，展示数值已更新。');
        await loadLogs();
        await onSaved?.();
      } else {
        setNotice('当前未到下一次自动递增时间间隔（或未启用自动递增）。');
      }
    } catch (err) {
      setError(err.message || '执行递增检查失败');
    } finally {
      setSyncing(false);
    }
  };

  const selectedModeMeta = SALES_DISPLAY_MODES[form.salesDisplayMode] || SALES_DISPLAY_MODES.actual;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 space-y-5 text-xs">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-brand-500" />
              <h3 className="text-base font-bold text-slate-900">
                Custom Sales Counter · 自定义销量展示设置
              </h3>
            </div>
            <p className="text-slate-500 mt-0.5">
              商品：<strong>{product.name}</strong>
              {product.merchants?.store_name ? ` · 店铺：${product.merchants.store_name}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Locked Actual Sales Banner */}
        <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                <span>真实成交数量 (actual_sold_count)</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                  数据库触发器锁死 · 只读
                </span>
              </div>
              <div className="text-emerald-700 mt-0.5">
                仅由真实下单与退单事务自动维护，与下方模拟/测试展示数据物理隔离，绝不影响订单、营收或佣金
              </div>
            </div>
          </div>
          <div className="text-2xl font-extrabold text-emerald-800">{actualCount} 件</div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-200 cursor-pointer hover:bg-slate-50">
              <div>
                <div className="font-bold text-slate-900">启用前台销量显示 (enable_sales_counter)</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  关闭后商品卡片与详情页将隐藏销量区域
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.enableSalesCounter}
                onChange={(e) =>
                  setForm({ ...form, enableSalesCounter: e.target.checked })
                }
                className="w-4 h-4 rounded text-brand-500"
              />
            </label>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                展示模式 (sales_display_mode)
              </label>
              <select
                value={form.salesDisplayMode}
                onChange={(e) => setForm({ ...form, salesDisplayMode: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white font-semibold"
              >
                <option value="actual">真实销量（使用 actual_sold_count）</option>
                <option value="simulation">模拟展示（前台明确标注“模拟展示数据”）</option>
                <option value="test">测试数据（前台明确标注“测试环境数据”）</option>
              </select>
              <p className="text-[11px] text-slate-400 mt-1">{selectedModeMeta.description}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                前台展示数量 (display_sold_count)
              </label>
              <input
                type="number"
                min="0"
                disabled={form.salesDisplayMode === 'actual'}
                value={
                  form.salesDisplayMode === 'actual' ? actualCount : form.displaySoldCount
                }
                onChange={(e) => setForm({ ...form, displaySoldCount: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold disabled:bg-slate-100 disabled:text-slate-400"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                {form.salesDisplayMode === 'actual'
                  ? '真实模式下直接读取 actual_sold_count'
                  : '仅用于模拟/测试展示，不会改写真实成交'}
              </p>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                自动递增间隔（分钟 / increment_interval）
              </label>
              <input
                type="number"
                min="1"
                disabled={!form.autoIncrement || form.salesDisplayMode === 'actual'}
                value={form.incrementInterval}
                onChange={(e) => setForm({ ...form, incrementInterval: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                每次递增数量 (increment_amount)
              </label>
              <input
                type="number"
                min="1"
                disabled={!form.autoIncrement || form.salesDisplayMode === 'actual'}
                value={form.incrementAmount}
                onChange={(e) => setForm({ ...form, incrementAmount: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100"
              />
            </div>

            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={form.salesDisplayMode === 'actual'}
                  checked={form.autoIncrement && form.salesDisplayMode !== 'actual'}
                  onChange={(e) => setForm({ ...form, autoIncrement: e.target.checked })}
                  className="rounded text-brand-500 disabled:opacity-50"
                />
                <Activity className="w-4 h-4 text-brand-500" />
                <span>启用定时自动递增 (auto_increment，仅对模拟/测试展示模式生效)</span>
              </label>

              {counter?.auto_increment && counter?.sales_display_mode !== 'actual' && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleManualTick}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  检查并执行到期递增
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">修改备注说明（将写入审计记录）</label>
            <input
              type="text"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="例如：新品上线测试环境演示 / 切换回真实销量展示..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
            >
              关闭
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
            >
              {saving ? '保存中...' : '保存销量设置'}
            </button>
          </div>
        </form>

        {/* Audit History Logs */}
        <div className="border-t border-slate-200 pt-4 space-y-2">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <History className="w-4 h-4 text-brand-500" />
            销量修改审计记录（含操作人、修改时间与修改前后数值）
          </div>
          {loadingLogs ? (
            <div className="h-20 rounded-xl bg-slate-100 animate-pulse" />
          ) : logs.length === 0 ? (
            <div className="p-4 text-center text-slate-400 border border-slate-200 rounded-xl">
              暂无手动或自动修改记录
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-3 py-2">时间</th>
                    <th className="px-3 py-2">操作人 / 来源</th>
                    <th className="px-3 py-2">展示数值变更</th>
                    <th className="px-3 py-2">模式变更</th>
                    <th className="px-3 py-2">备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                        {formatDateTimeMY(l.created_at)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800">
                            {l.change_source === 'auto_increment'
                              ? '系统自动递增'
                              : l.actorProfile?.full_name || l.actorProfile?.email || '管理员'}
                          </span>
                          {l.changed_by_role && l.changed_by_role !== 'system' && (
                            <StatusBadge value={l.changed_by_role} type="role" />
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono">
                        {l.prev_display_sold_count ?? '-'} →{' '}
                        <strong className="text-brand-600">{l.next_display_sold_count}</strong>
                      </td>
                      <td className="px-3 py-2">
                        {(SALES_DISPLAY_MODES[l.prev_mode]?.label || l.prev_mode || '-')} →{' '}
                        <strong>
                          {SALES_DISPLAY_MODES[l.next_mode]?.label || l.next_mode}
                        </strong>
                        {l.next_enabled === false && (
                          <span className="ml-1 text-rose-600">(隐藏)</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{l.note || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
