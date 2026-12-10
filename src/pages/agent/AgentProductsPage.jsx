import { useEffect, useMemo, useState } from 'react';
import { TrendingUp, Search, Package } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchTeamProducts } from '../../services/agentService.js';
import { SALES_DISPLAY_MODES, getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import SalesCounterModal from '../../components/dashboard/SalesCounterModal.jsx';

export default function AgentProductsPage() {
  const { agentTeamInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [merchantFilter, setMerchantFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [counterTargetId, setCounterTargetId] = useState(null);

  const load = async () => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const list = await fetchTeamProducts(agentTeamInfo.id);
      setProducts(list);
    } catch (err) {
      setError(err.message || '加载团队商品失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [agentTeamInfo?.id]);

  const merchantOptions = useMemo(() => {
    const map = new Map();
    products.forEach((p) => {
      if (p.merchants?.id) map.set(p.merchants.id, p.merchants.store_name);
    });
    return Array.from(map.entries());
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (merchantFilter !== 'all' && p.merchants?.id !== merchantFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.merchants?.store_name || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, merchantFilter, statusFilter]);

  const counterTarget = useMemo(
    () => products.find((p) => p.id === counterTargetId) || null,
    [products, counterTargetId]
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">团队商品与销量展示管理</h2>
        <p className="text-xs text-slate-500">
          仅展示并可管理本代理团队名下商家的商品（支持 Custom Sales Counter 销量展示配置，真实成交受服务端锁死保护）
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索商品名称、SKU 或店铺..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white"
          />
        </div>
        <select
          value={merchantFilter}
          onChange={(e) => setMerchantFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
        >
          <option value="all">全部团队商家</option>
          {merchantOptions.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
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

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title="暂无匹配的团队商品"
          description="请尝试清除筛选条件，或等待旗下商家上架新商品。"
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">商品名称</th>
                  <th className="px-4 py-3">所属商家</th>
                  <th className="px-4 py-3">分类</th>
                  <th className="px-4 py-3">售价</th>
                  <th className="px-4 py-3">库存</th>
                  <th className="px-4 py-3">真实 / 展示销量</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">销量设置</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const info = getSalesDisplayInfo(p);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">{p.name}</td>
                      <td className="px-4 py-3 text-slate-600">{p.merchants?.store_name}</td>
                      <td className="px-4 py-3 text-slate-500">{p.categories?.name || '-'}</td>
                      <td className="px-4 py-3 font-bold text-brand-600">
                        {formatMYR(p.price_myr)}
                      </td>
                      <td className="px-4 py-3">{p.stock_qty}</td>
                      <td className="px-4 py-3">
                        <div className="text-[11px] text-emerald-700 font-medium">
                          真实：{info.actualCount}
                        </div>
                        <div className="font-semibold text-slate-800">
                          {info.enabled ? `展示：${info.count}` : '已隐藏'}{' '}
                          <span className="text-[10px] text-slate-400">
                            ({SALES_DISPLAY_MODES[info.mode]?.label})
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={p.status} type="product" />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setCounterTargetId(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                        >
                          <TrendingUp className="w-3.5 h-3.5" /> 销量设置
                        </button>
                      </td>
                    </tr>
                  );
                })}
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
