import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Download,
  ExternalLink,
  Flag,
  MapPin,
  Package,
  RefreshCw,
  ScanBarcode,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { hasNativeBarcodeScanner, nativeHaptic, nativeScanBarcode } from '../../lib/nativeApp.js';
import { fetchTeamOrders } from '../../services/agentService.js';
import {
  completeAndSettleOrderAdmin,
  processOrderAdmin,
} from '../../services/adminService.js';
import {
  SETTLEMENT_STATUS_LABELS,
  verifyPaymentTransactionAdmin,
} from '../../services/financeService.js';
import { fetchPaymentTransactionForOrder } from '../../services/orderService.js';
import {
  buildCarrierTrackingUrl,
  fetchEnabledShippingCarriers,
} from '../../services/logisticsService.js';
import { downloadCSVFile } from '../../services/csvProductService.js';
import {
  ADMIN_AUDIT_STATUS_LABELS,
  MY_COURIERS,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

const AUDIT_TABS = [
  { id: 'all', label: '全部订单' },
  { id: 'pending_review', label: '待审核' },
  { id: 'to_ship', label: '待备货 / 发货' },
  { id: 'to_settle', label: '待完成 / 下发款项' },
  { id: 'flagged', label: '异常挂起' },
  { id: 'refund_pending', label: '待处理退款' },
  { id: 'approved', label: '已审核通过' },
];

const QUICK_PROGRESS_STEPS = ['pending', 'paid', 'processing', 'shipped', 'delivered'];

export default function AgentOrdersPage() {
  const { agentTeamInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [carriers, setCarriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [merchantFilter, setMerchantFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Integrated Audit / Status / Logistics / Payout Modal state
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderPaymentTx, setOrderPaymentTx] = useState(null);
  const [auditNote, setAuditNote] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [draftCourier, setDraftCourier] = useState('');
  const [draftTracking, setDraftTracking] = useState('');
  const [modalError, setModalError] = useState('');
  const [modalNotice, setModalNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const courierOptions = useMemo(() => {
    if (carriers.length > 0) {
      return carriers.map((c) => c.name).filter(Boolean);
    }
    return MY_COURIERS;
  }, [carriers]);

  const syncModalState = (order, carrierListOverride = null, { preserveNotice = false } = {}) => {
    const activeCarriers = (carrierListOverride || carriers).map((c) => c.name).filter(Boolean);
    const defaultCourier = activeCarriers[0] || MY_COURIERS[0];
    setSelectedOrder(order);
    setAuditNote(order.admin_audit_note || '');
    setDraftStatus(order.order_status);
    setDraftCourier(order.courier_name || defaultCourier);
    setDraftTracking(order.tracking_number || '');
    setModalError('');
    if (!preserveNotice) setModalNotice('');
    fetchPaymentTransactionForOrder(order.id)
      .then(setOrderPaymentTx)
      .catch(() => {});
  };

  const load = async (keepSelectedId = null) => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [list, carrierList] = await Promise.all([
        fetchTeamOrders(agentTeamInfo.id),
        fetchEnabledShippingCarriers().catch(() => []),
      ]);
      setOrders(list);
      setCarriers(carrierList);
      const targetId = keepSelectedId || selectedOrder?.id || null;
      if (targetId) {
        const refreshed = list.find((o) => o.id === targetId) || null;
        if (refreshed) {
          syncModalState(refreshed, carrierList, { preserveNotice: true });
        }
      }
    } catch (err) {
      setError(err.message || '加载团队订单失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [agentTeamInfo?.id]);

  const merchantOptions = useMemo(() => {
    const map = new Map();
    orders.forEach((o) => {
      if (o.merchants?.id) map.set(o.merchants.id, o.merchants.store_name);
    });
    return Array.from(map.entries());
  }, [orders]);

  const isOrderUnsettledActive = (o) =>
    !['cancelled', 'refunded'].includes(o.order_status) &&
    o.payment_status !== 'refunded' &&
    o.financial?.settlement_status !== 'settled';

  const tabCounts = useMemo(() => {
    return {
      all: orders.length,
      pending_review: orders.filter(
        (o) =>
          (o.admin_audit_status || 'pending_review') === 'pending_review' &&
          o.order_status !== 'cancelled'
      ).length,
      to_ship: orders.filter((o) => ['paid', 'processing'].includes(o.order_status)).length,
      to_settle: orders.filter(
        (o) =>
          ['paid', 'processing', 'shipped', 'delivered'].includes(o.order_status) &&
          isOrderUnsettledActive(o)
      ).length,
      flagged: orders.filter((o) => o.admin_audit_status === 'flagged').length,
      refund_pending: orders.filter((o) => o.payment_status === 'refund_pending').length,
      approved: orders.filter((o) => o.admin_audit_status === 'approved').length,
    };
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const auditStatus = o.admin_audit_status || 'pending_review';
      if (activeTab === 'pending_review') {
        if (auditStatus !== 'pending_review' || o.order_status === 'cancelled') return false;
      } else if (activeTab === 'flagged' && auditStatus !== 'flagged') return false;
      else if (activeTab === 'refund_pending' && o.payment_status !== 'refund_pending') return false;
      else if (activeTab === 'to_ship' && !['paid', 'processing'].includes(o.order_status))
        return false;
      else if (
        activeTab === 'to_settle' &&
        !(
          ['paid', 'processing', 'shipped', 'delivered'].includes(o.order_status) &&
          isOrderUnsettledActive(o)
        )
      )
        return false;
      else if (activeTab === 'approved' && auditStatus !== 'approved') return false;

      if (merchantFilter !== 'all' && o.merchants?.id !== merchantFilter) return false;
      if (statusFilter !== 'all' && o.order_status !== statusFilter) return false;
      if (!q) return true;
      const ship = o.shipping_snapshot || {};
      return [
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
        .toLowerCase()
        .includes(q);
    });
  }, [orders, activeTab, search, merchantFilter, statusFilter]);

  const openModal = (order) => {
    setOrderPaymentTx(null);
    setError('');
    syncModalState(order);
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
    setModalNotice('');
    try {
      await processOrderAdmin(orderId, {
        action,
        auditNote: extra.auditNote ?? auditNote,
        nextOrderStatus: extra.nextOrderStatus ?? null,
        courierName: extra.courierName ?? null,
        trackingNumber: extra.trackingNumber ?? null,
      });
      const okMsg =
        action === 'approve'
          ? '已审核通过并同步保存订单状态与物流信息。'
          : action === 'update_status_logistics'
            ? '订单状态与物流单号已更新。'
            : '订单操作已保存并同步至数据库。';
      setNotice(okMsg);
      if (selectedOrder?.id === orderId) setModalNotice(okMsg);
      await load(selectedOrder?.id === orderId ? orderId : null);
    } catch (err) {
      const msg = err.message || '执行订单管理操作失败';
      setError(msg);
      if (selectedOrder) setModalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteAndSettle = async (order) => {
    const netAmount =
      order.financial?.merchant_net_myr != null
        ? formatMYR(order.financial.merchant_net_myr)
        : `按实付 ${formatMYR(order.total_myr)} 扣除佣金后`;
    if (
      !window.confirm(
        `确认审核完成本团队订单 ${order.order_number} 并立即下发款项给卖家吗？\n\n• 订单状态将更新为「已签收完成」且审核状态设为「审核通过」\n• 卖家净货款（${netAmount}）将直接入账至卖家「可提现卖货收益钱包」\n• 代理佣金也将同步结算至代理收益钱包，系统防重不会重复打款`
      )
    ) {
      return;
    }
    setSubmitting(true);
    setError('');
    setModalError('');
    setNotice('');
    setModalNotice('');
    try {
      const res = await completeAndSettleOrderAdmin(order.id, {
        auditNote: auditNote || '代理管理员审核完成订单并下发款项至卖家收益钱包',
        courierName: draftCourier,
        trackingNumber: draftTracking,
      });
      const already = res?.settlement?.already_settled;
      const settledNet = res?.settlement?.merchant_net_myr;
      const okMsg = already
        ? `订单 ${order.order_number} 已完成（该笔货款此前已下发，未重复入账）。`
        : `订单 ${order.order_number} 已审核完成！${
            settledNet != null ? `已下发 ${formatMYR(settledNet)} ` : '货款已下发'
          }至卖家「可提现卖货收益钱包」。`;
      setNotice(okMsg);
      if (selectedOrder?.id === order.id) setModalNotice(okMsg);
      await load(order.id);
    } catch (err) {
      const msg = err.message || '审核完成并下发款项失败';
      setError(msg);
      if (selectedOrder) setModalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyPaymentProofInline = async (decision) => {
    if (!orderPaymentTx || !selectedOrder) return;
    if (
      !window.confirm(
        decision === 'paid'
          ? `确认已核实收款单 ${orderPaymentTx.payment_ref}（${formatMYR(orderPaymentTx.amount_myr)}）到账并放行订单？`
          : `确认驳回收款凭证 ${orderPaymentTx.payment_ref}？`
      )
    ) {
      return;
    }
    setSubmitting(true);
    setModalError('');
    setModalNotice('');
    try {
      await verifyPaymentTransactionAdmin(
        orderPaymentTx.id,
        decision,
        auditNote || (decision === 'paid' ? '代理管理员核验凭证到账放行' : '转账凭证信息不符')
      );
      const okMsg =
        decision === 'paid'
          ? '已核实收款入账，订单状态已同步为「已付款」。'
          : '已驳回该笔收款凭证。';
      setModalNotice(okMsg);
      setNotice(okMsg);
      await load(selectedOrder.id);
    } catch (err) {
      setModalError(err.message || '核验收款凭证失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      '订单号',
      '所属商家',
      '下单时间',
      '买家邮箱',
      '收件人',
      '支付方式',
      '支付状态',
      '订单状态',
      '平台审核',
      '结算状态',
      '卖家净收益(RM)',
      '订单总额(RM)',
      '快递公司',
      '物流单号',
      '审核备注',
    ];
    const rows = filtered.map((o) => {
      const ship = o.shipping_snapshot || {};
      return [
        o.order_number,
        o.merchants?.store_name || '',
        formatDateTimeMY(o.created_at),
        o.buyerProfile?.email || '',
        ship.recipient_name || '',
        (o.payment_method || '').toUpperCase(),
        PAYMENT_STATUS_LABELS[o.payment_status] || o.payment_status,
        ORDER_STATUS_LABELS[o.order_status] || o.order_status,
        ADMIN_AUDIT_STATUS_LABELS[o.admin_audit_status || 'pending_review'] || o.admin_audit_status,
        SETTLEMENT_STATUS_LABELS[o.financial?.settlement_status] || '未同步',
        o.financial?.merchant_net_myr != null
          ? Number(o.financial.merchant_net_myr).toFixed(2)
          : '',
        Number(o.total_myr || 0).toFixed(2),
        o.courier_name || '',
        o.tracking_number || '',
        o.admin_audit_note || '',
      ]
        .map(esc)
        .join(',');
    });
    downloadCSVFile(
      `team-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      `\uFEFF${headers.map(esc).join(',')}\r\n${rows.join('\r\n')}`
    );
  };

  const selectedIsSettled = selectedOrder?.financial?.settlement_status === 'settled';
  const selectedIsCancelled =
    selectedOrder?.order_status === 'cancelled' || selectedOrder?.payment_status === 'refunded';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">团队订单一体化审核与履约管理</h2>
          <p className="text-xs text-slate-500">
            管理本团队旗下商家的全部订单：支持核验付款凭证、审核放行、更新货物与物流单号、异常拦截退款及一键完成订单并下发卖货收益（严格隔离，仅限本团队订单）
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> 导出 CSV
          </button>
          <button
            type="button"
            onClick={() => load()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新
          </button>
        </div>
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
            placeholder="搜索订单号、团队商家、买家邮箱、收件人、电话或运单号..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={merchantFilter}
            onChange={(e) => setMerchantFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部团队商家</option>
            {merchantOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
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
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="暂无匹配的团队订单"
          description="当团队旗下商家产生订单后，将在此实时显示并支持审核、更新物流与下发款项。"
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">订单号 / 支付</th>
                  <th className="px-4 py-3">买家与收件信息</th>
                  <th className="px-4 py-3">所属商家</th>
                  <th className="px-4 py-3">金额 / 卖家收益</th>
                  <th className="px-4 py-3">订单 / 付款状态</th>
                  <th className="px-4 py-3">审核 / 结算</th>
                  <th className="px-4 py-3 text-right">一体化处理</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => {
                  const ship = o.shipping_snapshot || {};
                  const auditStatus = o.admin_audit_status || 'pending_review';
                  const fin = o.financial;
                  const isSettled = fin?.settlement_status === 'settled';
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{o.order_number}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {(o.payment_method || '').toUpperCase()} · {formatDateTimeMY(o.created_at)}
                        </div>
                        {o.tracking_number && (
                          <div className="text-[11px] text-indigo-600 font-mono mt-0.5">
                            {o.courier_name || '物流'}: {o.tracking_number}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {ship.recipient_name || o.buyerProfile?.full_name || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ship.state} · {ship.phone || o.buyerProfile?.phone || '-'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {o.merchants?.store_name || '-'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-brand-600">{formatMYR(o.total_myr)}</div>
                        <div className="text-[11px] text-slate-500">
                          {(o.order_items || []).length} 项 · 卖家净得{' '}
                          <strong className="text-emerald-700">
                            {fin ? formatMYR(fin.merchant_net_myr) : '-'}
                          </strong>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1 items-start">
                          <StatusBadge value={o.order_status} type="order" />
                          <StatusBadge value={o.payment_status} type="payment" />
                        </div>
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        <div>
                          <StatusBadge value={auditStatus} type="audit" />
                        </div>
                        {o.order_status !== 'cancelled' && (
                          <div>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                isSettled
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {isSettled ? '✓ 已下发卖家收益' : '待下发卖家款项'}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openModal(o)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-brand-600 font-semibold transition"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" /> 审核 / 改态 / 下发
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Integrated Order Audit, Fulfillment & Payout Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    团队订单一体化处理 · {selectedOrder.order_number}
                  </h3>
                  <StatusBadge value={selectedOrder.order_status} type="order" />
                  <StatusBadge value={selectedOrder.payment_status} type="payment" />
                  <StatusBadge
                    value={selectedOrder.admin_audit_status || 'pending_review'}
                    type="audit"
                  />
                  {selectedIsSettled && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                      <BadgeCheck className="w-3.5 h-3.5" /> 货款已下发卖家收益钱包
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  下单时间：{formatDateTimeMY(selectedOrder.created_at)} · 所属团队商家：
                  <strong>{selectedOrder.merchants?.store_name}</strong>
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

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {modalError}
              </div>
            )}
            {modalNotice && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{modalNotice}</span>
              </div>
            )}

            {/* Buyer & Financial Summary */}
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
                {selectedOrder.buyerProfile && (
                  <div className="pt-1 border-t border-slate-200 text-slate-500">
                    买家账号：{selectedOrder.buyerProfile.full_name} ({selectedOrder.buyerProfile.email})
                  </div>
                )}
                {selectedOrder.notes && (
                  <div className="text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-lg">
                    买家留言：{selectedOrder.notes}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Banknote className="w-4 h-4 text-emerald-600" /> 金额分账与下发卖家款项预览
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>支付渠道</span>
                  <span className="font-semibold uppercase">{selectedOrder.payment_method}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>商品小计 / 运费</span>
                  <span>
                    {formatMYR(selectedOrder.subtotal_myr)} + {formatMYR(selectedOrder.shipping_fee_myr)}
                  </span>
                </div>
                {Number(selectedOrder.discount_myr || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>优惠抵扣 ({selectedOrder.voucher_code || 'Promo'})</span>
                    <span>-{formatMYR(selectedOrder.discount_myr)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                  <span>买家实付总额</span>
                  <span className="text-brand-600">{formatMYR(selectedOrder.total_myr)}</span>
                </div>
                {selectedOrder.financial && (
                  <div className="pt-1.5 mt-1 border-t border-dashed border-slate-300 space-y-1">
                    <div className="flex justify-between text-slate-500">
                      <span>平台佣金 ({selectedOrder.financial.platform_commission_pct}%)</span>
                      <span>-{formatMYR(selectedOrder.financial.platform_commission_myr)}</span>
                    </div>
                    {Number(selectedOrder.financial.agent_commission_myr || 0) > 0 && (
                      <div className="flex justify-between text-purple-700 font-medium">
                        <span>本团队代理佣金 ({selectedOrder.financial.agent_commission_pct}%)</span>
                        <span>{formatMYR(selectedOrder.financial.agent_commission_myr)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-extrabold text-emerald-700 text-sm">
                      <span>下发至卖家可提现收益钱包</span>
                      <span>{formatMYR(selectedOrder.financial.merchant_net_myr)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 flex justify-between">
                      <span>结算状态</span>
                      <span className="font-semibold">
                        {SETTLEMENT_STATUS_LABELS[selectedOrder.financial.settlement_status] ||
                          selectedOrder.financial.settlement_status}
                        {selectedOrder.financial.settled_at
                          ? ` · ${formatDateTimeMY(selectedOrder.financial.settled_at)}`
                          : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Order Items */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden text-xs">
              <div className="bg-slate-50 px-4 py-2.5 font-bold text-slate-700 border-b border-slate-200 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-brand-500" />
                商品明细（{(selectedOrder.order_items || []).length} 件）
              </div>
              <div className="divide-y divide-slate-100">
                {(selectedOrder.order_items || []).map((item) => (
                  <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {item.product_name_snapshot}
                        {item.variant_label && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                            {item.variant_label}
                          </span>
                        )}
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

            {/* Linked Payment Transaction & Inline Verification */}
            {orderPaymentTx && (
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-emerald-600" />
                    关联收款单：{orderPaymentTx.payment_ref}（当前状态：{orderPaymentTx.status}）
                  </div>
                  {orderPaymentTx.status === 'awaiting_verification' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleVerifyPaymentProofInline('paid')}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                      >
                        核验凭证并标记实付
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleVerifyPaymentProofInline('failed')}
                        className="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold disabled:opacity-50"
                      >
                        驳回凭证
                      </button>
                    </div>
                  )}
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

            {/* Integrated Status + Logistics + Audit + Seller Payout Panel */}
            <div className="p-5 rounded-2xl border-2 border-slate-200 bg-slate-50/60 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-brand-500" />
                  一体化操作台：更新货物/订单状态 · 订单审核 · 下发款项给卖家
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

              {/* Quick Progress Pills */}
              {!selectedIsCancelled && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    快捷选择订单流转进度（点选后点击下方保存或直接完成下发）：
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PROGRESS_STEPS.map((st, idx) => {
                      const active = draftStatus === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setDraftStatus(st)}
                          className={`px-3 py-1.5 rounded-xl font-semibold border transition ${
                            active
                              ? 'bg-brand-500 text-white border-brand-500 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300'
                          }`}
                        >
                          {idx + 1}. {ORDER_STATUS_LABELS[st]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">目标订单状态</label>
                  <select
                    value={draftStatus}
                    disabled={selectedIsCancelled}
                    onChange={(e) => setDraftStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100"
                  >
                    {ORDER_STATUS_FLOW.map((st) => (
                      <option key={st} value={st}>
                        {ORDER_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">快递承运商</label>
                  <select
                    value={draftCourier}
                    onChange={(e) => setDraftCourier(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    {!courierOptions.includes(draftCourier) && draftCourier && (
                      <option value={draftCourier}>{draftCourier}</option>
                    )}
                    {courierOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">物流运单号</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={draftTracking}
                      onChange={(e) => setDraftTracking(e.target.value)}
                      placeholder="填写或扫码填入运单号..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                    {hasNativeBarcodeScanner() && (
                      <button
                        type="button"
                        onClick={async () => {
                          nativeHaptic('light');
                          try {
                            const scanned = await nativeScanBarcode();
                            if (scanned) setDraftTracking(scanned);
                          } catch {
                            // user cancelled scan
                          }
                        }}
                        title="扫码填入运单号"
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 font-semibold transition"
                      >
                        <ScanBarcode className="w-4 h-4" />
                        <span>扫码</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  审核备注 / 物流与结算说明
                </label>
                <textarea
                  rows={2}
                  value={auditNote}
                  onChange={(e) => setAuditNote(e.target.value)}
                  placeholder="例如：核实买家付款无误，已安排发货 / 买家签收确认，下发货款至卖家卖货收益钱包..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-brand-500"
                />
              </div>

              {/* Primary Integrated Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap gap-2">
                  {!selectedIsCancelled && (
                    <>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          handleAction(selectedOrder.id, 'approve', {
                            nextOrderStatus: draftStatus,
                            courierName: draftCourier,
                            trackingNumber: draftTracking,
                            auditNote: auditNote || '代理管理员审核通过并更新订单状态',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        审核通过并保存状态/物流
                      </button>

                      {selectedIsSettled ? (
                        <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-100 text-emerald-800 font-bold border border-emerald-200">
                          <BadgeCheck className="w-4 h-4" />
                          已完成并下发至卖家收益钱包 ({formatMYR(selectedOrder.financial?.merchant_net_myr)})
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleCompleteAndSettle(selectedOrder)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs disabled:opacity-50"
                        >
                          <Banknote className="w-4 h-4" />
                          审核完成订单并下发款项给卖家
                        </button>
                      )}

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
                        className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold disabled:opacity-50"
                      >
                        仅更新状态/物流
                      </button>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold hover:bg-slate-100"
                >
                  关闭
                </button>
              </div>

              {/* Risk / Cancel / Refund Secondary Bar */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-dashed border-slate-200">
                <span className="text-[11px] text-slate-400 mr-1">风控与售后处置：</span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction(selectedOrder.id, 'flag')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 font-semibold disabled:opacity-50"
                >
                  <Flag className="w-3.5 h-3.5" /> 标记异常挂起
                </button>
                {!selectedIsCancelled && !selectedIsSettled && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleAction(selectedOrder.id, 'reject_cancel')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" /> 驳回并取消（退库存）
                  </button>
                )}
                {(selectedOrder.payment_status === 'refund_pending' ||
                  (selectedOrder.order_status === 'cancelled' &&
                    selectedOrder.payment_status === 'paid')) &&
                  selectedOrder.payment_status !== 'refunded' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleAction(selectedOrder.id, 'mark_refunded')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold disabled:opacity-50"
                    >
                      确认已退款
                    </button>
                  )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
