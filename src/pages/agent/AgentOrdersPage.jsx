import { Fragment, useEffect, useMemo, useState } from 'react';
import { Search, Download, ClipboardList, ChevronDown, ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchTeamOrders } from '../../services/agentService.js';
import { downloadCSVFile } from '../../services/csvProductService.js';
import {
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function AgentOrdersPage() {
  const { agentTeamInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [merchantFilter, setMerchantFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    fetchTeamOrders(agentTeamInfo.id)
      .then(setOrders)
      .catch((err) => setError(err.message || '加载团队订单失败'))
      .finally(() => setLoading(false));
  }, [agentTeamInfo?.id]);

  const merchantOptions = useMemo(() => {
    const map = new Map();
    orders.forEach((o) => {
      if (o.merchants?.id) map.set(o.merchants.id, o.merchants.store_name);
    });
    return Array.from(map.entries());
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (merchantFilter !== 'all' && o.merchants?.id !== merchantFilter) return false;
      if (statusFilter !== 'all' && o.order_status !== statusFilter) return false;
      if (!q) return true;
      return (
        (o.order_number || '').toLowerCase().includes(q) ||
        (o.merchants?.store_name || '').toLowerCase().includes(q) ||
        (o.shipping_snapshot?.recipient_name || '').toLowerCase().includes(q) ||
        (o.tracking_number || '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, merchantFilter, statusFilter]);

  const handleExportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['订单号', '所属商家', '下单时间', '订单状态', '支付状态', '物流单号', '订单金额(RM)'];
    const rows = filtered.map((o) =>
      [
        o.order_number,
        o.merchants?.store_name || '',
        formatDateTimeMY(o.created_at),
        ORDER_STATUS_LABELS[o.order_status] || o.order_status,
        PAYMENT_STATUS_LABELS[o.payment_status] || o.payment_status,
        o.tracking_number || '',
        Number(o.total_myr || 0).toFixed(2),
      ]
        .map(esc)
        .join(',')
    );
    downloadCSVFile(
      `team-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      `\uFEFF${headers.map(esc).join(',')}\r\n${rows.join('\r\n')}`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">团队订单总览</h2>
          <p className="text-xs text-slate-500">查看并筛选本团队旗下商家的全部订单交易流水与发货明细</p>
        </div>
        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" /> 导出 CSV
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索订单号、商家、收件人或运单号..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white"
          />
        </div>
        <select
          value={merchantFilter}
          onChange={(e) => setMerchantFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
        >
          <option value="all">全部团队商家</option>
          {merchantOptions.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
        >
          <option value="all">全部订单状态</option>
          {ORDER_STATUS_FLOW.map((st) => (
            <option key={st} value={st}>
              {ORDER_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="暂无匹配的团队订单"
          description="当团队旗下商家产生订单后，将在此实时显示。"
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">订单号</th>
                  <th className="px-4 py-3">所属商家</th>
                  <th className="px-4 py-3">下单时间</th>
                  <th className="px-4 py-3">支付状态</th>
                  <th className="px-4 py-3">订单金额</th>
                  <th className="px-4 py-3">订单状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => {
                  const isOpen = expandedId === o.id;
                  return (
                    <Fragment key={o.id}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : o.id)}
                        className="hover:bg-slate-50/70 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <span className="inline-flex items-center gap-1.5">
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            {o.order_number}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{o.merchants?.store_name}</td>
                        <td className="px-4 py-3 text-slate-500">
                          {formatDateTimeMY(o.created_at)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {PAYMENT_STATUS_LABELS[o.payment_status] || o.payment_status}
                        </td>
                        <td className="px-4 py-3 font-bold text-brand-600">
                          {formatMYR(o.total_myr)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={o.order_status} type="order" />
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={6} className="px-8 py-3 space-y-2">
                            <div className="text-[11px] text-slate-600">
                              收件地区：{o.shipping_snapshot?.city ? `${o.shipping_snapshot.city}, ` : ''}
                              {o.shipping_snapshot?.state || '-'} · 物流：{o.courier_name || '-'} · 运单号：
                              <span className="font-mono">{o.tracking_number || '-'}</span>
                            </div>
                            {(o.order_items || []).length > 0 && (
                              <div className="space-y-1">
                                {o.order_items.map((it) => (
                                  <div key={it.id} className="flex justify-between text-[11px] text-slate-700">
                                    <span>
                                      {it.product_name_snapshot}
                                      {it.variant_label ? ` (${it.variant_label})` : ''} × {it.quantity}
                                    </span>
                                    <span className="font-semibold">{formatMYR(it.line_total_myr)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
