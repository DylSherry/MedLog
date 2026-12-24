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
    return app ? app.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
