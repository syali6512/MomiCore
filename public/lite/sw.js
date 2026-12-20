/* MomiCore Lite — Dedicated Service Worker (scoped strictly to /lite/) */
const LITE_CACHE = 'momicore-lite-shell-v1';
const LITE_ASSETS = [
  '/lite-manifest.webmanifest',
  '/lite-pwa-192x192.png',
  '/lite-pwa-512x512.png',
  '/lite-pwa-maskable-512x512.png',
  '/lite-apple-touch-icon.png',
  '/lite-favicon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(LITE_CACHE)
      .then(cache => cache.addAll(LITE_ASSETS).catch(() => undefined))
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
            .filter(key => key.startsWith('momicore-lite-') && key !== LITE_CACHE)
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

  // Never intercept API, Supabase, auth, uploads, or video/audio streams
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/storage/') ||
    url.pathname.startsWith('/rest/') ||
    url.hostname.endsWith('.supabase.co') ||
    req.destination === 'video' ||
    req.destination === 'audio' ||
    /\.(?:mp4|webm|mov|m4v|mkv|avi|wmv|flv|f4v|ogv|3gp|3g2|m3u8|ts|mts|m2ts|mpg|mpeg|mp3|wav|ogg|m4a)(?:\?.*)?$/i.test(
      url.pathname
    )
  ) {
    return;
  }

  // Serve cached Lite icons & manifest immediately when available
  if (url.origin === self.location.origin && LITE_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req))
    );
    return;
  }

  // Network-first for Lite HTML navigations so updates appear immediately
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match(req).then(cached => cached || Response.error())
      )
    );
  }
});
