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

  const rawMonetagVerification = (env.VITE_MONETAG_VERIFICATION || process.env.VITE_MONETAG_VERIFICATION || '').trim();
  const monetagVerification = /^[a-zA-Z0-9_-]{6,128}$/.test(rawMonetagVerification) ? rawMonetagVerification : '';

  const rawMonetagZoneId = (env.VITE_MONETAG_ZONE_ID || process.env.VITE_MONETAG_ZONE_ID || '').trim();
  const monetagZoneId = /^\d{4,14}$/.test(rawMonetagZoneId) ? rawMonetagZoneId : '';

  const rawMonetagScriptUrl = (env.VITE_MONETAG_SCRIPT_URL || process.env.VITE_MONETAG_SCRIPT_URL || 'https://alwingulla.com/88/tag.min.js').trim();
  const monetagScriptUrl = rawMonetagScriptUrl.startsWith('https://') ? rawMonetagScriptUrl : 'https://alwingulla.com/88/tag.min.js';

  const rawMonetagDirectLink = (env.VITE_MONETAG_DIRECT_LINK || process.env.VITE_MONETAG_DIRECT_LINK || '').trim();
  const monetagDirectLink = rawMonetagDirectLink.startsWith('https://') ? rawMonetagDirectLink : '';

  const rawMonetagSwUrl = (env.VITE_MONETAG_SW_URL || process.env.VITE_MONETAG_SW_URL || '').trim();
  const monetagSwUrl = rawMonetagSwUrl.startsWith('https://') ? rawMonetagSwUrl : '';

  const runNumber = Number(process.env.GITHUB_RUN_NUMBER || 1);
  const appVersionCode = Number.isFinite(runNumber) && runNumber > 0 ? runNumber : 1;
  const appVersion = (env.VITE_APP_VERSION || process.env.VITE_APP_VERSION || `1.0.${appVersionCode}`).trim();
  const rawAppUpdateUrl = (env.VITE_APP_UPDATE_URL || process.env.VITE_APP_UPDATE_URL || '').trim();
  const appUpdateUrl = rawAppUpdateUrl.startsWith('https://') ? rawAppUpdateUrl : '';

  return {
    define: {
      __SUPABASE_URL__: JSON.stringify(resolvedSupabaseUrl),
      __SUPABASE_KEY__: JSON.stringify(resolvedSupabaseKey),
      __MONETAG_VERIFICATION__: JSON.stringify(monetagVerification),
      __MONETAG_ZONE_ID__: JSON.stringify(monetagZoneId),
      __MONETAG_SCRIPT_URL__: JSON.stringify(monetagScriptUrl),
      __MONETAG_DIRECT_LINK__: JSON.stringify(monetagDirectLink),
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_VERSION_CODE__: JSON.stringify(appVersionCode),
      __APP_UPDATE_URL__: JSON.stringify(appUpdateUrl),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'monetag-html-tags',
        transformIndexHtml() {
          const tags: Array<{ tag: string; attrs: Record<string, string | boolean>; injectTo: 'head' }> = [];
          if (monetagVerification) {
            tags.push({
              tag: 'meta',
              attrs: { name: 'monetag', content: monetagVerification },
              injectTo: 'head',
            });
          }
          if (monetagZoneId) {
            tags.push({
              tag: 'script',
              attrs: {
                src: monetagScriptUrl,
                'data-zone': monetagZoneId,
                async: true,
                'data-cfasync': 'false',
              },
              injectTo: 'head',
            });
          }
          return tags;
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          ...(monetagSwUrl ? { importScripts: [monetagSwUrl] } : {}),
        },
        manifest: {
          id: '/',
          name: 'Momi Root',
          short_name: 'Momi Root',
          description: 'Momi Root — Social notes, channels & long videos, and creator market.',
          theme_color: '#FF2442',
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
      // "/src/assets/images/..." still resolve in production builds & Capacitor APK/AAB.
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
