import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Edit3, Trash2, Package } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  deleteMerchantProduct,
  fetchMerchantProducts,
} from '../../services/merchantService.js';
import { getPrimaryProductImage } from '../../services/catalogService.js';
import { formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function MerchantProductsPage() {
  const { merchantInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!merchantInfo?.id) return;
    setLoading(true);
    try {
      const list = await fetchMerchantProducts(merchantInfo.id);
      setProducts(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const handleDelete = async (id, name) => {
    if (!window.confirm(`确定要删除商品“${name}”吗？`)) return;
    await deleteMerchantProduct(merchantInfo.id, id);
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">店铺商品管理</h2>
          <p className="text-xs text-slate-500">管理您发布的全部商品、定价与上架状态</p>
        </div>
        <Link
          to="/merchant/products/new"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" /> 添加新商品
        </Link>
      </div>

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
                  <th className="px-4 py-3">销量</th>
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
                    <td className="px-4 py-3 text-slate-700">{p.sold_count}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={p.status} type="product" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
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
    </div>
  );
}
