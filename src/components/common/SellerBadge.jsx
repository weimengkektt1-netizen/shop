import { BadgeCheck, Store } from 'lucide-react';
import { SELLER_BADGES, SELLER_BADGE_LABELS } from '../../lib/constants.js';

export function normalizeSellerBadge(value) {
  return value === SELLER_BADGES.VERIFIED ? SELLER_BADGES.VERIFIED : SELLER_BADGES.STANDARD;
}

export function getSellerBadgeLabel(value) {
  const key = normalizeSellerBadge(value);
  return SELLER_BADGE_LABELS[key];
}

export default function SellerBadge({ value, size = 'sm', className = '' }) {
  const key = normalizeSellerBadge(value);
  const isVerified = key === SELLER_BADGES.VERIFIED;
  const sizeCls =
    size === 'xs'
      ? 'px-2 py-0.5 text-[10px] gap-1'
      : 'px-2.5 py-0.5 text-xs gap-1';
  const iconCls = size === 'xs' ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0';

  if (isVerified) {
    return (
      <span
        className={`inline-flex items-center rounded-full font-semibold border whitespace-nowrap bg-emerald-50 text-emerald-700 border-emerald-200 ${sizeCls} ${className}`}
      >
        <BadgeCheck className={iconCls} />
        <span>{SELLER_BADGE_LABELS.verified}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center rounded-full font-medium border whitespace-nowrap bg-slate-100 text-slate-600 border-slate-200 ${sizeCls} ${className}`}
    >
      <Store className={iconCls} />
      <span>{SELLER_BADGE_LABELS.standard}</span>
    </span>
  );
}
