import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { HelpCircle, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { formatDateTimeMY } from '../../lib/formatters.js';
import {
  answerProductQuestion,
  askProductQuestion,
  fetchProductQuestions,
} from '../../services/catalogExtrasService.js';

export default function ProductQnaSection({ productId, merchantId }) {
  const { user, isAuthenticated, profile, merchantInfo } = useAuth();
  const location = useLocation();
  const [questions, setQuestions] = useState([]);
  const [newQ, setNewQ] = useState('');
  const [replyByQid, setReplyByQid] = useState({});
  const [editingQid, setEditingQid] = useState('');
  const [savingQid, setSavingQid] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isSuperAdmin = profile?.role === 'super_admin';
  const canAnswer =
    isSuperAdmin ||
    (profile?.role === 'merchant' && merchantInfo?.id === merchantId);

  const load = useCallback(async () => {
    if (!productId) return;
    try {
      const list = await fetchProductQuestions(productId);
      setQuestions(list);
    } catch {
      // ignore if table not ready
    }
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!newQ.trim() || !user?.id) return;
    setError('');
    setSubmitting(true);
    try {
      await askProductQuestion({
        productId,
        merchantId,
        askerId: user.id,
        question: newQ,
      });
      setNewQ('');
      await load();
    } catch (err) {
      setError(err.message || '提交提问失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAnswer = async (qid) => {
    const ans = replyByQid[qid];
    if (!ans?.trim() || !user?.id) return;
    setError('');
    setSavingQid(qid);
    try {
      await answerProductQuestion({
        questionId: qid,
        answer: ans,
        responderId: user.id,
      });
      setReplyByQid((p) => ({ ...p, [qid]: '' }));
      setEditingQid('');
      await load();
    } catch (err) {
      setError(err.message || '回复失败');
    } finally {
      setSavingQid('');
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-card space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-brand-500" /> 商品问答 ({questions.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            关于尺码、材质、保修或发货时效，可在此向商家直接提问
          </p>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {isAuthenticated ? (
        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            type="text"
            value={newQ}
            onChange={(e) => setNewQ(e.target.value)}
            placeholder="向商家或已购买家提问..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
          />
          <button
            type="submit"
            disabled={submitting || !newQ.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-brand-600 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" /> 我要提问
          </button>
        </form>
      ) : (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>有疑问想问商家？登录后即可发起商品提问。</span>
          <Link
            to="/login"
            state={{ from: `${location.pathname}${location.search}` }}
            className="px-3 py-1.5 rounded-lg bg-brand-500 text-white font-semibold hover:bg-brand-600"
          >
            登录后提问
          </Link>
        </div>
      )}

      {questions.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">
          暂无商品问答，欢迎发起第一个提问。
        </div>
      ) : (
        <div className="divide-y divide-slate-100 space-y-3">
          {questions.map((q) => (
            <div key={q.id} className="pt-3 first:pt-0 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-slate-900">
                  <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] mr-1.5">
                    问
                  </span>
                  {q.question}
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {q.profiles?.full_name || '买家'} · {formatDateTimeMY(q.created_at)}
                </span>
              </div>

              {q.answer && editingQid !== q.id ? (
                <div className="ml-5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-slate-700 flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold mr-1.5">
                      答
                    </span>
                    {q.answer}
                  </div>
                  {canAnswer && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingQid(q.id);
                        setReplyByQid((p) => ({ ...p, [q.id]: q.answer || '' }));
                      }}
                      className="shrink-0 text-[11px] font-semibold text-brand-600 hover:underline"
                    >
                      修改回复
                    </button>
                  )}
                </div>
              ) : canAnswer ? (
                <div className="ml-5 flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={replyByQid[q.id] ?? ''}
                    onChange={(e) => setReplyByQid((p) => ({ ...p, [q.id]: e.target.value }))}
                    placeholder={
                      isSuperAdmin
                        ? '网站总管理代商家回复买家提问...'
                        : '输入商家解答...'
                    }
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200"
                  />
                  <button
                    type="button"
                    disabled={savingQid === q.id || !(replyByQid[q.id] || '').trim()}
                    onClick={() => handleAnswer(q.id)}
                    className="px-3 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
                  >
                    {savingQid === q.id ? '提交中...' : q.answer ? '保存修改' : '代商家回复'}
                  </button>
                  {editingQid === q.id && (
                    <button
                      type="button"
                      onClick={() => setEditingQid('')}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
                    >
                      取消
                    </button>
                  )}
                </div>
              ) : (
                <div className="ml-5 text-[11px] text-slate-400">等待商家解答中...</div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
