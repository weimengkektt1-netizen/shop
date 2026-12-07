import { useAuth } from '../../contexts/AuthContext.jsx';
import WalletCenterPanel from '../../components/wallet/WalletCenterPanel.jsx';
import OrderFinancialsPanel from '../../components/finance/OrderFinancialsPanel.jsx';

export default function AgentFinancePage() {
  const { agentTeamInfo } = useAuth();

  return (
    <div className="space-y-8">
      <WalletCenterPanel
        title="代理团队佣金钱包与提现"
        subtitle="实时查看团队名下订单已结算与待结算代理佣金，支持直接提现至马来西亚银行账户"
        mode="merchant"
      />

      {agentTeamInfo?.id && (
        <div className="space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">团队订单分账与佣金明细</h3>
            <p className="text-xs text-slate-500">
              佣金比例由平台管理员配置，严格按真实付款与已送达订单独立核算，不含模拟销量
            </p>
          </div>
          <OrderFinancialsPanel role="agent_admin" agentTeamId={agentTeamInfo.id} />
        </div>
      )}
    </div>
  );
}
