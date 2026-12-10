import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  History,
  Lock,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  TOPUP_STATUS_LABELS,
  WALLET_TX_LABELS,
  fetchMyTopups,
  fetchMyWallet,
  fetchMyWalletTransactions,
  fetchMyWithdrawals,
  submitTopupRequest,
  submitWithdrawalRequest,
} from '../../services/walletService.js';
import { fetchPaymentGatewayConfigs } from '../../services/financeService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

const PRESET_AMOUNTS = [50, 100, 200, 500, 1000];
const TOPUP_CHANNELS = [
  { id: 'fpx', label: 'FPX 网上银行转账' },
  { id: 'duitnow', label: 'DuitNow QR / 实时转账' },
  { id: 'maybank', label: 'Maybank2u / MAE' },
  { id: 'cimb', label: 'CIMB Clicks / OCTO' },
  { id: 'tng', label: "Touch 'n Go eWallet" },
  { id: 'grabpay', label: 'GrabPay' },
  { id: 'visa', label: 'VISA / Mastercard' },
];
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
  const [bankGateways, setBankGateways] = useState([]);
  const [loading, setLoading] = useState(true);

  const [actionTab, setActionTab] = useState(mode === 'merchant' ? 'withdraw' : 'topup');
  const [historyTab, setHistoryTab] = useState('transactions');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [topupForm, setTopupForm] = useState({
    amount_myr: '100',
    payment_method: 'fpx',
    reference_no: '',
    user_note: '',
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
      setBankGateways(
        (gws || []).filter(
          (g) => g.is_enabled && (g.bank_name || g.account_number || g.qr_code_url)
        )
      );
    } catch (err) {
      setError(err.message || '加载钱包数据失败');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleTopupSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await submitTopupRequest(topupForm);
      setNotice('充值申请已提交！请等待平台财务管理员审核确认，审核通过后立即入账。');
      setTopupForm((prev) => ({ ...prev, reference_no: '', user_note: '' }));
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
          <form onSubmit={handleTopupSubmit} className="space-y-4 text-xs max-w-2xl">
            {bankGateways.length > 0 && (
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                <div className="font-bold text-emerald-900">平台官方充值收款账户（转账后请填写下方参考号）</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {bankGateways.slice(0, 4).map((g) => (
                    <div key={g.code} className="p-2.5 rounded-lg bg-white border border-emerald-200/80 space-y-0.5">
                      <div className="font-bold text-slate-900">{g.display_name || g.bank_name}</div>
                      {g.bank_name && <div className="text-slate-600">银行：{g.bank_name}</div>}
                      {g.account_number && (
                        <div className="font-mono font-bold text-emerald-700">户口：{g.account_number}</div>
                      )}
                      {g.account_holder && <div className="text-slate-600">户名：{g.account_holder}</div>}
                      {g.qr_code_url && (
                        <a
                          href={g.qr_code_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-brand-600 underline font-semibold pt-0.5"
                        >
                          查看收款二维码
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="block font-semibold text-slate-700 mb-2">
                快捷选择充值金额 (MYR)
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">充值金额 (RM) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max="50000"
                  required
                  value={topupForm.amount_myr}
                  onChange={(e) => setTopupForm({ ...topupForm, amount_myr: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">付款渠道 *</label>
                <select
                  value={topupForm.payment_method}
                  onChange={(e) =>
                    setTopupForm({ ...topupForm, payment_method: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
                >
                  {TOPUP_CHANNELS.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  转账参考号 / Reference No.（选填）
                </label>
                <input
                  type="text"
                  value={topupForm.reference_no}
                  onChange={(e) => setTopupForm({ ...topupForm, reference_no: e.target.value })}
                  placeholder="例如：FPX-20261207-8891"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">备注说明（选填）</label>
                <input
                  type="text"
                  value={topupForm.user_note}
                  onChange={(e) => setTopupForm({ ...topupForm, user_note: e.target.value })}
                  placeholder="填写付款人姓名或备注..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition disabled:opacity-50"
              >
                {submitting ? '提交中...' : '提交充值申请'}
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
                    <th className="px-4 py-3">渠道 / 参考号</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3">审核备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topups.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-3 text-slate-500">
                        {formatDateTimeMY(t.created_at)}
                      </td>
                      <td className="px-4 py-3 font-bold text-brand-600">
                        {formatMYR(t.amount_myr)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="uppercase font-semibold">{t.payment_method}</span>
                        {t.reference_no && (
                          <span className="ml-2 text-slate-500 font-mono">{t.reference_no}</span>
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
                  ))}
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
    </div>
  );
}
