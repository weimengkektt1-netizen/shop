import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle, PackageCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  AFTER_SALES_STATUS_LABELS,
  AFTER_SALES_TYPE_LABELS,
  fetchMerchantAfterSales,
  merchantReviewAfterSales,
} from '../../services/afterSalesService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

export default function MerchantAfterSalesPage() {
  const { merchantInfo } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [noteById, setNoteById] = useState({});
  const [amountById, setAmountById] = useState({});
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!merchantInfo?.id) return;
    setLoading(true);
    try {
      const list = await fetchMerchantAfterSales(merchantInfo.id);
      setRequests(list);
      const amtMap = {};
      list.forEach((r) => {
        amtMap[r.id] = r.requested_amount_myr;
      });
      setAmountById(amtMap);
    } catch (err) {
      setError(err.message || '加载售后列表失败');
    } finally {
      setLoading(false);
    }
  }, [merchantInfo?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAction = async (reqId, decision) => {
    setError('');
    try {
      await merchantReviewAfterSales({
        requestId: reqId,
        decision,
        note: noteById[reqId] || '',
        approvedAmountMYR: decision === 'approve_refund' ? amountById[reqId] : null,
      });
      await load();
    } catch (err) {
      setError(err.message || '处理售后请求失败');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">店铺售后与退换货管理</h2>
        <p className="text-xs text-slate-500">
          处理买家提交的退款、退货退款及换货申请；核准退款将原子退回买家钱包并冲销订单分账
        </p>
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
          暂无本店售后申请
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => {
            const actionable = ['pending_merchant', 'approved_return'].includes(r.status);
            return (
              <div
                key={r.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">
                      {r.rma_number} · 订单 {r.orders?.order_number || '-'}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      买家：{r.profiles?.full_name || r.profiles?.email} · {formatDateTimeMY(r.created_at)}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                    {AFTER_SALES_STATUS_LABELS[r.status] || r.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl">
                  <div>
                    类型：<strong>{AFTER_SALES_TYPE_LABELS[r.request_type] || r.request_type}</strong>
                  </div>
                  <div>
                    订单实付：<strong>{formatMYR(r.orders?.total_myr)}</strong>
                  </div>
                  <div>
                    买家申退：<strong className="text-brand-600">{formatMYR(r.requested_amount_myr)}</strong>
                  </div>
                </div>

                <div className="text-slate-700">
                  <strong>原因：</strong>
                  {r.reason}
                  {r.description && <p className="text-slate-500 mt-1">{r.description}</p>}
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

                {actionable && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={noteById[r.id] || ''}
                        onChange={(e) => setNoteById((p) => ({ ...p, [r.id]: e.target.value }))}
                        placeholder="填写退货地址、处理说明或驳回理由..."
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200"
                      />
                      {r.request_type !== 'exchange' && (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={r.orders?.total_myr || r.requested_amount_myr}
                          value={amountById[r.id] ?? r.requested_amount_myr}
                          onChange={(e) => setAmountById((p) => ({ ...p, [r.id]: e.target.value }))}
                          placeholder="核准退款 RM"
                          className="px-3 py-2 rounded-xl border border-slate-200"
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {r.request_type === 'return_refund' && r.status === 'pending_merchant' && (
                        <button
                          type="button"
                          onClick={() => handleAction(r.id, 'approve_return')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold"
                        >
                          <PackageCheck className="w-3.5 h-3.5" /> 同意退货寄回
                        </button>
                      )}
                      {r.request_type !== 'exchange' && (
                        <button
                          type="button"
                          onClick={() => handleAction(r.id, 'approve_refund')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> 同意退款至买家钱包
                        </button>
                      )}
                      {r.request_type === 'exchange' && (
                        <button
                          type="button"
                          onClick={() => handleAction(r.id, 'approve_exchange')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> 同意换货并安排补发
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAction(r.id, 'reject')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" /> 驳回申请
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
