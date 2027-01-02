import { useEffect, useState } from 'react';
import { Headphones, X } from 'lucide-react';
import SupportChatPanel from './SupportChatPanel.jsx';

export function openSupportChatWidget() {
  window.dispatchEvent(new CustomEvent('open-support-chat'));
}

export default function SupportChatWidget() {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener('open-support-chat', handler);
    return () => window.removeEventListener('open-support-chat', handler);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onAndroidBack = (e) => {
      e.preventDefault();
      setOpen(false);
    };
    window.addEventListener('myyoupin:android-back', onAndroidBack);
    return () => window.removeEventListener('myyoupin:android-back', onAndroidBack);
  }, [open]);

  return (
    <div className="fixed bottom-20 md:bottom-5 right-4 md:right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <div
          data-no-pull-refresh="true"
          role="dialog"
          aria-label="大马优品在线客服"
          className="w-[92vw] sm:w-[370px] bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-2"
        >
          <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-brand-500 flex items-center justify-center">
                <Headphones className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="text-xs font-bold leading-tight">大马优品 · 在线客服</div>
                <div className="text-[10px] text-slate-300">官方管理员在线为您解答</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
              aria-label="关闭客服窗口"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <SupportChatPanel compact onUnreadChange={setUnreadCount} />
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="support-chat-fab relative inline-flex items-center gap-2 px-4 py-3 rounded-full bg-slate-900 hover:bg-brand-600 text-white text-xs font-semibold shadow-lg transition-all"
      >
        <Headphones className="w-4 h-4" />
        <span>联系客服</span>
        {unreadCount > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-brand-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
