import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  Banknote,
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
  ScanBarcode,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  batchAuditOrdersAdmin,
  batchUpdateOrderStatusAdmin,
  completeAndSettleOrderAdmin,
  fetchAllOrdersAdmin,
  fetchOrderAutomationSummaryAdmin,
  processOrderAdmin,
  runOrderAutomationAdmin,
} from '../../services/adminService.js';
import {
  BATCH_ORDER_STATUS_OPTIONS,
  isOrderBatchStatusSelectable,
  toggleOrderSelection,
  toggleSelectAllVisibleOrders,
} from '../../lib/orderBatchUtils.js';
import {
  SETTLEMENT_STATUS_LABELS,
  verifyPaymentTransactionAdmin,
} from '../../services/financeService.js';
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
import { hasNativeBarcodeScanner, nativeHaptic, nativeScanBarcode } from '../../lib/nativeApp.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

const AUDIT_TABS = [
  { id: 'all', label: '全部订单' },
  { id: 'pending_review', label: '待平台审核' },
  { id: 'to_ship', label: '待备货 / 发货' },
  { id: 'to_settle', label: '待完成 / 下发款项' },
  { id: 'flagged', label: '异常挂起' },
  { id: 'refund_pending', label: '待处理退款' },
  { id: 'approved', label: '已审核通过' },
];

const QUICK_PROGRESS_STEPS = ['pending', 'paid', 'processing', 'shipped', 'delivered'];

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');

  // Detail & Integrated Audit / Status / Payout Modal state
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderPaymentTx, setOrderPaymentTx] = useState(null);
  const [carriers, setCarriers] = useState([]);
  const [auditNote, setAuditNote] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [draftCourier, setDraftCourier] = useState('');
  const [draftTracking, setDraftTracking] = useState('');
  const [modalError, setModalError] = useState('');
  const [modalNotice, setModalNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Automation lifecycle inspection state
  const [unpaidHours, setUnpaidHours] = useState(24);
  const [autoConfirmDays, setAutoConfirmDays] = useState(7);
  const [autoSummary, setAutoSummary] = useState(null);
  const [runningAuto, setRunningAuto] = useState(false);

  // Batch status update state
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [batchTargetStatus, setBatchTargetStatus] = useState('processing');
  const [batchNote, setBatchNote] = useState('');
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });

  const courierOptions = useMemo(() => {
    if (carriers.length > 0) {
      return carriers.filter((c) => c.is_enabled !== false).map((c) => c.name).filter(Boolean);
    }
    return MY_COURIERS;
  }, [carriers]);

  const load = async (keepSelectedId = null) => {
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
      const targetId = keepSelectedId || selectedOrder?.id || null;
      if (targetId) {
        const refreshed = list.find((o) => o.id === targetId) || null;
        if (refreshed) {
          syncModalState(refreshed, carrierList, { preserveNotice: true });
        }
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
      else if (
        activeTab === 'to_settle' &&
        !(
          ['paid', 'processing', 'shipped', 'delivered'].includes(o.order_status) &&
          isOrderUnsettledActive(o)
        )
      )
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

  const selectableVisibleOrders = useMemo(
    () => filteredOrders.filter(isOrderBatchStatusSelectable),
    [filteredOrders]
  );

  const allVisibleSelected =
    selectableVisibleOrders.length > 0 &&
    selectableVisibleOrders.every((o) => selectedOrderIds.includes(o.id));

  const selectedOrdersList = useMemo(
    () => orders.filter((o) => selectedOrderIds.includes(o.id) && isOrderBatchStatusSelectable(o)),
    [orders, selectedOrderIds]
  );

  const handleToggleRowSelect = (orderId) => {
    setSelectedOrderIds((prev) => toggleOrderSelection(prev, orderId));
  };

  const handleToggleSelectAllVisible = () => {
    setSelectedOrderIds((prev) => toggleSelectAllVisibleOrders(prev, filteredOrders));
  };

  const handleBatchUpdateStatus = async () => {
    const ids = selectedOrdersList.map((o) => o.id);
    if (ids.length === 0 || batchUpdating) return;
    const statusLabel = ORDER_STATUS_LABELS[batchTargetStatus] || batchTargetStatus;
    if (
      !window.confirm(
        `确认将已勾选的 ${ids.length} 笔订单批量修改为「${statusLabel}」状态吗？`
      )
    ) {
      return;
    }

    setBatchUpdating(true);
    setBatchProgress({ done: 0, total: ids.length });
    setError('');
    setNotice('');
    try {
      const res = await batchUpdateOrderStatusAdmin(ids, batchTargetStatus, {
        auditNote: batchNote.trim() || `管理员批量修改订单状态为「${statusLabel}」`,
        onProgress: (done, total) => setBatchProgress({ done, total }),
      });

      if (res.failed === 0) {
        setNotice(`已成功将 ${res.succeeded} 笔订单批量修改为「${statusLabel}」。`);
        setSelectedOrderIds([]);
        setBatchNote('');
      } else {
        const failedIds = new Set(res.failedOrders.map((f) => f.orderId));
        setSelectedOrderIds(Array.from(failedIds));
        const sampleErr = res.failedOrders[0]?.message || '部分订单更新失败';
        setNotice(
          res.succeeded > 0
            ? `已成功修改 ${res.succeeded} 笔订单为「${statusLabel}」，另有 ${res.failed} 笔失败。`
            : ''
        );
        setError(`有 ${res.failed} 笔订单批量修改失败（例如：${sampleErr}），已为你保留勾选。`);
      }
      await load();
    } catch (err) {
      setError(err.message || '批量修改订单状态失败');
    } finally {
      setBatchUpdating(false);
      setBatchProgress({ done: 0, total: 0 });
    }
  };

  const handleBatchAuditOrders = async (auditAction) => {
    const ids = selectedOrdersList.map((o) => o.id);
    if (ids.length === 0 || batchUpdating) return;

    const actionMeta = {
      approve: {
        label: '平台审核通过',
        confirm: `确认将已勾选的 ${ids.length} 笔订单一键设为「平台审核通过」吗？\n\n（各订单当前物流状态保持不变）`,
      },
      complete_and_settle: {
        label: '审核完成并下发款项',
        confirm: `确认将已勾选的 ${ids.length} 笔订单一键「审核完成并下发款项给卖家」吗？\n\n• 订单状态将统一更新为「已送达」且审核状态设为「审核通过」\n• 未结算订单的卖家净货款将自动入账至卖家「可提现卖货收益钱包」\n• 系统自动防重，已下发过的订单不会重复打款`,
      },
      flag: {
        label: '标记异常挂起',
        confirm: `确认将已勾选的 ${ids.length} 笔订单一键标记为「异常挂起」吗？`,
      },
    }[auditAction];
    if (!actionMeta || !window.confirm(actionMeta.confirm)) return;

    setBatchUpdating(true);
    setBatchProgress({ done: 0, total: ids.length });
    setError('');
    setNotice('');
    try {
      const res = await batchAuditOrdersAdmin(ids, auditAction, {
        auditNote: batchNote.trim() || `管理员一键批量${actionMeta.label}`,
        onProgress: (done, total) => setBatchProgress({ done, total }),
      });

      if (res.failed === 0) {
        setNotice(`已成功对 ${res.succeeded} 笔订单执行一键「${actionMeta.label}」。`);
        setSelectedOrderIds([]);
        setBatchNote('');
      } else {
        const failedIds = new Set(res.failedOrders.map((f) => f.orderId));
        setSelectedOrderIds(Array.from(failedIds));
        const sampleErr = res.failedOrders[0]?.message || '部分订单处理失败';
        setNotice(
          res.succeeded > 0
            ? `已成功对 ${res.succeeded} 笔订单执行「${actionMeta.label}」，另有 ${res.failed} 笔失败。`
            : ''
        );
        setError(`有 ${res.failed} 笔订单批量审核失败（例如：${sampleErr}），已为你保留勾选。`);
      }
      await load();
    } catch (err) {
      setError(err.message || '批量平台审核失败');
    } finally {
      setBatchUpdating(false);
      setBatchProgress({ done: 0, total: 0 });
    }
  };

  const syncModalState = (order, carrierListOverride = null, { preserveNotice = false } = {}) => {
    const activeCarriers = (carrierListOverride || carriers)
      .filter((c) => c.is_enabled !== false)
      .map((c) => c.name);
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
      const msg = err.message || '执行订单审核操作失败';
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
        `确认审核完成订单 ${order.order_number} 并立即下发款项给卖家吗？\n\n• 订单状态将更新为「已签收完成」且审核状态设为「审核通过」\n• 卖家净货款（${netAmount}）将直接入账至卖家「可提现卖货收益钱包」（独立于进货充值钱包）\n• 系统自动防重，不会重复打款`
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
        auditNote: auditNote || '管理员审核完成订单并下发款项至卖家收益钱包',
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
        auditNote || (decision === 'paid' ? '订单中心核验凭证到账放行' : '转账凭证信息不符')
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
      '结算状态',
      '卖家收益净额(RM)',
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
        SETTLEMENT_STATUS_LABELS[o.financial?.settlement_status] || '未同步',
        o.financial?.merchant_net_myr != null
          ? Number(o.financial.merchant_net_myr).toFixed(2)
          : '',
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
        `确认立即执行全站自动化巡检？\n• 将自动关闭超 ${unpaidHours} 小时未付款订单并退还库存\n• 将自动确认发货满 ${autoConfirmDays} 天的订单并下发卖货收益至卖家收益钱包`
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
        `自动化巡检完成：关闭超时未付订单 ${res?.cancelled_count ?? 0} 笔（已退还库存），自动确认收货并下发卖家收益 ${res?.confirmed_count ?? 0} 笔。`
      );
      await load();
    } catch (err) {
      setError(err.message || '执行自动化订单巡检失败');
    } finally {
      setRunningAuto(false);
    }
  };

  const selectedIsSettled = selectedOrder?.financial?.settlement_status === 'settled';
  const selectedIsCancelled =
    selectedOrder?.order_status === 'cancelled' || selectedOrder?.payment_status === 'refunded';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">全平台订单一体化审核、履约与结算中心</h2>
          <p className="text-xs text-slate-500">
            在同一订单面板中一站式完成：核验付款凭证 → 审核订单并更新货物/物流状态 → 一键审核完成并将卖货收益下发至卖家可提现收益钱包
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
            onClick={() => load()}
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
              <span>运营自动化闭环巡检（自动关单释放库存 + 超期发货自动收货并下发收益）</span>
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
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Batch Order Audit & Status Toolbar */}
      {selectedOrdersList.length > 0 && (
        <div className="bg-brand-50/70 border border-brand-200 rounded-2xl p-4 shadow-xs space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <CheckCircle2 className="w-4 h-4 text-brand-600 shrink-0" />
              <span>已勾选 {selectedOrdersList.length} 笔订单 · 一键平台审核 / 批量修改状态</span>
            </div>
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => setSelectedOrderIds([])}
              className="text-slate-500 hover:text-slate-800 underline font-semibold disabled:opacity-50"
            >
              取消全选
            </button>
          </div>

          {/* One-Click Batch Platform Audit Row */}
          <div className="flex flex-wrap items-center gap-2 pb-2.5 border-b border-brand-200/70">
            <span className="text-[11px] font-semibold text-slate-600 mr-1">一键平台审核：</span>
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => handleBatchAuditOrders('approve')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-xs transition disabled:opacity-50"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              {batchUpdating
                ? `处理中 (${batchProgress.done}/${batchProgress.total})...`
                : `一键审核通过 (${selectedOrdersList.length} 笔)`}
            </button>
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => handleBatchAuditOrders('complete_and_settle')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs transition disabled:opacity-50"
            >
              <Banknote className="w-3.5 h-3.5" />
              一键审核完成并下发款项 ({selectedOrdersList.length} 笔)
            </button>
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => handleBatchAuditOrders('flag')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold transition disabled:opacity-50"
            >
              <Flag className="w-3.5 h-3.5" />
              一键标记异常挂起
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-600 mr-1">批量修改状态：</span>
            {BATCH_ORDER_STATUS_OPTIONS.map((st, idx) => {
              const active = batchTargetStatus === st;
              return (
                <button
                  key={st}
                  type="button"
                  disabled={batchUpdating}
                  onClick={() => setBatchTargetStatus(st)}
                  className={`px-3 py-1.5 rounded-xl font-semibold border transition disabled:opacity-50 ${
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

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={batchNote}
              disabled={batchUpdating}
              onChange={(e) => setBatchNote(e.target.value)}
              placeholder="批量操作备注（选填，审核与改态共用）..."
              className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-brand-500"
            />
            <button
              type="button"
              disabled={batchUpdating}
              onClick={handleBatchUpdateStatus}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-bold shadow-xs transition disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {batchUpdating
                ? `批量修改中 (${batchProgress.done}/${batchProgress.total})...`
                : `确认批量改为「${ORDER_STATUS_LABELS[batchTargetStatus]}」(${selectedOrdersList.length} 笔)`}
            </button>
          </div>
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
                  <th className="pl-4 pr-2 py-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="全选当前列表订单"
                      checked={allVisibleSelected}
                      disabled={selectableVisibleOrders.length === 0 || batchUpdating}
                      onChange={handleToggleSelectAllVisible}
                      className="rounded border-slate-300 text-brand-500 focus:ring-brand-500 cursor-pointer disabled:opacity-40"
                    />
                  </th>
                  <th className="px-4 py-3">订单号 / 支付</th>
                  <th className="px-4 py-3">买家与收件信息</th>
                  <th className="px-4 py-3">商家 / 团队</th>
                  <th className="px-4 py-3">金额 / 卖家收益</th>
                  <th className="px-4 py-3">订单 / 付款状态</th>
                  <th className="px-4 py-3">平台审核 / 结算</th>
                  <th className="px-4 py-3 text-right">一体化处理</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((o) => {
                  const ship = o.shipping_snapshot || {};
                  const auditStatus = o.admin_audit_status || 'pending_review';
                  const fin = o.financial;
                  const isSettled = fin?.settlement_status === 'settled';
                  const selectable = isOrderBatchStatusSelectable(o);
                  const isChecked = selectable && selectedOrderIds.includes(o.id);
                  return (
                    <tr
                      key={o.id}
                      className={isChecked ? 'bg-brand-50/40 hover:bg-brand-50/60' : 'hover:bg-slate-50/70'}
                    >
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          aria-label={`勾选订单 ${o.order_number}`}
                          checked={isChecked}
                          disabled={!selectable || batchUpdating}
                          title={selectable ? '勾选此订单进行批量改态' : '已取消/已退款订单不可批量修改状态'}
                          onChange={() => handleToggleRowSelect(o.id)}
                          className="rounded border-slate-300 text-brand-500 focus:ring-brand-500 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                        />
                      </td>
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
                          {[ship.state || ship.city, ship.phone || o.buyerProfile?.phone || '-']
                            .filter(Boolean)
                            .join(' · ')}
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
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openModal(o)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-brand-600 font-semibold transition"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" /> 审核 / 改态 / 下发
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

      {/* Integrated Order Audit, Fulfillment & Payout Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    订单一体化处理 · {selectedOrder.order_number}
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
                  下单时间：{formatDateTimeMY(selectedOrder.created_at)} · 所属商家：
                  <strong>{selectedOrder.merchants?.store_name}</strong> · 归属：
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
                  {[
                    selectedOrder.shipping_snapshot?.postcode,
                    selectedOrder.shipping_snapshot?.city,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  {selectedOrder.shipping_snapshot?.state
                    ? `, ${selectedOrder.shipping_snapshot.state}`
                    : ''}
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
                      <div className="flex justify-between text-slate-500">
                        <span>代理佣金 ({selectedOrder.financial.agent_commission_pct}%)</span>
                        <span>-{formatMYR(selectedOrder.financial.agent_commission_myr)}</span>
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
                  <div className="flex items-center gap-2">
                    {orderPaymentTx.status === 'awaiting_verification' && (
                      <>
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
                      </>
                    )}
                    <Link
                      to="/admin/finance?tab=payments"
                      className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                    >
                      收款核验中心 <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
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
                  一体化操作台：更新货物/订单状态 · 平台审核 · 下发款项给卖家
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
                  平台审核备注 / 物流与结算说明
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
                            auditNote: auditNote || '管理员审核通过并更新订单状态',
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
