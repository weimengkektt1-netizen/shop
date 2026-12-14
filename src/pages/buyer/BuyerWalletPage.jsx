import WalletCenterPanel from '../../components/wallet/WalletCenterPanel.jsx';

export default function BuyerWalletPage() {
  return (
    <WalletCenterPanel
      title="我的大马优品钱包"
      subtitle="支持在线申请钱包充值、查看消费与退款账单明细、结账一键使用钱包余额支付"
      mode="buyer"
    />
  );
}
