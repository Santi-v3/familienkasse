/* Service Worker: App-Dateien für unterwegs bereithalten, Mitteilungen anzeigen. */
const SHELL = 'fk-app-v1';
const LIBRARY = 'https://cdn.jsdelivr.net/npm/@supabase/';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

/* Immer zuerst das Netz (so kommen Updates sofort an), nach 4 Sekunden oder ohne
   Internet die zuletzt geladene Fassung. `no-cache` verhindert, dass nach einem
   Update alte und neue Dateien gemischt werden. */
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  const own = url.origin === location.origin && !/\.mp4$/.test(url.pathname);
  if (request.method !== 'GET' || !(own || request.url.startsWith(LIBRARY))) return;
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const saved = await cache.match(request, { ignoreSearch: own });
    if (saved && !own) return saved; // feste Version, ändert sich nie
    const network = fetch(own ? new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' }) : request).then((res) => {
      if (res.ok) e.waitUntil(cache.put(own ? url.origin + url.pathname : request, res.clone()));
      return res;
    });
    if (!saved) return network;
    const slow = new Promise((resolve) => { setTimeout(() => resolve(saved), 4000); });
    return Promise.race([network.catch(() => saved), slow]);
  })());
});

self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* leere Mitteilung */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Familienkasse', { body: m.body || 'Es gibt etwas Neues.', icon: 'icons/icon-192.png', lang: 'de' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('./'))));
});
