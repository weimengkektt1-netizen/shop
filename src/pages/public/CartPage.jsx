import { Link } from 'react-router-dom';
import { Trash2, Minus, Plus, ShoppingCart, ArrowRight, Store } from 'lucide-react';
import { useCart } from '../../contexts/CartContext.jsx';
import { getPrimaryProductImage } from '../../services/catalogService.js';
import { formatMYR } from '../../lib/formatters.js';
import EmptyState from '../../components/common/EmptyState.jsx';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function CartPage() {
  const {
    items,
    groupedByMerchant,
    subtotalMYR,
    totalCount,
    updateQuantity,
    removeFromCart,
    clearCart,
  } = useCart();

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <SupabaseNoticeBanner compact />

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">我的购物车</h1>
          <p className="text-xs text-slate-500 mt-1">共 {totalCount} 件商品 · 多商家自动按店铺拆单结算</p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-semibold text-rose-600 hover:text-rose-700"
          >
            清空购物车
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="您的购物车还是空的"
          description="快去大马优品逛逛，把心仪的南洋好物与严选商品加入购物车吧。"
          action={
            <Link
              to="/products"
              className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
            >
              去逛商品
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            {groupedByMerchant.map((group) => (
              <div
                key={group.merchantId}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card"
              >
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Store className="w-4 h-4 text-brand-500" />
                    {group.merchantSlug ? (
                      <Link
                        to={`/stores/${group.merchantSlug}`}
                        className="hover:text-brand-600 transition"
                      >
                        {group.merchantName}
                      </Link>
                    ) : (
                      <span>{group.merchantName}</span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">
                    店铺小计：{formatMYR(group.subtotal)}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {group.items.map((item) => {
                    const product = item.product;
                    const img = getPrimaryProductImage(product);
                    const rowKey = item.id || item.product_id;
                    return (
                      <div key={rowKey} className="p-4 sm:p-5 flex gap-4 items-center">
                        <Link
                          to={`/products/${product?.slug || item.product_id}`}
                          className="w-20 h-20 rounded-xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200"
                        >
                          <img src={img} alt={product?.name} className="w-full h-full object-cover" />
                        </Link>
                        <div className="flex-1 min-w-0">
                          <Link
                            to={`/products/${product?.slug || item.product_id}`}
                            className="text-sm font-semibold text-slate-900 hover:text-brand-600 line-clamp-2"
                          >
                            {product?.name}
                          </Link>
                          {item.variant_label && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              已选规格：{item.variant_label}
                            </div>
                          )}
                          <div className="text-sm font-bold text-brand-600 mt-1">
                            {formatMYR(product?.price_myr)}
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                            <div className="inline-flex items-center border border-slate-200 rounded-xl overflow-hidden">
                              <button
                                type="button"
                                onClick={() => updateQuantity(rowKey, item.quantity - 1)}
                                className="p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="px-3 text-xs font-semibold">{item.quantity}</span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(rowKey, item.quantity + 1)}
                                className="p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeFromCart(rowKey)}
                              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-600 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> 删除
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <aside className="lg:col-span-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card sticky top-24 space-y-4">
              <h2 className="text-base font-bold text-slate-900">订单费用概览</h2>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>商品件数</span>
                  <span>{totalCount} 件</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>涉及店铺</span>
                  <span>{groupedByMerchant.length} 家</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>商品总额</span>
                  <span className="font-semibold text-slate-900">{formatMYR(subtotalMYR)}</span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 text-xs text-slate-500">
                实际运费将在结账页根据您选择的马来西亚收货州属（西马 / 东马）及平台满额免邮规则自动计算。
              </div>
              <Link
                to="/checkout"
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-sm transition"
              >
                前往结账
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
