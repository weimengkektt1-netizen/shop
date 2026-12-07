import PromotionsManagePanel from '../../components/promotions/PromotionsManagePanel.jsx';

export default function AgentPromotionsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">团队促销活动与团队优惠券</h2>
        <p className="text-xs text-slate-500">
          为旗下团队所属商家统一设置限时闪购活动及代理团队专属优惠券
        </p>
      </div>
      <PromotionsManagePanel roleMode="agent_admin" />
    </div>
  );
}
