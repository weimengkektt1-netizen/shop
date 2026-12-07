import { useEffect, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchMerchantReviews,
  replyToProductReview,
} from '../../services/reviewService.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import StarRating from '../../components/common/StarRating.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function MerchantReviewsPage() {
  const { merchantInfo } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [draftReplies, setDraftReplies] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');

  const load = async () => {
    if (!merchantInfo?.id) return;
    setLoading(true);
    try {
      const list = await fetchMerchantReviews(merchantInfo.id);
      setReviews(list);
      const map = {};
      list.forEach((r) => {
        map[r.id] = r.merchant_reply || '';
      });
      setDraftReplies(map);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const handleReply = async (reviewId) => {
    const text = draftReplies[reviewId] || '';
    if (!text.trim()) return;
    setSavingId(reviewId);
    try {
      await replyToProductReview(reviewId, text);
      await load();
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">商品评价与商家回复</h2>
        <p className="text-xs text-slate-500">查看买家对本店商品的评分反馈，并可公开回复解释</p>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : reviews.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="暂未收到买家评价"
          description="当买家购买并评价您的商品后，评价将展示在此处。"
        />
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {rev.products?.name || '商品'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    买家：{rev.profiles?.full_name || '认证买家'} ·{' '}
                    {formatDateTimeMY(rev.created_at)}
                  </div>
                </div>
                <StarRating value={rev.rating} size="md" />
              </div>

              <p className="text-sm text-slate-700">{rev.comment}</p>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="text"
                  value={draftReplies[rev.id] ?? ''}
                  onChange={(e) =>
                    setDraftReplies({ ...draftReplies, [rev.id]: e.target.value })
                  }
                  placeholder="输入公开回复感谢买家或说明售后..."
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
                />
                <button
                  type="button"
                  disabled={savingId === rev.id}
                  onClick={() => handleReply(rev.id)}
                  className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  {rev.merchant_reply ? '更新回复' : '发布回复'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
