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
  History,
  Lock,
  RefreshCw,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  TOPUP_STATUS_LABELS,
  WALLET_TX_LABELS,
  extractTopupProof,
  fetchMyTopups,
  fetchMyWallet,
  fetchMyWalletTransactions,
  fetchMyWithdrawals,
  submitTopupRequest,
  submitWithdrawalRequest,
} from '../../services/walletService.js';
import {
  fetchPaymentGatewayConfigs,
  uploadPaymentAssetFile,
} from '../../services/financeService.js';
import { PAYMENT_METHODS } from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import {
  BadgeTile,
  PAYMENT_BADGE_MAP,
} from '../layout/PaymentLogisticsBadges.jsx';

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

  const [actionTab, setActionTab] = useState(mode === 'merchant' ? 'withdraw' : 'topup');
  const [historyTab, setHistoryTab] = useState('transactions');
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
        (g) => g.is_enabled && !builtInIds.has(g.code) && !EXCLUDED_TOPUP_CODES.has(g.code)
      )
      .map((g) => ({
        id: g.code,
        label: g.display_name || `${g.bank_name || g.code} 转账/扫码`,
        tag: g.bank_name || '银行/扫码转账',
        isCustomBank: true,
        gateway: g,
      }));

    return [...builtIns, ...customs];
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

  const getGatewayLabel = (code) => {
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
          <RefreshCw className="w-3.5 h-3.5" /> 刷新余额
        </button>
      </div>

      {/* Balance KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-brand-500 to-brand-600 text-white rounded-2xl p-5 shadow-card space-y-1.5">
          <div className="text-xs text-white/80 font-medium">可用余额 (MYR)</div>
          <div className="text-2xl font-extrabold tracking-tight">
            {formatMYR(wallet?.balance_myr)}
          </div>
          <div className="text-[11px] text-white/80">可用于站内结账下单或申请提现</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-1.5">
          <div className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-amber-500" /> 冻结 / 提现审核中
          </div>
          <div className="text-2xl font-extrabold text-slate-900">
            {formatMYR(wallet?.frozen_myr)}
          </div>
          <div className="text-[11px] text-slate-400">提现审批期间暂锁金额</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-1.5">
          <div className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <ArrowDownCircle className="w-3.5 h-3.5 text-emerald-500" /> 累计已充值
          </div>
          <div className="text-2xl font-extrabold text-slate-900">
            {formatMYR(wallet?.total_recharged_myr)}
          </div>
          <div className="text-[11px] text-slate-400">含审核入账与平台补贴</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-1.5">
          <div className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <ArrowUpCircle className="w-3.5 h-3.5 text-sky-500" />
            {mode === 'merchant' ? '累计已提现' : '累计钱包消费'}
          </div>
          <div className="text-2xl font-extrabold text-slate-900">
            {formatMYR(
              mode === 'merchant' ? wallet?.total_withdrawn_myr : wallet?.total_spent_myr
            )}
          </div>
          <div className="text-[11px] text-slate-400">
            {mode === 'merchant'
              ? `累计钱包消费 ${formatMYR(wallet?.total_spent_myr)}`
              : `累计提现 ${formatMYR(wallet?.total_withdrawn_myr)}`}
          </div>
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
              actionTab === 'topup'
                ? 'bg-brand-500 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            申请钱包充值 (Top-up)
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
              setActionTab('withdraw');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
              actionTab === 'withdraw'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            申请银行提现 (Withdraw)
          </button>
        </div>

        {actionTab === 'topup' ? (
          <form onSubmit={handleTopupSubmit} className="space-y-5 text-xs max-w-3xl">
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
                          ) : (
                            <span className="w-8 h-6 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                              <Building2 className="w-3.5 h-3.5" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-800 truncate">
                              {pm.label}
                            </div>
                            {pm.gateway?.account_holder && (
                              <div className="text-[11px] text-slate-500 truncate">
                                收款人：{pm.gateway.account_holder}
                              </div>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700">
                    提现金额 (RM，最低 RM 10) *
                  </label>
                  {Number(wallet?.balance_myr || 0) >= 10 && (
                    <button
                      type="button"
                      onClick={() =>
                        setWithdrawForm({
                          ...withdrawForm,
                          amount_myr: Math.min(50000, Number(wallet?.balance_myr || 0)).toFixed(2),
                        })
                      }
                      className="text-[11px] font-semibold text-brand-600 hover:underline"
                    >
                      全部提现
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="10"
                  max={Math.min(50000, Math.max(10, Number(wallet?.balance_myr || 0)))}
                  required
                  value={withdrawForm.amount_myr}
                  onChange={(e) =>
                    setWithdrawForm({ ...withdrawForm, amount_myr: e.target.value })
                  }
                  placeholder={`最多可提 ${Number(wallet?.balance_myr || 0).toFixed(2)}`}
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

            <button
              type="submit"
              disabled={submitting || Number(wallet?.balance_myr || 0) < 10}
              className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition disabled:opacity-50"
            >
              {submitting ? '处理中...' : '提交提现申请'}
            </button>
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
        </div>

        <div className="overflow-x-auto text-xs">
          {historyTab === 'transactions' ? (
            transactions.length === 0 ? (
              <div className="p-8 text-center text-slate-500">暂无资金变动记录</div>
            ) : (
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">时间</th>
                    <th className="px-4 py-3">类型</th>
                    <th className="px-4 py-3">说明</th>
                    <th className="px-4 py-3 text-right">变动金额</th>
                    <th className="px-4 py-3 text-right">变动后余额</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((tx) => {
                    const isPositive = Number(tx.amount_myr) >= 0;
                    return (
                      <tr key={tx.id}>
                        <td className="px-4 py-3 text-slate-500">
                          {formatDateTimeMY(tx.created_at)}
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
            )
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
