import { useEffect, useState } from 'react';
import { Eye, ShoppingCart, TrendingUp } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchMerchantOrders, fetchMerchantProducts } from '../../services/merchantService.js';
import SalesAnalyticsPanel from '../../components/common/SalesAnalyticsPanel.jsx';

export default function MerchantAnalyticsPage() {
  const { merchantInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!merchantInfo?.id) {
      setLoading(false);
      return;
    }
    setError('');
    Promise.all([
      fetchMerchantOrders(merchantInfo.id),
      fetchMerchantProducts(merchantInfo.id),
    ])
      .then(([ordList, prodList]) => {
        setOrders(ordList);
        setProducts(prodList);
      })
      .catch((err) => setError(err.message || '加载店铺数据分析失败'))
      .finally(() => setLoading(false));
  }, [merchantInfo?.id]);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}
      <SalesAnalyticsPanel orders={orders} title="本店销售数据分析" />

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-brand-500" /> 商品流量与加购转化漏斗
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              仅统计真实访客浏览、真实加购与实际订单成交转化率
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
              <tr>
                <th className="px-4 py-3">商品名称</th>
                <th className="px-4 py-3">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" /> 浏览量
                  </span>
                </th>
                <th className="px-4 py-3">
                  <span className="inline-flex items-center gap-1">
                    <ShoppingCart className="w-3.5 h-3.5" /> 加购数
                  </span>
                </th>
                <th className="px-4 py-3">真实销量</th>
                <th className="px-4 py-3">浏览→成交转化率</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => {
                const views = Number(p.views_count || 0);
                const adds = Number(p.cart_adds_count || 0);
                const sold = Number(p.actual_sold_count || 0);
                const conv = views > 0 ? ((sold / views) * 100).toFixed(1) : '0.0';
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900 max-w-xs truncate">
                      {p.name}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{views}</td>
                    <td className="px-4 py-3 text-slate-700">{adds}</td>
                    <td className="px-4 py-3 font-bold text-emerald-700">{sold}</td>
                    <td className="px-4 py-3 font-semibold text-brand-600">{conv}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
