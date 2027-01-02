/* 大马优品 MYYouPin · PWA Service Worker (Web Push + Weak-Network Static Asset Cache) */

const STATIC_CACHE = 'myyoupin-static-v2';

function isCacheableStaticAsset(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname === '/android-version.json') return false;
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/favicon.svg' ||
    url.pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('myyoupin-static-') && k !== STATIC_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept Supabase APIs, auth, or third-party payment endpoints
  if (url.origin !== self.location.origin) return;

  // Hashed JS/CSS bundles and brand icons: Stale-While-Revalidate for instant weak-4G load
  if (isCacheableStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  // HTML page navigations: always Network-First so site updates appear immediately
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const offline = await caches.match('/offline.html');
        if (offline) return offline;
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      })
    );
  }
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
