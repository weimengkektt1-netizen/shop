import { useCallback, useEffect, useState } from 'react';
import { Flame, Plus, Trash2, Ticket } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import {
  deletePromotion,
  fetchPromotionsScoped,
  savePromotionScoped,
  togglePromotionActive,
} from '../../services/promotionLoyaltyService.js';
import {
  deleteVoucherAdmin,
  fetchScopedVouchers,
  saveVoucherAdmin,
} from '../../services/voucherService.js';

export default function PromotionsManagePanel({ roleMode = 'super_admin' }) {
  const { user, merchantInfo, agentTeamInfo } = useAuth();
  const [tab, setTab] = useState('flash');
  const [promotions, setPromotions] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [scopedProducts, setScopedProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Promo form
  const [pTitle, setPTitle] = useState('');
  const [pType, setPType] = useState('flash_sale');
  const [pEndsAt, setPEndsAt] = useState(() => {
    const d = new Date(Date.now() + 3 * 24 * 3600 * 1000);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  });
  const [selectedProdId, setSelectedProdId] = useState('');
  const [promoPrice, setPromoPrice] = useState('');

  // Scoped voucher form
  const [vCode, setVCode] = useState('');
  const [vTitle, setVTitle] = useState('');
  const [vCat, setVCat] = useState('discount');
  const [vType, setVType] = useState('fixed');
  const [vVal, setVVal] = useState(10);
  const [vMin, setVMin] = useState(50);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const scopeOpts = {
        role: roleMode,
        merchantId: merchantInfo?.id,
        agentTeamId: agentTeamInfo?.id,
      };
      const [pList, vList] = await Promise.all([
        fetchPromotionsScoped(scopeOpts),
        fetchScopedVouchers(scopeOpts),
      ]);
      setPromotions(pList);
      setVouchers(vList);

      if (supabase) {
        let q = supabase.from('products').select('id, name, price_myr, merchant_id').eq('status', 'active').limit(100);
        if (roleMode === 'merchant' && merchantInfo?.id) {
          q = q.eq('merchant_id', merchantInfo.id);
        } else if (roleMode === 'agent_admin' && agentTeamInfo?.id) {
          const { data: teamMerchs } = await supabase
            .from('merchants')
            .select('id')
            .eq('agent_team_id', agentTeamInfo.id);
          const ids = (teamMerchs || []).map((m) => m.id);
          if (ids.length > 0) q = q.in('merchant_id', ids);
          else q = q.limit(0);
        }
        const { data: prodRows } = await q;
        setScopedProducts(prodRows || []);
        setSelectedProdId((prev) => prev || prodRows?.[0]?.id || '');
      }
    } catch (err) {
      setError(err.message || '加载营销活动失败');
    } finally {
      setLoading(false);
    }
  }, [roleMode, merchantInfo?.id, agentTeamInfo?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreatePromo = async (e) => {
    e.preventDefault();
    if (!pTitle.trim() || !selectedProdId || promoPrice === '') return;
    setError('');
    try {
      await savePromotionScoped({
        promotion: {
          title: pTitle,
          promo_type: pType,
          ends_at: new Date(pEndsAt).toISOString(),
        },
        items: [{ product_id: selectedProdId, promo_price_myr: Number(promoPrice) }],
        role: roleMode,
        userId: user.id,
        merchantId: merchantInfo?.id || null,
        agentTeamId: agentTeamInfo?.id || null,
      });
      setPTitle('');
      setPromoPrice('');
      await load();
    } catch (err) {
      setError(err.message || '创建促销活动失败');
    }
  };

  const handleCreateVoucher = async (e) => {
    e.preventDefault();
    if (!vCode.trim() || !vTitle.trim()) return;
    setError('');
    try {
      await saveVoucherAdmin({
        code: vCode,
        title: vTitle,
        voucher_category: vCat,
        discount_type: vType,
        discount_value: vCat === 'free_shipping' ? 0 : Number(vVal),
        min_spend_myr: Number(vMin || 0),
        scope_type:
          roleMode === 'merchant'
            ? 'merchant'
            : roleMode === 'agent_admin'
              ? 'agent_team'
              : 'platform',
        merchant_id: merchantInfo?.id || null,
        agent_team_id: agentTeamInfo?.id || null,
      });
      setVCode('');
      setVTitle('');
      await load();
    } catch (err) {
      setError(err.message || '创建优惠券失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setTab('flash')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
            tab === 'flash' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-brand-500" /> 限时闪购与特惠活动
        </button>
        <button
          type="button"
          onClick={() => setTab('vouchers')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
            tab === 'vouchers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Ticket className="w-3.5 h-3.5 text-brand-500" /> 专属定向优惠券
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {tab === 'flash' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreatePromo}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card grid grid-cols-1 sm:grid-cols-6 gap-3 items-end text-xs"
          >
            <div>
              <label className="block font-semibold text-slate-700 mb-1">活动标题 *</label>
              <input
                type="text"
                required
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                placeholder="周末限时 8 折闪购"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">活动类型</label>
              <select
                value={pType}
                onChange={(e) => setPType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="flash_sale">限时闪购</option>
                <option value="discount">特价折扣</option>
                <option value="bundle">组合特惠</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">参与商品 *</label>
              <select
                value={selectedProdId}
                onChange={(e) => setSelectedProdId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                {scopedProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatMYR(p.price_myr)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">活动特惠价 (RM) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={promoPrice}
                onChange={(e) => setPromoPrice(e.target.value)}
                placeholder="例如：39.90"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">结束时间</label>
              <input
                type="datetime-local"
                value={pEndsAt}
                onChange={(e) => setPEndsAt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <button
              type="submit"
              disabled={scopedProducts.length === 0}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
            >
              <Plus className="w-4 h-4" /> 发布活动
            </button>
          </form>

          {loading ? (
            <div className="h-36 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ) : promotions.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              当前权限范围暂无促销活动
            </div>
          ) : (
            <div className="space-y-3">
              {promotions.map((pr) => (
                <div
                  key={pr.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900 text-sm">
                      {pr.title} ·{' '}
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-brand-50 text-brand-700">
                        {pr.promo_type}
                      </span>
                    </div>
                    <div className="text-slate-500 mt-1">
                      有效期至：{formatDateTimeMY(pr.ends_at)} · 涵盖{' '}
                      {pr.promotion_items?.length || 0} 款商品
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          await togglePromotionActive(pr.id, !pr.is_active);
                          await load();
                        } catch (err) {
                          setError(err.message || '切换活动状态失败');
                        }
                      }}
                      className={`px-3 py-1 rounded-full font-semibold ${
                        pr.is_active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {pr.is_active ? '进行中' : '已暂停'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`确定要删除促销活动「${pr.title}」吗？`)) return;
                        setError('');
                        try {
                          await deletePromotion(pr.id);
                          await load();
                        } catch (err) {
                          setError(err.message || '删除活动失败');
                        }
                      }}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateVoucher}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card grid grid-cols-1 sm:grid-cols-6 gap-3 items-end text-xs"
          >
            <div>
              <label className="block font-semibold text-slate-700 mb-1">优惠码 *</label>
              <input
                type="text"
                required
                value={vCode}
                onChange={(e) => setVCode(e.target.value.toUpperCase())}
                placeholder="STORE20"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">标题 *</label>
              <input
                type="text"
                required
                value={vTitle}
                onChange={(e) => setVTitle(e.target.value)}
                placeholder="店铺专属满减券"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">券种规则</label>
              <select
                value={vCat}
                onChange={(e) => setVCat(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="discount">普通满减/折扣券</option>
                <option value="free_shipping">专属免运费券</option>
                <option value="first_order">新客首单立减券</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">折扣方式 / 面额</label>
              <div className="flex gap-1">
                <select
                  value={vType}
                  onChange={(e) => setVType(e.target.value)}
                  className="px-2 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="fixed">RM</option>
                  <option value="percent">%</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={vType === 'percent' ? 100 : undefined}
                  value={vVal}
                  disabled={vCat === 'free_shipping'}
                  onChange={(e) => setVVal(e.target.value)}
                  className="w-full px-2 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">最低消费 (RM)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={vMin}
                onChange={(e) => setVMin(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-brand-600 text-white font-semibold"
            >
              <Plus className="w-4 h-4" /> 发布优惠券
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">优惠码</th>
                  <th className="px-4 py-3">标题 / 券种</th>
                  <th className="px-4 py-3">门槛</th>
                  <th className="px-4 py-3">已用</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vouchers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      暂无专属优惠券
                    </td>
                  </tr>
                ) : (
                  vouchers.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3 font-mono font-bold text-brand-600">{v.code}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{v.title}</div>
                        <div className="text-[11px] text-slate-400">
                          {v.voucher_category === 'free_shipping'
                            ? '免运费券'
                            : v.discount_type === 'fixed'
                              ? `减 ${formatMYR(v.discount_value)}`
                              : `${v.discount_value}% OFF`}{' '}
                          · {v.scope_type || 'platform'}
                        </div>
                      </td>
                      <td className="px-4 py-3">满 {formatMYR(v.min_spend_myr)}</td>
                      <td className="px-4 py-3">
                        {v.used_count}
                        {v.usage_limit ? ` / ${v.usage_limit}` : ''}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`确定删除优惠券 ${v.code} 吗？`)) return;
                            setError('');
                            try {
                              await deleteVoucherAdmin(v.id);
                              await load();
                            } catch (err) {
                              setError(err.message || '删除优惠券失败');
                            }
                          }}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
