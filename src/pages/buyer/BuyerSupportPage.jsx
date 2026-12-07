import SupportChatPanel from '../../components/support/SupportChatPanel.jsx';

export default function BuyerSupportPage() {
  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">站内客服中心</h2>
        <p className="text-xs text-slate-500">
          向平台管理员咨询订单、物流、付款或售后服务，支持实时接收客服回复
        </p>
      </div>
      <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-card">
        <SupportChatPanel compact={false} />
      </div>
    </div>
  );
}
