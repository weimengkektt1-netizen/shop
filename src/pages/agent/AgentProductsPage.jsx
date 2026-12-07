import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchTeamProducts } from '../../services/agentService.js';
import { formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AgentProductsPage() {
  const { agentTeamInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!agentTeamInfo?.id) return;
    fetchTeamProducts(agentTeamInfo.id)
      .then(setProducts)
      .finally(() => setLoading(false));
  }, [agentTeamInfo?.id]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">团队商品总览</h2>
        <p className="text-xs text-slate-500">仅展示本代理团队名下商家发布的商品</p>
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
                  <th className="px-4 py-3">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{p.name}</td>
                    <td className="px-4 py-3 text-slate-600">{p.merchants?.store_name}</td>
                    <td className="px-4 py-3 text-slate-500">{p.categories?.name || '-'}</td>
                    <td className="px-4 py-3 font-bold text-brand-600">
                      {formatMYR(p.price_myr)}
                    </td>
                    <td className="px-4 py-3">{p.stock_qty}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={p.status} type="product" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
