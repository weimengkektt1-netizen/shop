import { useEffect, useState } from 'react';
import { Percent } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import WalletCenterPanel from '../../components/wallet/WalletCenterPanel.jsx';
import OrderFinancialsPanel from '../../components/finance/OrderFinancialsPanel.jsx';

export default function AgentFinancePage() {
  const { agentTeamInfo } = useAuth();
  const [commissionRule, setCommissionRule] = useState(null);

  useEffect(() => {
    if (!supabase || !agentTeamInfo?.id) return;
    supabase
      .from('commission_rules')
      .select('*')
      .eq('is_active', true)
      .or(`agent_team_id.eq.${agentTeamInfo.id},scope_type.eq.global`)
      .then(({ data }) => {
        const list = data || [];
        const teamRule = list.find((r) => r.agent_team_id === agentTeamInfo.id);
        const globalRule = list.find((r) => r.scope_type === 'global');
        setCommissionRule(teamRule || globalRule || null);
      })
      .catch(() => {});
  }, [agentTeamInfo?.id]);

  return (
    <div className="space-y-8">
      {commissionRule && (
        <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
          <div className="flex items-center gap-2 font-bold">
            <Percent className="w-4 h-4 text-indigo-600" />
            当前生效分佣规则（{commissionRule.scope_type === 'agent_team' ? '本团队专属' : '平台默认'}）
          </div>
          <div className="flex items-center gap-4">
            <span>
              代理佣金比例：<strong>{Number(commissionRule.agent_commission_pct || 0)}%</strong>
            </span>
            <span>
              平台抽佣比例：<strong>{Number(commissionRule.platform_commission_pct || 0)}%</strong>
            </span>
          </div>
        </div>
      )}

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
