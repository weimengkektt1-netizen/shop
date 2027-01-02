import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { ANDROID_APK_DIRECT_URL, isAndroidMobileBrowser } from '../../lib/nativeApp.js';

const DISMISS_KEY = 'myyoupin_android_banner_dismissed_v1';

/**
 * Displays a compact, dismissible "Download Android App" banner ONLY on
 * Android mobile web browsers (automatically hidden on desktop and inside the native App).
 */
export default function AppDownloadBanner() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed || !isAndroidMobileBrowser()) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage restrictions
    }
  };

  return (
    <div className="md:hidden bg-gradient-to-r from-brand-600 via-brand-500 to-amber-500 text-white px-3 py-2 flex items-center justify-between gap-2 text-xs shadow-sm">
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4 text-white" />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="font-bold truncate">大马优品 Android App</div>
          <div className="text-[10px] text-white/90 truncate">
            一键存付款码 · 即时订单提醒 · 流畅购物
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <a
          href={ANDROID_APK_DIRECT_URL}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white text-brand-600 font-bold text-[11px] shadow-sm active:scale-95 transition"
        >
          <Download className="w-3 h-3" />
          立即下载
        </a>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="关闭下载提示"
          className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
