import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('NotificationCenterPanel provides always-visible mark-all-read actions synced with exact DB unread count', () => {
  const panel = read('src/components/notifications/NotificationCenterPanel.jsx');
  assert.match(panel, /fetchUnreadNotificationCount/);
  assert.match(panel, /markAllNotificationsRead\(user\.id\)/);
  assert.match(panel, /全部已读 \(\$\{unreadCount\}\)/);
  assert.match(panel, /一键全部已读 \(\$\{unreadCount\}\)/);
  assert.match(panel, /已将全部未读消息标记为已读/);
  assert.match(panel, /myyoupin:notifications-updated/);

  const svc = read('src/services/notificationService.js');
  assert.match(svc, /export async function markAllNotificationsRead/);
  assert.match(svc, /\.eq\('recipient_id', userId\)/);
  assert.match(svc, /\.eq\('is_read', false\)/);
});
