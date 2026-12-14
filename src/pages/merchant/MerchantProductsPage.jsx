import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Edit3,
  Trash2,
  Package,
  TrendingUp,
  Download,
  Upload,
  Search,
  ExternalLink,
  FileSpreadsheet,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  deleteMerchantProduct,
  fetchMerchantProducts,
  toggleMerchantProductStatus,
} from '../../services/merchantService.js';
import {
  fetchActiveCategories,
  getPrimaryProductImage,
} from '../../services/catalogService.js';
import {
  downloadCSVFile,
  downloadProductImportTemplateCSV,
  exportMerchantProductsToCSV,
  importMerchantProductsFromCSV,
} from '../../services/csvProductService.js';
import { SALES_DISPLAY_MODES, getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { formatMYR } from '../../lib/formatters.js';
import { getCategoryLabel } from '../../lib/categoryUtils.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import SalesCounterModal from '../../components/dashboard/SalesCounterModal.jsx';

export default function MerchantProductsPage() {
  const { merchantInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [counterTargetId, setCounterTargetId] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [csvStatus, setCsvStatus] = useState('');
  const [csvError, setCsvError] = useState('');

  const load = async () => {
    if (!merchantInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [list, cats] = await Promise.all([
        fetchMerchantProducts(merchantInfo.id),
        fetchActiveCategories().catch(() => []),
      ]);
      setProducts(list);
      setCategories(cats);
    } catch (err) {
      setCsvError(err.message || '加载店铺商品失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const counterTarget = useMemo(
    () => products.find((p) => p.id === counterTargetId) || null,
    [products, counterTargetId]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (catFilter !== 'all' && p.category_id !== catFilter) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, statusFilter, catFilter]);

  const handleExportCSV = () => {
    const csv = exportMerchantProductsToCSV(filteredProducts);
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

  const handleToggleStatus = async (p) => {
    if (p.status === 'suspended') {
      setCsvError('该商品已被平台管理员违规下架，请联系平台客服申诉恢复。');
      return;
    }
    const nextStatus = p.status === 'active' ? 'archived' : 'active';
    setCsvError('');
    try {
      await toggleMerchantProductStatus(merchantInfo.id, p.id, nextStatus);
      await load();
    } catch (err) {
      setCsvError(err.message || '切换商品上下架状态失败');
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`确定要删除商品“${name}”吗？`)) return;
    setCsvError('');
    setCsvStatus('');
    try {
      await deleteMerchantProduct(merchantInfo.id, id);
      setCsvStatus(`已删除商品「${name}」。`);
      await load();
    } catch (err) {
      if (err?.code === '23503') {
        setCsvError(`商品「${name}」已有历史订单关联，无法直接物理删除，请点击「下架」隐藏该商品。`);
      } else {
        setCsvError(err.message || '删除商品失败');
      }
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
            onClick={downloadProductImportTemplateCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> 下载模板
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredProducts.length === 0}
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
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索商品名称或 SKU..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
        >
          <option value="all">全部分类</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {getCategoryLabel(c, categories)}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
        >
          <option value="all">全部状态</option>
          <option value="active">在售中</option>
          <option value="draft">草稿</option>
          <option value="archived">已下架</option>
          <option value="suspended">平台违规下架</option>
        </select>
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
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={Package}
          title={products.length === 0 ? '店铺暂未上架商品' : '暂无符合筛选条件的商品'}
          description={
            products.length === 0
              ? '请前往选品库采购上架商品。'
              : '请尝试更换搜索词或重置状态筛选。'
          }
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
                {filteredProducts.map((p) => (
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
                      <div className="inline-flex items-center gap-1.5">
                        {p.status === 'active' && p.slug && (
                          <Link
                            to={`/products/${p.slug}`}
                            target="_blank"
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                            title="前台预览"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        )}
                        {p.status !== 'suspended' && (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(p)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold border ${
                              p.status === 'active'
                                ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {p.status === 'active' ? '下架' : '上架'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setCounterTargetId(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                        >
                          <TrendingUp className="w-3.5 h-3.5" /> 销量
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
          onClose={() => setCounterTargetId(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
