import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_VAPID_PUBLIC_KEY,
  urlBase64ToUint8Array,
} from '../src/lib/pushUtils.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('VAPID public key decodes cleanly to a 65-byte uncompressed P-256 EC public key', () => {
  const bytes = urlBase64ToUint8Array(DEFAULT_VAPID_PUBLIC_KEY);
  assert.equal(bytes.length, 65);
  assert.equal(bytes[0], 4); // uncompressed P-256 point prefix 0x04
});

test('PWA manifest, service worker, icons, and index.html metadata are properly configured', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/icons/icon-192.png')));
  assert.ok(fs.existsSync(path.join(ROOT, 'public/icons/icon-512.png')));
  assert.ok(fs.existsSync(path.join(ROOT, 'public/icons/apple-touch-icon.png')));

  const sw = read('public/sw.js');
  assert.match(sw, /addEventListener\('push'/);
  assert.match(sw, /showNotification/);
  assert.match(sw, /addEventListener\('notificationclick'/);

  const html = read('index.html');
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /apple-touch-icon/);
  assert.match(html, /apple-mobile-web-app-capable/);
});

test('Migration 045 configures push_subscriptions, support/Q&A triggers, pg_net dispatch, and realtime', () => {
  const sql = read('supabase/migrations/045_pwa_web_push_and_support_notifications.sql');
  assert.match(sql, /create table if not exists public\.push_subscriptions/);
  assert.match(sql, /create or replace function public\.upsert_push_subscription/);
  assert.match(sql, /create or replace function public\.notify_on_support_message/);
  assert.match(sql, /create trigger trg_notify_support_message/);
  assert.match(sql, /create or replace function public\.notify_on_product_question/);
  assert.match(sql, /create trigger trg_notify_product_question/);
  assert.match(sql, /create trigger trg_dispatch_web_push_on_notification/);
  assert.match(sql, /net\.http_post/);
  assert.match(sql, /supabase_realtime add table public\.notifications/);

  // Ensure private_push_config starts empty in git (secrets configured only in Supabase)
  assert.match(sql, /insert into public\.private_push_config \(id\)\s+values \(1\)/);
  assert.equal(/webhook_secret\s*=\s*'[0-9a-f]{24,}'/i.test(sql), false);
});

test('send-web-push Edge Function and frontend Realtime/Sound/Settings UI are wired properly', () => {
  const fn = read('supabase/functions/send-web-push/index.ts');
  assert.match(fn, /npm:web-push/);
  assert.match(fn, /x-push-secret/);
  assert.match(fn, /action === 'test'/);
  assert.match(fn, /statusCode === 404 \|\| statusCode === 410/);

  const app = read('src/App.jsx');
  assert.match(app, /RealtimeNotificationHost/);

  const host = read('src/components/notifications/RealtimeNotificationHost.jsx');
  assert.match(host, /postgres_changes/);
  assert.match(host, /table: 'notifications'/);
  assert.match(host, /playNotificationChime/);
  assert.match(host, /registerAppServiceWorker/);

  const dashboard = read('src/components/layout/DashboardLayout.jsx');
  assert.match(dashboard, /PushNotificationSettingsCard/);
  assert.match(dashboard, /handleToggleSound/);

  const center = read('src/components/notifications/NotificationCenterPanel.jsx');
  assert.match(center, /<PushNotificationSettingsCard \/>/);
  assert.match(center, /\.eq\('recipient_id', user\.id\)/);
});
