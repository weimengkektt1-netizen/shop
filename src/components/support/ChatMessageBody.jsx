import { Link } from 'react-router-dom';
import { ExternalLink, Package } from 'lucide-react';
import { parseProductCardMessage } from '../../lib/chatProductCard.js';
import { formatMYR } from '../../lib/formatters.js';

export default function ChatMessageBody({ body, darkBubble = false }) {
  const { card, text } = parseProductCardMessage(body);

  if (!card) {
    return <div className="whitespace-pre-wrap break-words">{body}</div>;
  }

  const productPath = card.slug ? `/products/${encodeURIComponent(card.slug)}` : '/products';

  return (
    <div className="space-y-2">
      <Link
        to={productPath}
        target="_blank"
        rel="noreferrer"
        className={`flex items-center gap-2.5 p-2 rounded-xl border transition group ${
          darkBubble
            ? 'bg-white text-slate-900 border-white/20 hover:bg-slate-50'
            : 'bg-white text-slate-900 border-slate-200 hover:border-brand-300'
        }`}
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
      {text && <div className="whitespace-pre-wrap break-words">{text}</div>}
    </div>
  );
}
