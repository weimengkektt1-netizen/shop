import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, RotateCcw, Gavel } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  AFTER_SALES_STATUS_LABELS,
  AFTER_SALES_TYPE_LABELS,
  buyerCancelAfterSales,
  buyerEscalateAfterSales,
  fetchBuyerAfterSales,
} from '../../services/afterSalesService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

export default function BuyerAfterSalesPage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [noteByReq, setNoteByReq] = useState({});

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const list = await fetchBuyerAfterSales(user.id);
      setRequests(list);
    } catch (err) {
      setError(err.message || '加载售后记录失败');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleEscalate = async (reqId) => {
    setError('');
    setBusyId(reqId);
    try {
      await buyerEscalateAfterSales(reqId, noteByReq[reqId] || '买家申请平台仲裁核查');
      await load();
    } catch (err) {
      setError(err.message || '发起平台仲裁失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (reqId) => {
    if (!window.confirm('确定撤销此售后申请吗？')) return;
    setError('');
    setBusyId(reqId);
    try {
      await buyerCancelAfterSales(reqId);
      await load();
    } catch (err) {
      setError(err.message || '撤销失败');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">售后与退款维权记录</h2>
          <p className="text-xs text-slate-500">
            查看退款/退换货审核进度；如对商家处理结果有异议，可一键提交平台客服仲裁
          </p>
        </div>
        <Link
          to="/buyer/orders"
          className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          前往订单发起售后
        </Link>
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
          暂无售后退款或退换货记录。如需售后，请进入具体订单详情页点击“申请售后”。
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => {
            const canEscalate = ['pending_merchant', 'approved_return', 'resolved_rejected'].includes(
              r.status
            );
            const canCancel = ['pending_merchant', 'approved_return', 'disputed_admin'].includes(
              r.status
            );
            return (
              <div
                key={r.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">
                      售后单号：{r.rma_number} · 订单：{r.orders?.order_number || '-'}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      店铺：{r.merchants?.store_name || '-'} · 申请时间：{formatDateTimeMY(r.created_at)}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                    {AFTER_SALES_STATUS_LABELS[r.status] || r.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl">
                  <div>
                    <span className="text-slate-400">售后类型：</span>
                    <strong className="text-slate-800">
                      {AFTER_SALES_TYPE_LABELS[r.request_type] || r.request_type}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">申请退款：</span>
                    <strong className="text-brand-600">
                      {r.request_type === 'exchange' ? '换货 RM 0.00' : formatMYR(r.requested_amount_myr)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">实退入账：</span>
                    <strong className="text-emerald-600">{formatMYR(r.approved_amount_myr)}</strong>
                  </div>
                </div>

                <div className="space-y-1 text-slate-700">
                  <div>
                    <strong>原因：</strong>
                    {r.reason}
                  </div>
                  {r.description && <div className="text-slate-600 whitespace-pre-wrap">{r.description}</div>}
                  {r.merchant_note && (
                    <div className="p-2 rounded-lg bg-amber-50 text-amber-900">
                      <strong>商家回复：</strong>
                      {r.merchant_note}
                    </div>
                  )}
                  {r.admin_note && (
                    <div className="p-2 rounded-lg bg-indigo-50 text-indigo-900">
                      <strong>平台仲裁结果：</strong>
                      {r.admin_note}
                    </div>
                  )}
                </div>

                {(r.evidence_urls || []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {r.evidence_urls.map((u, idx) => (
                      <a key={idx} href={u} target="_blank" rel="noreferrer">
                        <img
                          src={u}
                          alt="售后凭证"
                          className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                        />
                      </a>
                    ))}
                  </div>
                )}

                {(canEscalate || canCancel) && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    {canEscalate && (
                      <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                        <input
                          type="text"
                          value={noteByReq[r.id] || ''}
                          onChange={(e) => setNoteByReq((p) => ({ ...p, [r.id]: e.target.value }))}
                          placeholder="申诉补充说明..."
                          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200"
                        />
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => handleEscalate(r.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold disabled:opacity-50"
                        >
                          <Gavel className="w-3.5 h-3.5" /> {busyId === r.id ? '处理中...' : '申请平台仲裁'}
                        </button>
                      </div>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleCancel(r.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> 撤销申请
                      </button>
                    )}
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
