/* global self, URL */
/* FinMate Web Push worker (D21). Payloads are generic `{ title, body, url }` by design:
 * no amounts or record details ever reach the push service (API §16.4). */

// Control already-open tabs right away so notification clicks can navigate them.
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title = typeof payload.title === 'string' ? payload.title : 'FinMate';
  const body =
    typeof payload.body === 'string' ? payload.body : 'Bạn có thông báo mới trong FinMate.';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/favicon-64.png',
      badge: '/favicon-64.png',
      data: { url: typeof payload.url === 'string' ? payload.url : '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only ever open FinMate itself, whatever the payload says.
  let target;
  try {
    target = new URL(event.notification.data?.url ?? '/', self.location.origin);
  } catch {
    target = new URL('/', self.location.origin);
  }
  if (target.origin !== self.location.origin) target = new URL('/', self.location.origin);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => new URL(client.url).origin === target.origin);
      if (!open) return self.clients.openWindow(target.href);
      return open
        .focus()
        .then((client) => client.navigate(target.href))
        .catch(() => self.clients.openWindow(target.href));
    }),
  );
});
