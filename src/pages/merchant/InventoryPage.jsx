import { Fragment, useEffect, useMemo, useState } from 'react';
import { Check, Search, Boxes, ChevronDown, ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchMerchantProducts,
  updateMerchantProductStock,
} from '../../services/merchantService.js';
import {
  fetchAllProductVariantsMerchant,
  updateVariantStockMerchant,
} from '../../services/catalogExtrasService.js';
import { formatMYR } from '../../lib/formatters.js';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function InventoryPage() {
  const { merchantInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [draftStock, setDraftStock] = useState({});
  const [savedId, setSavedId] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [variantsByProd, setVariantsByProd] = useState({});
  const [variantDraft, setVariantDraft] = useState({});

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
      const map = {};
      list.forEach((p) => {
        map[p.id] = p.stock_qty;
      });
      setDraftStock(map);
    } catch (err) {
      setError(err.message || '加载库存列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const handleSave = async (productId) => {
    setError('');
    try {
      await updateMerchantProductStock(merchantInfo.id, productId, draftStock[productId]);
      setSavedId(productId);
      setTimeout(() => setSavedId(''), 1500);
      await load();
    } catch (err) {
      setError(err.message || '保存商品库存失败');
    }
  };

  const handleExpandVariants = async (productId) => {
    if (expandedId === productId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(productId);
    try {
      const vList = await fetchAllProductVariantsMerchant(productId);
      setVariantsByProd((prev) => ({ ...prev, [productId]: vList }));
      const vMap = {};
      vList.forEach((v) => {
        vMap[v.id] = v.stock_qty;
      });
      setVariantDraft((prev) => ({ ...prev, ...vMap }));
    } catch (err) {
      setError(err.message || '加载商品规格库存失败');
    }
  };

  const handleSaveVariantStock = async (productId, variantId) => {
    setError('');
    try {
      await updateVariantStockMerchant(variantId, merchantInfo.id, variantDraft[variantId]);
      setSavedId(variantId);
      setTimeout(() => setSavedId(''), 1500);
      const vList = await fetchAllProductVariantsMerchant(productId);
      setVariantsByProd((prev) => ({ ...prev, [productId]: vList }));
    } catch (err) {
      setError(err.message || '更新规格库存失败');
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
          <h2 className="text-lg font-bold text-slate-900">库存与多规格 SKU 管理</h2>
          <p className="text-xs text-slate-500">
            快速调整主商品及各规格 SKU 现货库存，及时补充低库存预警商品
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
                  <th className="px-4 py-3">当前库存</th>
                  <th className="px-4 py-3 text-right">更新库存</th>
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
                        <td className="px-4 py-3">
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
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              value={draftStock[p.id] ?? 0}
                              onChange={(e) =>
                                setDraftStock({ ...draftStock, [p.id]: e.target.value })
                              }
                              className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 text-center"
                            />
                            <button
                              type="button"
                              onClick={() => handleSave(p.id)}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1"
                            >
                              {savedId === p.id ? <Check className="w-3.5 h-3.5" /> : '保存'}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${p.id}-variants`} className="bg-slate-50/70">
                          <td colSpan={6} className="px-8 py-3">
                            {pVariants.length === 0 ? (
                              <div className="text-[11px] text-slate-400">
                                该商品未设置独立规格 SKU（使用上方主库存）。
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="text-[11px] font-bold text-slate-600">
                                  规格 SKU 独立库存 ({pVariants.length})
                                </div>
                                {pVariants.map((v) => (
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
                                    <div className="inline-flex items-center gap-2">
                                      <input
                                        type="number"
                                        min="0"
                                        value={variantDraft[v.id] ?? v.stock_qty}
                                        onChange={(e) =>
                                          setVariantDraft((prev) => ({
                                            ...prev,
                                            [v.id]: e.target.value,
                                          }))
                                        }
                                        className="w-20 px-2 py-1 rounded-lg border border-slate-200 text-center"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleSaveVariantStock(p.id, v.id)}
                                        className="px-2.5 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white font-semibold inline-flex items-center gap-1"
                                      >
                                        {savedId === v.id ? (
                                          <Check className="w-3.5 h-3.5" />
                                        ) : (
                                          '更新规格'
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                ))}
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
