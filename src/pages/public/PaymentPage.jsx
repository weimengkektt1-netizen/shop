import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  PAYMENT_TX_STATUS_LABELS,
  fetchPaymentGatewayConfigs,
  fetchPaymentTransactionByRef,
  payPendingWithWalletViaRpc,
  submitPaymentProofViaRpc,
} from '../../services/financeService.js';
import { fetchMyWallet } from '../../services/walletService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

export default function PaymentPage() {
  const { paymentRef } = useParams();
  const { user } = useAuth();

  const [tx, setTx] = useState(null);
  const [gateway, setGateway] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [proofNote, setProofNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!paymentRef) return;
    setLoading(true);
    try {
      const [txRow, gateways, wallet] = await Promise.all([
        fetchPaymentTransactionByRef(paymentRef),
        fetchPaymentGatewayConfigs(),
        user?.id ? fetchMyWallet(user.id) : Promise.resolve(null),
      ]);
      setTx(txRow);
      setGateway(gateways.find((g) => g.code === txRow?.payment_method) || null);
      setWalletBalance(Number(wallet?.balance_myr || 0));
      if (txRow?.proof_note) setProofNote(txRow.proof_note);
    } catch (err) {
      setError(err.message || '加载付款单失败');
    } finally {
      setLoading(false);
    }
  }, [paymentRef, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleWalletPay = async () => {
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await payPendingWithWalletViaRpc(paymentRef);
      setNotice('已使用大马优品钱包完成真实扣款支付，订单已进入备货流程！');
      await load();
    } catch (err) {
      setError(err.message || '钱包付款失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitProof = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await submitPaymentProofViaRpc({
        paymentRef,
        proofNote,
      });
      setNotice('付款凭证已提交，平台财务管理员核验到账后将立即放行订单。');
      await load();
    } catch (err) {
      setError(err.message || '提交付款凭证失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="h-64 rounded-3xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!tx) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">未找到该支付单</h1>
        <p className="text-xs text-slate-500">请确认已登录下单账号，或前往“我的订单”查看。</p>
        <Link
          to="/buyer/orders"
          className="inline-block px-5 py-2.5 rounded-xl bg-brand-500 text-white text-xs font-semibold"
        >
          查看我的订单
        </Link>
      </div>
    );
  }

  const isPaid = tx.status === 'paid';

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-6">
      <Link
        to="/buyer/orders"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" /> 返回我的订单
      </Link>

      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-card space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="text-xs text-slate-500 font-mono">支付单号：{tx.payment_ref}</div>
            <h1 className="text-2xl font-extrabold text-slate-900 mt-1">
              {isPaid ? '付款已完成' : '收银台 · 等待真实付款'}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              创建时间：{formatDateTimeMY(tx.created_at)} · 所选方式：
              <strong className="uppercase">{gateway?.display_name || tx.payment_method}</strong>
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500">应付金额</div>
            <div className="text-2xl font-extrabold text-brand-600">
              {formatMYR(tx.amount_myr)}
            </div>
            <span
              className={`inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                isPaid
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : tx.status === 'awaiting_verification'
                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {isPaid ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
              {PAYMENT_TX_STATUS_LABELS[tx.status] || tx.status}
            </span>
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

        {isPaid ? (
          <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <div className="text-sm font-bold text-emerald-900">订单已成功入账并通知商家备货</div>
            <div className="flex justify-center gap-3 pt-1">
              <Link
                to="/buyer/orders"
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                查看订单进度
              </Link>
              <Link
                to="/products"
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold"
              >
                继续逛商城
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Honest Gateway Configuration Notice */}
            {!gateway?.gateway_configured && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">
                    第三方直连网关等待配置中（{gateway?.provider_name || '等待填写支付网关密钥'}）
                  </div>
                  <p className="text-amber-800 leading-relaxed">
                    系统严格遵循金融合规准则，绝不伪造支付成功结果。您可以：
                    （1）使用<strong>大马优品站内钱包余额</strong>即时真实扣款；或
                    （2）完成线下/银行转账后在下方提交<strong>转账参考号</strong>，由平台财务核对后真实入账放行。
                  </p>
                  {gateway?.instructions && (
                    <div className="text-amber-900 font-medium pt-0.5">
                      付款指引：{gateway.instructions}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Option 1: Pay via Real MYYouPin Wallet */}
            <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Wallet className="w-4 h-4 text-brand-500" />
                  <span>方式一：使用大马优品钱包余额立即付款</span>
                </div>
                <span className="text-xs text-slate-600">
                  当前可用余额：<strong className="text-brand-600">{formatMYR(walletBalance)}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={submitting || walletBalance < Number(tx.amount_myr)}
                  onClick={handleWalletPay}
                  className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  {submitting ? '扣款中...' : `钱包实付 ${formatMYR(tx.amount_myr)}`}
                </button>
                {walletBalance < Number(tx.amount_myr) && (
                  <Link
                    to="/buyer/wallet"
                    className="text-xs font-semibold text-brand-600 underline"
                  >
                    余额不足？前往申请钱包充值 →
                  </Link>
                )}
              </div>
            </div>

            {/* Option 2: Submit Bank Transfer / Reference Proof */}
            <form onSubmit={handleSubmitProof} className="p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <CreditCard className="w-4 h-4 text-indigo-600" />
                <span>方式二：提交转账参考号 / 付款凭证（由平台财务核验入账）</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  银行 / DuitNow / FPX 转账参考号及备注 *
                </label>
                <input
                  type="text"
                  required
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="例如：Maybank2u Ref #88921034 · 转账时间 2026-12-08 04:30"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  财务核验入账后自动同步商家发货与分账记录
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold transition disabled:opacity-50"
                >
                  {tx.status === 'awaiting_verification' ? '更新付款凭证' : '提交凭证待核验'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
