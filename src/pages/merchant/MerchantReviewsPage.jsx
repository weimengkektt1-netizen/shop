import { useEffect, useState } from 'react';
import { MessageSquare, Send, HelpCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchMerchantReviews,
  replyToProductReview,
} from '../../services/reviewService.js';
import {
  answerProductQuestion,
  fetchMerchantProductQuestions,
} from '../../services/catalogExtrasService.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import StarRating from '../../components/common/StarRating.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function MerchantReviewsPage() {
  const { user, merchantInfo } = useAuth();
  const [tab, setTab] = useState('reviews');
  const [reviews, setReviews] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [draftReplies, setDraftReplies] = useState({});
  const [draftAnswers, setDraftAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    if (!merchantInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [revList, qList] = await Promise.all([
        fetchMerchantReviews(merchantInfo.id),
        fetchMerchantProductQuestions(merchantInfo.id).catch(() => []),
      ]);
      setReviews(revList);
      setQuestions(qList);
      const rMap = {};
      revList.forEach((r) => {
        rMap[r.id] = r.merchant_reply || '';
      });
      setDraftReplies(rMap);
      const qMap = {};
      qList.forEach((q) => {
        qMap[q.id] = q.answer || '';
      });
      setDraftAnswers(qMap);
    } catch (err) {
      setError(err.message || '加载评价与问答失败');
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
    setError('');
    setSavingId(reviewId);
    try {
      await replyToProductReview(reviewId, text);
      await load();
    } catch (err) {
      setError(err.message || '回复评价失败');
    } finally {
      setSavingId('');
    }
  };

  const handleAnswer = async (questionId) => {
    const text = draftAnswers[questionId] || '';
    if (!text.trim() || !user?.id) return;
    setError('');
    setSavingId(questionId);
    try {
      await answerProductQuestion({ questionId, answer: text, responderId: user.id });
      await load();
    } catch (err) {
      setError(err.message || '回复商品问答失败');
    } finally {
      setSavingId('');
    }
  };

  const unansweredCount = questions.filter((q) => !q.answer).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">商品评价与买家问答 (Q&A)</h2>
          <p className="text-xs text-slate-500">
            集中查看并公开回复买家的商品评价、追评及售前商品问答
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('reviews')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
              tab === 'reviews' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-brand-500" /> 买家评价 ({reviews.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('qna')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
              tab === 'qna' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5 text-brand-500" /> 商品问答 ({questions.length})
            {unansweredCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px]">
                {unansweredCount} 待答
              </span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : tab === 'reviews' ? (
        reviews.length === 0 ? (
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

                {Array.isArray(rev.media_urls) && rev.media_urls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {rev.media_urls.map((m, idx) => {
                      const url = typeof m === 'string' ? m : m?.url;
                      if (!url) return null;
                      return (
                        <a key={idx} href={url} target="_blank" rel="noreferrer">
                          <img
                            src={url}
                            alt="评价晒图"
                            className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                          />
                        </a>
                      );
                    })}
                  </div>
                )}

                {rev.follow_up_comment && (
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900">
                    <strong>买家追评：</strong>
                    {rev.follow_up_comment}
                  </div>
                )}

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
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {rev.merchant_reply ? '更新回复' : '发布回复'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : questions.length === 0 ? (
        <EmptyState
          icon={HelpCircle}
          title="暂无买家商品提问"
          description="当买家在商品详情页发起提问时，将集中汇总在此处方便您快速解答。"
        />
      ) : (
        <div className="space-y-4">
          {questions.map((q) => (
            <div
              key={q.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {q.products?.name || '商品'}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    提问买家：{q.profiles?.full_name || '买家'} · {formatDateTimeMY(q.created_at)}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-semibold ${
                    q.answer ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {q.answer ? '已解答' : '待解答'}
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-800">问：{q.question}</div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={draftAnswers[q.id] ?? ''}
                  onChange={(e) => setDraftAnswers({ ...draftAnswers, [q.id]: e.target.value })}
                  placeholder="输入商家官方解答（将公开展示在商品详情页）..."
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
                />
                <button
                  type="button"
                  disabled={savingId === q.id}
                  onClick={() => handleAnswer(q.id)}
                  className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {q.answer ? '更新解答' : '提交解答'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
