import { useAuth } from '../../contexts/AuthContext.jsx';
import WalletCenterPanel from '../../components/wallet/WalletCenterPanel.jsx';
import OrderFinancialsPanel from '../../components/finance/OrderFinancialsPanel.jsx';

export default function MerchantWalletPage() {
  const { merchantInfo } = useAuth();

  return (
    <div className="space-y-8">
      <WalletCenterPanel
        title="商家资金钱包与提现"
        subtitle="查看平台结算货款、钱包余额与冻结资金，支持提交银行提现申请与充值"
        mode="merchant"
      />

      {merchantInfo?.id && (
        <div className="space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">本店订单分账与货款结算明细</h3>
            <p className="text-xs text-slate-500">
              每笔真实成交订单独立记录总额、平台佣金、代理佣金与商家净收入，买家确认收货或平台结算后自动入账钱包
            </p>
          </div>
          <OrderFinancialsPanel role="merchant" merchantId={merchantInfo.id} />
        </div>
      )}
    </div>
  );
}
