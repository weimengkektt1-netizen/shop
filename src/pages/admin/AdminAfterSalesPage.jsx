import { useCallback, useEffect, useState } from 'react';
import { Gavel, CheckCircle2, XCircle } from 'lucide-react';
import {
  AFTER_SALES_STATUS_LABELS,
  AFTER_SALES_TYPE_LABELS,
  adminResolveAfterSales,
  fetchAllAfterSalesAdmin,
} from '../../services/afterSalesService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

export default function AdminAfterSalesPage() {
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState('disputed_admin');
  const [noteById, setNoteById] = useState({});
  const [amountById, setAmountById] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllAfterSalesAdmin(statusFilter);
      setRequests(list);
      const map = {};
      list.forEach((r) => {
        map[r.id] = r.requested_amount_myr;
      });
      setAmountById(map);
    } catch (err) {
      setError(err.message || '加载全站售后仲裁列表失败');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleResolve = async (reqId, decision) => {
    setError('');
    try {
      await adminResolveAfterSales({
        requestId: reqId,
        decision,
        note: noteById[reqId] || '平台仲裁执行处理',
        refundAmountMYR: decision === 'approve_refund' ? amountById[reqId] : null,
      });
      await load();
    } catch (err) {
      setError(err.message || '仲裁执行失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Gavel className="w-5 h-5 text-brand-500" /> 售后维权与平台仲裁中心
          </h2>
          <p className="text-xs text-slate-500">
            处理买家申诉争议及已结算订单的强制退款冲销；所有仲裁均有审计日志留存
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="disputed_admin">仅看平台仲裁中</option>
          <option value="all">全部售后记录</option>
          <option value="pending_merchant">待商家处理</option>
          <option value="resolved_refunded">已退款完成</option>
          <option value="resolved_rejected">已驳回</option>
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : requests.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          当前筛选条件下暂无售后记录
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => {
            const resolvable = !['resolved_refunded', 'cancelled'].includes(r.status);
            return (
              <div
                key={r.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">
                      {r.rma_number} · 订单 {r.orders?.order_number} · 店铺 {r.merchants?.store_name}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      买家：{r.profiles?.full_name || r.profiles?.email} · {formatDateTimeMY(r.created_at)}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                    {AFTER_SALES_STATUS_LABELS[r.status] || r.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-xl">
                  <div>
                    类型：<strong>{AFTER_SALES_TYPE_LABELS[r.request_type] || r.request_type}</strong>
                  </div>
                  <div>
                    实付金额：<strong>{formatMYR(r.orders?.total_myr)}</strong>
                  </div>
                  <div>
                    申请退款：<strong className="text-brand-600">{formatMYR(r.requested_amount_myr)}</strong>
                  </div>
                  <div>
                    支付状态：<strong>{r.orders?.payment_status}</strong>
                  </div>
                </div>

                <div className="text-slate-700 space-y-1">
                  <div>
                    <strong>原因：</strong>
                    {r.reason}
                  </div>
                  {r.description && <div className="text-slate-600 whitespace-pre-wrap">{r.description}</div>}
                  {r.merchant_note && (
                    <div className="text-amber-800 bg-amber-50 p-2 rounded-lg">
                      商家说明：{r.merchant_note}
                    </div>
                  )}
                </div>

                {(r.evidence_urls || []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {r.evidence_urls.map((u, idx) => (
                      <a key={idx} href={u} target="_blank" rel="noreferrer">
                        <img src={u} alt="" className="w-16 h-16 rounded-lg object-cover border border-slate-200" />
                      </a>
                    ))}
                  </div>
                )}

                {resolvable && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={noteById[r.id] || ''}
                        onChange={(e) => setNoteById((p) => ({ ...p, [r.id]: e.target.value }))}
                        placeholder="平台仲裁结论说明..."
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={r.orders?.total_myr || r.requested_amount_myr}
                        value={amountById[r.id] ?? r.requested_amount_myr}
                        onChange={(e) => setAmountById((p) => ({ ...p, [r.id]: e.target.value }))}
                        className="px-3 py-2 rounded-xl border border-slate-200"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {r.request_type !== 'exchange' && (
                        <button
                          type="button"
                          onClick={() => handleResolve(r.id, 'approve_refund')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> 裁定退款并入买家钱包
                        </button>
                      )}
                      {r.request_type === 'exchange' && (
                        <button
                          type="button"
                          onClick={() => handleResolve(r.id, 'approve_exchange')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> 裁定同意换货
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleResolve(r.id, 'reject')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" /> 裁定维持原判/驳回
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
