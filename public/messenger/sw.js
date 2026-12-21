/* Momi Messenger — Dedicated Service Worker (scoped strictly to /messenger/) */
const MESSENGER_CACHE = 'momicore-messenger-shell-v1';
const MESSENGER_ASSETS = [
  '/messenger-manifest.webmanifest',
  '/messenger-pwa-192x192.png',
  '/messenger-pwa-512x512.png',
  '/messenger-pwa-maskable-512x512.png',
  '/messenger-apple-touch-icon.png',
  '/messenger-favicon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(MESSENGER_CACHE)
      .then(cache => cache.addAll(MESSENGER_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key.startsWith('momicore-messenger-') && key !== MESSENGER_CACHE)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept API, Supabase, auth, realtime, uploads, or media streams
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/storage/') ||
    url.pathname.startsWith('/rest/') ||
    url.pathname.startsWith('/realtime/') ||
    url.hostname.endsWith('.supabase.co') ||
    req.destination === 'video' ||
    req.destination === 'audio' ||
    /\.(?:mp4|webm|mov|m4v|mkv|avi|wmv|flv|f4v|ogv|3gp|3g2|m3u8|ts|mts|m2ts|mpg|mpeg|mp3|wav|ogg|m4a)(?:\?.*)?$/i.test(
      url.pathname
    )
  ) {
    return;
  }

  // Serve cached Messenger icons & manifest immediately when available
  if (url.origin === self.location.origin && MESSENGER_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req))
    );
    return;
  }

  // Network-first for Messenger HTML navigations so updates show up immediately
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match(req).then(cached => cached || Response.error())
      )
    );
  }
});
