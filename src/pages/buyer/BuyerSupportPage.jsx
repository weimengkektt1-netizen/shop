import { useState } from 'react';
import SupportChatPanel from '../../components/support/SupportChatPanel.jsx';
import MultiPartyChatPanel from '../../components/support/MultiPartyChatPanel.jsx';

export default function BuyerSupportPage() {
  const [tab, setTab] = useState('merchant');

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">站内客服与商家沟通中心</h2>
          <p className="text-xs text-slate-500">
            可联系平台官方客服或直接向入驻店铺商家发起图文咨询
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('merchant')}
            className={`px-3.5 py-1.5 rounded-lg transition ${
              tab === 'merchant' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            店铺商家与多方会话
          </button>
          <button
            type="button"
            onClick={() => setTab('platform')}
            className={`px-3.5 py-1.5 rounded-lg transition ${
              tab === 'platform' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            平台官方客服工单
          </button>
        </div>
      </div>

      {tab === 'merchant' ? (
        <MultiPartyChatPanel roleMode="buyer" />
      ) : (
        <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <SupportChatPanel compact={false} />
        </div>
      )}
    </div>
  );
}
