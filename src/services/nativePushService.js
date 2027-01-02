import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import {
  getNativeAppVersion,
  isAndroidFcmConfigured,
  isNativeAndroidApp,
  parseDeepLinkPath,
} from '../lib/nativeApp.js';

let initializedForUserId = null;
let listenerCleanups = [];

/**
 * Registers Firebase Cloud Messaging (FCM) push notifications when running inside
 * the MYYouPin Android app and syncs the device token to Supabase `android_push_tokens`.
 *
 * CRITICAL GUARD: `@capacitor/push-notifications` calls `FirebaseMessaging.getInstance()`
 * without a try/catch on Android, which throws an uncaught IllegalStateException if
 * `google-services.json` was not bundled into the APK. We MUST verify `isAndroidFcmConfigured()`
 * before ever invoking `PushNotifications.register()`.
 */
export async function syncAndroidFcmPush(userId, onNavigate) {
  if (!isNativeAndroidApp() || !isSupabaseConfigured || !supabase || !userId) {
    return { registered: false, reason: 'not_applicable' };
  }
  if (!isAndroidFcmConfigured()) {
    return { registered: false, reason: 'fcm_not_configured' };
  }
  if (initializedForUserId === userId) {
    return { registered: true, reason: 'already_registered' };
  }

  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');

    for (const cleanup of listenerCleanups) {
      try {
        await cleanup?.remove?.();
      } catch {
        // ignore
      }
    }
    listenerCleanups = [];

    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') {
      return { registered: false, reason: 'permission_denied' };
    }

    const regHandle = await PushNotifications.addListener('registration', async (token) => {
      const fcmToken = String(token?.value || '').trim();
      if (!fcmToken) return;
      try {
        await supabase.rpc('upsert_android_push_token', {
          p_token: fcmToken,
          p_device_label: 'MYYouPin Android App',
          p_app_version: getNativeAppVersion() || '1.2.1',
        });
        initializedForUserId = userId;
      } catch {
        // Migration 053 may not yet be applied; keep non-blocking
      }
    });
    listenerCleanups.push(regHandle);

    const errHandle = await PushNotifications.addListener('registrationError', () => {
      // Non-blocking registration error
    });
    listenerCleanups.push(errHandle);

    const actionHandle = await PushNotifications.addListener(
      'pushNotificationActionPerformed',
      (notification) => {
        const rawLink =
          notification?.notification?.data?.link_url ||
          notification?.notification?.data?.url ||
          '/notifications';
        const target = parseDeepLinkPath(rawLink) || '/notifications';
        if (typeof onNavigate === 'function') {
          onNavigate(target);
        }
      }
    );
    listenerCleanups.push(actionHandle);

    await PushNotifications.register();
    return { registered: true, reason: 'ok' };
  } catch {
    return { registered: false, reason: 'plugin_unavailable' };
  }
}

export async function teardownAndroidFcmPush() {
  initializedForUserId = null;
  for (const cleanup of listenerCleanups) {
    try {
      await cleanup?.remove?.();
    } catch {
      // ignore
    }
  }
  listenerCleanups = [];
}
