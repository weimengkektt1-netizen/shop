/* 大马优品 MYYouPin · PWA Service Worker (Web Push Notifications) */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: '大马优品新通知',
      body: event.data ? event.data.text() : '您有一条新的店铺消息，请点击查看。',
    };
  }

  const title = payload.title || '大马优品 MYYouPin';
  const body = payload.body || '您有一条新的订单或买家咨询消息，请点击查看。';
  const linkUrl = payload.link_url || '/merchant/notifications';
  const tag = payload.notification_id
    ? `myyoupin-${payload.notification_id}`
    : `myyoupin-${payload.category || 'notice'}-${Date.now()}`;

  const options = {
    body,
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/icon-192.png',
    tag,
    renotify: true,
    requireInteraction: payload.category === 'order' || payload.category === 'support',
    vibrate: [200, 100, 200],
    data: {
      url: linkUrl,
      category: payload.category || 'system',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = event.notification?.data?.url || '/';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if ('navigate' in client) {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
