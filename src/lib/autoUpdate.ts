import { registerSW } from 'virtual:pwa-register';

declare const __APP_VERSION__: string;
declare const __APP_VERSION_CODE__: number;
declare const __APP_UPDATE_URL__: string;

export interface AppUpdateInfo {
  version: string;
  versionCode?: number;
  downloadUrl: string;
  notes?: string;
}

export const APP_BUILD_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
export const APP_BUILD_CODE =
  typeof __APP_VERSION_CODE__ !== 'undefined' ? Number(__APP_VERSION_CODE__) : 1;

function validateSafeUpdateUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'market:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return '';
}

function isCapacitorOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const protocol = window.location.protocol;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return protocol === 'capacitor:' || protocol === 'file:';
}

let initialized = false;

export function initAutoUpdate(onUpdateAvailable?: (info: AppUpdateInfo) => void): () => void {
  if (initialized || typeof window === 'undefined') {
    return () => {};
  }
  initialized = true;

  const cleanups: Array<() => void> = [];
  let lastCheckAt = 0;

  // 1. Automatic Web / PWA Service Worker updates (production non-native environments)
  if (!import.meta.env.DEV && !isCapacitorOrigin() && 'serviceWorker' in navigator) {
    let reloading = false;

    const handleControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    cleanups.push(() => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    });

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateSW(true).catch(() => {});
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;

        const checkRegistration = () => {
          const now = Date.now();
          if (now - lastCheckAt < 60_000) return;
          lastCheckAt = now;
          registration.update().catch(() => {});
        };

        const intervalId = window.setInterval(checkRegistration, 5 * 60_000);
        const onVisibility = () => {
          if (document.visibilityState === 'visible') {
            checkRegistration();
          }
        };
        const onOnline = () => checkRegistration();

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('online', onOnline);

        cleanups.push(() => {
          window.clearInterval(intervalId);
          document.removeEventListener('visibilitychange', onVisibility);
          window.removeEventListener('online', onOnline);
        });
      },
    });
  }

  // 2. Optional remote release manifest check (for Android APK / Play Store builds)
  const manifestUrl = validateSafeUpdateUrl(
    (import.meta.env.VITE_APP_UPDATE_URL as string | undefined) ||
      (typeof __APP_UPDATE_URL__ !== 'undefined' ? __APP_UPDATE_URL__ : '')
  );

  if (manifestUrl && manifestUrl.startsWith('https://') && onUpdateAvailable) {
    const checkRemoteManifest = async () => {
      try {
        const res = await fetch(manifestUrl, { cache: 'no-store' });
        if (!res.ok) return;
        const payload = await res.json();
        const remoteCode = Number(payload?.versionCode ?? 0);
        const remoteVersion = typeof payload?.version === 'string' ? payload.version.trim() : '';
        const downloadUrl = validateSafeUpdateUrl(payload?.downloadUrl);

        const isNewer =
          (remoteCode > 0 && remoteCode > APP_BUILD_CODE) ||
          (Boolean(remoteVersion) && remoteVersion !== APP_BUILD_VERSION && remoteCode === 0);

        if (isNewer && downloadUrl) {
          onUpdateAvailable({
            version: remoteVersion || `1.0.${remoteCode}`,
            versionCode: remoteCode || undefined,
            downloadUrl,
            notes: typeof payload?.notes === 'string' ? payload.notes.slice(0, 180) : undefined,
          });
        }
      } catch {
        // Offline or unreachable update manifest; fail silently
      }
    };

    checkRemoteManifest();
    const manifestTimer = window.setInterval(checkRemoteManifest, 15 * 60_000);
    cleanups.push(() => window.clearInterval(manifestTimer));
  }

  return () => {
    for (const fn of cleanups) {
      fn();
    }
  };
}
