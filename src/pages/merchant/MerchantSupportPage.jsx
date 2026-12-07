import MultiPartyChatPanel from '../../components/support/MultiPartyChatPanel.jsx';

export default function MerchantSupportPage() {
  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h2 className="text-lg font-bold text-slate-900">店铺客服与代理协作沟通</h2>
        <p className="text-xs text-slate-500">
          回复买家的商品/订单咨询，或向所属代理团队负责人发起运营协作消息（支持发送图片）
        </p>
      </div>
      <MultiPartyChatPanel roleMode="merchant" />
    </div>
  );
}
