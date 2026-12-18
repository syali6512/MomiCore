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
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          globIgnores: ['**/version.json', '**/sw.js', '**/workbox-*.js', '**/media/**'],
          navigateFallbackDenylist: [/^\/api\//, /^\/ws\//, /^\/shorts-media\//, /\/version\.json/],
          runtimeCaching: [
            {
              urlPattern: /\/version\.json.*/i,
              handler: 'NetworkOnly',
            },
          ],
          ...(monetagSwUrl ? { importScripts: [monetagSwUrl] } : {}),
        },
        manifest: {
          id: '/',
          name: 'MomiCore',
          short_name: 'MomiCore',
          description: 'MomiCore — Create · Broadcast · Connect. Studios, 9:16 Shorts & Landscape films.',
          theme_color: '#4b091a',
          background_color: '#000000',
          display: 'standalone',
          start_url: '/',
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
              purpose: 'any maskable',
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
