import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const rootDir = import.meta.dirname;
  const env = loadEnv(mode, '.', '');
  const resolvedSupabaseUrl = (
    env.VITE_SUPABASE_URL ||
    env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const resolvedSupabaseKey = (
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const rawMonetagSwUrl = (env.VITE_MONETAG_SW_URL || process.env.VITE_MONETAG_SW_URL || '').trim();
  const monetagSwUrl = rawMonetagSwUrl.startsWith('https://') ? rawMonetagSwUrl : '';

  const runNumber = Number(process.env.GITHUB_RUN_NUMBER || 1);
  const appVersionCode = Number.isFinite(runNumber) && runNumber > 0 ? runNumber : 1;
  const appVersion = (env.VITE_APP_VERSION || process.env.VITE_APP_VERSION || `1.0.${appVersionCode}`).trim();
  const buildId = (env.VITE_APP_BUILD_ID || process.env.GITHUB_RUN_ID || String(Date.now())).trim();
  const rawAppUpdateUrl = (env.VITE_APP_UPDATE_URL || process.env.VITE_APP_UPDATE_URL || '').trim();
  const appUpdateUrl = rawAppUpdateUrl.startsWith('https://') ? rawAppUpdateUrl : '';

  return {
    define: {
      __SUPABASE_URL__: JSON.stringify(resolvedSupabaseUrl),
      __SUPABASE_KEY__: JSON.stringify(resolvedSupabaseKey),
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_VERSION_CODE__: JSON.stringify(appVersionCode),
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_UPDATE_URL__: JSON.stringify(appUpdateUrl),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'favicon-16x16.png',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'logo.png',
          'logo-dark.png',
          'icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/version.json',
            '**/sw.js',
            '**/lite/sw.js',
            '**/lite.html',
            '**/messenger/sw.js',
            '**/messenger.html',
            '**/trade/sw.js',
            '**/trade.html',
            '**/workbox-*.js',
            '**/media/**',
          ],
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/ws\//,
            /^\/auth\//,
            /^\/rest\//,
            /^\/storage\//,
            /^\/shorts-media\//,
            /^\/slides-media\//,
            /^\/pioneers-media\//,
            /^\/lite(?:\/|$)/,
            /^\/lite-manifest\.webmanifest$/,
            /^\/lite-pwa-/,
            /^\/lite-apple-touch-icon/,
            /^\/lite-favicon/,
            /^\/messenger(?:\/|$)/,
            /^\/messenger-manifest\.webmanifest$/,
            /^\/messenger-pwa-/,
            /^\/messenger-apple-touch-icon/,
            /^\/messenger-favicon/,
            /^\/trade(?:\/|$)/,
            /^\/trade-manifest\.webmanifest$/,
            /^\/trade-pwa-/,
            /^\/trade-apple-touch-icon/,
            /^\/trade-favicon/,
            /\/version\.json/,
          ],
          runtimeCaching: [
            {
              urlPattern: /\/version\.json.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            {
              // Never intercept Supabase Auth, Realtime, or resumable chunked uploads
              urlPattern: ({ url, request }) =>
                request.method !== 'GET' ||
                url.pathname.startsWith('/auth/v1/') ||
                url.pathname.startsWith('/storage/v1/upload/') ||
                url.pathname.startsWith('/realtime/'),
              handler: 'NetworkOnly',
            },
            {
              // Never cache large video/audio streams so mobile storage stays light & range requests work
              urlPattern: ({ url, request }) =>
                request.destination === 'video' ||
                request.destination === 'audio' ||
                /\.(?:mp4|webm|mov|m4v|mkv|avi|wmv|flv|f4v|ogv|3gp|3g2|m3u8|ts|mts|m2ts|mpg|mpeg|vob|asf|divx|mxf|mp3|wav|ogg|m4a)(?:\?.*)?$/i.test(url.pathname) ||
                /\/stream(?:\?.*)?$/i.test(url.pathname),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'momicore-google-fonts-css',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'momicore-google-fonts-files',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              // Fast mobile fallback for read-only Supabase REST feed queries
              urlPattern: ({ url, request }) =>
                request.method === 'GET' &&
                url.hostname.endsWith('.supabase.co') &&
                url.pathname.startsWith('/rest/v1/'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'momicore-feed-api',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              // Same-origin icons and local media posters
              urlPattern: ({ url, request }) =>
                request.method === 'GET' &&
                url.origin === self.location.origin &&
                /\.(?:png|jpg|jpeg|webp|svg|ico)$/i.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'momicore-static-images',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              // External thumbnails & covers (Supabase public images, Kitsu anime posters, Audius covers)
              urlPattern: ({ url, request }) =>
                request.method === 'GET' &&
                request.destination === 'image' &&
                (url.hostname.endsWith('.supabase.co') ||
                  url.hostname.includes('kitsu.io') ||
                  url.hostname.includes('audius.co') ||
                  url.hostname.includes('audius')),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'momicore-media-thumbs',
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
          ...(monetagSwUrl ? { importScripts: [monetagSwUrl] } : {}),
        },
        manifest: {
          id: '/',
          name: 'MomiCore',
          short_name: 'MomiCore',
          description: 'MomiCore — Create · Broadcast · Connect. Studios, 9:16 Shorts & Long Videos.',
          theme_color: '#F6F1EC',
          background_color: '#F6F1EC',
          display: 'standalone',
          orientation: 'portrait',
          categories: ['entertainment', 'social', 'video'],
          start_url: '/shorts',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production web builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
          if (fs.existsSync(distDir)) {
            const distLiteHtmlPath = path.resolve(distDir, 'lite.html');
            if (fs.existsSync(distLiteHtmlPath)) {
              const rawLite = fs.readFileSync(distLiteHtmlPath, 'utf-8');
              const cleanedLite = rawLite
                .replace(/<link[^>]+href="\/manifest\.webmanifest"[^>]*>\s*/gi, '')
                .replace(/<script[^>]+src="\/registerSW\.js"[^>]*><\/script>\s*/gi, '');
              fs.writeFileSync(distLiteHtmlPath, cleanedLite, 'utf-8');
            }
            const distMessengerHtmlPath = path.resolve(distDir, 'messenger.html');
            if (fs.existsSync(distMessengerHtmlPath)) {
              const rawMessenger = fs.readFileSync(distMessengerHtmlPath, 'utf-8');
              const cleanedMessenger = rawMessenger
                .replace(/<link[^>]+href="\/manifest\.webmanifest"[^>]*>\s*/gi, '')
                .replace(/<script[^>]+src="\/registerSW\.js"[^>]*><\/script>\s*/gi, '');
              fs.writeFileSync(distMessengerHtmlPath, cleanedMessenger, 'utf-8');
            }
            const distTradeHtmlPath = path.resolve(distDir, 'trade.html');
            if (fs.existsSync(distTradeHtmlPath)) {
              const rawTrade = fs.readFileSync(distTradeHtmlPath, 'utf-8');
              const cleanedTrade = rawTrade
                .replace(/<link[^>]+href="\/manifest\.webmanifest"[^>]*>\s*/gi, '')
                .replace(/<script[^>]+src="\/registerSW\.js"[^>]*><\/script>\s*/gi, '');
              fs.writeFileSync(distTradeHtmlPath, cleanedTrade, 'utf-8');
            }
            fs.writeFileSync(
              path.resolve(distDir, 'version.json'),
              JSON.stringify(
                {
                  version: appVersion,
                  versionCode: appVersionCode,
                  buildId,
                  builtAt: new Date().toISOString(),
                },
                null,
                2
              )
            );
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        input: {
          main: path.resolve(rootDir, 'index.html'),
          lite: path.resolve(rootDir, 'lite.html'),
          messenger: path.resolve(rootDir, 'messenger.html'),
          trade: path.resolve(rootDir, 'trade.html'),
        },
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/@supabase')) {
              return 'supabase-vendor';
            }
            if (id.includes('node_modules/tus-js-client')) {
              return 'tus-vendor';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'icons-vendor';
            }
            if (id.includes('node_modules/react')) {
              return 'react-vendor';
            }
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
