import { useAuth } from '../../contexts/AuthContext.jsx';
import WalletCenterPanel from '../../components/wallet/WalletCenterPanel.jsx';
import OrderFinancialsPanel from '../../components/finance/OrderFinancialsPanel.jsx';

export default function MerchantWalletPage() {
  const { merchantInfo } = useAuth();

  return (
    <div className="space-y-8">
      <WalletCenterPanel
        title="商家双钱包资金中心（进货钱包 & 卖货收益钱包）"
        subtitle="进货充值钱包仅限在选品库采购买进商品（不可提现）；卖货收益钱包独立核算订单货款并支持随时银行提现"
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
