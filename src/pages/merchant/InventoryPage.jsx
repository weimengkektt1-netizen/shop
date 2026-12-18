import { Fragment, useEffect, useMemo, useState } from 'react';
import { Search, Boxes, ChevronDown, ChevronRight, Edit3, Check, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchMerchantProducts,
  updateMerchantProductPrice,
  updateMerchantVariantPrice,
} from '../../services/merchantService.js';
import { fetchAllProductVariantsMerchant } from '../../services/catalogExtrasService.js';
import { formatMYR } from '../../lib/formatters.js';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function InventoryPage() {
  const { merchantInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [variantsByProd, setVariantsByProd] = useState({});

  const [editingProdId, setEditingProdId] = useState(null);
  const [draftProdPrice, setDraftProdPrice] = useState('');
  const [editingVariantId, setEditingVariantId] = useState(null);
  const [draftVariantPrice, setDraftVariantPrice] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);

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

  const handleSaveProductPrice = async (product) => {
    if (!merchantInfo?.id) return;
    setError('');
    setNotice('');
    setSavingPrice(true);
    try {
      const updated = await updateMerchantProductPrice(
        merchantInfo.id,
        product.id,
        draftProdPrice
      );
      setProducts((prev) =>
        prev.map((item) =>
          item.id === product.id ? { ...item, price_myr: updated.price_myr } : item
        )
      );
      setEditingProdId(null);
      setNotice(`「${product.name}」售价已更新为 ${formatMYR(updated.price_myr)}。`);
    } catch (err) {
      setError(err.message || '修改商品售价失败');
    } finally {
      setSavingPrice(false);
    }
  };

  const handleSaveVariantPrice = async (product, variant) => {
    if (!merchantInfo?.id) return;
    setError('');
    setNotice('');
    setSavingPrice(true);
    try {
      const { variant: updatedVar, productPriceMyr } = await updateMerchantVariantPrice(
        merchantInfo.id,
        product.id,
        variant.id,
        draftVariantPrice
      );
      setVariantsByProd((prev) => ({
        ...prev,
        [product.id]: (prev[product.id] || []).map((v) =>
          v.id === variant.id ? { ...v, price_myr: updatedVar.price_myr } : v
        ),
      }));
      setProducts((prev) =>
        prev.map((item) =>
          item.id === product.id ? { ...item, price_myr: productPriceMyr } : item
        )
      );
      setEditingVariantId(null);
      setNotice(
        `规格「${variant.option_value}」售价已更新为 ${formatMYR(updatedVar.price_myr)}。`
      );
    } catch (err) {
      setError(err.message || '修改规格售价失败');
    } finally {
      setSavingPrice(false);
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
          <h2 className="text-lg font-bold text-slate-900">库存与商品售价管理</h2>
          <p className="text-xs text-slate-500">
            查看主商品及各规格 SKU 现货库存；支持修改本店商品与规格售价（仅限改价，库存仅通过选品库采购补充）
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
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {notice}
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
                        <td className="px-4 py-3">
                          {editingProdId === p.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-slate-400">RM</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={draftProdPrice}
                                onChange={(e) => setDraftProdPrice(e.target.value)}
                                className="w-24 px-2 py-1 rounded-lg border border-brand-400 bg-white font-semibold text-slate-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={savingPrice}
                                onClick={() => handleSaveProductPrice(p)}
                                title="保存售价"
                                className="p-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={savingPrice}
                                onClick={() => setEditingProdId(null)}
                                title="取消"
                                className="p-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <span className="font-semibold text-slate-900">
                                {formatMYR(p.price_myr)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingVariantId(null);
                                  setEditingProdId(p.id);
                                  setDraftProdPrice(String(Number(p.price_myr || 0).toFixed(2)));
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-[11px] font-semibold transition"
                              >
                                <Edit3 className="w-3 h-3" /> 改价
                              </button>
                            </div>
                          )}
                        </td>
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
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-slate-900">
                                          {v.option_name}: {v.option_value}
                                        </span>
                                        <span className="text-slate-400">SKU: {v.sku || '-'}</span>
                                        {editingVariantId === v.id ? (
                                          <span className="inline-flex items-center gap-1.5">
                                            <span className="text-slate-400">RM</span>
                                            <input
                                              type="number"
                                              step="0.01"
                                              min="0.01"
                                              value={draftVariantPrice}
                                              onChange={(e) => setDraftVariantPrice(e.target.value)}
                                              className="w-20 px-2 py-0.5 rounded-lg border border-brand-400 bg-white font-semibold text-slate-900"
                                            />
                                            <button
                                              type="button"
                                              disabled={savingPrice}
                                              onClick={() => handleSaveVariantPrice(p, v)}
                                              title="保存规格售价"
                                              className="p-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50"
                                            >
                                              <Check className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={savingPrice}
                                              onClick={() => setEditingVariantId(null)}
                                              title="取消"
                                              className="p-1 rounded-lg border border-slate-200 bg-white text-slate-500"
                                            >
                                              <X className="w-3 h-3" />
                                            </button>
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1.5">
                                            <span className="text-brand-600 font-semibold">
                                              {formatMYR(v.price_myr)}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingProdId(null);
                                                setEditingVariantId(v.id);
                                                setDraftVariantPrice(
                                                  String(Number(v.price_myr || 0).toFixed(2))
                                                );
                                              }}
                                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-[10px] font-semibold"
                                            >
                                              <Edit3 className="w-2.5 h-2.5" /> 改价
                                            </button>
                                          </span>
                                        )}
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
