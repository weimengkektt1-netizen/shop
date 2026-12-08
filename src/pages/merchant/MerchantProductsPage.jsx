import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Edit3, Trash2, Package, Sparkles, TrendingUp, Download, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  deleteMerchantProduct,
  fetchMerchantProducts,
} from '../../services/merchantService.js';
import {
  clearTestProductReviews,
  generateTestProductReview,
} from '../../services/reviewService.js';
import {
  fetchActiveCategories,
  getPrimaryProductImage,
} from '../../services/catalogService.js';
import {
  downloadCSVFile,
  exportMerchantProductsToCSV,
  importMerchantProductsFromCSV,
} from '../../services/csvProductService.js';
import { SALES_DISPLAY_MODES, getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import SalesCounterModal from '../../components/dashboard/SalesCounterModal.jsx';

export default function MerchantProductsPage() {
  const { merchantInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [counterTarget, setCounterTarget] = useState(null);
  const [csvStatus, setCsvStatus] = useState('');
  const [csvError, setCsvError] = useState('');
  const [busyReviewId, setBusyReviewId] = useState(null);

  const load = async () => {
    if (!merchantInfo?.id) return;
    setLoading(true);
    try {
      const [list, cats] = await Promise.all([
        fetchMerchantProducts(merchantInfo.id),
        fetchActiveCategories().catch(() => []),
      ]);
      setProducts(list);
      setCategories(cats);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const handleExportCSV = () => {
    const csv = exportMerchantProductsToCSV(products);
    downloadCSVFile(
      `${merchantInfo?.slug || 'store'}-products-${new Date().toISOString().slice(0, 10)}.csv`,
      csv
    );
  };

  const handleImportCSV = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !merchantInfo?.id) return;
    setCsvError('');
    setCsvStatus('');
    try {
      const text = await file.text();
      const res = await importMerchantProductsFromCSV(merchantInfo.id, text, categories);
      setCsvStatus(`成功批量导入 ${res.importedCount} 件商品，已同步至商品列表。`);
      await load();
    } catch (err) {
      setCsvError(err.message || 'CSV 批量导入失败');
    } finally {
      e.target.value = '';
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`确定要删除商品“${name}”吗？`)) return;
    await deleteMerchantProduct(merchantInfo.id, id);
    await load();
  };

  const handleGenerateTestReview = async (product) => {
    setBusyReviewId(product.id);
    setCsvError('');
    setCsvStatus('');
    try {
      const res = await generateTestProductReview(product.id);
      setCsvStatus(
        `已为「${product.name}」生成 1 条开发测试评价（${res?.review?.test_reviewer_label || '测试评价员'}，${res?.review?.rating || 5}★，仅用于开发/UI测试）。`
      );
      await load();
    } catch (err) {
      setCsvError(err.message || '生成测试评价失败');
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleClearTestReviews = async (product) => {
    setBusyReviewId(product.id);
    setCsvError('');
    setCsvStatus('');
    try {
      const res = await clearTestProductReviews(product.id);
      setCsvStatus(
        `已清理「${product.name}」的 ${res?.deleted_count || 0} 条测试评价（真实买家评价已保留）。`
      );
      await load();
    } catch (err) {
      setCsvError(err.message || '清理测试评价失败');
    } finally {
      setBusyReviewId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">店铺商品管理</h2>
          <p className="text-xs text-slate-500">管理您发布的全部商品、定价、CSV 批量导入导出与上架状态</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> 导出 CSV
          </button>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition">
            <Upload className="w-3.5 h-3.5" /> 导入 CSV 批量上架
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleImportCSV}
              className="hidden"
            />
          </label>
          <Link
            to="/merchant/products/new"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
          >
            <Plus className="w-4 h-4" /> 添加新商品
          </Link>
        </div>
      </div>

      {csvStatus && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {csvStatus}
        </div>
      )}
      {csvError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {csvError}
        </div>
      )}

      {loading ? (
        <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : products.length === 0 ? (
        <EmptyState
          icon={Package}
          title="店铺暂未发布商品"
          description="点击右上角按钮添加您的第一款严选商品。"
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">商品信息</th>
                  <th className="px-4 py-3">分类</th>
                  <th className="px-4 py-3">售价 (MYR)</th>
                  <th className="px-4 py-3">库存</th>
                  <th className="px-4 py-3">真实 / 展示销量</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={getPrimaryProductImage(p)}
                          alt=""
                          className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 max-w-xs truncate">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-400">SKU: {p.sku || '-'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.categories?.name || '-'}</td>
                    <td className="px-4 py-3 font-bold text-brand-600">
                      {formatMYR(p.price_myr)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{p.stock_qty}</td>
                    <td className="px-4 py-3">
                      {(() => {
                        const info = getSalesDisplayInfo(p);
                        return (
                          <div className="space-y-0.5">
                            <div className="text-[11px] text-emerald-700 font-medium">
                              真实：{info.actualCount}
                            </div>
                            <div className="font-semibold text-slate-800">
                              {info.enabled ? `展示：${info.count}` : '已隐藏'}{' '}
                              <span className="text-[10px] text-slate-400">
                                ({SALES_DISPLAY_MODES[info.mode]?.label})
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={p.status} type="product" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCounterTarget(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                        >
                          <TrendingUp className="w-3.5 h-3.5" /> 销量设置
                        </button>
                        <button
                          type="button"
                          disabled={busyReviewId === p.id}
                          onClick={() => handleGenerateTestReview(p)}
                          title="点一次生成 1 条开发/QA测试随机好评（不伪造真实订单）"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 font-semibold disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" /> +测试好评
                        </button>
                        <button
                          type="button"
                          disabled={busyReviewId === p.id}
                          onClick={() => handleClearTestReviews(p)}
                          title="一键清理该商品的全部测试评价"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold disabled:opacity-50"
                        >
                          清测试评
                        </button>
                        <Link
                          to={`/merchant/products/${p.id}/edit`}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                          title="编辑"
                        >
                          <Edit3 className="w-4 h-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id, p.name)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                          title="删除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
