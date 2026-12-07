import WalletCenterPanel from '../../components/wallet/WalletCenterPanel.jsx';

export default function MerchantWalletPage() {
  return (
    <WalletCenterPanel
      title="商家资金钱包与提现"
      subtitle="查看平台结算货款、钱包余额与冻结资金，支持提交银行提现申请与充值"
      mode="merchant"
    />
  );
}
