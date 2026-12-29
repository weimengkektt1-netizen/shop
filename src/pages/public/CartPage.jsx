import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Minus, Plus, ShoppingCart, ArrowRight, Store, Truck, CheckCircle2, Package, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { fetchPlatformSettings, getPrimaryProductImage } from '../../services/catalogService.js';
import { DEFAULT_PLATFORM_SETTINGS, ROLES } from '../../lib/constants.js';
import { formatMYR } from '../../lib/formatters.js';
import EmptyState from '../../components/common/EmptyState.jsx';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function CartPage() {
  const { isAuthenticated, role } = useAuth();
  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;
  const {
    items,
    selectedItems,
    groupedByMerchant,
    selectedTotalCount,
    selectedSubtotalMYR,
    totalCount,
    isAllSelected,
    isItemSelected,
    toggleSelectItem,
    toggleSelectMerchant,
    toggleSelectAll,
    updateQuantity,
    removeFromCart,
    clearCart,
  } = useCart();
  const { t } = useLanguage();
  const [freeThreshold, setFreeThreshold] = useState(
    Number(DEFAULT_PLATFORM_SETTINGS.free_shipping_threshold_myr ?? 69)
  );

  useEffect(() => {
    fetchPlatformSettings()
      .then((s) => {
        if (s?.free_shipping_threshold_myr != null) {
          setFreeThreshold(Number(s.free_shipping_threshold_myr));
        }
      })
      .catch(() => {});
  }, []);

  const selectedMerchantIds = new Set(
    selectedItems.map((it) => {
      const m = it.product?.merchants || it.product?.merchant;
      return it.product?.merchant_id || m?.id || 'unknown';
    })
  );

  if (isMerchantAccount) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white border border-amber-200 rounded-3xl p-8 text-center shadow-card space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">卖家账号仅限在选品库进货消费</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            为保障买家与卖家资金及权限隔离，商家账号与其进货充值钱包仅支持在「选品库」采购进货，不可在零售商城加入购物车或下单。如需个人购物，请切换买家账号登录。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/sourcing"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
            >
              <Package className="w-4 h-4" /> 前往选品库进货
            </Link>
            <Link
              to="/merchant"
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition"
            >
              返回商家工作台
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <SupabaseNoticeBanner compact />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('myCartTitle')}</h1>
          <p className="text-xs text-slate-500 mt-1">
            {t('cartSubtitle', { count: totalCount })}
          </p>
        </div>
        {items.length > 0 && (
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isAllSelected}
                onChange={toggleSelectAll}
                className="w-4 h-4 rounded text-brand-500 focus:ring-brand-500"
              />
              <span>{t('selectAll', { count: items.length })}</span>
            </label>
            <button
              type="button"
              onClick={clearCart}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700"
            >
              {t('clearCart')}
            </button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title={t('cartEmptyTitle')}
          description={t('cartEmptyDesc')}
          action={
            <Link
              to="/products"
              className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
            >
              {t('browseProducts')}
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            {groupedByMerchant.map((group) => {
              const allStoreSelected =
                group.items.length > 0 && group.items.every((it) => isItemSelected(it));
              const selectedGroupSubtotal = group.items.reduce(
                (s, it) =>
                  isItemSelected(it)
                    ? s + Number(it.product?.price_myr || 0) * (it.quantity || 0)
                    : s,
                0
              );
              const shippingGap = Math.max(0, freeThreshold - selectedGroupSubtotal);

              return (
                <div
                  key={group.merchantId}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card"
                >
                  <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
                      <input
                        type="checkbox"
                        checked={allStoreSelected}
                        onChange={() => toggleSelectMerchant(group.merchantId)}
                        className="w-4 h-4 rounded text-brand-500 focus:ring-brand-500"
                      />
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
                      {t('storeSubtotal', { amount: formatMYR(selectedGroupSubtotal) })}
                    </span>
                  </div>

                  {freeThreshold > 0 && selectedGroupSubtotal > 0 && (
                    <div
                      className={`px-5 py-2 text-[11px] font-medium flex items-center gap-1.5 border-b ${
                        shippingGap === 0
                          ? 'bg-emerald-50/70 text-emerald-700 border-emerald-100'
                          : 'bg-amber-50/60 text-amber-800 border-amber-100'
                      }`}
                    >
                      {shippingGap === 0 ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            {t('freeShippingUnlocked', { threshold: formatMYR(freeThreshold) })}
                          </span>
                        </>
                      ) : (
                        <>
                          <Truck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>
                            {t('freeShippingGap', {
                              gap: formatMYR(shippingGap),
                              threshold: formatMYR(freeThreshold),
                            })}
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  <div className="divide-y divide-slate-100">
                    {group.items.map((item) => {
                      const product = item.product;
                      const img = getPrimaryProductImage(product);
                      const rowKey = item.id || item.product_id;
                      const checked = isItemSelected(rowKey);
                      return (
                        <div
                          key={rowKey}
                          className={`p-4 sm:p-5 flex gap-3.5 items-center transition ${
                            checked ? 'bg-white' : 'bg-slate-50/50 opacity-75'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectItem(rowKey)}
                            className="w-4 h-4 rounded text-brand-500 focus:ring-brand-500 shrink-0"
                          />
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
                                {t('selectedSpec', { spec: item.variant_label })}
                              </div>
                            )}
                            <div className="text-sm font-bold text-brand-600 mt-1">
                              {formatMYR(product?.price_myr)}
                            </div>
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="inline-flex items-center border border-slate-200 rounded-xl overflow-hidden bg-white">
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
                                <Trash2 className="w-3.5 h-3.5" /> {t('removeItem')}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <aside className="lg:col-span-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card sticky top-24 space-y-4">
              <h2 className="text-base font-bold text-slate-900">{t('cartSummaryTitle')}</h2>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>{t('selectedItemCount')}</span>
                  <span>{selectedTotalCount}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{t('selectedStoresCount')}</span>
                  <span>{selectedMerchantIds.size}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{t('selectedSubtotal')}</span>
                  <span className="font-semibold text-slate-900">
                    {formatMYR(selectedSubtotalMYR)}
                  </span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 text-xs text-slate-500">
                {t('shippingNoteCart')}
              </div>
              {selectedItems.length > 0 ? (
                <Link
                  to="/checkout"
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-sm transition"
                >
                  {t('proceedCheckout', { count: selectedTotalCount })}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-slate-200 text-slate-500 text-sm font-semibold cursor-not-allowed"
                >
                  {t('selectAtLeastOne')}
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
