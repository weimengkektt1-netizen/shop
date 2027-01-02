import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Migration 053 updates dispatch_web_push_on_notification to fire for Android-only FCM tokens too', () => {
  const sql = read('supabase/migrations/053_android_fcm_push_tokens.sql');
  assert.match(sql, /create table if not exists public\.android_push_tokens/i);
  assert.match(sql, /create or replace function public\.upsert_android_push_token/i);
  assert.match(sql, /create or replace function public\.dispatch_web_push_on_notification/i);
  assert.match(sql, /from public\.push_subscriptions[\s\S]*or exists[\s\S]*from public\.android_push_tokens/i);
  assert.match(sql, /perform net\.http_post/i);
});

test('send-web-push Edge Function supports standalone FCM dispatch without requiring VAPID keys', () => {
  const fn = read('supabase/functions/send-web-push/index.ts');
  assert.match(fn, /const hasWebPushVapid = Boolean\(vapidPublicKey && vapidPrivateKey\)/);
  assert.match(fn, /const hasFcmConfig = Boolean\(fcmServiceAccountJson\.trim\(\)\)/);
  assert.match(fn, /\(!hasWebPushVapid && !hasFcmConfig\)/);
  assert.match(fn, /if \(hasWebPushVapid\) \{\s*webpush\.setVapidDetails/);
  assert.match(fn, /channel_id:\s*'myyoupin_alerts'/);
  assert.match(fn, /fcm_configured:\s*hasFcmConfig/);
  assert.match(fn, /android_tokens:\s*fcmRows\.length/);
});

test('AndroidManifest, MainActivity, NativeAppBridge, and PushNotificationSettingsCard wire FCM end-to-end safely', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /com\.google\.firebase\.messaging\.default_notification_channel_id/);
  assert.match(manifest, /android:value="myyoupin_alerts"/);

  const bridge = read('src/components/common/NativeAppBridge.jsx');
  assert.match(bridge, /myyoupin:native-notification-permission/);
  assert.match(bridge, /syncAndroidFcmPush/);

  const card = read('src/components/notifications/PushNotificationSettingsCard.jsx');
  assert.match(card, /isAndroidFcmConfigured/);
  assert.match(card, /离线\/杀后台推送已就绪（FCM）/);
  assert.match(card, /测试云端离线推送/);
});

test('GitHub Actions Android APK workflow validates ANDROID_GOOGLE_SERVICES_JSON for com.myyoupin.app', () => {
  const wf = read('.github/workflows/build-android-apk.yml');
  assert.match(wf, /ANDROID_GOOGLE_SERVICES_JSON/);
  assert.match(wf, /Buffer\.from\(raw,\s*"base64"\)/);
  assert.match(wf, /package_name === "com\.myyoupin\.app"/);
  assert.match(wf, /android\/app\/google-services\.json/);
});
