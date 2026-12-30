import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  BellOff,
  CheckCircle2,
  Download,
  Send,
  Smartphone,
  Volume2,
  VolumeX,
  AlertCircle,
} from 'lucide-react';
import {
  isNotificationSoundEnabled,
  playNotificationChime,
  setNotificationSoundEnabled,
} from '../../lib/notificationSound.js';
import {
  disableWebPushNotifications,
  enableWebPushNotifications,
  getActivePushSubscription,
  getPushEnvironmentInfo,
  sendTestWebPushNotification,
} from '../../services/pushNotificationService.js';

export default function PushNotificationSettingsCard({ compact = false, onDismiss }) {
  const [env, setEnv] = useState(() => getPushEnvironmentInfo());
  const [subscribed, setSubscribed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [installPrompt, setInstallPrompt] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const refreshState = useCallback(async () => {
    setEnv(getPushEnvironmentInfo());
    const sub = await getActivePushSubscription();
    setSubscribed(Boolean(sub));
    setChecking(false);
  }, []);

  useEffect(() => {
    refreshState();
    const onPushChanged = () => refreshState();
    const onSoundChanged = (e) => {
      setSoundEnabled(Boolean(e?.detail?.enabled ?? isNotificationSoundEnabled()));
    };
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    window.addEventListener('myyoupin:push-status-changed', onPushChanged);
    window.addEventListener('myyoupin:sound-setting-changed', onSoundChanged);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => {
      window.removeEventListener('myyoupin:push-status-changed', onPushChanged);
      window.removeEventListener('myyoupin:sound-setting-changed', onSoundChanged);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, [refreshState]);

  const handleEnablePush = async () => {
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await enableWebPushNotifications();
      playNotificationChime('order', { force: true });
      setFeedback('已开启手机推送通知！新订单和买家店铺咨询将即时弹到您的手机锁屏。');
      await refreshState();
    } catch (err) {
      setError(err.message || '开启手机推送失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await disableWebPushNotifications();
      setFeedback('已关闭本设备的手机锁屏推送（站内消息仍正常记录）。');
      await refreshState();
    } catch (err) {
      setError(err.message || '关闭推送失败');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    setError('');
    setFeedback('');
    try {
      const res = await sendTestWebPushNotification();
      playNotificationChime('order', { force: true });
      if ((res?.sent || 0) > 0) {
        setFeedback(`测试推送已发出（成功送达 ${res.sent} 台设备），请留意手机通知栏！`);
      } else {
        setError('当前账号尚未检测到有效订阅设备，请先点击「开启手机推送」。');
      }
    } catch (err) {
      setError(err.message || '发送测试推送失败');
    } finally {
      setTesting(false);
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setNotificationSoundEnabled(next);
    setSoundEnabled(next);
    if (next) {
      playNotificationChime('order', { force: true });
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      setInstallPrompt(null);
    } catch {
      // ignore cancelled prompt
    }
  };

  // Compact banner in DashboardLayout: hide once push is already active
  if (compact) {
    if (checking || subscribed) return null;
    return (
      <div className="mb-4 rounded-2xl border border-brand-200 bg-gradient-to-r from-brand-50 via-amber-50/70 to-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-brand-500 text-white flex items-center justify-center shrink-0 mt-0.5">
            <BellRing className="w-4 h-4" />
          </div>
          <div className="text-xs leading-relaxed">
            <div className="font-bold text-slate-900">
              开启手机锁屏推送通知，新订单与买家咨询不漏单
            </div>
            <div className="text-slate-600">
              {env.needsIOSHomeScreen
                ? 'iPhone 请先点底部「分享 → 添加到主屏幕」，再从桌面图标打开即可一键开启锁屏推送。'
                : '开启后即使关闭网页或锁屏，手机顶部也会即时弹出新订单与买家咨询提醒，同时支持叮咚提示音。'}
            </div>
            {error && <div className="text-rose-600 font-medium mt-1">{error}</div>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" /> 安装到桌面
            </button>
          )}
          {!env.needsIOSHomeScreen && (
            <button
              type="button"
              disabled={busy}
              onClick={handleEnablePush}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
            >
              <BellRing className="w-3.5 h-3.5" />
              {busy ? '开启中...' : '立即开启推送'}
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-700"
            >
              稍后
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              subscribed ? 'bg-emerald-100 text-emerald-600' : 'bg-brand-100 text-brand-600'
            }`}
          >
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900">手机锁屏推送（PWA）与实时提示音</h2>
              {!checking && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    subscribed
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {subscribed ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" /> 已开启推送
                    </>
                  ) : (
                    '未开启推送'
                  )}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              当有买家下单或询问店铺客服/商品问答时，立即在手机通知栏弹窗并播放叮咚提示音。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition"
            >
              <Download className="w-3.5 h-3.5" /> 安装到手机桌面
            </button>
          )}
          {subscribed ? (
            <>
              <button
                type="button"
                disabled={testing}
                onClick={handleSendTest}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {testing ? '发送中...' : '发送测试推送'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDisablePush}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-xs font-semibold text-slate-600 transition disabled:opacity-50"
              >
                <BellOff className="w-3.5 h-3.5" /> 关闭本机推送
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy || env.needsIOSHomeScreen}
              onClick={handleEnablePush}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
            >
              <BellRing className="w-3.5 h-3.5" />
              {busy ? '开启中...' : '开启手机推送通知'}
            </button>
          )}
        </div>
      </div>

      {/* Sound controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
        <div className="flex items-center gap-2 text-xs text-slate-700">
          {soundEnabled ? (
            <Volume2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
          )}
          <span className="font-semibold">
            后台实时提示音：{soundEnabled ? '已开启' : '已静音'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => playNotificationChime('order', { force: true })}
            className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
          >
            试听新订单音
          </button>
          <button
            type="button"
            onClick={() => playNotificationChime('support', { force: true })}
            className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
          >
            试听客服咨询音
          </button>
          <button
            type="button"
            onClick={handleToggleSound}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              soundEnabled
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
            }`}
          >
            {soundEnabled ? '静音' : '开启提示音'}
          </button>
        </div>
      </div>

      {/* iPhone Safari Home Screen guide */}
      {env.needsIOSHomeScreen && (
        <div className="rounded-xl bg-sky-50 border border-sky-200 p-3.5 text-xs text-sky-900 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-sky-600 shrink-0" />
            iPhone / iPad 开启锁屏推送两步设置
          </div>
          <p className="text-sky-800 leading-relaxed">
            1. 点击 Safari 底部中间的 <strong>「分享」</strong> 图标（带向上箭头方块），选择{' '}
            <strong>「添加到主屏幕」</strong>；
            <br />
            2. 返回手机桌面，点击刚生成的 <strong>「大马优品」</strong> 图标打开并再次点击上方{' '}
            <strong>「开启手机推送通知」</strong> 即可接收锁屏弹窗。
          </p>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-700 font-medium">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}
    </div>
  );
}
