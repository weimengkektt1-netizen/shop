import { useEffect, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchTeamProducts } from '../../services/agentService.js';
import { SALES_DISPLAY_MODES, getSalesDisplayInfo } from '../../lib/salesCounter.js';
import { formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SalesCounterModal from '../../components/dashboard/SalesCounterModal.jsx';

export default function AgentProductsPage() {
  const { agentTeamInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [counterTarget, setCounterTarget] = useState(null);

  const load = async () => {
    if (!agentTeamInfo?.id) return;
    setLoading(true);
    try {
      const list = await fetchTeamProducts(agentTeamInfo.id);
      setProducts(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [agentTeamInfo?.id]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">团队商品与销量展示管理</h2>
        <p className="text-xs text-slate-500">
          仅展示并可管理本代理团队名下商家的商品（支持 Custom Sales Counter 销量展示配置，真实成交受服务端锁死保护）
        </p>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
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
                {products.map((p) => {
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
                          onClick={() => setCounterTarget(p)}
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
          onClose={() => setCounterTarget(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
