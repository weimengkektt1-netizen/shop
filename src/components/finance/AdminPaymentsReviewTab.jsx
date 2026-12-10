import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CreditCard, Eye, RefreshCw, Search, X, XCircle } from 'lucide-react';
import {
  PAYMENT_TX_STATUS_LABELS,
  fetchAllPaymentTransactionsAdmin,
  verifyPaymentTransactionAdmin,
} from '../../services/financeService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

export default function AdminPaymentsReviewTab({ onVerified }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [noteDrafts, setNoteDrafts] = useState({});
  const [previewProof, setPreviewProof] = useState(null);
  const [verifyingId, setVerifyingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchAllPaymentTransactionsAdmin();
      setRows(list);
    } catch (err) {
      setError(err.message || '加载收款流水失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        r.payment_ref,
        r.payment_method,
        r.proof_note,
        r.buyerProfile?.full_name,
        r.buyerProfile?.email,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, statusFilter, search]);

  const handleVerify = async (tx, decision) => {
    if (
      !window.confirm(
        decision === 'paid'
          ? `确认核验通过支付单 ${tx.payment_ref}（${formatMYR(tx.amount_myr)}）并立即放行关联订单？`
          : `确定驳回支付单 ${tx.payment_ref} 的付款凭证吗？`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    setVerifyingId(tx.id);
    try {
      await verifyPaymentTransactionAdmin(tx.id, decision, noteDrafts[tx.id] || '');
      setNotice(
        decision === 'paid' ? '已核验通过并放行关联订单入账。' : '已驳回该笔收款凭证。'
      );
      await load();
      await onVerified?.();
    } catch (err) {
      setError(err.message || '核验操作失败');
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
        <div className="md:col-span-7 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索支付单号、买家邮箱、转账参考号..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部支付状态</option>
            <option value="awaiting_verification">待财务核验凭证</option>
            <option value="pending">待付款</option>
            <option value="paid">已实付入账</option>
            <option value="failed">付款失败/驳回</option>
            <option value="expired">已超时取消</option>
            <option value="refunded">已退款</option>
          </select>
        </div>
        <div className="md:col-span-2 flex justify-end">
          <button
            type="button"
            onClick={load}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新
          </button>
        </div>
      </div>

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

      {loading ? (
        <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
          暂无支付交易流水
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">支付单号 / 方式</th>
                  <th className="px-4 py-3">买家</th>
                  <th className="px-4 py-3">金额</th>
                  <th className="px-4 py-3">转账凭证 / 网关信息</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">核验操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slate-900 flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5 text-brand-500" />
                        {tx.payment_ref}
                      </div>
                      <div className="text-[11px] text-slate-500 uppercase mt-0.5">
                        {tx.payment_method} · {formatDateTimeMY(tx.created_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {tx.buyerProfile?.full_name || '-'}
                      </div>
                      <div className="text-[11px] text-slate-400">{tx.buyerProfile?.email}</div>
                    </td>
                    <td className="px-4 py-3 font-extrabold text-brand-600">
                      {formatMYR(tx.amount_myr)}
                    </td>
                    <td className="px-4 py-3 max-w-xs space-y-1.5">
                      <div className="text-slate-700">{tx.proof_note || '未提交转账备注'}</div>
                      {tx.proof_url && (
                        <button
                          type="button"
                          onClick={() => setPreviewProof(tx)}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-semibold border border-sky-200"
                        >
                          <img
                            src={tx.proof_url}
                            alt="转账凭证截图"
                            className="w-6 h-6 rounded object-cover border border-sky-200"
                          />
                          <Eye className="w-3.5 h-3.5" />
                          <span>查看转账截图</span>
                        </button>
                      )}
                      <div className="text-[11px] text-slate-400">{tx.gateway_provider}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex whitespace-nowrap px-2.5 py-0.5 rounded-full border font-medium ${
                          tx.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : tx.status === 'awaiting_verification'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : tx.status === 'failed'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {PAYMENT_TX_STATUS_LABELS[tx.status] || tx.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {['pending', 'awaiting_verification'].includes(tx.status) ? (
                        <div className="inline-flex flex-col items-end gap-1.5">
                          <input
                            type="text"
                            placeholder="核验备注"
                            value={noteDrafts[tx.id] || ''}
                            onChange={(e) =>
                              setNoteDrafts({ ...noteDrafts, [tx.id]: e.target.value })
                            }
                            className="w-36 px-2.5 py-1 rounded-lg border border-slate-200 text-xs"
                          />
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={verifyingId === tx.id}
                              onClick={() => handleVerify(tx, 'paid')}
                              className="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> 确认到账
                            </button>
                            <button
                              type="button"
                              disabled={verifyingId === tx.id}
                              onClick={() => handleVerify(tx, 'failed')}
                              className="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> 驳回
                            </button>
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {tx.verified_at ? formatDateTimeMY(tx.verified_at) : tx.failure_reason || '已结束'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {previewProof && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  买家付款凭证截图 · {previewProof.payment_ref}
                </h3>
                <p className="text-slate-500 mt-0.5">
                  买家：{previewProof.buyerProfile?.email || '-'} · 应付{' '}
                  <strong className="text-brand-600">{formatMYR(previewProof.amount_myr)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProof(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex items-center justify-center max-h-[65vh] overflow-auto">
              <img
                src={previewProof.proof_url}
                alt="买家付款截图"
                className="max-h-[58vh] w-auto rounded-xl object-contain"
              />
            </div>
            {previewProof.proof_note && (
              <div className="p-2.5 rounded-xl bg-slate-50 text-slate-700">
                买家转账备注：{previewProof.proof_note}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
