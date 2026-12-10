import { useEffect, useState, useCallback, useMemo } from 'react';
import { Gavel, RefreshCw, Search, ExternalLink } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  AFTER_SALES_STATUS_LABELS,
  AFTER_SALES_TYPE_LABELS,
  fetchAgentAfterSales,
} from '../../services/afterSalesService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import { PAYMENT_STATUS_LABELS } from '../../lib/constants.js';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function AgentAfterSalesPage() {
  const { agentTeamInfo } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [keyword, setKeyword] = useState('');

  const load = useCallback(async () => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const list = await fetchAgentAfterSales(agentTeamInfo.id);
      setRows(list);
    } catch (err) {
      setError(err.message || '加载团队售后监控失败');
    } finally {
      setLoading(false);
    }
  }, [agentTeamInfo?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (r.rma_number || '').toLowerCase().includes(q) ||
        (r.orders?.order_number || '').toLowerCase().includes(q) ||
        (r.merchants?.store_name || '').toLowerCase().includes(q) ||
        (r.profiles?.full_name || '').toLowerCase().includes(q) ||
        (r.reason || '').toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, keyword]);

  const disputedCount = rows.filter((r) => r.status === 'disputed_admin').length;
  const pendingCount = rows.filter((r) => r.status === 'pending_merchant').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">团队售后与退款监控</h2>
          <p className="text-xs text-slate-500 mt-1">
            实时跟踪旗下商家收到的退款、退货、换货与平台仲裁工单（仅限本团队数据）
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className="w-3.5 h-3.5" /> 刷新列表
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">团队售后工单总数</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{rows.length}</div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <div className="text-xs text-amber-800 font-semibold">待商家审核</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{pendingCount}</div>
        </div>
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4">
          <div className="text-xs text-rose-800 font-semibold">已升级平台仲裁</div>
          <div className="text-2xl font-extrabold text-rose-700 mt-1">{disputedCount}</div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索售后单号、订单号、商家或买家..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
        >
          <option value="all">全部状态</option>
          {Object.entries(AFTER_SALES_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="h-40 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Gavel}
          title="暂无匹配的团队售后记录"
          description="当团队旗下商家出现买家退款或退换货申请时，将在此实时汇总。"
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-slate-900">{r.rma_number}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                    {AFTER_SALES_TYPE_LABELS[r.request_type] || r.request_type}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold ${
                      r.status === 'disputed_admin'
                        ? 'bg-rose-50 text-rose-700'
                        : r.status === 'pending_merchant'
                          ? 'bg-amber-50 text-amber-700'
                          : r.status === 'resolved_refunded' || r.status === 'resolved_exchanged'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {AFTER_SALES_STATUS_LABELS[r.status] || r.status}
                  </span>
                </div>
                <span className="text-slate-400">{formatDateTimeMY(r.created_at)}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs text-slate-600">
                <div>
                  商家店铺：<strong className="text-slate-900">{r.merchants?.store_name || '-'}</strong>
                </div>
                <div>
                  关联订单：<span className="font-mono text-slate-900">{r.orders?.order_number || '-'}</span>
                </div>
                <div>
                  买家：{r.profiles?.full_name || '买家'} ({r.profiles?.email || '-'})
                </div>
                <div>
                  申请退款：
                  <strong className="text-brand-600">{formatMYR(r.requested_amount_myr)}</strong>
                  {r.orders?.payment_status && (
                    <span className="ml-1.5 text-[11px] text-slate-400">
                      ({PAYMENT_STATUS_LABELS[r.orders.payment_status] || r.orders.payment_status})
                    </span>
                  )}
                </div>
              </div>

              <div className="text-xs text-slate-700">
                原因：<strong>{r.reason}</strong>
                {r.description && <p className="text-slate-500 mt-1">{r.description}</p>}
              </div>

              {Array.isArray(r.evidence_urls) && r.evidence_urls.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {r.evidence_urls.map((url, idx) => (
                    <a
                      key={idx}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-700 font-medium"
                    >
                      查看凭证图 #{idx + 1} <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              )}

              {(r.merchant_note || r.admin_note) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {r.merchant_note && (
                    <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-100 text-amber-900">
                      <strong>商家备注：</strong>
                      {r.merchant_note}
                    </div>
                  )}
                  {r.admin_note && (
                    <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-indigo-900">
                      <strong>平台仲裁说明：</strong>
                      {r.admin_note}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
