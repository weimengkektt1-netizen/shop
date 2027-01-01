import { useCallback, useEffect, useMemo, useState } from 'react';
import { Gavel, CheckCircle2, XCircle, Search, Download } from 'lucide-react';
import {
  AFTER_SALES_STATUS_LABELS,
  AFTER_SALES_TYPE_LABELS,
  adminResolveAfterSales,
  fetchAllAfterSalesAdmin,
} from '../../services/afterSalesService.js';
import { downloadCSVFile } from '../../services/csvProductService.js';
import {
  filterAdminAfterSalesRequests,
  isAdminAfterSalesRefunded,
} from '../../lib/afterSalesFilters.js';
import { PAYMENT_STATUS_LABELS } from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

export default function AdminAfterSalesPage() {
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState('disputed_admin');
  const [showRefunded, setShowRefunded] = useState(false);
  const [search, setSearch] = useState('');
  const [noteById, setNoteById] = useState({});
  const [amountById, setAmountById] = useState({});
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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

  const hiddenRefundedCount = useMemo(
    () => requests.filter((r) => isAdminAfterSalesRefunded(r)).length,
    [requests]
  );

  const filteredRequests = useMemo(
    () => filterAdminAfterSalesRequests(requests, search, { showRefunded }),
    [requests, search, showRefunded]
  );

  const handleToggleShowRefunded = () => {
    setShowRefunded((prev) => {
      const next = !prev;
      if (!next && statusFilter === 'resolved_refunded') {
        setStatusFilter('disputed_admin');
      }
      return next;
    });
  };

  const handleStatusFilterChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    if (nextStatus === 'resolved_refunded' && !showRefunded) {
      setShowRefunded(true);
    }
  };

  const handleResolve = async (r, decision) => {
    const labelMap = {
      approve_refund: `裁定退款 ${formatMYR(amountById[r.id] ?? r.requested_amount_myr)} 入买家钱包（将冲销商家/代理分账，不可撤回）`,
      approve_exchange: '裁定同意换货',
      reject: '裁定维持原判/驳回该售后申请',
    };
    if (!window.confirm(`确认对售后单 ${r.rma_number} 执行「${labelMap[decision]}」？`)) {
      return;
    }
    setError('');
    setNotice('');
    setResolvingId(r.id);
    try {
      await adminResolveAfterSales({
        requestId: r.id,
        decision,
        note: noteById[r.id] || '平台仲裁执行处理',
        refundAmountMYR: decision === 'approve_refund' ? amountById[r.id] : null,
      });
      setNotice(`售后单 ${r.rma_number} 仲裁决定已执行生效。`);
      await load();
    } catch (err) {
      setError(err.message || '仲裁执行失败');
    } finally {
      setResolvingId(null);
    }
  };

  const handleExportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['售后单号', '订单号', '商家店铺', '买家邮箱', '类型', '状态', '申请金额(RM)', '核准金额(RM)', '原因', '申请时间'];
    const rows = filteredRequests.map((r) =>
      [
        r.rma_number,
        r.orders?.order_number || '',
        r.merchants?.store_name || '',
        r.profiles?.email || '',
        AFTER_SALES_TYPE_LABELS[r.request_type] || r.request_type,
        AFTER_SALES_STATUS_LABELS[r.status] || r.status,
        Number(r.requested_amount_myr || 0).toFixed(2),
        Number(r.approved_amount_myr || 0).toFixed(2),
        r.reason || '',
        formatDateTimeMY(r.created_at),
      ]
        .map(esc)
        .join(',')
    );
    downloadCSVFile(
      `myyoupin-after-sales-${new Date().toISOString().slice(0, 10)}.csv`,
      `\uFEFF${headers.map(esc).join(',')}\r\n${rows.join('\r\n')}`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Gavel className="w-5 h-5 text-brand-500" /> 退款审核与售后仲裁中心
          </h2>
          <p className="text-xs text-slate-500">
            专用于审核买家提交的退款申请与争议仲裁（默认隐藏已退款订单，可通过右侧开关切换显示），核准后自动退回买家钱包并同步冲销分账
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索售后单/订单/店铺/买家..."
              className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => handleStatusFilterChange(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
          >
            <option value="disputed_admin">待管理员审核（退款/仲裁）</option>
            <option value="all">{showRefunded ? '全部售后记录' : '全部未退款售后记录'}</option>
            <option value="pending_merchant">待商家处理</option>
            <option value="approved_return">商家同意退货</option>
            <option value="resolved_refunded">已退款完成</option>
            <option value="resolved_exchanged">已同意换货</option>
            <option value="resolved_rejected">已驳回</option>
            <option value="cancelled">买家已撤销</option>
          </select>
          <button
            type="button"
            role="switch"
            aria-checked={showRefunded}
            onClick={handleToggleShowRefunded}
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border font-semibold transition ${
              showRefunded
                ? 'bg-brand-50 border-brand-200 text-brand-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span
              className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                showRefunded ? 'bg-brand-500 justify-end' : 'bg-slate-300 justify-start'
              }`}
            >
              <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
            </span>
            <span>显示已退款订单</span>
            {!showRefunded && hiddenRefundedCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px]">
                已隐藏 {hiddenRefundedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={filteredRequests.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> 导出 CSV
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
      ) : filteredRequests.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          当前筛选条件下暂无售后记录
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((r) => {
            const alreadyRefunded = isAdminAfterSalesRefunded(r);
            const resolvable = !['resolved_refunded', 'cancelled'].includes(r.status) && !alreadyRefunded;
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
                    支付状态：
                    <strong>
                      {PAYMENT_STATUS_LABELS[r.orders?.payment_status] || r.orders?.payment_status || '-'}
                    </strong>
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
                        placeholder="管理员审核备注 / 退款结论说明..."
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
                          disabled={resolvingId === r.id}
                          onClick={() => handleResolve(r, 'approve_refund')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> 审核通过并退款入买家钱包
                        </button>
                      )}
                      {r.request_type === 'exchange' && (
                        <button
                          type="button"
                          disabled={resolvingId === r.id}
                          onClick={() => handleResolve(r, 'approve_exchange')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> 裁定同意换货
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={resolvingId === r.id}
                        onClick={() => handleResolve(r, 'reject')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" /> 驳回退款 / 售后申请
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
