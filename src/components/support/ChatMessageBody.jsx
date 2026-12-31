import { Link } from 'react-router-dom';
import {
  ExternalLink,
  Package,
  Handshake,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ShieldCheck,
  Lock,
  ShoppingBag,
} from 'lucide-react';
import {
  OFFER_ESCROW_LABELS,
  OFFER_STATUS_LABELS,
  calculateOfferSummary,
  parseOfferCardMessage,
  parseProductCardMessage,
} from '../../lib/chatProductCard.js';
import { formatMYR } from '../../lib/formatters.js';

const OFFER_STATUS_BADGE = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  accepted: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-100 text-rose-700 border-rose-200',
  cancelled: 'bg-slate-200 text-slate-600 border-slate-300',
  ordered: 'bg-indigo-100 text-indigo-800 border-indigo-200',
};

const ESCROW_BADGE = {
  unpaid: 'bg-slate-100 text-slate-600 border-slate-200',
  frozen: 'bg-sky-100 text-sky-800 border-sky-200',
  released_to_order: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  refunded: 'bg-amber-50 text-amber-700 border-amber-200',
};

export default function ChatMessageBody({
  body,
  darkBubble = false,
  offersById = {},
  viewerSide = null,
  onRespondOffer = null,
  onCounterOffer = null,
  onBuyerPayOffer = null,
  onOfferProductCard = null,
  busyOfferId = null,
}) {
  const { offerCard, text: offerText } = parseOfferCardMessage(body);

  if (offerCard) {
    const liveOffer = offersById[offerCard.offer_id] || null;
    const status = liveOffer?.status || 'pending';
    const proposerSide = liveOffer?.proposer_side || offerCard.proposer_side;
    const escrowStatus = liveOffer?.escrow_status || offerCard.escrow_status || 'unpaid';
    const escrowAmount = Number(
      liveOffer?.escrow_amount_myr ?? offerCard.escrow_amount_myr ?? 0
    );
    const originalUnit = Number(
      liveOffer?.original_unit_price_myr ?? offerCard.original_unit_price_myr ?? 0
    );
    const offeredUnit = Number(
      liveOffer?.offered_unit_price_myr ?? offerCard.offered_unit_price_myr ?? 0
    );
    const quantity = Number(liveOffer?.quantity ?? offerCard.quantity ?? 1);
    const summary = calculateOfferSummary(originalUnit, offeredUnit, quantity);
    const productPath = offerCard.slug
      ? `/products/${encodeURIComponent(offerCard.slug)}`
      : '/products';
    const isBusy = busyOfferId === offerCard.offer_id;
    const isFrozen = escrowStatus === 'frozen';

    const offerPayload = {
      id: offerCard.offer_id,
      product_id: liveOffer?.product_id || offerCard.product_id,
      variant_id: liveOffer?.variant_id ?? offerCard.variant_id ?? null,
      quantity,
      offered_unit_price_myr: offeredUnit,
      original_unit_price_myr: originalUnit,
      escrow_amount_myr: escrowAmount,
      escrow_status: escrowStatus,
      product_name_snapshot: offerCard.name,
    };

    return (
      <div className="space-y-2 min-w-[250px]">
        <div
          className={`rounded-xl border p-3 text-slate-900 space-y-2.5 ${
            darkBubble ? 'bg-white border-white/25' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-slate-100">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-600">
              <Handshake className="w-3.5 h-3.5 shrink-0" />
              {proposerSide === 'buyer' ? '买家预付开价' : '商家专属报价'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                OFFER_STATUS_BADGE[status] || OFFER_STATUS_BADGE.pending
              }`}
            >
              {OFFER_STATUS_LABELS[status] || status}
            </span>
          </div>

          {/* Escrow Status Pill */}
          <div
            className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-semibold flex items-center justify-between gap-2 ${
              ESCROW_BADGE[escrowStatus] || ESCROW_BADGE.unpaid
            }`}
          >
            <span className="inline-flex items-center gap-1">
              {escrowStatus === 'frozen' || escrowStatus === 'released_to_order' ? (
                <Lock className="w-3 h-3 shrink-0" />
              ) : (
                <ShieldCheck className="w-3 h-3 shrink-0" />
              )}
              {OFFER_ESCROW_LABELS[escrowStatus] || escrowStatus}
            </span>
            {escrowAmount > 0 && <strong>{formatMYR(escrowAmount)}</strong>}
          </div>

          <Link
            to={productPath}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2.5 group"
          >
            <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
              {offerCard.image_url ? (
                <img
                  src={offerCard.image_url}
                  alt={offerCard.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Package className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-left">
              <div className="text-[11px] font-bold text-slate-900 line-clamp-2 leading-snug group-hover:text-brand-600">
                {offerCard.name}
              </div>
              {offerCard.variant && (
                <div className="text-[10px] text-slate-500 truncate mt-0.5">
                  规格：{offerCard.variant}
                </div>
              )}
            </div>
          </Link>

          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 space-y-1 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">原价 / 协商单价</span>
              <span className="flex items-center gap-1.5">
                <span className="line-through text-slate-400">{formatMYR(summary.originalUnit)}</span>
                <strong className="text-brand-600 text-xs">{formatMYR(summary.offeredUnit)}</strong>
                {summary.discountFoldLabel && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                    {summary.discountFoldLabel}
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">采购数量</span>
              <strong className="text-slate-900">{summary.quantity} 件</strong>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
              <span className="font-semibold text-slate-700">订货总价</span>
              <span className="text-right">
                <strong className="text-emerald-700 text-sm">
                  {formatMYR(summary.offeredTotal)}
                </strong>
                {summary.savingsTotal > 0 && (
                  <span className="ml-1.5 text-[10px] text-emerald-600 font-semibold">
                    (立省 {formatMYR(summary.savingsTotal)})
                  </span>
                )}
              </span>
            </div>
          </div>

          {offerText && (
            <div className="text-[11px] text-slate-600 bg-amber-50/70 border border-amber-200/70 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap break-words">
              备注：{offerText}
            </div>
          )}

          {/* Case 1: Pending + Escrow FROZEN -> Waiting for Merchant stock verification & accept/reject */}
          {status === 'pending' && isFrozen && viewerSide === 'merchant' && onRespondOffer && (
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRespondOffer(offerPayload, 'accept')}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> 同意接单（校验库存）
                </button>
                {onCounterOffer && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onCounterOffer(offerPayload)}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 text-[11px] font-semibold disabled:opacity-50"
                  >
                    <Handshake className="w-3.5 h-3.5" /> 还价
                  </button>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRespondOffer(offerPayload, 'reject')}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" /> 拒绝并退款
                </button>
              </div>
              <div className="text-[10px] text-slate-400">
                须店铺现货 ≥ {summary.quantity} 件才可同意接单；买家确认收货后款项下放至收益钱包。
              </div>
            </div>
          )}

          {status === 'pending' && isFrozen && viewerSide === 'buyer' && onRespondOffer && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[10px] text-sky-700 font-medium">
                已冻结 {formatMYR(escrowAmount)}，等待商家确认库存接单...
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onRespondOffer(offerPayload, 'cancel')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-[11px] font-semibold disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" /> 撤回并退冻结款
              </button>
            </div>
          )}

          {/* Case 2: Pending + Escrow UNPAID (Merchant Quote) -> Buyer must pay & freeze first */}
          {status === 'pending' && !isFrozen && viewerSide === 'buyer' && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {onBuyerPayOffer && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onBuyerPayOffer(offerPayload)}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> 预付冻结 ({formatMYR(summary.offeredTotal)})
                </button>
              )}
              {onCounterOffer && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onCounterOffer(offerPayload)}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 text-[11px] font-semibold disabled:opacity-50"
                >
                  <Handshake className="w-3.5 h-3.5" /> 还价
                </button>
              )}
              {onRespondOffer && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRespondOffer(offerPayload, 'reject')}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" /> 拒绝
                </button>
              )}
            </div>
          )}

          {status === 'pending' && !isFrozen && viewerSide === 'merchant' && onRespondOffer && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[10px] text-slate-400">等待买家先支付并由平台冻结货款...</span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onRespondOffer(offerPayload, 'cancel')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-[11px] font-semibold disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" /> 撤回报价
              </button>
            </div>
          )}

          {/* Legacy accepted offers (if any created before 051) */}
          {status === 'accepted' && viewerSide === 'buyer' && (
            <Link
              to={`/checkout?offerId=${encodeURIComponent(offerCard.offer_id)}`}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              按协商价去结账 ({formatMYR(summary.offeredTotal)})
            </Link>
          )}

          {status === 'ordered' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1.5">
              <span className="font-semibold">
                已接单锁定库存 · 买家确认收货后自动放款
              </span>
              {viewerSide && (
                <Link
                  to={viewerSide === 'merchant' ? '/merchant/orders' : '/buyer/orders'}
                  className="font-bold text-indigo-700 underline shrink-0"
                >
                  查看订单
                </Link>
              )}
            </div>
          )}

          {(status === 'rejected' || status === 'cancelled') && escrowStatus === 'refunded' && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 font-medium">
              协商未达成，平台已将冻结的 {formatMYR(escrowAmount)} 全额退还至买家钱包。
            </div>
          )}
        </div>
      </div>
    );
  }

  const { card, text } = parseProductCardMessage(body);

  if (!card) {
    return <div className="whitespace-pre-wrap break-words">{body}</div>;
  }

  const productPath = card.slug ? `/products/${encodeURIComponent(card.slug)}` : '/products';

  return (
    <div className="space-y-2">
      <div
        className={`rounded-xl border overflow-hidden ${
          darkBubble ? 'bg-white text-slate-900 border-white/20' : 'bg-white text-slate-900 border-slate-200'
        }`}
      >
        <Link
          to={productPath}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2.5 p-2 hover:bg-slate-50 transition group"
        >
          <div className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
            {card.image_url ? (
              <img
                src={card.image_url}
                alt={card.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <Package className="w-5 h-5 text-slate-400" />
            )}
          </div>
          <div className="min-w-0 flex-1 text-left">
            <div className="text-[11px] font-bold text-slate-900 line-clamp-2 leading-snug group-hover:text-brand-600 transition">
              {card.name}
            </div>
            {card.variant && (
              <div className="text-[10px] text-slate-500 truncate mt-0.5">
                规格：{card.variant}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="text-xs font-extrabold text-brand-600">
                {formatMYR(card.price_myr)}
              </span>
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-500 group-hover:text-brand-600">
                查看商品 <ExternalLink className="w-3 h-3" />
              </span>
            </div>
          </div>
        </Link>
        {onOfferProductCard && card.id && (
          <div className="px-2 py-1.5 bg-slate-50 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={() => onOfferProductCard(card)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 text-[11px] font-semibold"
            >
              <Handshake className="w-3 h-3" /> 对此商品发起开价
            </button>
          </div>
        )}
      </div>
      {text && <div className="whitespace-pre-wrap break-words">{text}</div>}
    </div>
  );
}
