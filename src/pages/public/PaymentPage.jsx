import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Image as ImageIcon,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { ROLES } from '../../lib/constants.js';
import { supabase } from '../../lib/supabase.js';
import {
  PAYMENT_TX_STATUS_LABELS,
  fetchPaymentGatewayConfigs,
  fetchPaymentTransactionByRef,
  payPendingWithWalletViaRpc,
  submitPaymentProofViaRpc,
  uploadPaymentAssetFile,
} from '../../services/financeService.js';
import { fetchMyWallet } from '../../services/walletService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import { nativeHaptic, nativeSaveImageToGallery } from '../../lib/nativeApp.js';

export default function PaymentPage() {
  const { paymentRef } = useParams();
  const { user, role, loading: authLoading, isAuthenticated } = useAuth();
  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [tx, setTx] = useState(null);
  const [linkedOrders, setLinkedOrders] = useState([]);
  const [gateway, setGateway] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [proofNote, setProofNote] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [uploadingSlip, setUploadingSlip] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate('/login', {
        state: { from: `${location.pathname}${location.search}` },
        replace: true,
      });
    }
  }, [authLoading, isAuthenticated, navigate, location.pathname, location.search]);

  const load = useCallback(async () => {
    if (!paymentRef || !user?.id) return;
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
      if (txRow?.proof_url) setProofUrl(txRow.proof_url);
      if (supabase && Array.isArray(txRow?.order_ids) && txRow.order_ids.length > 0) {
        const { data: ordRows } = await supabase
          .from('orders')
          .select('id, order_number, total_myr, order_status')
          .in('id', txRow.order_ids);
        setLinkedOrders(ordRows || []);
      } else {
        setLinkedOrders([]);
      }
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
    if (isMerchantAccount) {
      setError('权限隔离：商家账号的进货资金仅限在选品库消费，不可用于支付零售商城订单。');
      return;
    }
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

  const handleUploadSlip = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingSlip(true);
    setError('');
    setNotice('');
    try {
      const uploadedUrl = await uploadPaymentAssetFile(user.id, file, 'slip');
      setProofUrl(uploadedUrl);
      setNotice('转账截图上传成功！请点击下方「提交付款凭证」发送给管理员审核。');
    } catch (err) {
      setError(err.message || '上传转账截图失败');
    } finally {
      setUploadingSlip(false);
      e.target.value = '';
    }
  };

  const handleCopyAccount = async () => {
    if (!gateway?.account_number) return;
    try {
      await navigator.clipboard.writeText(gateway.account_number);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSubmitProof = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (isMerchantAccount) {
      setError('权限隔离：商家账号仅限在选品库进货消费，不可提交零售商城订单付款凭证。');
      return;
    }
    if (!proofNote.trim() && !proofUrl.trim()) {
      setError('请先上传转账截图，或填写转账参考号备注。');
      return;
    }
    setSubmitting(true);
    try {
      await submitPaymentProofViaRpc({
        paymentRef,
        proofNote,
        proofUrl: proofUrl || null,
      });
      setNotice('付款凭证及转账截图已提交，平台财务管理员核验到账后将立即放行订单。');
      await load();
    } catch (err) {
      setError(err.message || '提交付款凭证失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (isMerchantAccount) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white border border-amber-200 rounded-3xl p-8 text-center shadow-card space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">商家进货资金不可用于商城订单支付</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            卖家账号及其进货资金仅限在「选品库」采购进货，不可支付零售商城付款单。如需在商城消费请切换买家账号。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/sourcing"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
            >
              <Package className="w-4 h-4" /> 前往选品库进货
            </Link>
            <Link
              to="/merchant"
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition"
            >
              返回商家工作台
            </Link>
          </div>
        </div>
      </div>
    );
  }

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
  const isExpired = tx.status === 'expired';
  const isRefunded = tx.status === 'refunded';
  const isFailed = tx.status === 'failed';
  const isTerminalBlocked = isExpired || isRefunded;

  const statusHeading = isPaid
    ? t('paymentCompleted')
    : isExpired
      ? t('paymentExpiredTitle')
      : isRefunded
        ? t('paymentRefundedTitle')
        : isFailed
          ? t('paymentFailedTitle')
          : t('paymentPendingTitle');

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/buyer/orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" /> {t('paymentPageBack')}
        </Link>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className="w-3.5 h-3.5" /> {t('refreshStatus')}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-card space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="text-xs text-slate-500 font-mono">
              {t('paymentRefLabel', { ref: tx.payment_ref })}
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 mt-1">{statusHeading}</h1>
            <p className="text-xs text-slate-500 mt-1">
              {formatDateTimeMY(tx.created_at)} ·{' '}
              <strong className="uppercase">{gateway?.display_name || tx.payment_method}</strong>
            </p>
            {linkedOrders.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {linkedOrders.map((o) => (
                  <Link
                    key={o.id}
                    to={`/buyer/orders/${o.id}`}
                    className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 hover:bg-brand-50 hover:text-brand-700 text-slate-700 transition"
                  >
                    订单 {o.order_number}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500">{t('amountPayable')}</div>
            <div className="text-2xl font-extrabold text-brand-600">
              {formatMYR(tx.amount_myr)}
            </div>
            <span
              className={`inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                isPaid
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : isExpired || isFailed
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : isRefunded
                      ? 'bg-slate-100 text-slate-700 border-slate-200'
                      : tx.status === 'awaiting_verification'
                        ? 'bg-sky-50 text-sky-700 border-sky-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {isPaid ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : isExpired || isFailed ? (
                <XCircle className="w-3 h-3" />
              ) : (
                <Clock className="w-3 h-3" />
              )}
              {PAYMENT_TX_STATUS_LABELS[tx.status] || tx.status}
            </span>
          </div>
        </div>

        {isFailed && tx.failure_reason && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" /> 平台核验驳回原因：
            </div>
            <p>{tx.failure_reason}</p>
            <p className="text-[11px] text-rose-600">您可以重新上传清晰的转账凭证截图后再次提交审核，或改用钱包余额立即支付。</p>
          </div>
        )}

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

        {isTerminalBlocked ? (
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-center">
            <XCircle className="w-10 h-10 text-slate-400 mx-auto" />
            <div className="text-sm font-bold text-slate-900">
              {isExpired ? '该支付单已超时取消或关闭，无法继续付款' : '该支付单已完成退款处理'}
            </div>
            {tx.failure_reason && (
              <p className="text-xs text-slate-500">{tx.failure_reason}</p>
            )}
            <div className="flex justify-center gap-3 pt-1">
              <Link
                to="/buyer/orders"
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                查看我的订单
              </Link>
              <Link
                to="/products"
                className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold"
              >
                重新选购商品
              </Link>
            </div>
          </div>
        ) : isPaid ? (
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
            {/* Configured Bank Account & QR Code Card */}
            {(gateway?.bank_name ||
              gateway?.account_number ||
              gateway?.account_holder ||
              gateway?.qr_code_url) && (
              <div className="p-5 rounded-2xl border-2 border-brand-200 bg-brand-50/40 space-y-4 text-xs">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Building2 className="w-4 h-4 text-brand-600" />
                  <span>{t('bankCardTitle')}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <div className={gateway?.qr_code_url ? 'sm:col-span-7 space-y-2' : 'sm:col-span-12 space-y-2'}>
                    {gateway?.bank_name && (
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200">
                        <span className="text-slate-500">{t('bankNameLabel')}</span>
                        <strong className="text-slate-900">{gateway.bank_name}</strong>
                      </div>
                    )}
                    {gateway?.account_number && (
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200">
                        <span className="text-slate-500">{t('bankAccountLabel')}</span>
                        <div className="flex items-center gap-2">
                          <strong className="font-mono text-sm text-brand-600">
                            {gateway.account_number}
                          </strong>
                          <button
                            type="button"
                            onClick={handleCopyAccount}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                          >
                            {copiedAccount ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" /> {t('copied')}
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> {t('copyAccount')}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                    {gateway?.account_holder && (
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200">
                        <span className="text-slate-500">{t('bankHolderLabel')}</span>
                        <strong className="text-slate-900">{gateway.account_holder}</strong>
                      </div>
                    )}
                    {gateway?.instructions && (
                      <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                        {gateway.instructions}
                      </p>
                    )}
                  </div>
                  {gateway?.qr_code_url && (
                    <div className="sm:col-span-5 flex flex-col items-center gap-2 p-3 rounded-2xl bg-white border border-slate-200">
                      <a href={gateway.qr_code_url} target="_blank" rel="noreferrer">
                        <img
                          src={gateway.qr_code_url}
                          alt={t('bankCardTitle')}
                          className="w-40 h-40 object-contain rounded-xl"
                        />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          nativeHaptic('medium');
                          nativeSaveImageToGallery(
                            gateway.qr_code_url,
                            `MYYouPin-QR-${gateway.code || 'pay'}.png`
                          );
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 text-xs font-semibold transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        保存二维码到相册
                      </button>
                      <span className="text-[11px] text-slate-500 text-center">
                        {t('qrScanHint')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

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
                    （2）完成线下/银行转账后在下方上传<strong>转账截图凭证</strong>或填写参考号，由平台财务核对后真实入账放行。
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
                  <span>{t('walletOptionTitle')}</span>
                </div>
                <span className="text-xs text-slate-600">
                  {t('availableBalance', { amount: formatMYR(walletBalance) })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={submitting || walletBalance < Number(tx.amount_myr)}
                  onClick={handleWalletPay}
                  className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  {submitting ? '...' : t('walletPayNow', { amount: formatMYR(tx.amount_myr) })}
                </button>
                {walletBalance < Number(tx.amount_myr) && (
                  <Link
                    to="/buyer/wallet"
                    className="text-xs font-semibold text-brand-600 underline"
                  >
                    {t('goTopUp')} →
                  </Link>
                )}
              </div>
            </div>

            {/* Option 2: Submit Bank Transfer Screenshot & Reference Proof */}
            <form onSubmit={handleSubmitProof} className="p-5 rounded-2xl border border-slate-200 space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <CreditCard className="w-4 h-4 text-indigo-600" />
                  <span>{t('slipOptionTitle')}</span>
                </div>
                {tx.status === 'awaiting_verification' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
                    {PAYMENT_TX_STATUS_LABELS[tx.status]}
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <label className="block font-semibold text-slate-700">
                  {t('uploadSlipLabel')}
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-700 font-semibold cursor-pointer transition">
                    <Upload className="w-4 h-4" />
                    <span>
                      {uploadingSlip
                        ? '...'
                        : proofUrl
                        ? t('reuploadSlipBtn')
                        : t('chooseSlipBtn')}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingSlip}
                      onChange={handleUploadSlip}
                      className="hidden"
                    />
                  </label>
                  {proofUrl && (
                    <a
                      href={proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 font-medium"
                    >
                      <img
                        src={proofUrl}
                        alt={t('slipUploadedPreview')}
                        className="w-8 h-8 rounded object-cover border border-emerald-200"
                      />
                      <span>{t('slipUploadedPreview')}</span>
                    </a>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t('proofNoteLabel')}
                </label>
                <input
                  type="text"
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="Maybank2u Ref #88921034 · 2026-12-09 18:05"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  {t('dbVerifyNote')}
                </span>
                <button
                  type="submit"
                  disabled={submitting || uploadingSlip}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold transition disabled:opacity-50"
                >
                  {tx.status === 'awaiting_verification'
                    ? t('updateProofBtn')
                    : t('submitProofBtn')}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
