import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  EyeOff,
  MessageSquare,
  Package,
  Search,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  fetchAllProductsAdmin,
  fetchAllReviewsAdmin,
  updateProductStatusAdmin,
  toggleReviewVisibilityAdmin,
} from '../../services/adminService.js';
import {
  clearTestProductReviews,
  generateTestProductReview,
} from '../../services/reviewService.js';
import { SALES_DISPLAY_MODES, getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SalesCounterModal from '../../components/dashboard/SalesCounterModal.jsx';

export default function AdminProductsPage() {
  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [counterTarget, setCounterTarget] = useState(null);
  const [busyReviewProductId, setBusyReviewProductId] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [pList, rList] = await Promise.all([
        fetchAllProductsAdmin(),
        fetchAllReviewsAdmin(),
      ]);
      setProducts(pList);
      setReviews(rList);
    } catch (err) {
      setError(err.message || '加载商品与评价监管数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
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
  }, [products, statusFilter, lowStockOnly, search]);

  const filteredReviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return reviews;
    return reviews.filter((r) => {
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
  }, [reviews, search]);

  const handleStatusChange = async (productId, status) => {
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

  const handleGenerateTestReview = async (product) => {
    setBusyReviewProductId(product.id);
    setError('');
    setNotice('');
    try {
      const res = await generateTestProductReview(product.id);
      setNotice(
        `已为「${product.name}」生成 1 条开发测试评价（${res?.review?.test_reviewer_label || '测试评价员'}，${res?.review?.rating || 5}★，已标注测试评价不伪造真实订单）。`
      );
      await load();
    } catch (err) {
      setError(err.message || '生成测试评价失败');
    } finally {
      setBusyReviewProductId(null);
    }
  };

  const handleClearTestReviews = async (product) => {
    setBusyReviewProductId(product.id);
    setError('');
    setNotice('');
    try {
      const res = await clearTestProductReviews(product.id);
      setNotice(`已清理「${product.name}」的 ${res?.deleted_count || 0} 条测试评价（真实买家评价已完整保留）。`);
      await load();
    } catch (err) {
      setError(err.message || '清理测试评价失败');
    } finally {
      setBusyReviewProductId(null);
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
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-center">
        <div className={tab === 'products' ? 'md:col-span-6 relative' : 'md:col-span-12 relative'}>
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'products'
                ? '搜索商品名称、SKU、所属店铺或分类...'
                : '搜索商品名、店铺名、买家姓名/邮箱或评价内容...'
            }
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        {tab === 'products' && (
          <>
            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">全部商品状态</option>
                <option value="active">正常上架</option>
                <option value="draft">草稿</option>
                <option value="archived">商家下架</option>
                <option value="suspended">平台强制下架</option>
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
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCounterTarget(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                            >
                              <TrendingUp className="w-3.5 h-3.5" /> 销量设置
                            </button>
                            <button
                              type="button"
                              disabled={busyReviewProductId === p.id}
                              onClick={() => handleGenerateTestReview(p)}
                              title="点一次生成 1 条开发/QA测试随机好评（不伪造真实订单）"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 font-semibold disabled:opacity-50"
                            >
                              <Sparkles className="w-3.5 h-3.5" /> +测试好评
                            </button>
                            <button
                              type="button"
                              disabled={busyReviewProductId === p.id}
                              onClick={() => handleClearTestReviews(p)}
                              title="一键清空该商品的开发测试评价（不影响真实买家评价）"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> 清测试评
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
      ) : filteredReviews.length === 0 ? (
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
                      <div className="text-slate-700 font-medium flex items-center gap-1.5">
                        <span>
                          {r.is_test_data
                            ? r.test_reviewer_label || 'QA测试评价员'
                            : r.profiles?.full_name || '买家'}
                        </span>
                        {r.is_test_data && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                            测试数据
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatDateTimeMY(r.created_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3 max-w-sm">
                      <div className="text-slate-800">{r.comment || '（仅评分无文字）'}</div>
                      {r.merchant_reply && (
                        <div className="mt-1 px-2 py-1 rounded bg-slate-100 text-slate-600 text-[11px]">
                          商家回复：{r.merchant_reply}
                        </div>
                      )}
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
      )}

      {counterTarget && (
        <SalesCounterModal
          product={counterTarget}
          onClose={() => setCounterTarget(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
