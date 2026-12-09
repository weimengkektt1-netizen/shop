import {
  ACCOUNT_STATUS_LABELS,
  ADMIN_AUDIT_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  ROLE_LABELS,
} from '../../lib/constants.js';
import { useLanguage } from '../../contexts/LanguageContext.jsx';

const STYLE_MAP = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  paid: 'bg-sky-50 text-sky-700 border-sky-200',
  processing: 'bg-amber-50 text-amber-700 border-amber-200',
  shipped: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  draft: 'bg-slate-100 text-slate-600 border-slate-200',
  suspended: 'bg-rose-50 text-rose-700 border-rose-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  archived: 'bg-slate-100 text-slate-500 border-slate-200',
  pending_review: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  flagged: 'bg-orange-50 text-orange-700 border-orange-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  unpaid: 'bg-slate-100 text-slate-700 border-slate-200',
  refund_pending: 'bg-amber-50 text-amber-700 border-amber-200',
  refunded: 'bg-purple-50 text-purple-700 border-purple-200',
  super_admin: 'bg-purple-50 text-purple-700 border-purple-200',
  agent_admin: 'bg-blue-50 text-blue-700 border-blue-200',
  merchant: 'bg-orange-50 text-orange-700 border-orange-200',
  buyer: 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function StatusBadge({ value, type = 'generic' }) {
  const { orderStatusLabel, paymentStatusLabel } = useLanguage();
  let label = value;
  if (type === 'order') label = orderStatusLabel(value) || ORDER_STATUS_LABELS[value] || value;
  else if (type === 'account') label = ACCOUNT_STATUS_LABELS[value] || value;
  else if (type === 'role') label = ROLE_LABELS[value] || value;
  else if (type === 'audit') label = ADMIN_AUDIT_STATUS_LABELS[value] || value;
  else if (type === 'payment') label = paymentStatusLabel(value) || PAYMENT_STATUS_LABELS[value] || value;
  else if (type === 'product') {
    const pMap = {
      active: '已上架',
      draft: '草稿',
      archived: '已下架',
      suspended: '平台下架',
    };
    label = pMap[value] || value;
  }

  const cls = STYLE_MAP[value] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${cls}`}
    >
      {label}
    </span>
  );
}
