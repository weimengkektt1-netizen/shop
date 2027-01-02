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
import {
  areNativeNotificationsEnabled,
  getNativeAppVersion,
  isAndroidFcmConfigured,
  isNativeAndroidApp,
  nativeShowNotification,
  openNativeNotificationSettings,
  requestNativeNotificationPermission,
} from '../../lib/nativeApp.js';

export default function PushNotificationSettingsCard({ compact = false, onDismiss }) {
  const isAndroidNative = isNativeAndroidApp();
  const androidFcmReady = isAndroidNative ? isAndroidFcmConfigured() : false;
  const [env, setEnv] = useState(() => getPushEnvironmentInfo());
  const [subscribed, setSubscribed] = useState(false);
  const [nativeNotifEnabled, setNativeNotifEnabled] = useState(() =>
    isAndroidNative ? areNativeNotificationsEnabled() : false
  );
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [installPrompt, setInstallPrompt] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const refreshState = useCallback(async () => {
    if (isAndroidNative) {
      setNativeNotifEnabled(areNativeNotificationsEnabled());
      setChecking(false);
      return;
    }
    setEnv(getPushEnvironmentInfo());
    const sub = await getActivePushSubscription();
    setSubscribed(Boolean(sub));
    setChecking(false);
  }, [isAndroidNative]);

  useEffect(() => {
    refreshState();
    const onPushChanged = () => refreshState();
    const onNativePermChanged = (e) => {
      const granted = Boolean(e?.detail?.granted ?? areNativeNotificationsEnabled());
      setNativeNotifEnabled(granted);
      if (granted) {
        setFeedback('已开启 Android 系统通知权限！新订单与买家咨询将实时弹到手机通知栏。');
        setError('');
      }
    };
    const onSoundChanged = (e) => {
      setSoundEnabled(Boolean(e?.detail?.enabled ?? isNotificationSoundEnabled()));
    };
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && isAndroidNative) {
        setNativeNotifEnabled(areNativeNotificationsEnabled());
      }
    };

    window.addEventListener('myyoupin:push-status-changed', onPushChanged);
    window.addEventListener('myyoupin:native-notification-permission', onNativePermChanged);
    window.addEventListener('myyoupin:sound-setting-changed', onSoundChanged);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('myyoupin:push-status-changed', onPushChanged);
      window.removeEventListener('myyoupin:native-notification-permission', onNativePermChanged);
      window.removeEventListener('myyoupin:sound-setting-changed', onSoundChanged);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshState, isAndroidNative]);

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

  const handleRequestAndroidNotif = () => {
    setError('');
    setFeedback('');
    const ok = requestNativeNotificationPermission();
    if (!ok) {
      openNativeNotificationSettings();
    }
  };

  const handleSendAndroidTestNotif = async () => {
    setError('');
    setFeedback('');
    playNotificationChime('order', { force: true });
    if (androidFcmReady) {
      setTesting(true);
      try {
        const res = await sendTestWebPushNotification();
        if ((res?.sent || 0) > 0) {
          setFeedback(`云端 FCM 离线推送测试已发出（送达 ${res.sent} 台设备），请查看顶部通知栏！`);
          return;
        }
        // Fallback to local notification with helpful diagnostic
        nativeShowNotification(
          '大马优品 · 本地通知测试成功',
          '云端 FCM 尚未检测到本机 Token，请重新登录后再试一次离线推送测试。',
          '/notifications'
        );
        setFeedback(
          res?.fcm_configured === false
            ? '本地通知已弹出；Supabase 端尚未配置 FCM_SERVICE_ACCOUNT_JSON，暂未发出云端推送。'
            : '本地通知已弹出；如刚安装新版 App，请退出重新登录账号以同步 FCM 设备 Token。'
        );
        return;
      } catch (err) {
        setError(err.message || '云端 FCM 测试推送发送失败，请检查 Supabase Edge Function 配置。');
        return;
      } finally {
        setTesting(false);
      }
    }
    const sent = nativeShowNotification(
      '大马优品 · 通知测试成功',
      '您的 Android App 系统通知与提示音已正常工作，新订单与消息将实时送达！',
      '/notifications'
    );
    if (sent) {
      setFeedback('已向手机通知栏发送测试提醒，请下拉顶部通知栏查看！');
    } else {
      setError('尚未获得系统通知权限，请先点击「开启系统通知」。');
    }
  };

  // Dedicated native Android App UI (never tells Android App users to switch to Chrome/PWA)
  if (isAndroidNative) {
    const appVer = getNativeAppVersion();
    if (compact) {
      if (checking || nativeNotifEnabled) return null;
      return (
        <div className="mb-4 rounded-2xl border border-brand-200 bg-gradient-to-r from-brand-50 via-amber-50/70 to-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand-500 text-white flex items-center justify-center shrink-0 mt-0.5">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="text-xs leading-relaxed">
              <div className="font-bold text-slate-900">
                开启 Android 系统通知，新订单与买家消息不错过
              </div>
              <div className="text-slate-600">
                允许大马优品 App 发送系统通知后，新订单、钱包审核与聊天消息会实时弹到手机顶部通知栏。
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRequestAndroidNotif}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
            >
              <BellRing className="w-3.5 h-3.5" />
              开启系统通知
            </button>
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
                nativeNotifEnabled ? 'bg-emerald-100 text-emerald-600' : 'bg-brand-100 text-brand-600'
              }`}
            >
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-slate-900">
                  大马优品 Android App 系统通知与实时提示音
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    nativeNotifEnabled
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {nativeNotifEnabled ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" /> 已开启系统通知
                    </>
                  ) : (
                    '未开启系统通知'
                  )}
                </span>
                {androidFcmReady && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                    <CheckCircle2 className="w-3 h-3" /> 离线/杀后台推送已就绪（FCM）
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                当前运行于大马优品 Android 客户端{appVer ? ` v${appVer}` : ''}，
                {androidFcmReady
                  ? '已接入 Firebase 云推送，即使关闭后台也能接收新订单与客服提醒。'
                  : '实时订单与客服提醒将直接推送至手机通知栏。'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {nativeNotifEnabled ? (
              <>
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleSendAndroidTestNotif}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white text-xs font-semibold transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testing ? '发送中...' : androidFcmReady ? '测试云端离线推送' : '发送测试通知'}
                </button>
                <button
                  type="button"
                  onClick={() => openNativeNotificationSettings()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 transition"
                >
                  系统通知设置
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleRequestAndroidNotif}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
              >
                <BellRing className="w-3.5 h-3.5" />
                开启系统通知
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
