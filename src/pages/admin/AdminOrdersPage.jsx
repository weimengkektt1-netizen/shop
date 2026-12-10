import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  ExternalLink,
  Flag,
  MapPin,
  Package,
  RefreshCw,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchAllOrdersAdmin,
  fetchOrderAutomationSummaryAdmin,
  processOrderAdmin,
  runOrderAutomationAdmin,
} from '../../services/adminService.js';
import { fetchPaymentTransactionForOrder } from '../../services/orderService.js';
import {
  buildCarrierTrackingUrl,
  fetchAllShippingCarriersAdmin,
} from '../../services/logisticsService.js';
import {
  ADMIN_AUDIT_STATUS_LABELS,
  MY_COURIERS,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

const AUDIT_TABS = [
  { id: 'all', label: '全部订单' },
  { id: 'pending_review', label: '待平台审核' },
  { id: 'flagged', label: '异常挂起' },
  { id: 'refund_pending', label: '待处理退款' },
  { id: 'to_ship', label: '待备货 / 发货' },
  { id: 'approved', label: '已审核通过' },
];

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');

  // Detail & Audit Modal state
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderPaymentTx, setOrderPaymentTx] = useState(null);
  const [carriers, setCarriers] = useState([]);
  const [auditNote, setAuditNote] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [draftCourier, setDraftCourier] = useState('');
  const [draftTracking, setDraftTracking] = useState('');
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Automation lifecycle inspection state
  const [unpaidHours, setUnpaidHours] = useState(24);
  const [autoConfirmDays, setAutoConfirmDays] = useState(7);
  const [autoSummary, setAutoSummary] = useState(null);
  const [runningAuto, setRunningAuto] = useState(false);

  const courierOptions = useMemo(() => {
    const set = new Set();
    carriers.forEach((c) => c?.name && set.add(c.name));
    MY_COURIERS.forEach((c) => set.add(c));
    return Array.from(set);
  }, [carriers]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [list, summary, carrierList] = await Promise.all([
        fetchAllOrdersAdmin(),
        fetchOrderAutomationSummaryAdmin(unpaidHours, autoConfirmDays).catch(() => null),
        fetchAllShippingCarriersAdmin().catch(() => []),
      ]);
      setOrders(list);
      setAutoSummary(summary);
      setCarriers(carrierList);
      if (selectedOrder) {
        const refreshed = list.find((o) => o.id === selectedOrder.id) || null;
        if (refreshed) openModal(refreshed);
      }
    } catch (err) {
      setError(err.message || '加载全平台订单失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchOrderAutomationSummaryAdmin(unpaidHours, autoConfirmDays)
        .then(setAutoSummary)
        .catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [unpaidHours, autoConfirmDays]);

  const teamOptions = useMemo(() => {
    const map = new Map();
    orders.forEach((o) => {
      if (o.agent_teams?.id) {
        map.set(o.agent_teams.id, `${o.agent_teams.name} (${o.agent_teams.code})`);
      }
    });
    return [...map.entries()];
  }, [orders]);

  const tabCounts = useMemo(() => {
    return {
      all: orders.length,
      pending_review: orders.filter(
        (o) =>
          (o.admin_audit_status || 'pending_review') === 'pending_review' &&
          o.order_status !== 'cancelled'
      ).length,
      flagged: orders.filter((o) => o.admin_audit_status === 'flagged').length,
      refund_pending: orders.filter((o) => o.payment_status === 'refund_pending').length,
      to_ship: orders.filter((o) => ['paid', 'processing'].includes(o.order_status)).length,
      approved: orders.filter((o) => o.admin_audit_status === 'approved').length,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const auditStatus = o.admin_audit_status || 'pending_review';
      if (activeTab === 'pending_review') {
        if (auditStatus !== 'pending_review' || o.order_status === 'cancelled') return false;
      } else if (activeTab === 'flagged' && auditStatus !== 'flagged') return false;
      else if (activeTab === 'refund_pending' && o.payment_status !== 'refund_pending') return false;
      else if (activeTab === 'to_ship' && !['paid', 'processing'].includes(o.order_status))
        return false;
      else if (activeTab === 'approved' && auditStatus !== 'approved') return false;

      if (statusFilter !== 'all' && o.order_status !== statusFilter) return false;
      if (teamFilter === 'direct' && o.agent_team_id) return false;
      if (teamFilter !== 'all' && teamFilter !== 'direct' && o.agent_team_id !== teamFilter) {
        return false;
      }

      if (!q) return true;
      const ship = o.shipping_snapshot || {};
      const haystack = [
        o.order_number,
        o.merchants?.store_name,
        o.buyerProfile?.full_name,
        o.buyerProfile?.email,
        ship.recipient_name,
        ship.phone,
        o.tracking_number,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [orders, activeTab, statusFilter, teamFilter, search]);

  const openModal = (order) => {
    setSelectedOrder(order);
    setOrderPaymentTx(null);
    setAuditNote(order.admin_audit_note || '');
    setDraftStatus(order.order_status);
    setDraftCourier(order.courier_name || courierOptions[0] || MY_COURIERS[0]);
    setDraftTracking(order.tracking_number || '');
    setModalError('');
    setError('');
    fetchPaymentTransactionForOrder(order.id)
      .then(setOrderPaymentTx)
      .catch(() => {});
  };

  const handleAction = async (orderId, action, extra = {}) => {
    if (
      action === 'reject_cancel' &&
      !window.confirm('确定驳回并取消该订单吗？未取消订单的商品库存将自动退回。')
    ) {
      return;
    }
    if (
      action === 'mark_refunded' &&
      !window.confirm('确认已向买家完成真实退款并标记该订单为「已退款」？')
    ) {
      return;
    }
    setSubmitting(true);
    setError('');
    setModalError('');
    setNotice('');
    try {
      await processOrderAdmin(orderId, {
        action,
        auditNote: extra.auditNote ?? auditNote,
        nextOrderStatus: extra.nextOrderStatus ?? null,
        courierName: extra.courierName ?? null,
        trackingNumber: extra.trackingNumber ?? null,
      });
      setNotice('订单操作已保存并同步至数据库。');
      await load();
    } catch (err) {
      const msg = err.message || '执行订单审核操作失败';
      setError(msg);
      if (selectedOrder) setModalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      '订单号',
      '下单时间',
      '商家店铺',
      '代理团队',
      '买家邮箱',
      '收件人',
      '州属',
      '支付方式',
      '付款状态',
      '订单状态',
      '平台审核',
      '商品小计(RM)',
      '运费(RM)',
      '优惠抵扣(RM)',
      '订单总额(RM)',
      '快递公司',
      '运单号',
      '审核备注',
    ];
    const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredOrders.map((o) => {
      const ship = o.shipping_snapshot || {};
      return [
        o.order_number,
        formatDateTimeMY(o.created_at),
        o.merchants?.store_name || '',
        o.agent_teams ? `${o.agent_teams.name} (${o.agent_teams.code})` : '平台直营',
        o.buyerProfile?.email || '',
        ship.recipient_name || '',
        ship.state || '',
        (o.payment_method || '').toUpperCase(),
        PAYMENT_STATUS_LABELS[o.payment_status] || o.payment_status,
        ORDER_STATUS_LABELS[o.order_status] || o.order_status,
        ADMIN_AUDIT_STATUS_LABELS[o.admin_audit_status || 'pending_review'] || o.admin_audit_status,
        Number(o.subtotal_myr || 0).toFixed(2),
        Number(o.shipping_fee_myr || 0).toFixed(2),
        Number(o.discount_myr || 0).toFixed(2),
        Number(o.total_myr || 0).toFixed(2),
        o.courier_name || '',
        o.tracking_number || '',
        o.admin_audit_note || '',
      ]
        .map(escapeCell)
        .join(',');
    });
    const csv = '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `myyoupin-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRunAutomation = async () => {
    if (
      !window.confirm(
        `确认立即执行全站自动化巡检？\n• 将自动关闭超 ${unpaidHours} 小时未付款订单并退还库存\n• 将自动确认发货满 ${autoConfirmDays} 天的订单并触发分账结算`
      )
    ) {
      return;
    }
    setRunningAuto(true);
    setError('');
    setNotice('');
    try {
      const res = await runOrderAutomationAdmin(unpaidHours, autoConfirmDays);
      setNotice(
        `自动化巡检完成：关闭超时未付订单 ${res?.cancelled_count ?? 0} 笔（已退还库存），自动确认收货并结算 ${res?.confirmed_count ?? 0} 笔。`
      );
      await load();
    } catch (err) {
      setError(err.message || '执行自动化订单巡检失败');
    } finally {
      setRunningAuto(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">全平台订单审核与物流监管中心</h2>
          <p className="text-xs text-slate-500">
            审核全站商家与代理团队订单、核查收货/付款详情、拦截异常单并退回库存、执行自动关单与收货结算闭环
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> 导出当前 CSV
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新
          </button>
        </div>
      </div>

      {/* Automation Closed-Loop Console */}
      <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-start gap-3">
          <Bot className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-white flex flex-wrap items-center gap-2">
              <span>运营自动化闭环巡检（自动关单释放库存 + 超期发货自动收货结算）</span>
              {autoSummary && (
                <span className="px-2 py-0.5 rounded-full bg-white/10 text-amber-300 text-[11px]">
                  待关单 {autoSummary.unpaid_expired_count ?? 0} 笔 · 待自动确认收货{' '}
                  {autoSummary.auto_confirm_count ?? 0} 笔
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-slate-300">
              <label className="inline-flex items-center gap-1.5">
                <span>未付款超时关单：</span>
                <input
                  type="number"
                  min="1"
                  max="720"
                  value={unpaidHours}
                  onChange={(e) => setUnpaidHours(Math.max(1, Number(e.target.value) || 24))}
                  className="w-16 px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-center"
                />
                <span>小时（跳过已传凭证订单）</span>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>发货自动确认收货：</span>
                <input
                  type="number"
                  min="1"
                  max="90"
                  value={autoConfirmDays}
                  onChange={(e) => setAutoConfirmDays(Math.max(1, Number(e.target.value) || 7))}
                  className="w-14 px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-center"
                />
                <span>天（跳过售后纠纷中订单）</span>
              </label>
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={runningAuto}
          onClick={handleRunAutomation}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50 shrink-0"
        >
          <Bot className="w-4 h-4" />
          {runningAuto ? '执行巡检中...' : '立即执行一次自动化巡检'}
        </button>
      </div>

      {/* Audit Queue Tabs */}
      <div className="flex flex-wrap gap-2">
        {AUDIT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
              activeTab === tab.id
                ? 'bg-brand-500 text-white border-brand-500 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                activeTab === tab.id
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {tabCounts[tab.id] ?? 0}
            </span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索订单号、店铺名、买家邮箱、收件人、电话或运单号..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部订单状态</option>
            {ORDER_STATUS_FLOW.map((st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部团队 / 渠道</option>
            <option value="direct">平台直营商家</option>
            {teamOptions.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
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
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          当前筛选条件下暂无订单记录
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">订单号 / 支付</th>
                  <th className="px-4 py-3">买家与收件信息</th>
                  <th className="px-4 py-3">商家 / 团队</th>
                  <th className="px-4 py-3">金额 (MYR)</th>
                  <th className="px-4 py-3">订单 / 付款状态</th>
                  <th className="px-4 py-3">平台审核</th>
                  <th className="px-4 py-3 text-right">审核与操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((o) => {
                  const ship = o.shipping_snapshot || {};
                  const auditStatus = o.admin_audit_status || 'pending_review';
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{o.order_number}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {(o.payment_method || '').toUpperCase()} · {formatDateTimeMY(o.created_at)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {ship.recipient_name || o.buyerProfile?.full_name || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ship.state} · {ship.phone || o.buyerProfile?.phone || '-'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{o.merchants?.store_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {o.agent_teams ? `${o.agent_teams.name} (${o.agent_teams.code})` : '平台直营'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-brand-600">{formatMYR(o.total_myr)}</div>
                        <div className="text-[11px] text-slate-400">
                          {(o.order_items || []).length} 项商品
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1 items-start">
                          <StatusBadge value={o.order_status} type="order" />
                          <StatusBadge value={o.payment_status} type="payment" />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={auditStatus} type="audit" />
                        {o.admin_audit_note && (
                          <div className="text-[11px] text-slate-400 mt-1 max-w-[140px] truncate" title={o.admin_audit_note}>
                            {o.admin_audit_note}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {auditStatus === 'pending_review' && o.order_status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() =>
                                handleAction(o.id, 'approve', { auditNote: '管理员快速审核通过' })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold"
                            >
                              审核通过
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openModal(o)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" /> 详情审核
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Order Detail & Audit Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    订单审核 · {selectedOrder.order_number}
                  </h3>
                  <StatusBadge value={selectedOrder.order_status} type="order" />
                  <StatusBadge value={selectedOrder.payment_status} type="payment" />
                  <StatusBadge
                    value={selectedOrder.admin_audit_status || 'pending_review'}
                    type="audit"
                  />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  下单时间：{formatDateTimeMY(selectedOrder.created_at)} · 所属商家：
                  {selectedOrder.merchants?.store_name} · 归属：
                  {selectedOrder.agent_teams
                    ? `${selectedOrder.agent_teams.name} (${selectedOrder.agent_teams.code})`
                    : '平台直营'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Buyer & Shipping Snapshot */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-brand-500" /> 收货地址与买家信息
                </div>
                <div className="text-slate-700">
                  收件人：<strong>{selectedOrder.shipping_snapshot?.recipient_name || '-'}</strong>（
                  {selectedOrder.shipping_snapshot?.phone || '-'}）
                </div>
                <div className="text-slate-600">
                  地址：{selectedOrder.shipping_snapshot?.address_line_1}{' '}
                  {selectedOrder.shipping_snapshot?.address_line_2}
                </div>
                <div className="text-slate-600">
                  {selectedOrder.shipping_snapshot?.postcode}{' '}
                  {selectedOrder.shipping_snapshot?.city},{' '}
                  {selectedOrder.shipping_snapshot?.state}
                </div>
                <div className="pt-1 border-t border-slate-200 text-slate-500">
                  买家账号：{selectedOrder.buyerProfile?.full_name} ({selectedOrder.buyerProfile?.email})
                </div>
                {selectedOrder.notes && (
                  <div className="text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-lg">
                    买家留言：{selectedOrder.notes}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-brand-500" /> 金额与付款明细
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>支付渠道</span>
                  <span className="font-semibold uppercase">{selectedOrder.payment_method}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>商品小计</span>
                  <span>{formatMYR(selectedOrder.subtotal_myr)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>运费</span>
                  <span>{formatMYR(selectedOrder.shipping_fee_myr)}</span>
                </div>
                {Number(selectedOrder.discount_myr || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>优惠抵扣 ({selectedOrder.voucher_code || 'Promo'})</span>
                    <span>-{formatMYR(selectedOrder.discount_myr)}</span>
                  </div>
                )}
                <div className="flex justify-between font-extrabold text-brand-600 text-sm pt-1.5 border-t border-slate-200">
                  <span>实付总额</span>
                  <span>{formatMYR(selectedOrder.total_myr)}</span>
                </div>
              </div>
            </div>

            {/* Order Items */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden text-xs">
              <div className="bg-slate-50 px-4 py-2.5 font-bold text-slate-700 border-b border-slate-200">
                商品明细（{(selectedOrder.order_items || []).length} 件）
              </div>
              <div className="divide-y divide-slate-100">
                {(selectedOrder.order_items || []).map((item) => (
                  <div key={item.id} className="px-4 py-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {item.product_name_snapshot}
                      </div>
                      <div className="text-slate-500">
                        {formatMYR(item.unit_price_myr)} × {item.quantity}
                      </div>
                    </div>
                    <div className="font-bold text-slate-900">
                      {formatMYR(item.line_total_myr)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Linked Payment Transaction & Proof Slip */}
            {orderPaymentTx && (
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-emerald-600" />
                    关联收款单：{orderPaymentTx.payment_ref}（状态：{orderPaymentTx.status}）
                  </div>
                  <Link
                    to="/admin/finance?tab=payments"
                    className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                  >
                    前往收款核验中心 <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
                {orderPaymentTx.proof_note && (
                  <div className="text-slate-700">转账备注：{orderPaymentTx.proof_note}</div>
                )}
                {orderPaymentTx.proof_url && (
                  <a
                    href={orderPaymentTx.proof_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 p-2 rounded-xl bg-white border border-emerald-200 hover:border-emerald-400"
                  >
                    <img
                      src={orderPaymentTx.proof_url}
                      alt="买家转账截图"
                      className="w-12 h-12 rounded-lg object-cover border"
                    />
                    <span className="font-semibold text-emerald-800">
                      点击查看买家上传的付款凭证大图
                    </span>
                  </a>
                )}
              </div>
            )}

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {modalError}
              </div>
            )}

            {/* Logistics & Order Status Override */}
            <div className="p-4 rounded-2xl border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-indigo-600" /> 物流与状态调节（支持平台介入）
                </div>
                {(() => {
                  const matched = carriers.find(
                    (c) => c.code === selectedOrder.courier_code || c.name === draftCourier
                  );
                  const url = buildCarrierTrackingUrl(matched, draftTracking);
                  return url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-semibold"
                    >
                      查询物流轨迹 <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : null;
                })()}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">订单状态</label>
                  <select
                    value={draftStatus}
                    onChange={(e) => setDraftStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    {ORDER_STATUS_FLOW.map((st) => (
                      <option key={st} value={st}>
                        {ORDER_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">快递渠道</label>
                  <select
                    value={draftCourier}
                    onChange={(e) => setDraftCourier(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    {courierOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">运单号</label>
                  <input
                    type="text"
                    value={draftTracking}
                    onChange={(e) => setDraftTracking(e.target.value)}
                    placeholder="填写或修正运单号..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    handleAction(selectedOrder.id, 'update_status_logistics', {
                      nextOrderStatus: draftStatus,
                      courierName: draftCourier,
                      trackingNumber: draftTracking,
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50"
                >
                  保存状态与物流单号
                </button>
              </div>
            </div>

            {/* Platform Audit Decisions */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <label className="block font-bold text-slate-900">
                平台审核备注 / 处置说明
              </label>
              <textarea
                rows={2}
                value={auditNote}
                onChange={(e) => setAuditNote(e.target.value)}
                placeholder="例如：收件地址与付款记录核验一致，准予放行；或写明风控/驳回/退款原因..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-brand-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleAction(selectedOrder.id, 'approve')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" /> 审核通过
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleAction(selectedOrder.id, 'flag')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold disabled:opacity-50"
                  >
                    <Flag className="w-4 h-4" /> 标记异常挂起
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleAction(selectedOrder.id, 'reject_cancel')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
                  >
                    <XCircle className="w-4 h-4" /> 驳回并取消（退库存）
                  </button>
                  {(selectedOrder.payment_status === 'refund_pending' ||
                    (selectedOrder.order_status === 'cancelled' &&
                      selectedOrder.payment_status === 'paid')) &&
                    selectedOrder.payment_status !== 'refunded' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleAction(selectedOrder.id, 'mark_refunded')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold disabled:opacity-50"
                      >
                        确认已退款
                      </button>
                    )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold hover:bg-slate-100"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
