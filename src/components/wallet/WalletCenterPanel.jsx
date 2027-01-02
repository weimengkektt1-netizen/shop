import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Headphones,
  History,
  Lock,
  RefreshCw,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  MAX_WITHDRAWAL_MYR,
  MIN_WITHDRAWAL_MYR,
  TOPUP_STATUS_LABELS,
  WALLET_BUCKET_LABELS,
  WALLET_TX_LABELS,
  extractTopupProof,
  fetchMyTopups,
  fetchMyWallet,
  fetchMyWalletTransactions,
  fetchMyWithdrawals,
  resolveWalletBucket,
  submitTopupRequest,
  submitWithdrawalRequest,
} from '../../services/walletService.js';
import {
  buildTopupSupportRedirectUrl,
  fetchPaymentGatewayConfigs,
  uploadPaymentAssetFile,
} from '../../services/financeService.js';
import { PAYMENT_METHODS } from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import { nativeHaptic, nativeSaveImageToGallery } from '../../lib/nativeApp.js';
import {
  BadgeTile,
  PAYMENT_BADGE_MAP,
} from '../layout/PaymentLogisticsBadges.jsx';
import { openSupportChatWidget } from '../support/SupportChatWidget.jsx';

const CUSTOMER_SERVICE_TOPUP_OPTION = {
  id: 'customer_service',
  label: '联系客服充值',
  tag: '客服协助',
  isCustomerService: true,
  gateway: null,
};

const PRESET_AMOUNTS = [50, 100, 200, 500, 1000];
const EXCLUDED_TOPUP_CODES = new Set(['wallet', 'cod']);
const MY_BANKS = [
  'Maybank',
  'CIMB Bank',
  'Public Bank',
  'RHB Bank',
  'Hong Leong Bank',
  'AmBank',
  'UOB Malaysia',
  'OCBC Bank',
  'Bank Islam',
  "Touch 'n Go eWallet",
];

const STATUS_BADGE = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function WalletCenterPanel({
  title = '我的大马优品钱包',
  subtitle = '在线申请钱包充值、实时查看收支账单并支持余额快捷下单或银行卡提现',
  mode = 'buyer',
}) {
  const { user } = useAuth();
  const [wallet, setWallet] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [topups, setTopups] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [gateways, setGateways] = useState([]);
  const [loading, setLoading] = useState(true);

  const [actionTab, setActionTab] = useState(mode === 'agent' ? 'withdraw' : 'topup');
  const [historyTab, setHistoryTab] = useState('transactions');
  const [txBucketFilter, setTxBucketFilter] = useState('all');
  const [submitting, setSubmitting] = useState(false);
  const [uploadingSlip, setUploadingSlip] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [previewProof, setPreviewProof] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [topupForm, setTopupForm] = useState({
    amount_myr: '100',
    payment_method: 'fpx',
    reference_no: '',
    user_note: '',
    proof_url: '',
  });

  const [withdrawForm, setWithdrawForm] = useState({
    amount_myr: '',
    bank_name: MY_BANKS[0],
    bank_account_no: '',
    bank_holder_name: '',
    user_note: '',
  });

  const loadAll = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [w, txs, tops, wds, gws] = await Promise.all([
        fetchMyWallet(user.id),
        fetchMyWalletTransactions(user.id, 60),
        fetchMyTopups(user.id),
        fetchMyWithdrawals(user.id),
        fetchPaymentGatewayConfigs().catch(() => []),
      ]);
      setWallet(w);
      setTransactions(txs);
      setTopups(tops);
      setWithdrawals(wds);
      setGateways(gws || []);
    } catch (err) {
      setError(err.message || '加载钱包数据失败');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // 与购物车结算页 (CheckoutPage) 完全一致的支付网关映射逻辑（排除站内钱包余额与货到付款）
  const gatewayMap = useMemo(
    () => Object.fromEntries(gateways.map((g) => [g.code, g])),
    [gateways]
  );

  const availableTopupOptions = useMemo(() => {
    const hasServerGateways = gateways.length > 0;
    const builtIns = PAYMENT_METHODS.filter((pm) => {
      if (EXCLUDED_TOPUP_CODES.has(pm.id)) return false;
      if (hasServerGateways) {
        const g = gatewayMap[pm.id];
        return Boolean(g && g.is_enabled);
      }
      return true;
    }).map((pm) => {
      const g = gatewayMap[pm.id];
      return {
        ...pm,
        label: g?.display_name || pm.label,
        gateway: g || null,
      };
    });

    const builtInIds = new Set(PAYMENT_METHODS.map((pm) => pm.id));
    const customs = gateways
      .filter(
        (g) =>
          g.is_enabled &&
          !builtInIds.has(g.code) &&
          !EXCLUDED_TOPUP_CODES.has(g.code) &&
          g.code !== CUSTOMER_SERVICE_TOPUP_OPTION.id
      )
      .map((g) => ({
        id: g.code,
        label: g.display_name || `${g.bank_name || g.code} 转账/扫码`,
        tag: g.bank_name || '银行/扫码转账',
        isCustomBank: true,
        gateway: g,
      }));

    return [...builtIns, ...customs, CUSTOMER_SERVICE_TOPUP_OPTION];
  }, [gateways, gatewayMap]);

  useEffect(() => {
    if (
      availableTopupOptions.length > 0 &&
      !availableTopupOptions.some((o) => o.id === topupForm.payment_method)
    ) {
      setTopupForm((prev) => ({ ...prev, payment_method: availableTopupOptions[0].id }));
    }
  }, [availableTopupOptions, topupForm.payment_method]);

  const selectedTopupOption = useMemo(
    () => availableTopupOptions.find((o) => o.id === topupForm.payment_method) || null,
    [availableTopupOptions, topupForm.payment_method]
  );

  const selectedGateway = selectedTopupOption?.gateway || null;
  const rawTopupSupportUrl = String(gatewayMap[CUSTOMER_SERVICE_TOPUP_OPTION.id]?.instructions || '').trim();
  const topupSupportUrl = buildTopupSupportRedirectUrl(rawTopupSupportUrl, topupForm.amount_myr);

  const getGatewayLabel = (code) => {
    if (code === CUSTOMER_SERVICE_TOPUP_OPTION.id) return CUSTOMER_SERVICE_TOPUP_OPTION.label;
    const g = gatewayMap[code];
    if (g?.display_name) return g.display_name;
    const pm = PAYMENT_METHODS.find((m) => m.id === code);
    return pm?.label || code;
  };

  const handleCopyAccount = async (accountNo) => {
    if (!accountNo) return;
    try {
      await navigator.clipboard.writeText(accountNo);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleUploadTopupSlip = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingSlip(true);
    setError('');
    setNotice('');
    try {
      const uploadedUrl = await uploadPaymentAssetFile(user.id, file, 'topup-slip');
      setTopupForm((prev) => ({ ...prev, proof_url: uploadedUrl }));
      setNotice('转账截图上传成功！确认金额与付款方式后，点击「提交充值申请」即可发送给财务审核。');
    } catch (err) {
      setError(err.message || '上传转账截图失败');
    } finally {
      setUploadingSlip(false);
      e.target.value = '';
    }
  };

  const handleTopupSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (availableTopupOptions.length === 0) {
      setError('平台暂未启用任何可用的充值收款渠道，请联系超级管理员在「支付网关配置」中开启。');
      return;
    }
    setSubmitting(true);
    try {
      await submitTopupRequest(topupForm);
      setNotice('充值申请与付款凭证已提交！请等待平台财务管理员审核确认，审核通过后立即入账。');
      setTopupForm((prev) => ({
        ...prev,
        reference_no: '',
        user_note: '',
        proof_url: '',
      }));
      setHistoryTab('topups');
      await loadAll();
    } catch (err) {
      setError(err.message || '提交充值申请失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const amt = Number(withdrawForm.amount_myr);
    if (!Number.isFinite(amt) || amt < MIN_WITHDRAWAL_MYR || amt > MAX_WITHDRAWAL_MYR) {
      setError(`单笔提现金额须在 RM ${MIN_WITHDRAWAL_MYR}.00 至 RM ${MAX_WITHDRAWAL_MYR.toLocaleString('en-US')}.00 之间`);
      return;
    }
    setSubmitting(true);
    try {
      await submitWithdrawalRequest(withdrawForm);
      setNotice('提现申请已提交，相应资金已安全冻结，平台审核打款后将完成出账。');
      setWithdrawForm((prev) => ({ ...prev, amount_myr: '', user_note: '' }));
      setHistoryTab('withdrawals');
      await loadAll();
    } catch (err) {
      setError(err.message || '提交提现申请失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  const hasEarningsWallet = mode === 'merchant' || mode === 'agent';
  const rechargeBalance = Number(wallet?.balance_myr || 0);
  const rechargeFrozen = Number(wallet?.frozen_myr || 0);
  const earningsBalance = Number(wallet?.earnings_balance_myr || 0);
  const earningsFrozen = Number(wallet?.earnings_frozen_myr || 0);
  const filteredTransactions =
    !hasEarningsWallet || txBucketFilter === 'all'
      ? transactions
      : transactions.filter((tx) => resolveWalletBucket(tx) === txBucketFilter);

  const rechargeTitle =
    mode === 'merchant'
      ? '进货充值钱包（选品库专用）'
      : mode === 'agent'
        ? '充值备用钱包'
        : '商城充值消费钱包';
  const rechargeSubtitle =
    mode === 'merchant'
      ? '仅限在选品库采购买进商品，不可用于提现，与卖货收益完全独立计算'
      : mode === 'agent'
        ? '充值入账资金，仅限平台业务采购/消费，不可提现'
        : '充值余额可用于站内购物结账扣款，不可提现';
  const earningsTitle =
    mode === 'agent' ? '代理佣金收益钱包（可提现）' : '卖货收益钱包（可提现）';
  const earningsSubtitle =
    mode === 'agent'
      ? '团队订单完成结算后独立入账，支持随时提现至马来西亚银行账户'
      : '买家订单审核完成并下发款项后独立入账，与进货充值钱包分开计算，支持随时银行提现';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-brand-500" />
            {title}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className="w-3.5 h-3.5" /> {hasEarningsWallet ? '刷新双钱包余额' : '刷新钱包余额'}
        </button>
      </div>

      {/* Wallet Banner: Dual Independent Wallets for Merchant/Agent, Single Recharge Wallet for Buyer */}
      <div className={`grid grid-cols-1 ${hasEarningsWallet ? 'lg:grid-cols-2' : ''} gap-4`}>
        {/* Wallet 1: Recharge / Sourcing Wallet (Non-withdrawable) */}
        <div className="bg-gradient-to-br from-brand-500 to-brand-600 text-white rounded-2xl p-5 shadow-card space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-white/85 font-semibold">{rechargeTitle}</div>
              <div className="text-3xl font-extrabold tracking-tight mt-1">
                {formatMYR(rechargeBalance)}
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white/20 text-white text-[11px] font-bold shrink-0">
              {hasEarningsWallet ? '不可提现 · 仅限进货/消费' : '不可提现 · 站内购物专用'}
            </span>
          </div>
          <div className="text-[11px] text-white/85 leading-relaxed">{rechargeSubtitle}</div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/20 text-[11px]">
            <div>
              <div className="text-white/70">累计已充值</div>
              <div className="font-bold mt-0.5">{formatMYR(wallet?.total_recharged_myr)}</div>
            </div>
            <div>
              <div className="text-white/70">{hasEarningsWallet ? '累计进货/消费' : '累计购物消费'}</div>
              <div className="font-bold mt-0.5">{formatMYR(wallet?.total_spent_myr)}</div>
            </div>
            <div>
              <div className="text-white/70">{hasEarningsWallet ? '进货风控冻结' : '风控冻结金额'}</div>
              <div className="font-bold mt-0.5">{formatMYR(rechargeFrozen)}</div>
            </div>
          </div>
        </div>

        {/* Wallet 2: Sales Earnings Wallet (Withdrawable, Independent — Merchant & Agent Only) */}
        {hasEarningsWallet && (
          <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl p-5 shadow-card space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-white/85 font-semibold">{earningsTitle}</div>
                <div className="text-3xl font-extrabold tracking-tight mt-1">
                  {formatMYR(earningsBalance)}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/20 text-white text-[11px] font-bold shrink-0">
                独立核算 · 支持提现
              </span>
            </div>
            <div className="text-[11px] text-white/85 leading-relaxed">{earningsSubtitle}</div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/20 text-[11px]">
              <div>
                <div className="text-white/70">提现审核冻结</div>
                <div className="font-bold mt-0.5 flex items-center gap-1">
                  <Lock className="w-3 h-3" /> {formatMYR(earningsFrozen)}
                </div>
              </div>
              <div>
                <div className="text-white/70">累计卖货/佣金收益</div>
                <div className="font-bold mt-0.5">{formatMYR(wallet?.total_earnings_myr)}</div>
              </div>
              <div>
                <div className="text-white/70">累计已提现</div>
                <div className="font-bold mt-0.5">{formatMYR(wallet?.total_withdrawn_myr)}</div>
              </div>
            </div>
          </div>
        )}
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

      {/* Action Form: Topup / Withdraw */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
              setActionTab('topup');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
              actionTab === 'topup' || !hasEarningsWallet
                ? 'bg-brand-500 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {hasEarningsWallet ? '充值至「进货充值钱包」(不可提现)' : '在线充值至「商城充值消费钱包」'}
          </button>
          {hasEarningsWallet && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setActionTab('withdraw');
              }}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                actionTab === 'withdraw'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              从「卖货收益钱包」提现 (可提现 {formatMYR(earningsBalance)})
            </button>
          )}
        </div>

        {actionTab === 'topup' || !hasEarningsWallet ? (
          <form onSubmit={handleTopupSubmit} className="space-y-5 text-xs max-w-3xl">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              {hasEarningsWallet ? (
                <span>
                  <strong>双钱包隔离说明：</strong>
                  本次充值审核通过后将存入<strong>「{rechargeTitle}」</strong>，仅用于在选品库买进商品或站内消费，
                  <strong>不可用于提现</strong>；您的卖货收益将独立计入「{earningsTitle}」。
                </span>
              ) : (
                <span>
                  <strong>钱包充值说明：</strong>
                  本次充值审核通过后将存入<strong>「{rechargeTitle}」</strong>，可用于大马优品站内购物快捷结账（不可提现）。
                </span>
              )}
            </div>
            {/* 1. Preset & Custom Amount */}
            <div className="space-y-3">
              <label className="block font-semibold text-slate-700">
                1. 选择或输入充值金额 (MYR) *
              </label>
              <div className="flex flex-wrap gap-2">
                {PRESET_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTopupForm({ ...topupForm, amount_myr: String(amt) })}
                    className={`px-3.5 py-2 rounded-xl border font-bold transition ${
                      Number(topupForm.amount_myr) === amt
                        ? 'border-brand-500 bg-brand-50 text-brand-600'
                        : 'border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    RM {amt}
                  </button>
                ))}
              </div>
              <div className="max-w-xs">
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max="50000"
                  required
                  value={topupForm.amount_myr}
                  onChange={(e) => setTopupForm({ ...topupForm, amount_myr: e.target.value })}
                  placeholder="输入自定义金额（RM 1 - 50,000）"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>

            {/* 2. Payment Method Selector (Synced with Checkout & Admin Payment Gateways) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block font-semibold text-slate-700">
                  2. 选择充值付款方式（与商城支付网关配置同步）*
                </label>
                <span className="text-[11px] text-slate-500">
                  已启用 {availableTopupOptions.length} 种官方收款渠道
                </span>
              </div>

              {availableTopupOptions.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                  平台暂未启用任何可用的充值收款方式，请先在管理员后台「钱包与财务 → 支付网关配置」中启用收款渠道。
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {availableTopupOptions.map((pm) => {
                    const badge = PAYMENT_BADGE_MAP[pm.id];
                    const isSelected = topupForm.payment_method === pm.id;
                    return (
                      <label
                        key={pm.id}
                        className={`flex items-center justify-between gap-2 p-3 rounded-xl border cursor-pointer transition ${
                          isSelected
                            ? 'border-brand-500 bg-brand-50/40 ring-1 ring-brand-500/20'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="radio"
                            name="topupPaymentMethod"
                            checked={isSelected}
                            onChange={() =>
                              setTopupForm((prev) => ({ ...prev, payment_method: pm.id }))
                            }
                            className="text-brand-500 focus:ring-brand-500 shrink-0"
                          />
                          {badge ? (
                            <BadgeTile badge={badge} size="sm" />
                          ) : pm.isCustomerService ? (
                            <span className="w-8 h-6 rounded bg-brand-50 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0">
                              <Headphones className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <span className="w-8 h-6 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                              <Building2 className="w-3.5 h-3.5" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-800 truncate">
                              {pm.label}
                            </div>
                            {pm.isCustomerService ? (
                              <div className="text-[11px] text-slate-500 truncate">
                                在线客服协助快速充值入账
                              </div>
                            ) : (
                              pm.gateway?.account_holder && (
                                <div className="text-[11px] text-slate-500 truncate">
                                  收款人：{pm.gateway.account_holder}
                                </div>
                              )
                            )}
                          </div>
                        </div>
                        {pm.tag && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 font-semibold shrink-0">
                            {pm.tag}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Customer Service Top-up Guidance Card */}
            {selectedTopupOption?.isCustomerService && (
              <div className="p-5 rounded-2xl border-2 border-brand-200 bg-brand-50/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Headphones className="w-4 h-4 text-brand-600" />
                    <span>联系在线客服充值</span>
                  </div>
                  <span className="text-[11px] font-semibold text-brand-700">
                    意向充值 {formatMYR(topupForm.amount_myr || 0)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  点击下方按钮打开在线客服窗口，将您的充值金额与登录邮箱告知客服，客服将为您提供最新专属收款渠道并协助快速审核入账。完成转账后，您也可以在下方上传凭证并提交充值申请留档。
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {topupSupportUrl ? (
                    <a
                      href={topupSupportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition"
                    >
                      <Headphones className="w-4 h-4" />
                      立即联系在线客服充值
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openSupportChatWidget()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition"
                    >
                      <Headphones className="w-4 h-4" />
                      立即联系在线客服充值
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Selected Gateway Bank Details & QR Code Card (Identical to PaymentPage) */}
            {selectedGateway &&
              (selectedGateway.bank_name ||
                selectedGateway.account_number ||
                selectedGateway.account_holder ||
                selectedGateway.qr_code_url) && (
                <div className="p-5 rounded-2xl border-2 border-brand-200 bg-brand-50/40 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Building2 className="w-4 h-4 text-brand-600" />
                      <span>官方银行转账 / 扫码收款信息</span>
                    </div>
                    <span className="text-[11px] font-semibold text-brand-700">
                      请转账 {formatMYR(topupForm.amount_myr || 0)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                    <div
                      className={
                        selectedGateway.qr_code_url
                          ? 'sm:col-span-7 space-y-2'
                          : 'sm:col-span-12 space-y-2'
                      }
                    >
                      {selectedGateway.bank_name && (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200">
                          <span className="text-slate-500">收款银行</span>
                          <strong className="text-slate-900">{selectedGateway.bank_name}</strong>
                        </div>
                      )}
                      {selectedGateway.account_number && (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200">
                          <span className="text-slate-500">银行户口号码</span>
                          <div className="flex items-center gap-2">
                            <strong className="font-mono text-sm text-brand-600">
                              {selectedGateway.account_number}
                            </strong>
                            <button
                              type="button"
                              onClick={() => handleCopyAccount(selectedGateway.account_number)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                            >
                              {copiedAccount ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" /> 已复制
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" /> 复制
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                      {selectedGateway.account_holder && (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200">
                          <span className="text-slate-500">收款人姓名</span>
                          <strong className="text-slate-900">
                            {selectedGateway.account_holder}
                          </strong>
                        </div>
                      )}
                      {selectedGateway.instructions && (
                        <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                          付款指引：{selectedGateway.instructions}
                        </p>
                      )}
                    </div>
                    {selectedGateway.qr_code_url && (
                      <div className="sm:col-span-5 flex flex-col items-center gap-2 p-3 rounded-2xl bg-white border border-slate-200">
                        <a href={selectedGateway.qr_code_url} target="_blank" rel="noreferrer">
                          <img
                            src={selectedGateway.qr_code_url}
                            alt="官方收款二维码"
                            className="w-36 h-36 object-contain rounded-xl"
                          />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            nativeHaptic('medium');
                            nativeSaveImageToGallery(
                              selectedGateway.qr_code_url,
                              `MYYouPin-Topup-QR-${selectedGateway.code || 'pay'}.png`
                            );
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 text-xs font-semibold transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          保存二维码到相册
                        </button>
                        <span className="text-[11px] text-slate-500 text-center">
                          扫码支付后在下方上传转账截图
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

            {selectedGateway &&
              !selectedGateway.bank_name &&
              !selectedGateway.account_number &&
              !selectedGateway.qr_code_url &&
              selectedGateway.instructions && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-bold">
                      {selectedGateway.display_name} 付款指引
                    </div>
                    <p className="text-amber-800">{selectedGateway.instructions}</p>
                  </div>
                </div>
              )}

            {/* 3. Transfer Screenshot Upload & Reference Info */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4">
              <div className="font-semibold text-slate-800">
                3. 上传转账截图凭证与交易信息（提交后由管理员核验入账）
              </div>

              <div className="space-y-2">
                <label className="block font-semibold text-slate-700">
                  上传转账截图 / 电子回单（推荐，支持 JPG / PNG / WebP）
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-700 font-semibold cursor-pointer transition">
                    <Upload className="w-4 h-4" />
                    <span>
                      {uploadingSlip
                        ? '正在上传截图...'
                        : topupForm.proof_url
                          ? '重新上传转账截图'
                          : '选择转账截图上传'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingSlip}
                      onChange={handleUploadTopupSlip}
                      className="hidden"
                    />
                  </label>

                  {topupForm.proof_url && (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 font-medium">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewProof({
                            url: topupForm.proof_url,
                            title: '待提交的充值转账截图',
                          })
                        }
                        className="inline-flex items-center gap-2 hover:underline"
                      >
                        <img
                          src={topupForm.proof_url}
                          alt="转账截图预览"
                          className="w-8 h-8 rounded object-cover border border-emerald-200"
                        />
                        <span>已上传，点击查看大图</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTopupForm((prev) => ({ ...prev, proof_url: '' }))}
                        title="移除截图"
                        className="p-0.5 rounded hover:bg-emerald-100 text-emerald-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    转账参考号 / Reference No.（选填）
                  </label>
                  <input
                    type="text"
                    value={topupForm.reference_no}
                    onChange={(e) => setTopupForm({ ...topupForm, reference_no: e.target.value })}
                    placeholder="例如：Maybank2u / DuitNow Ref #8891"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    备注说明（选填）
                  </label>
                  <input
                    type="text"
                    value={topupForm.user_note}
                    onChange={(e) => setTopupForm({ ...topupForm, user_note: e.target.value })}
                    placeholder="填写付款人姓名、转账时间或备注..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={submitting || uploadingSlip || availableTopupOptions.length === 0}
                className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition disabled:opacity-50"
              >
                {submitting ? '提交中...' : `提交充值申请 (${formatMYR(topupForm.amount_myr || 0)})`}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleWithdrawSubmit} className="space-y-4 text-xs max-w-2xl">
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold">当前可提现「{earningsTitle}」余额：{formatMYR(earningsBalance)}</div>
                <div className="text-[11px] text-emerald-700 mt-0.5">
                  系统严格实行双钱包隔离：仅支持提现独立核算的卖货/佣金收益，进货充值钱包余额（{formatMYR(rechargeBalance)}）不可提现。
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700">
                    提现金额 (RM，最低 RM {MIN_WITHDRAWAL_MYR}) *
                  </label>
                  {earningsBalance >= MIN_WITHDRAWAL_MYR && (
                    <button
                      type="button"
                      onClick={() =>
                        setWithdrawForm({
                          ...withdrawForm,
                          amount_myr: Math.min(MAX_WITHDRAWAL_MYR, earningsBalance).toFixed(2),
                        })
                      }
                      className="text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      全部提现 ({formatMYR(earningsBalance)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min={MIN_WITHDRAWAL_MYR}
                  max={Math.min(MAX_WITHDRAWAL_MYR, Math.max(MIN_WITHDRAWAL_MYR, earningsBalance))}
                  required
                  value={withdrawForm.amount_myr}
                  onChange={(e) =>
                    setWithdrawForm({ ...withdrawForm, amount_myr: e.target.value })
                  }
                  placeholder={
                    earningsBalance >= MIN_WITHDRAWAL_MYR
                      ? `最多可提 ${earningsBalance.toFixed(2)}`
                      : `满 RM ${MIN_WITHDRAWAL_MYR} 才可提现`
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">收款银行 / 钱包 *</label>
                <select
                  value={withdrawForm.bank_name}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, bank_name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
                >
                  {MY_BANKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">银行账号 *</label>
                <input
                  type="text"
                  required
                  value={withdrawForm.bank_account_no}
                  onChange={(e) =>
                    setWithdrawForm({ ...withdrawForm, bank_account_no: e.target.value })
                  }
                  placeholder="例如：1142-xxxx-xxxx"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">收款户名 *</label>
                <input
                  type="text"
                  required
                  value={withdrawForm.bank_holder_name}
                  onChange={(e) =>
                    setWithdrawForm({ ...withdrawForm, bank_holder_name: e.target.value })
                  }
                  placeholder="须与银行账户姓名一致"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">备注说明（选填）</label>
              <input
                type="text"
                value={withdrawForm.user_note}
                onChange={(e) => setWithdrawForm({ ...withdrawForm, user_note: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={submitting || earningsBalance < MIN_WITHDRAWAL_MYR}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition disabled:opacity-50"
              >
                {submitting ? '处理中...' : '提交收益提现申请'}
              </button>
              {earningsBalance < MIN_WITHDRAWAL_MYR && (
                <span className="text-[11px] text-amber-700">
                  当前可提现收益未满 RM {MIN_WITHDRAWAL_MYR}.00，暂不可发起提现。
                </span>
              )}
            </div>
          </form>
        )}
      </div>

      {/* History Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setHistoryTab('transactions')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ${
              historyTab === 'transactions'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <History className="w-3.5 h-3.5" /> 资金收支明细 ({transactions.length})
          </button>
          <button
            type="button"
            onClick={() => setHistoryTab('topups')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ${
              historyTab === 'topups'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> 充值申请记录 ({topups.length})
          </button>
          {hasEarningsWallet && (
            <button
              type="button"
              onClick={() => setHistoryTab('withdrawals')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ${
                historyTab === 'withdrawals'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ArrowUpCircle className="w-3.5 h-3.5" /> 提现申请记录 ({withdrawals.length})
            </button>
          )}
        </div>

        <div className="overflow-x-auto text-xs">
          {historyTab === 'transactions' ? (
            <div>
              {hasEarningsWallet && (
                <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'all', label: `全部流水 (${transactions.length})` },
                    {
                      id: 'recharge',
                      label: `进货充值钱包 (${transactions.filter((t) => resolveWalletBucket(t) === 'recharge').length})`,
                    },
                    {
                      id: 'earnings',
                      label: `卖货收益钱包 (${transactions.filter((t) => resolveWalletBucket(t) === 'earnings').length})`,
                    },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTxBucketFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                        txBucketFilter === f.id
                          ? 'bg-brand-500 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
              {filteredTransactions.length === 0 ? (
                <div className="p-8 text-center text-slate-500">暂无该钱包资金变动记录</div>
              ) : (
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="px-4 py-3">时间</th>
                      <th className="px-4 py-3">所属钱包</th>
                      <th className="px-4 py-3">类型</th>
                      <th className="px-4 py-3">说明</th>
                      <th className="px-4 py-3 text-right">变动金额</th>
                      <th className="px-4 py-3 text-right">该钱包余额</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTransactions.map((tx) => {
                      const isPositive = Number(tx.amount_myr) >= 0;
                      const bucket = resolveWalletBucket(tx);
                      return (
                        <tr key={tx.id}>
                          <td className="px-4 py-3 text-slate-500">
                            {formatDateTimeMY(tx.created_at)}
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
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            {WALLET_TX_LABELS[tx.tx_type] || tx.tx_type}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{tx.note || '-'}</td>
                          <td
                            className={`px-4 py-3 text-right font-bold ${
                              isPositive ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            {formatMYR(tx.amount_myr)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-800">
                            {formatMYR(tx.balance_after_myr)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          ) : historyTab === 'topups' ? (
            topups.length === 0 ? (
              <div className="p-8 text-center text-slate-500">暂无充值申请记录</div>
            ) : (
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">提交时间</th>
                    <th className="px-4 py-3">金额</th>
                    <th className="px-4 py-3">付款渠道 / 凭证截图</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3">审核备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topups.map((t) => {
                    const { proofUrl, cleanNote } = extractTopupProof(t);
                    return (
                      <tr key={t.id}>
                        <td className="px-4 py-3 text-slate-500">
                          {formatDateTimeMY(t.created_at)}
                        </td>
                        <td className="px-4 py-3 font-bold text-brand-600">
                          {formatMYR(t.amount_myr)}
                        </td>
                        <td className="px-4 py-3 space-y-1">
                          <div className="font-semibold text-slate-800">
                            {getGatewayLabel(t.payment_method)}
                          </div>
                          {(t.reference_no || cleanNote) && (
                            <div className="text-[11px] text-slate-500">
                              {t.reference_no && (
                                <span className="font-mono mr-1.5">{t.reference_no}</span>
                              )}
                              {cleanNote}
                            </div>
                          )}
                          {proofUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewProof({
                                  url: proofUrl,
                                  title: `充值凭证 · ${formatMYR(t.amount_myr)}`,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-700 text-[11px] font-semibold"
                            >
                              <img
                                src={proofUrl}
                                alt="充值凭证"
                                className="w-6 h-6 rounded object-cover border border-brand-200"
                              />
                              <span>查看转账截图</span>
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full border font-medium ${
                              STATUS_BADGE[t.status] || ''
                            }`}
                          >
                            {TOPUP_STATUS_LABELS[t.status] || t.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500">{t.admin_note || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          ) : withdrawals.length === 0 ? (
            <div className="p-8 text-center text-slate-500">暂无提现申请记录</div>
          ) : (
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">申请时间</th>
                  <th className="px-4 py-3">提现金额</th>
                  <th className="px-4 py-3">收款银行账号</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3">审核备注</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {withdrawals.map((w) => (
                  <tr key={w.id}>
                    <td className="px-4 py-3 text-slate-500">{formatDateTimeMY(w.created_at)}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {formatMYR(w.amount_myr)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{w.bank_name}</div>
                      <div className="text-slate-500">
                        {w.bank_account_no} · {w.bank_holder_name}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full border font-medium ${
                          STATUS_BADGE[w.status] || ''
                        }`}
                      >
                        {w.status === 'pending'
                          ? '待审核打款'
                          : w.status === 'approved'
                            ? '已打款'
                            : '已驳回退回'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{w.admin_note || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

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
