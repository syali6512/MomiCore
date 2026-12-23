/* Momi Trade — Dedicated Service Worker (scoped strictly to /trade/) */
const TRADE_CACHE = 'momicore-trade-shell-v1';
const TRADE_ASSETS = [
  '/trade-manifest.webmanifest',
  '/trade-pwa-192x192.png',
  '/trade-pwa-512x512.png',
  '/trade-pwa-maskable-512x512.png',
  '/trade-apple-touch-icon.png',
  '/trade-favicon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(TRADE_CACHE)
      .then(cache => cache.addAll(TRADE_ASSETS).catch(() => undefined))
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
            .filter(key => key.startsWith('momicore-trade-') && key !== TRADE_CACHE)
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

  // Serve cached Trade icons & manifest immediately when available
  if (url.origin === self.location.origin && TRADE_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req))
    );
    return;
  }

  // Network-first for Trade HTML navigations so updates show up immediately
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match(req).then(cached => cached || Response.error())
      )
    );
  }
});
