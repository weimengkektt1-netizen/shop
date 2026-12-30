import { assertSupabaseConfigured, supabase } from '../lib/supabase.js';
import {
  DEFAULT_VAPID_PUBLIC_KEY,
  detectDeviceLabel,
  getPushEnvironmentInfo,
  urlBase64ToUint8Array,
} from '../lib/pushUtils.js';

export {
  DEFAULT_VAPID_PUBLIC_KEY,
  detectDeviceLabel,
  getPushEnvironmentInfo,
  urlBase64ToUint8Array,
};

export async function registerAppServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return reg;
  } catch (err) {
    console.warn('注册 PWA Service Worker 失败:', err);
    return null;
  }
}

export async function getActivePushSubscription() {
  const env = getPushEnvironmentInfo();
  if (!env.supported) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/') || (await registerAppServiceWorker());
    if (!reg?.pushManager) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

async function resolveVapidPublicKey() {
  const fromEnv = import.meta.env?.VITE_VAPID_PUBLIC_KEY?.trim();
  if (fromEnv) return fromEnv;
  if (supabase) {
    try {
      const { data } = await supabase.rpc('get_web_push_public_key');
      if (typeof data === 'string' && data.trim().length > 20) {
        return data.trim();
      }
    } catch {
      // fallback to bundled public key
    }
  }
  return DEFAULT_VAPID_PUBLIC_KEY;
}

export async function enableWebPushNotifications() {
  const client = assertSupabaseConfigured();
  const env = getPushEnvironmentInfo();

  if (env.needsIOSHomeScreen) {
    throw new Error('iPhone/iPad 请先点击底部「分享 → 添加到主屏幕」，再从桌面图标打开即可开启锁屏推送。');
  }
  if (!env.supported) {
    throw new Error('当前浏览器暂不支持手机锁屏推送，请使用最新版 Chrome、Edge 或 Safari（添加到主屏幕）。');
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    throw new Error('浏览器通知权限被拒绝，请在手机系统或浏览器网站设置中允许「myyoupin.com」发送通知。');
  }

  const reg = (await registerAppServiceWorker()) || (await navigator.serviceWorker.ready);
  if (!reg?.pushManager) {
    throw new Error('Service Worker 尚未就绪，请刷新页面后重试。');
  }

  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    const vapidKey = await resolveVapidPublicKey();
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey),
    });
  }

  const json = subscription.toJSON();
  const endpoint = json.endpoint || subscription.endpoint;
  const p256dh = json.keys?.p256dh || '';
  const auth = json.keys?.auth || '';
  if (!endpoint || !p256dh || !auth) {
    throw new Error('未能获取有效的推送密钥，请刷新后重试。');
  }

  const { data, error } = await client.rpc('upsert_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: navigator.userAgent || '',
    p_device_label: detectDeviceLabel(),
  });
  if (error) throw error;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('myyoupin:push-status-changed', { detail: { enabled: true } }));
  }
  return { subscription, record: data };
}

export async function disableWebPushNotifications() {
  const client = assertSupabaseConfigured();
  const sub = await getActivePushSubscription();
  if (sub) {
    const endpoint = sub.endpoint;
    try {
      await client.rpc('remove_push_subscription', { p_endpoint: endpoint });
    } catch {
      // continue browser unsubscribe
    }
    try {
      await sub.unsubscribe();
    } catch {
      // ignore browser unsubscribe errors
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('myyoupin:push-status-changed', { detail: { enabled: false } }));
  }
}

export async function syncExistingPushSubscriptionIfGranted() {
  if (!supabase) return false;
  const env = getPushEnvironmentInfo();
  if (!env.supported || env.permission !== 'granted') return false;
  try {
    const sub = await getActivePushSubscription();
    if (!sub) return false;
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;
    await supabase.rpc('upsert_push_subscription', {
      p_endpoint: json.endpoint,
      p_p256dh: json.keys.p256dh,
      p_auth: json.keys.auth,
      p_user_agent: navigator.userAgent || '',
      p_device_label: detectDeviceLabel(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function sendTestWebPushNotification() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.functions.invoke('send-web-push', {
    body: { action: 'test' },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}
