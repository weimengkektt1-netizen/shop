import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchMerchantProducts,
  updateMerchantProductStock,
} from '../../services/merchantService.js';
import { formatMYR } from '../../lib/formatters.js';

export default function InventoryPage() {
  const { merchantInfo } = useAuth();
  const [products, setProducts] = useState([]);
  const [draftStock, setDraftStock] = useState({});
  const [savedId, setSavedId] = useState('');

  const load = async () => {
    if (!merchantInfo?.id) return;
    const list = await fetchMerchantProducts(merchantInfo.id);
    setProducts(list);
    const map = {};
    list.forEach((p) => {
      map[p.id] = p.stock_qty;
    });
    setDraftStock(map);
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const handleSave = async (productId) => {
    await updateMerchantProductStock(merchantInfo.id, productId, draftStock[productId]);
    setSavedId(productId);
    setTimeout(() => setSavedId(''), 1500);
    await load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">库存管理</h2>
        <p className="text-xs text-slate-500">快速调整各商品现货库存，及时补充低库存 SKU</p>
      </div>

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
              {products.map((p) => {
                const isLow = p.stock_qty <= p.low_stock_threshold;
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{p.name}</td>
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
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
