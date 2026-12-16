import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Search, Wallet } from 'lucide-react';
import {
  SETTLEMENT_STATUS_LABELS,
  fetchOrderFinancialsScoped,
  settleOrderFinancialsAdmin,
} from '../../services/financeService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

export default function OrderFinancialsPanel({
  role = 'merchant',
  merchantId = null,
  agentTeamId = null,
  onSettled = null,
}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [settlingId, setSettlingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchOrderFinancialsScoped({ merchantId, agentTeamId });
      setRows(list);
    } catch (err) {
      setError(err.message || '加载财务分账明细失败');
    } finally {
      setLoading(false);
    }
  }, [merchantId, agentTeamId]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.settlement_status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        r.orders?.order_number,
        r.merchants?.store_name,
        r.agent_teams?.name,
        r.agent_teams?.code,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, statusFilter, search]);

  const summary = useMemo(() => {
    const valid = rows.filter((r) =>
      ['pending_settlement', 'settled'].includes(r.settlement_status)
    );
    const pending = valid.filter((r) => r.settlement_status === 'pending_settlement');
    const settled = valid.filter((r) => r.settlement_status === 'settled');
    return {
      grossTotal: valid.reduce((s, r) => s + Number(r.gross_amount_myr || 0), 0),
      platformTotal: valid.reduce((s, r) => s + Number(r.platform_commission_myr || 0), 0),
      agentPending: pending.reduce((s, r) => s + Number(r.agent_commission_myr || 0), 0),
      agentSettled: settled.reduce((s, r) => s + Number(r.agent_commission_myr || 0), 0),
      merchantPending: pending.reduce((s, r) => s + Number(r.merchant_net_myr || 0), 0),
      merchantSettled: settled.reduce((s, r) => s + Number(r.merchant_net_myr || 0), 0),
    };
  }, [rows]);

  const handleSettle = async (orderId, orderNumber = '') => {
    if (
      !window.confirm(
        `确认立即结算订单 ${orderNumber || orderId} 的货款与代理佣金？确认后将真实入账到对应钱包余额。`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    setSettlingId(orderId);
    try {
      await settleOrderFinancialsAdmin(orderId);
      setNotice('订单货款与佣金已成功结算入账至商家与代理钱包。');
      await load();
      await onSettled?.();
    } catch (err) {
      setError(err.message || '结算失败');
    } finally {
      setSettlingId('');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      '订单号',
      '商家店铺',
      '代理团队',
      '订单总额(RM)',
      '平台佣金比例(%)',
      '平台佣金(RM)',
      '代理佣金比例(%)',
      '代理佣金(RM)',
      '商家净入账(RM)',
      '结算状态',
      '结算时间',
    ];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const body = filtered.map((r) =>
      [
        r.orders?.order_number || r.order_id,
        r.merchants?.store_name || '',
        r.agent_teams ? `${r.agent_teams.name} (${r.agent_teams.code})` : '平台直营',
        Number(r.gross_amount_myr || 0).toFixed(2),
        Number(r.platform_commission_pct || 0).toFixed(2),
        Number(r.platform_commission_myr || 0).toFixed(2),
        Number(r.agent_commission_pct || 0).toFixed(2),
        Number(r.agent_commission_myr || 0).toFixed(2),
        Number(r.merchant_net_myr || 0).toFixed(2),
        SETTLEMENT_STATUS_LABELS[r.settlement_status] || r.settlement_status,
        r.settled_at ? formatDateTimeMY(r.settled_at) : '',
      ]
        .map(esc)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.map(esc).join(','), ...body].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `myyoupin-financials-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
          <div className="text-slate-500">有效订单总流水</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">
            {formatMYR(summary.grossTotal)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
          <div className="text-slate-500">
            {role === 'agent_admin' ? '待结算代理佣金' : '待结算净入账'}
          </div>
          <div className="text-xl font-extrabold text-amber-600 mt-1">
            {formatMYR(role === 'agent_admin' ? summary.agentPending : summary.merchantPending)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
          <div className="text-slate-500">
            {role === 'agent_admin' ? '已结算代理佣金' : '已结算商家净额'}
          </div>
          <div className="text-xl font-extrabold text-emerald-600 mt-1">
            {formatMYR(role === 'agent_admin' ? summary.agentSettled : summary.merchantSettled)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
          <div className="text-slate-500">平台抽佣累计</div>
          <div className="text-xl font-extrabold text-brand-600 mt-1">
            {formatMYR(summary.platformTotal)}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索订单号、商家名称或代理团队..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部结算状态</option>
            <option value="pending_settlement">待结算</option>
            <option value="settled">已结算</option>
            <option value="unpaid">待买家付款</option>
            <option value="reversed">已退单冲正</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> 导出财务报表
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 font-semibold"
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
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
          暂无财务分账记录
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">订单号 / 商家</th>
                  <th className="px-4 py-3 text-right">订单总额</th>
                  <th className="px-4 py-3 text-right">平台佣金</th>
                  <th className="px-4 py-3 text-right">代理佣金</th>
                  <th className="px-4 py-3 text-right">商家净得</th>
                  <th className="px-4 py-3">结算状态</th>
                  {(role === 'super_admin' || role === 'agent_admin') && (
                    <th className="px-4 py-3 text-right">操作</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => {
                  const canSettle =
                    (role === 'super_admin' || role === 'agent_admin') &&
                    r.settlement_status === 'pending_settlement' &&
                    r.orders?.order_status === 'delivered' &&
                    r.orders?.payment_status === 'paid';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {r.orders?.order_number || r.order_id}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.merchants?.store_name}
                          {r.agent_teams ? ` · ${r.agent_teams.name}` : ' · 平台直营'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatMYR(r.gross_amount_myr)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {formatMYR(r.platform_commission_myr)}
                        <div className="text-[10px] text-slate-400">
                          ({Number(r.platform_commission_pct || 0)}%)
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-purple-700 font-medium">
                        {formatMYR(r.agent_commission_myr)}
                        <div className="text-[10px] text-slate-400">
                          ({Number(r.agent_commission_pct || 0)}%)
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">
                        {formatMYR(r.merchant_net_myr)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${
                            r.settlement_status === 'settled'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : r.settlement_status === 'pending_settlement'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : r.settlement_status === 'reversed'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {SETTLEMENT_STATUS_LABELS[r.settlement_status] || r.settlement_status}
                        </span>
                      </td>
                      {(role === 'super_admin' || role === 'agent_admin') && (
                        <td className="px-4 py-3 text-right">
                          {canSettle ? (
                            <button
                              type="button"
                              disabled={settlingId === r.order_id}
                              onClick={() => handleSettle(r.order_id, r.orders?.order_number)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold disabled:opacity-50"
                            >
                              <Wallet className="w-3.5 h-3.5" /> 结算打款
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {r.settlement_status === 'settled'
                                ? formatDateTimeMY(r.settled_at)
                                : '需已送达且已付'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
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
