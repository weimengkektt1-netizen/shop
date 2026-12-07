import PromotionsManagePanel from '../../components/promotions/PromotionsManagePanel.jsx';

export default function MerchantPromotionsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">店铺促销活动与专属优惠券</h2>
        <p className="text-xs text-slate-500">
          设置本店限时闪购活动价，或发布仅限本店商品核销的折扣券、免邮券与首单券
        </p>
      </div>
      <PromotionsManagePanel roleMode="merchant" />
    </div>
  );
}
