// Service Worker: (1) zeigt eingehende Web-Push-Nachrichten an, (2) macht
// die App als PWA installierbar (Samsung Internet/Chrome verlangen dafür
// einen registrierten "fetch"-Handler) und (3) zeigt bei fehlender
// Verbindung eine freundliche Offline-Seite statt des Browser-Fehlers.
// Kein Offline-Caching der eigentlichen App-Daten - die sollen immer
// aktuell vom Server kommen.
const OFFLINE_CACHE = 'servicebuch-offline-v2';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(OFFLINE_CACHE).then((cache) => cache.add(OFFLINE_URL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;

  event.respondWith(
    fetch(event.request).catch(() => caches.match(OFFLINE_URL))
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'Servicebuch', body: event.data.text() };
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'Servicebuch', {
      body: payload.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: payload.url || '/dashboard' },
    })
  );
});

// Tipp auf die Mitteilung: Ist die App schon offen (Tab oder installierte PWA),
// wird dieses Fenster nach vorn geholt und direkt zur passenden Seite
// geführt - sonst öffnet sich die App an dieser Adresse. Vorher wurde immer
// nur ein neues Fenster geöffnet, das nicht zuverlässig an der Zielseite landete.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/dashboard', self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        try {
          await client.focus();
          if ('navigate' in client) await client.navigate(target);
          else client.postMessage({ type: 'navigate', url: target });
          return;
        } catch {
          // Fenster nicht steuerbar - nächstes versuchen bzw. neu öffnen
        }
      }
      await clients.openWindow(target);
    })()
  );
});
