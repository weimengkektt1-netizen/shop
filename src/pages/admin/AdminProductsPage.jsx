import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  MessageSquare,
  Package,
  Search,
  Send,
  Star,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  answerQuestionAdmin,
  deleteProductAdmin,
  fetchAllCategoriesAdmin,
  fetchAllProductQuestionsAdmin,
  fetchAllProductsAdmin,
  fetchAllReviewsAdmin,
  replyReviewAdmin,
  toggleQuestionVisibilityAdmin,
  toggleReviewVisibilityAdmin,
  updateProductAdmin,
  updateProductStatusAdmin,
} from '../../services/adminService.js';
import { SALES_DISPLAY_MODES, getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import { getCategoryLabel, getDescendantCategoryIds } from '../../lib/categoryUtils.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SalesCounterModal from '../../components/dashboard/SalesCounterModal.jsx';

export default function AdminProductsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [qnaDrafts, setQnaDrafts] = useState({});
  const [reviewReplyDrafts, setReviewReplyDrafts] = useState({});
  const [savingReplyId, setSavingReplyId] = useState('');
  const [reportedOnly, setReportedOnly] = useState(false);
  const [unansweredQnaOnly, setUnansweredQnaOnly] = useState(false);
  const [qnaMerchantFilter, setQnaMerchantFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [counterTargetId, setCounterTargetId] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    sku: '',
    category_id: '',
    price_myr: '',
    compare_at_price_myr: '',
    stock_qty: 0,
    low_stock_threshold: 10,
    weight_grams: 500,
    status: 'active',
    description: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [pList, rList, cList, qList] = await Promise.all([
        fetchAllProductsAdmin(),
        fetchAllReviewsAdmin(),
        fetchAllCategoriesAdmin(),
        fetchAllProductQuestionsAdmin().catch(() => []),
      ]);
      setProducts(pList);
      setReviews(rList);
      setCategories(cList);
      setQuestions(qList);
      setQnaDrafts((prev) => {
        const next = { ...prev };
        qList.forEach((q) => {
          if (next[q.id] === undefined) next[q.id] = q.answer || '';
        });
        return next;
      });
      setReviewReplyDrafts((prev) => {
        const next = { ...prev };
        rList.forEach((r) => {
          if (next[r.id] === undefined) next[r.id] = r.merchant_reply || '';
        });
        return next;
      });
    } catch (err) {
      setError(err.message || '加载商品与评价监管数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const counterTarget = useMemo(
    () => products.find((p) => p.id === counterTargetId) || null,
    [products, counterTargetId]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const allowedCategoryIds =
      categoryFilter !== 'all' ? getDescendantCategoryIds(categoryFilter, categories) : null;
    return products.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (allowedCategoryIds && !allowedCategoryIds.has(p.category_id || '')) return false;
      if (lowStockOnly && Number(p.stock_qty) > Number(p.low_stock_threshold ?? 10)) {
        return false;
      }
      if (!q) return true;
      const hay = [p.name, p.sku, p.merchants?.store_name, p.categories?.name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [products, categories, statusFilter, categoryFilter, lowStockOnly, search]);

  const filteredReviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (reportedOnly && Number(r.report_count || 0) <= 0) return false;
      if (!q) return true;
      const hay = [
        r.products?.name,
        r.merchants?.store_name,
        r.profiles?.full_name,
        r.profiles?.email,
        r.comment,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [reviews, search, reportedOnly]);

  const qnaMerchants = useMemo(() => {
    const map = new Map();
    questions.forEach((item) => {
      if (item.merchant_id && item.merchants?.store_name) {
        map.set(item.merchant_id, item.merchants.store_name);
      }
    });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'zh-Hans-CN'));
  }, [questions]);

  const unansweredQnaCount = useMemo(
    () => questions.filter((item) => !String(item.answer || '').trim()).length,
    [questions]
  );

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return questions.filter((item) => {
      if (unansweredQnaOnly && String(item.answer || '').trim()) return false;
      if (qnaMerchantFilter !== 'all' && item.merchant_id !== qnaMerchantFilter) return false;
      if (!q) return true;
      const hay = [
        item.products?.name,
        item.merchants?.store_name,
        item.profiles?.full_name,
        item.question,
        item.answer,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [questions, search, unansweredQnaOnly, qnaMerchantFilter]);

  const handleStatusChange = async (productId, status) => {
    if (status === 'suspended' && !window.confirm('确定对该商品执行「平台强制违规下架」吗？')) {
      return;
    }
    setError('');
    setNotice('');
    try {
      await updateProductStatusAdmin(productId, status);
      setNotice('商品上架/监管状态已更新。');
      await load();
    } catch (err) {
      setError(err.message || '更新商品状态失败');
    }
  };

  const handleToggleQuestion = async (qItem) => {
    setError('');
    setNotice('');
    try {
      await toggleQuestionVisibilityAdmin(qItem.id, !qItem.is_visible);
      setNotice(!qItem.is_visible ? '该商品问答已恢复显示。' : '已屏蔽该商品问答。');
      await load();
    } catch (err) {
      setError(err.message || '更新问答可见性失败');
    }
  };

  const handleAnswerQuestion = async (qItem) => {
    const text = qnaDrafts[qItem.id] || '';
    if (!text.trim()) return;
    setError('');
    setNotice('');
    setSavingReplyId(qItem.id);
    try {
      await answerQuestionAdmin(qItem.id, text, user?.id);
      setQnaDrafts((prev) => ({ ...prev, [qItem.id]: text.trim() }));
      setNotice(
        `已代商家「${qItem.merchants?.store_name || '店铺'}」${qItem.answer ? '更新' : '发布'}买家问答回复。`
      );
      await load();
    } catch (err) {
      setError(err.message || '回复商品问答失败');
    } finally {
      setSavingReplyId('');
    }
  };

  const handleReplyReview = async (review) => {
    const text = reviewReplyDrafts[review.id] || '';
    if (!text.trim()) return;
    setError('');
    setNotice('');
    setSavingReplyId(review.id);
    try {
      await replyReviewAdmin(review.id, text);
      setReviewReplyDrafts((prev) => ({ ...prev, [review.id]: text.trim() }));
      setNotice(
        `已代商家「${review.merchants?.store_name || '店铺'}」${review.merchant_reply ? '更新' : '发布'}买家评价回复。`
      );
      await load();
    } catch (err) {
      setError(err.message || '代商家回复评价失败');
    } finally {
      setSavingReplyId('');
    }
  };

  const handleToggleReview = async (review) => {
    setError('');
    setNotice('');
    try {
      await toggleReviewVisibilityAdmin(review.id, !review.is_visible);
      setNotice(!review.is_visible ? '评价已恢复展示。' : '违规/异常评价已隐藏。');
      await load();
    } catch (err) {
      setError(err.message || '更新评价可见性失败');
    }
  };

  const openEditProduct = (p) => {
    setModalError('');
    setEditingProduct(p);
    setEditForm({
      name: p.name || '',
      sku: p.sku || '',
      category_id: p.category_id || '',
      price_myr: p.price_myr ?? '',
      compare_at_price_myr: p.compare_at_price_myr ?? '',
      stock_qty: p.stock_qty ?? 0,
      low_stock_threshold: p.low_stock_threshold ?? 10,
      weight_grams: p.weight_grams ?? 500,
      status: p.status || 'active',
      description: p.description || '',
    });
  };

  const handleSaveEditProduct = async (e) => {
    e.preventDefault();
    if (!editingProduct) return;
    setSavingEdit(true);
    setModalError('');
    setNotice('');
    try {
      await updateProductAdmin(editingProduct.id, editForm);
      setEditingProduct(null);
      setNotice(`商品「${editForm.name}」参数与定价已更新。`);
      await load();
    } catch (err) {
      setModalError(err.message || '保存商品修改失败');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteProduct = async (p) => {
    if (
      !window.confirm(
        `确定要永久删除商品「${p.name}」吗？如该商品已有历史订单关联，系统将阻止删除并建议改为下架。`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    try {
      await deleteProductAdmin(p.id);
      setNotice(`已永久删除商品「${p.name}」。`);
      await load();
    } catch (err) {
      setError(err.message || '删除商品失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">全平台商品与评价监管</h2>
          <p className="text-xs text-slate-500">
            检索全站商品、核查低库存与违规下架商品，并支持平台审核隐藏或恢复买家评价
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('products')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition ${
              tab === 'products' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Package className="w-3.5 h-3.5" /> 商品监管 ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reviews')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition ${
              tab === 'reviews' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" /> 评价监管 ({reviews.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('qna')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition ${
              tab === 'qna' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" /> 买家问答 ({questions.length})
            {unansweredQnaCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px]">
                {unansweredQnaCount} 待答
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-center">
        <div
          className={
            tab === 'products'
              ? 'md:col-span-4 relative'
              : tab === 'reviews'
                ? 'md:col-span-9 relative'
                : 'md:col-span-6 relative'
          }
        >
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'products'
                ? '搜索商品名称、SKU、所属店铺或分类...'
                : tab === 'reviews'
                  ? '搜索商品名、店铺名、买家姓名/邮箱或评价内容...'
                  : '搜索商品名称、店铺名、提问或回答内容...'
            }
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        {tab === 'qna' && (
          <>
            <div className="md:col-span-3">
              <select
                value={qnaMerchantFilter}
                onChange={(e) => setQnaMerchantFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">全部商家店铺</option>
                {qnaMerchants.map(([mId, storeName]) => (
                  <option key={mId} value={mId}>
                    {storeName}
                  </option>
                ))}
              </select>
            </div>
            <label className="md:col-span-3 inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={unansweredQnaOnly}
                onChange={(e) => setUnansweredQnaOnly(e.target.checked)}
                className="rounded text-brand-500"
              />
              <span>仅看未回复问答 ({unansweredQnaCount})</span>
            </label>
          </>
        )}
        {tab === 'reviews' && (
          <label className="md:col-span-3 inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={reportedOnly}
              onChange={(e) => setReportedOnly(e.target.checked)}
              className="rounded text-rose-500"
            />
            <span>仅看被举报评价 ({reviews.filter((r) => Number(r.report_count || 0) > 0).length})</span>
          </label>
        )}
        {tab === 'products' && (
          <>
            <div className="md:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">全部分类</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getCategoryLabel(c, categories)}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">全部状态</option>
                <option value="active">正常上架</option>
                <option value="draft">草稿</option>
                <option value="archived">商家下架</option>
                <option value="suspended">强制下架</option>
              </select>
            </div>
            <label className="md:col-span-3 inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="rounded text-brand-500"
              />
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span className="font-medium text-slate-700">仅看低库存预警</span>
            </label>
          </>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : tab === 'products' ? (
        filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
            暂无匹配的商品记录
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">商品名称 / SKU</th>
                    <th className="px-4 py-3">所属商家</th>
                    <th className="px-4 py-3">分类</th>
                    <th className="px-4 py-3">售价 / 真实成交</th>
                    <th className="px-4 py-3">前台销量设置</th>
                    <th className="px-4 py-3">库存</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3 text-right">审核操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((p) => {
                    const isLowStock =
                      Number(p.stock_qty) <= Number(p.low_stock_threshold ?? 10);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                            <span>{p.name}</span>
                            <Link
                              to={`/products/${p.slug}`}
                              target="_blank"
                              title="查看商品详情页"
                              className="text-slate-400 hover:text-brand-600"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                          {p.sku && (
                            <div className="text-[11px] text-slate-400 font-mono">{p.sku}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{p.merchants?.store_name}</td>
                        <td className="px-4 py-3 text-slate-500">{p.categories?.name || '-'}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-brand-600">{formatMYR(p.price_myr)}</div>
                          <div className="text-[11px] text-emerald-700 font-medium">
                            真实成交 {p.actual_sold_count ?? p.sold_count ?? 0}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {(() => {
                            const info = getSalesDisplayInfo(p);
                            return (
                              <div className="space-y-0.5">
                                <div className="font-semibold text-slate-800">
                                  {info.enabled ? `展示 ${info.count}` : '前台已隐藏'}
                                </div>
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium ${
                                    info.isSimulated
                                      ? 'bg-amber-50 text-amber-700'
                                      : 'bg-emerald-50 text-emerald-700'
                                  }`}
                                >
                                  {SALES_DISPLAY_MODES[info.mode]?.label || info.mode}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-semibold ${
                              isLowStock ? 'text-amber-600' : 'text-slate-700'
                            }`}
                          >
                            {p.stock_qty}
                          </span>
                          {isLowStock && (
                            <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                              低库存
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={p.status} type="product" />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 font-semibold"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> 编辑
                            </button>
                            <button
                              type="button"
                              onClick={() => setCounterTargetId(p.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                            >
                              <TrendingUp className="w-3.5 h-3.5" /> 销量设置
                            </button>
                            {p.status !== 'suspended' ? (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(p.id, 'suspended')}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold"
                              >
                                强制下架
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(p.id, 'active')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold"
                              >
                                恢复上架
                              </button>
                            )}
                            <select
                              value={p.status}
                              onChange={(e) => handleStatusChange(p.id, e.target.value)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-semibold"
                            >
                              <option value="active">正常上架</option>
                              <option value="draft">草稿</option>
                              <option value="archived">已下架</option>
                              <option value="suspended">平台强制下架</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p)}
                              title="永久删除商品"
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : tab === 'reviews' ? (
        filteredReviews.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
            暂无匹配的评价记录
          </div>
        ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">商品与店铺</th>
                  <th className="px-4 py-3">买家与评分</th>
                  <th className="px-4 py-3">评价与商家回复</th>
                  <th className="px-4 py-3">展示状态</th>
                  <th className="px-4 py-3 text-right">监管操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReviews.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {r.products?.name || '-'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {r.merchants?.store_name || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-0.5 text-amber-500 mb-0.5">
                        {Array.from({ length: r.rating || 5 }).map((_, idx) => (
                          <Star key={idx} className="w-3.5 h-3.5 fill-amber-400" />
                        ))}
                      </div>
                      <div className="text-slate-700 font-medium">
                        {r.profiles?.full_name || '买家'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatDateTimeMY(r.created_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3 max-w-sm space-y-1.5">
                      <div className="text-slate-800">{r.comment || '（仅评分无文字）'}</div>
                      {Number(r.report_count || 0) > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" /> 被举报 {r.report_count} 次
                        </span>
                      )}
                      {Array.isArray(r.media_urls) && r.media_urls.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {r.media_urls.map((m, i) => {
                            const url = typeof m === 'string' ? m : m?.url;
                            return url ? (
                              <a key={i} href={url} target="_blank" rel="noreferrer">
                                <img src={url} alt="" className="w-10 h-10 rounded object-cover border" />
                              </a>
                            ) : null;
                          })}
                        </div>
                      )}
                      {r.follow_up_comment && (
                        <div className="px-2 py-1 rounded bg-amber-50 text-amber-800 text-[11px]">
                          买家追评：{r.follow_up_comment}
                        </div>
                      )}
                      {r.merchant_reply && (
                        <div className="px-2 py-1 rounded bg-slate-100 text-slate-600 text-[11px]">
                          商家回复：{r.merchant_reply}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={reviewReplyDrafts[r.id] ?? ''}
                          onChange={(e) =>
                            setReviewReplyDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          placeholder="总管理可代商家回复买家评价..."
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] focus:outline-none focus:border-brand-500"
                        />
                        <button
                          type="button"
                          disabled={savingReplyId === r.id || !(reviewReplyDrafts[r.id] || '').trim()}
                          onClick={() => handleReplyReview(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-semibold disabled:opacity-50 shrink-0"
                        >
                          <Send className="w-3 h-3" />
                          {savingReplyId === r.id
                            ? '提交中'
                            : r.merchant_reply
                              ? '更新回复'
                              : '代回复'}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                          r.is_visible
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {r.is_visible ? '公开展示' : '已屏蔽'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleReview(r)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold ${
                          r.is_visible
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {r.is_visible ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" /> 屏蔽评价
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" /> 恢复展示
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )
      ) : null}

      {!loading && tab === 'qna' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          {filteredQuestions.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">暂无商品问答记录</div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {filteredQuestions.map((q) => (
                <div key={q.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{q.products?.name || '商品'}</span>
                      {q.products?.slug && (
                        <Link
                          to={`/products/${q.products.slug}`}
                          target="_blank"
                          title="查看商品详情页"
                          className="text-slate-400 hover:text-brand-600"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                        店铺：{q.merchants?.store_name || '-'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          q.answer ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {q.answer ? '已回复' : '待回复'}
                      </span>
                      <span className="text-slate-400">
                        提问：{q.profiles?.full_name || '买家'} · {formatDateTimeMY(q.created_at)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleQuestion(q)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                        q.is_visible !== false
                          ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {q.is_visible !== false ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> 屏蔽问答
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" /> 恢复显示
                        </>
                      )}
                    </button>
                  </div>
                  <div className="font-semibold text-slate-800">问：{q.question}</div>
                  {q.answer && (
                    <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/70 text-slate-700">
                      <span className="font-semibold text-emerald-800">当前回复：</span>
                      {q.answer}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={qnaDrafts[q.id] ?? ''}
                      onChange={(e) =>
                        setQnaDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder={
                        q.answer
                          ? '总管理可修改商家问答回复（将公开展示在商品详情页）...'
                          : '总管理代商家回复此买家提问（将公开展示在商品详情页）...'
                      }
                      className="flex-1 min-w-[220px] px-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                    />
                    <button
                      type="button"
                      disabled={savingReplyId === q.id || !(qnaDrafts[q.id] || '').trim()}
                      onClick={() => handleAnswerQuestion(q)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {savingReplyId === q.id
                        ? '提交中...'
                        : q.answer
                          ? '更新回复'
                          : '代商家发布回复'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {counterTarget && (
        <SalesCounterModal
          product={counterTarget}
          onClose={() => setCounterTargetId(null)}
          onSaved={load}
        />
      )}

      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditProduct}
            className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">编辑全站商品参数</h3>
                <p className="text-slate-500 mt-0.5">
                  所属商家：{editingProduct.merchants?.store_name || '-'} · 真实成交：
                  {editingProduct.actual_sold_count ?? editingProduct.sold_count ?? 0} 件
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">商品名称 *</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">SKU 编码</label>
                <input
                  type="text"
                  value={editForm.sku}
                  onChange={(e) => setEditForm({ ...editForm, sku: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">所属商品分类</label>
                <select
                  value={editForm.category_id}
                  onChange={(e) => setEditForm({ ...editForm, category_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="">未分类</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {getCategoryLabel(c, categories)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">售价 (RM) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editForm.price_myr}
                  onChange={(e) => setEditForm({ ...editForm, price_myr: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  划线原价 (RM, 选填)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editForm.compare_at_price_myr}
                  onChange={(e) =>
                    setEditForm({ ...editForm, compare_at_price_myr: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">当前库存数量 *</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={editForm.stock_qty}
                  onChange={(e) => setEditForm({ ...editForm, stock_qty: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">低库存预警阈值</label>
                <input
                  type="number"
                  min="0"
                  value={editForm.low_stock_threshold}
                  onChange={(e) =>
                    setEditForm({ ...editForm, low_stock_threshold: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">商品重量 (g)</label>
                <input
                  type="number"
                  min="0"
                  value={editForm.weight_grams}
                  onChange={(e) => setEditForm({ ...editForm, weight_grams: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">平台监管状态</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="active">正常上架</option>
                  <option value="draft">草稿</option>
                  <option value="archived">已下架</option>
                  <option value="suspended">平台强制下架</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">商品详情描述</label>
                <textarea
                  rows={4}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
              >
                {savingEdit ? '保存中...' : '保存商品修改'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
