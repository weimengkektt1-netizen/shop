import { useEffect, useState } from 'react';
import { Wallet, X } from 'lucide-react';
import { adjustUserWalletAdmin } from '../../services/adminService.js';
import {
  WALLET_BUCKET_LABELS,
  WALLET_TX_LABELS,
  fetchMyWalletTransactions,
  resolveWalletBucket,
} from '../../services/walletService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../common/StatusBadge.jsx';

const MODES = [
  { id: 'credit', label: '直接充值 / 加款 (+RM)' },
  { id: 'settlement', label: '货款 / 佣金结算入账 (+RM)' },
  { id: 'debit', label: '后台扣减余额 (-RM)' },
  { id: 'set_balance', label: '直接设为指定可用余额 (=RM)' },
  { id: 'freeze', label: '风控冻结可用余额' },
  { id: 'unfreeze', label: '解冻资金至可用余额' },
];

export default function AdminWalletAdjustModal({ targetUser, onClose, onSuccess }) {
  const [walletBucket, setWalletBucket] = useState(
    targetUser?.role === 'merchant' || targetUser?.role === 'agent_admin' ? 'earnings' : 'recharge'
  );
  const [mode, setMode] = useState('credit');
  const [amount, setAmount] = useState('50');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [recentTxs, setRecentTxs] = useState([]);

  useEffect(() => {
    if (!targetUser?.id) return;
    fetchMyWalletTransactions(targetUser.id, 10)
      .then(setRecentTxs)
      .catch(() => {});
  }, [targetUser?.id]);

  if (!targetUser) return null;

  const currentWallet = targetUser.wallet || { balance_myr: 0, frozen_myr: 0 };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await adjustUserWalletAdmin({
        targetUserId: targetUser.id,
        mode,
        amountMYR: amount,
        note,
        walletBucket,
      });
      await onSuccess?.();
      onClose();
    } catch (err) {
      setError(err.message || '钱包调账失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5 text-xs">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-brand-500" />
              <h3 className="text-base font-bold text-slate-900">
                资金钱包管理 · {targetUser.store_name || targetUser.full_name || targetUser.email}
              </h3>
              {targetUser.role && <StatusBadge value={targetUser.role} type="role" />}
            </div>
            <p className="text-slate-500 mt-0.5">
              账号：{targetUser.email} {targetUser.phone ? `· ${targetUser.phone}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-2xl bg-brand-50 border border-brand-200 space-y-1">
            <div className="flex items-center justify-between text-slate-600">
              <span className="font-semibold">进货充值钱包（不可提现）</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-100 text-brand-700 font-bold">
                选品库专用
              </span>
            </div>
            <div className="text-xl font-extrabold text-brand-600">
              {formatMYR(currentWallet.balance_myr)}
            </div>
            <div className="text-[11px] text-slate-500">
              冻结：{formatMYR(currentWallet.frozen_myr)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1">
            <div className="flex items-center justify-between text-slate-600">
              <span className="font-semibold">卖货收益钱包（可提现）</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">
                独立核算
              </span>
            </div>
            <div className="text-xl font-extrabold text-emerald-700">
              {formatMYR(currentWallet.earnings_balance_myr)}
            </div>
            <div className="text-[11px] text-slate-500">
              提现冻结：{formatMYR(currentWallet.earnings_frozen_myr)}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">选择要调整的独立钱包账户 *</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setWalletBucket('recharge')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  walletBucket === 'recharge'
                    ? 'border-brand-500 bg-brand-50 text-brand-700 ring-1 ring-brand-500/20'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="font-bold">进货充值钱包</div>
                <div className="text-[11px] opacity-80">仅限选品库采购，不可提现</div>
              </button>
              <button
                type="button"
                onClick={() => setWalletBucket('earnings')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  walletBucket === 'earnings'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-500/20'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="font-bold">卖货收益钱包</div>
                <div className="text-[11px] opacity-80">独立核算收益，支持银行提现</div>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">资金操作类型</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
              >
                {MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {mode === 'set_balance' ? '目标可用余额 (RM) *' : '调整金额 (RM) *'}
              </label>
              <input
                type="number"
                step="0.01"
                min={mode === 'set_balance' ? '0' : '0.01'}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">调账原因 / 账单备注 *</label>
            <input
              type="text"
              required
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：线下转账核实入账 / 活动补贴 / 订单差价退补 / 违约扣款"
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
            >
              {submitting ? '提交中...' : '确认执行调账'}
            </button>
          </div>
        </form>

        <div className="border-t border-slate-200 pt-4 space-y-2">
          <div className="font-bold text-slate-800">该用户近期钱包流水（最近 10 笔）</div>
          {recentTxs.length === 0 ? (
            <p className="text-slate-400 py-2">暂无钱包交易流水</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {recentTxs.map((tx) => (
                <div key={tx.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          resolveWalletBucket(tx) === 'earnings'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-brand-50 text-brand-700'
                        }`}
                      >
                        {WALLET_BUCKET_LABELS[resolveWalletBucket(tx)]}
                      </span>
                      <span>{WALLET_TX_LABELS[tx.tx_type] || tx.tx_type}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {tx.note} · {formatDateTimeMY(tx.created_at)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-bold ${
                        Number(tx.amount_myr) >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {Number(tx.amount_myr) >= 0 ? '+' : ''}
                      {formatMYR(tx.amount_myr)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      余额 {formatMYR(tx.balance_after_myr)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
