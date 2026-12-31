// Shows a reminder when the server sends one. Loaded by the service worker.
self.addEventListener('push', (e) => {
  let n = {};
  try { n = e.data.json().notification ?? {}; } catch { /* still shows something, because iPhone requires it */ }
  e.waitUntil(self.registration.showNotification(n.title ?? 'MedLog', { body: n.body ?? 'Open MedLog to see what is due.', tag: n.tag, icon: 'icon-192.png', lang: 'en' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((c) => {
    const app = c.find((x) => x.url.startsWith(self.registration.scope));
    const what = (e.notification.tag ?? '').split('-')[0]; // dose, stock or buy
    if (!app) return self.clients.openWindow(`${self.registration.scope}#${what}`);
    app.postMessage({ open: what });
    return app.focus();
  }));
});
