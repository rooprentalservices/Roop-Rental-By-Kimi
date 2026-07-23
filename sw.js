/* ============ Roop Rental Services — Service Worker v2 ============ */

const CACHE_VERSION = '2';
const CACHE_NAME = `roop-rental-v${CACHE_VERSION}`;
const STATIC_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

/* ---------- Install: cache static shell ---------- */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        STATIC_ASSETS.map(async (url) => {
          try {
            await cache.add(url);
          } catch (err) {
            console.warn('[SW] Failed to cache:', url, err.message);
          }
        })
      );
    })
  );
  self.skipWaiting();
});

/* ---------- Activate: clean old caches ---------- */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('roop-rental-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

/* ---------- Fetch strategies ---------- */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.protocol === 'chrome-extension:') return;

  // app.js: stale-while-revalidate
  if (url.pathname.endsWith('/app.js')) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // Static assets: cache first
  if (STATIC_ASSETS.some(a => url.pathname.endsWith(a.replace('./', '/')) || url.pathname === '/')) {
    event.respondWith(cacheFirstWithOfflineFallback(request));
    return;
  }

  // Everything else: network first
  event.respondWith(networkFirstWithCacheFallback(request));
});

/* ---------- Background Sync ---------- */
self.addEventListener('sync', (event) => {
  if (event.tag === 'save-rental') {
    event.waitUntil(processSyncQueue());
  }
});

/* ---------- Push Notifications ---------- */
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || 'Roop Rental', {
      body: data.body || 'New notification',
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: data.tag || 'default',
      requireInteraction: data.requireInteraction || false,
      data: data.data || {}
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.registration.scope) && 'focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});

/* ---------- Strategy Helpers ---------- */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const fetchPromise = fetch(request).then((response) => {
    if (response && response.status === 200) {
      cache.put(request, response.clone());
    }
    return response;
  }).catch(() => cached);
  return cached || fetchPromise;
}

async function cacheFirstWithOfflineFallback(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    if (request.mode === 'navigate') {
      const offline = await cache.match('./offline.html');
      if (offline) return offline;
    }
    throw err;
  }
}

async function networkFirstWithCacheFallback(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

async function processSyncQueue() {
  console.log('[SW] Processing sync queue...');
}
