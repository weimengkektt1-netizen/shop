import { Fragment, useEffect, useMemo, useState } from 'react';
import { Search, Boxes, ChevronDown, ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchMerchantProducts } from '../../services/merchantService.js';
import { fetchAllProductVariantsMerchant } from '../../services/catalogExtrasService.js';
import { formatMYR } from '../../lib/formatters.js';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function InventoryPage() {
  const { merchantInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [variantsByProd, setVariantsByProd] = useState({});

  const load = async () => {
    if (!merchantInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const list = await fetchMerchantProducts(merchantInfo.id);
      setProducts(list);
    } catch (err) {
      setError(err.message || '加载库存列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const handleExpandVariants = async (productId) => {
    if (expandedId === productId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(productId);
    try {
      const vList = await fetchAllProductVariantsMerchant(productId);
      setVariantsByProd((prev) => ({ ...prev, [productId]: vList }));
    } catch (err) {
      setError(err.message || '加载商品规格库存失败');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (lowOnly && Number(p.stock_qty) > Number(p.low_stock_threshold ?? 10)) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, lowOnly]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">库存与多规格 SKU 查看</h2>
          <p className="text-xs text-slate-500">
            查看主商品及各规格 SKU 现货库存与低库存预警（库存仅支持通过选品库采购补充）
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索商品名称或 SKU..."
              className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white cursor-pointer font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={lowOnly}
              onChange={(e) => setLowOnly(e.target.checked)}
              className="rounded text-brand-500"
            />
            仅看低库存预警
          </label>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="暂无匹配的库存商品"
          description="请尝试清除筛选条件或先从选品库采购商品。"
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">商品名称</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">售价</th>
                  <th className="px-4 py-3">预警线</th>
                  <th className="px-4 py-3 text-right">当前库存</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isLow = p.stock_qty <= p.low_stock_threshold;
                  const isExpanded = expandedId === p.id;
                  const pVariants = variantsByProd[p.id] || [];
                  return (
                    <Fragment key={p.id}>
                      <tr className="hover:bg-slate-50/50">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => handleExpandVariants(p.id)}
                            className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-brand-600 text-left"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                            )}
                            <span>{p.name}</span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-slate-500">{p.sku || '-'}</td>
                        <td className="px-4 py-3">{formatMYR(p.price_myr)}</td>
                        <td className="px-4 py-3 text-slate-500">{p.low_stock_threshold}</td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              isLow
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {p.stock_qty}
                          </span>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${p.id}-variants`} className="bg-slate-50/70">
                          <td colSpan={5} className="px-8 py-3">
                            {pVariants.length === 0 ? (
                              <div className="text-[11px] text-slate-400">
                                该商品未设置独立规格 SKU（使用上方主库存）。
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="text-[11px] font-bold text-slate-600">
                                  规格 SKU 独立库存 ({pVariants.length})
                                </div>
                                {pVariants.map((v) => {
                                  const isVariantLow =
                                    Number(v.stock_qty) <= Number(p.low_stock_threshold ?? 10);
                                  return (
                                    <div
                                      key={v.id}
                                      className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2"
                                    >
                                      <div>
                                        <span className="font-semibold text-slate-900">
                                          {v.option_name}: {v.option_value}
                                        </span>
                                        <span className="ml-2 text-slate-400">SKU: {v.sku || '-'}</span>
                                        <span className="ml-2 text-brand-600 font-semibold">
                                          {formatMYR(v.price_myr)}
                                        </span>
                                      </div>
                                      <span
                                        className={`px-2.5 py-0.5 rounded-full font-bold ${
                                          isVariantLow
                                            ? 'bg-amber-50 text-amber-700'
                                            : 'bg-emerald-50 text-emerald-700'
                                        }`}
                                      >
                                        库存：{v.stock_qty}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
