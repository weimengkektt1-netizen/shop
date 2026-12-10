import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingCart, Trash2, Check } from 'lucide-react';
import { useWishlist } from '../../contexts/WishlistContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { getPrimaryProductImage } from '../../services/catalogService.js';
import { formatMYR } from '../../lib/formatters.js';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function BuyerWishlistPage() {
  const { wishlistItems, loading, toggleWishlist } = useWishlist();
  const { addToCart } = useCart();
  const [addedId, setAddedId] = useState(null);
  const [error, setError] = useState('');

  const handleAdd = async (p) => {
    setError('');
    try {
      await addToCart(p, 1);
      setAddedId(p.id);
      setTimeout(() => setAddedId(null), 1500);
    } catch (err) {
      setError(err.message || '加入购物车失败');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">我的心愿单 / 商品收藏</h2>
        <p className="text-xs text-slate-500">收藏您喜欢的马来西亚好物，随时一键加入购物车</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : wishlistItems.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="收藏夹暂无商品"
          description="浏览商城商品时点击右上角爱心按钮，即可添加到心愿单。"
          action={
            <Link
              to="/products"
              className="px-4 py-2 rounded-xl bg-brand-500 text-white text-xs font-semibold"
            >
              去逛商城
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {wishlistItems.map((row) => {
            const p = row.products;
            if (!p) return null;
            return (
              <div
                key={row.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card flex flex-col"
              >
                <Link
                  to={`/products/${p.slug || p.id}`}
                  className="aspect-square bg-slate-100 overflow-hidden"
                >
                  <img
                    src={getPrimaryProductImage(p)}
                    alt={p.name}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src =
                        'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';
                    }}
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                  />
                </Link>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <Link
                      to={`/products/${p.slug || p.id}`}
                      className="text-sm font-semibold text-slate-900 hover:text-brand-600 line-clamp-2"
                    >
                      {p.name}
                    </Link>
                    <div className="text-base font-bold text-brand-600 mt-1.5">
                      {formatMYR(p.price_myr)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={(p.stock_qty ?? 0) <= 0}
                      onClick={() => handleAdd(p)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-white text-xs font-semibold transition disabled:opacity-50 ${
                        addedId === p.id
                          ? 'bg-emerald-600'
                          : 'bg-brand-500 hover:bg-brand-600'
                      }`}
                    >
                      {addedId === p.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> 已加入
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="w-3.5 h-3.5" /> 加入购物车
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWishlist(p.id)}
                      className="p-2 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 transition"
                      title="取消收藏"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
