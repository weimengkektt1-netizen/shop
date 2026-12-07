import MultiPartyChatPanel from '../../components/support/MultiPartyChatPanel.jsx';

export default function AgentSupportPage() {
  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h2 className="text-lg font-bold text-slate-900">团队沟通与平台总部协作</h2>
        <p className="text-xs text-slate-500">
          处理旗下商家的团队咨询，或直接联系平台超级管理员协调运营事宜（支持图片附件）
        </p>
      </div>
      <MultiPartyChatPanel roleMode="agent_admin" />
    </div>
  );
}
