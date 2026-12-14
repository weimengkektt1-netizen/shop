import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  History,
  Lock,
  RefreshCw,
  Search,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchAllTopupsAdmin,
  fetchAllWalletTransactionsAdmin,
  fetchAllWalletsAdmin,
  fetchAllWithdrawalsAdmin,
  reviewTopupAdmin,
  reviewWithdrawalAdmin,
} from '../../services/adminService.js';
import {
  TOPUP_STATUS_LABELS,
  WALLET_BUCKET_LABELS,
  WALLET_TX_LABELS,
  extractTopupProof,
  resolveWalletBucket,
} from '../../services/walletService.js';
import { fetchPaymentGatewayConfigs } from '../../services/financeService.js';
import { PAYMENT_METHODS } from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import AdminWalletAdjustModal from '../../components/admin/AdminWalletAdjustModal.jsx';
import AdminPaymentsReviewTab from '../../components/finance/AdminPaymentsReviewTab.jsx';
import OrderFinancialsPanel from '../../components/finance/OrderFinancialsPanel.jsx';
import AdminCommissionRulesTab from '../../components/finance/AdminCommissionRulesTab.jsx';
import AdminPaymentGatewaysTab from '../../components/finance/AdminPaymentGatewaysTab.jsx';

const VALID_FINANCE_TABS = new Set([
  'topups',
  'withdrawals',
  'payments',
  'settlements',
  'commissions',
  'gateways',
  'wallets',
  'ledger',
]);

export default function AdminFinancePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTabState] = useState(
    initialTab && VALID_FINANCE_TABS.has(initialTab) ? initialTab : 'topups'
  );
  const [wallets, setWallets] = useState([]);
  const [topups, setTopups] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [gateways, setGateways] = useState([]);
  const [previewProof, setPreviewProof] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab && VALID_FINANCE_TABS.has(qTab)) {
      setTabState(qTab);
    }
  }, [searchParams]);

  const setTab = (nextTab) => {
    setTabState(nextTab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [bucketFilter, setBucketFilter] = useState('all');
  const [noteDrafts, setNoteDrafts] = useState({});
  const [adjustTarget, setAdjustTarget] = useState(null);

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [wList, tList, wdList, txList, gwList] = await Promise.all([
        fetchAllWalletsAdmin(),
        fetchAllTopupsAdmin(),
        fetchAllWithdrawalsAdmin(),
        fetchAllWalletTransactionsAdmin(120),
        fetchPaymentGatewayConfigs().catch(() => []),
      ]);
      setWallets(wList);
      setTopups(tList);
      setWithdrawals(wdList);
      setTransactions(txList);
      setGateways(gwList || []);
    } catch (err) {
      setError(err.message || '加载钱包与财务数据失败');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const stats = useMemo(() => {
    const totalRecharge = wallets.reduce((s, w) => s + Number(w.wallet?.balance_myr || 0), 0);
    const totalEarnings = wallets.reduce((s, w) => s + Number(w.wallet?.earnings_balance_myr || 0), 0);
    const totalFrozen = wallets.reduce(
      (s, w) => s + Number(w.wallet?.frozen_myr || 0) + Number(w.wallet?.earnings_frozen_myr || 0),
      0
    );
    const pendingTopups = topups.filter((t) => t.status === 'pending');
    const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending');
    return {
      totalRecharge,
      totalEarnings,
      totalFrozen,
      pendingTopupsCount: pendingTopups.length,
      pendingTopupsMYR: pendingTopups.reduce((s, t) => s + Number(t.amount_myr || 0), 0),
      pendingWithdrawalsCount: pendingWithdrawals.length,
      pendingWithdrawalsMYR: pendingWithdrawals.reduce((s, w) => s + Number(w.amount_myr || 0), 0),
    };
  }, [wallets, topups, withdrawals]);

  const gatewayMap = useMemo(
    () => Object.fromEntries(gateways.map((g) => [g.code, g])),
    [gateways]
  );

  const getGatewayLabel = (code) => {
    const g = gatewayMap[code];
    if (g?.display_name) return g.display_name;
    const pm = PAYMENT_METHODS.find((m) => m.id === code);
    return pm?.label || code;
  };

  const filteredTopups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return topups.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      const gw = gatewayMap[t.payment_method];
      const hay = [
        t.userProfile?.full_name,
        t.userProfile?.email,
        t.reference_no,
        t.payment_method,
        gw?.display_name,
        gw?.bank_name,
        t.user_note,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [topups, statusFilter, search, gatewayMap]);

  const filteredWithdrawals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return withdrawals.filter((w) => {
      if (statusFilter !== 'all' && w.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        w.userProfile?.full_name,
        w.userProfile?.email,
        w.bank_name,
        w.bank_account_no,
        w.bank_holder_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [withdrawals, statusFilter, search]);

  const filteredWallets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return wallets.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      const hay = [u.full_name, u.email, u.phone, u.store_name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [wallets, roleFilter, search]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (bucketFilter !== 'all' && resolveWalletBucket(tx) !== bucketFilter) return false;
      if (!q) return true;
      const hay = [
        tx.userProfile?.full_name,
        tx.userProfile?.email,
        tx.tx_type,
        tx.note,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [transactions, search, bucketFilter]);

  const handleReviewTopup = async (topupId, decision, amountMYR) => {
    if (
      !window.confirm(
        decision === 'approved'
          ? `确认审核通过该笔 ${formatMYR(amountMYR)} 充值申请并立即入账？`
          : `确定要驳回该笔 ${formatMYR(amountMYR)} 充值申请吗？`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    setProcessingId(topupId);
    try {
      await reviewTopupAdmin(topupId, decision, noteDrafts[topupId] || '');
      setNotice(decision === 'approved' ? '充值申请已审核通过并入账。' : '已驳回该充值申请。');
      await loadAll(true);
    } catch (err) {
      setError(err.message || '处理充值申请失败');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReviewWithdrawal = async (wdId, decision, amountMYR) => {
    if (
      !window.confirm(
        decision === 'approved'
          ? `确认已完成打款并核销该笔 ${formatMYR(amountMYR)} 提现冻结资金？`
          : `确定驳回该笔 ${formatMYR(amountMYR)} 提现并将资金退回用户余额？`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    setProcessingId(wdId);
    try {
      await reviewWithdrawalAdmin(wdId, decision, noteDrafts[wdId] || '');
      setNotice(
        decision === 'approved' ? '提现申请已确认打款并核销冻结资金。' : '已驳回提现，资金已退回用户余额。'
      );
      await loadAll(true);
    } catch (err) {
      setError(err.message || '处理提现申请失败');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-brand-500" />
            钱包充值审核与平台财务中心
          </h2>
          <p className="text-xs text-slate-500">
            审核买家/商家充值与提现申请、直接管理任意用户钱包余额、监控全站资金流向
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" /> 刷新财务数据
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-brand-500" /> 进货充值钱包总计（不可提现）
          </div>
          <div className="text-2xl font-extrabold text-brand-600 mt-1">
            {formatMYR(stats.totalRecharge)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-emerald-600" /> 卖货收益钱包总计（可提现）
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">
            {formatMYR(stats.totalEarnings)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
            <Lock className="w-3 h-3 text-amber-500" /> 含全站冻结 {formatMYR(stats.totalFrozen)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ArrowDownCircle className="w-4 h-4 text-emerald-500" /> 待审核充值申请（进货钱包）
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">
            {stats.pendingTopupsCount} 笔 · {formatMYR(stats.pendingTopupsMYR)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ArrowUpCircle className="w-4 h-4 text-purple-500" /> 待打款提现申请（卖货收益）
          </div>
          <div className="text-2xl font-extrabold text-purple-600 mt-1">
            {stats.pendingWithdrawalsCount} 笔 · {formatMYR(stats.pendingWithdrawalsMYR)}
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'topups', label: `充值审核 (${stats.pendingTopupsCount} 待审)` },
          { id: 'withdrawals', label: `提现审核 (${stats.pendingWithdrawalsCount} 待审)` },
          { id: 'payments', label: '订单收款核验' },
          { id: 'settlements', label: '分账与结算总账' },
          { id: 'commissions', label: '佣金比例规则' },
          { id: 'gateways', label: '支付网关配置' },
          { id: 'wallets', label: `全站用户钱包管理 (${wallets.length})` },
          { id: 'ledger', label: `全站资金流水总账 (${transactions.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setStatusFilter('all');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition ${
              tab === item.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Search & Filter Bar */}
      {['topups', 'withdrawals', 'wallets', 'ledger'].includes(tab) && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
        <div className="md:col-span-8 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索用户姓名、邮箱、店铺名、流水号或备注..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        {tab === 'ledger' && (
          <div className="md:col-span-4">
            <select
              value={bucketFilter}
              onChange={(e) => setBucketFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">全部钱包类型</option>
              <option value="recharge">进货充值钱包（不可提现）</option>
              <option value="earnings">卖货收益钱包（可提现）</option>
            </select>
          </div>
        )}
        {(tab === 'topups' || tab === 'withdrawals') && (
          <div className="md:col-span-4">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">全部审核状态</option>
              <option value="pending">待审核</option>
              <option value="approved">已通过 / 已打款</option>
              <option value="rejected">已驳回</option>
            </select>
          </div>
        )}
        {tab === 'wallets' && (
          <div className="md:col-span-4">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">全部用户角色</option>
              <option value="buyer">认证买家</option>
              <option value="merchant">入驻商家</option>
              <option value="agent_admin">代理管理员</option>
              <option value="super_admin">超级管理员</option>
            </select>
          </div>
        )}
        </div>
      )}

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
      ) : tab === 'payments' ? (
        <AdminPaymentsReviewTab onVerified={() => loadAll(true)} />
      ) : tab === 'settlements' ? (
        <OrderFinancialsPanel role="super_admin" onSettled={() => loadAll(true)} />
      ) : tab === 'commissions' ? (
        <AdminCommissionRulesTab />
      ) : tab === 'gateways' ? (
        <AdminPaymentGatewaysTab />
      ) : tab === 'topups' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            {filteredTopups.length === 0 ? (
              <div className="p-10 text-center text-slate-500">暂无充值申请记录</div>
            ) : (
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">申请用户</th>
                    <th className="px-4 py-3">充值金额</th>
                    <th className="px-4 py-3">付款方式 / 凭证截图与参考号</th>
                    <th className="px-4 py-3">申请时间</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3 text-right">审核操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTopups.map((t) => {
                    const { proofUrl, cleanNote } = extractTopupProof(t);
                    return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          <span>{t.userProfile?.full_name || '用户'}</span>
                          {t.userProfile?.role && <StatusBadge value={t.userProfile.role} type="role" />}
                        </div>
                        <div className="text-[11px] text-slate-400">{t.userProfile?.email}</div>
                      </td>
                      <td className="px-4 py-3 font-extrabold text-brand-600 text-sm">
                        {formatMYR(t.amount_myr)}
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        <div className="font-semibold text-slate-800">
                          {getGatewayLabel(t.payment_method)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono">{t.reference_no || '无参考号'}</span>
                          {cleanNote ? ` · ${cleanNote}` : ''}
                        </div>
                        {proofUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewProof({
                                url: proofUrl,
                                title: `充值转账截图 · ${t.userProfile?.full_name || t.userProfile?.email || '用户'} · ${formatMYR(t.amount_myr)}`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-700 text-[11px] font-semibold"
                          >
                            <img
                              src={proofUrl}
                              alt="充值凭证"
                              className="w-7 h-7 rounded object-cover border border-brand-200"
                            />
                            <span>查看转账截图</span>
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDateTimeMY(t.created_at)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full border font-medium ${
                            t.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : t.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {TOPUP_STATUS_LABELS[t.status] || t.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {t.status === 'pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="text"
                              placeholder="审核备注"
                              value={noteDrafts[t.id] || ''}
                              onChange={(e) =>
                                setNoteDrafts({ ...noteDrafts, [t.id]: e.target.value })
                              }
                              className="w-28 px-2 py-1 rounded-lg border border-slate-200"
                            />
                            <button
                              type="button"
                              disabled={processingId === t.id}
                              onClick={() => handleReviewTopup(t.id, 'approved', t.amount_myr)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> 通过入账
                            </button>
                            <button
                              type="button"
                              disabled={processingId === t.id}
                              onClick={() => handleReviewTopup(t.id, 'rejected', t.amount_myr)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> 驳回
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">{t.admin_note || '已归档'}</span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : tab === 'withdrawals' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            {filteredWithdrawals.length === 0 ? (
              <div className="p-10 text-center text-slate-500">暂无提现申请记录</div>
            ) : (
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">申请用户</th>
                    <th className="px-4 py-3">提现金额</th>
                    <th className="px-4 py-3">收款银行账号</th>
                    <th className="px-4 py-3">申请时间</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3 text-right">审核打款</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredWithdrawals.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          <span>{w.userProfile?.full_name || '用户'}</span>
                          {w.userProfile?.role && <StatusBadge value={w.userProfile.role} type="role" />}
                        </div>
                        <div className="text-[11px] text-slate-400">{w.userProfile?.email}</div>
                      </td>
                      <td className="px-4 py-3 font-extrabold text-slate-900 text-sm">
                        {formatMYR(w.amount_myr)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{w.bank_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {w.bank_account_no} · {w.bank_holder_name}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDateTimeMY(w.created_at)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full border font-medium ${
                            w.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : w.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {w.status === 'pending'
                            ? '待打款'
                            : w.status === 'approved'
                              ? '已打款'
                              : '已驳回退回'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {w.status === 'pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="text"
                              placeholder="打款/驳回备注"
                              value={noteDrafts[w.id] || ''}
                              onChange={(e) =>
                                setNoteDrafts({ ...noteDrafts, [w.id]: e.target.value })
                              }
                              className="w-28 px-2 py-1 rounded-lg border border-slate-200"
                            />
                            <button
                              type="button"
                              disabled={processingId === w.id}
                              onClick={() => handleReviewWithdrawal(w.id, 'approved', w.amount_myr)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold disabled:opacity-50"
                            >
                              确认打款
                            </button>
                            <button
                              type="button"
                              disabled={processingId === w.id}
                              onClick={() => handleReviewWithdrawal(w.id, 'rejected', w.amount_myr)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold disabled:opacity-50"
                            >
                              驳回退回
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">{w.admin_note || '已处理'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : tab === 'wallets' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">用户 / 店铺</th>
                  <th className="px-4 py-3">角色</th>
                  <th className="px-4 py-3 text-right">进货充值钱包 (不可提现)</th>
                  <th className="px-4 py-3 text-right">卖货收益钱包 (可提现)</th>
                  <th className="px-4 py-3 text-right">提现/风控冻结</th>
                  <th className="px-4 py-3 text-right">累计充值 / 收益</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredWallets.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">
                        {u.full_name || '-'}
                        {u.store_name && (
                          <span className="ml-1.5 font-normal text-brand-600">
                            ({u.store_name})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={u.role} type="role" />
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-brand-600">
                      {formatMYR(u.wallet?.balance_myr)}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-emerald-700">
                      {formatMYR(u.wallet?.earnings_balance_myr)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-amber-600">
                      {formatMYR(
                        Number(u.wallet?.earnings_frozen_myr || 0) +
                          Number(u.wallet?.frozen_myr || 0)
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600 text-[11px]">
                      <div>充：{formatMYR(u.wallet?.total_recharged_myr)}</div>
                      <div className="text-emerald-700">
                        赚：{formatMYR(u.wallet?.total_earnings_myr)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setAdjustTarget(u)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                      >
                        双钱包调账
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto text-xs">
            {filteredTransactions.length === 0 ? (
              <div className="p-10 text-center text-slate-500">暂无钱包资金流水</div>
            ) : (
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">时间</th>
                    <th className="px-4 py-3">用户</th>
                    <th className="px-4 py-3">所属钱包</th>
                    <th className="px-4 py-3">流水类型</th>
                    <th className="px-4 py-3">备注说明</th>
                    <th className="px-4 py-3 text-right">变动金额</th>
                    <th className="px-4 py-3 text-right">该钱包余额</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTransactions.map((tx) => {
                    const bucket = resolveWalletBucket(tx);
                    return (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 text-slate-500">
                        {formatDateTimeMY(tx.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {tx.userProfile?.full_name || '-'}
                        </div>
                        <div className="text-[11px] text-slate-400">{tx.userProfile?.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            bucket === 'earnings'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-brand-50 text-brand-700 border-brand-200'
                          }`}
                        >
                          {WALLET_BUCKET_LABELS[bucket] || bucket}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        <History className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
                        {WALLET_TX_LABELS[tx.tx_type] || tx.tx_type}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{tx.note || '-'}</td>
                      <td
                        className={`px-4 py-3 text-right font-bold ${
                          Number(tx.amount_myr) >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {Number(tx.amount_myr) >= 0 ? '+' : ''}
                        {formatMYR(tx.amount_myr)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatMYR(tx.balance_after_myr)}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {adjustTarget && (
        <AdminWalletAdjustModal
          targetUser={adjustTarget}
          onClose={() => setAdjustTarget(null)}
          onSuccess={async () => {
            setNotice('用户钱包资金调整已完成并记录流水。');
            await loadAll();
          }}
        />
      )}

      {previewProof && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewProof(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div className="text-sm font-bold text-slate-900">{previewProof.title}</div>
              <button
                type="button"
                onClick={() => setPreviewProof(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto flex justify-center bg-slate-50 rounded-2xl p-3">
              <img
                src={previewProof.url}
                alt={previewProof.title}
                className="max-w-full max-h-[65vh] object-contain rounded-xl"
              />
            </div>
            <div className="flex justify-end">
              <a
                href={previewProof.url}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
              >
                在新标签页打开原图
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
