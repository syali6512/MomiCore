import { registerSW } from 'virtual:pwa-register';

declare const __APP_VERSION__: string;
declare const __APP_VERSION_CODE__: number;
declare const __APP_BUILD_ID__: string;

export interface AppUpdateInfo {
  version: string;
  versionCode?: number;
  buildId?: string;
  downloadUrl: string;
  notes?: string;
  isWebUpdate?: boolean;
}

export const APP_BUILD_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
export const APP_BUILD_CODE =
  typeof __APP_VERSION_CODE__ !== 'undefined' ? Number(__APP_VERSION_CODE__) : 1;
export const APP_BUILD_ID =
  typeof __APP_BUILD_ID__ !== 'undefined' ? String(__APP_BUILD_ID__) : 'dev';

const RELOAD_GUARD_KEY = 'momicore_reloaded_build_id';

function hasReloadedForBuild(buildId: string): boolean {
  try {
    return window.sessionStorage.getItem(RELOAD_GUARD_KEY) === buildId;
  } catch {
    return false;
  }
}

function markReloadedForBuild(buildId: string): void {
  try {
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, buildId);
  } catch {
    // Ignore storage quota issues
  }
}

const PRESERVED_RUNTIME_CACHE_PREFIXES = [
  'momicore-google-fonts-',
  'momicore-static-images',
  'momicore-media-thumbs',
  'momicore-feed-api',
];

async function clearStaleAppCaches(preserveRuntimeCaches = true): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cacheNames = await window.caches.keys();
    await Promise.all(
      cacheNames
        .filter(name => {
          if (!preserveRuntimeCaches) return true;
          return !PRESERVED_RUNTIME_CACHE_PREFIXES.some(prefix => name.startsWith(prefix));
        })
        .map(name => window.caches.delete(name))
    );
  } catch {
    // Ignore CacheStorage errors
  }
}

function activateWaitingWorker(registration: ServiceWorkerRegistration | undefined): boolean {
  if (!registration?.waiting) return false;
  try {
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  } catch {
    return false;
  }
}

export async function applyAppUpdate(targetBuildId?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  if (targetBuildId) {
    markReloadedForBuild(targetBuildId);
  }

  await clearStaleAppCaches(true);

  if ('serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        if (reg.waiting) {
          activateWaitingWorker(reg);
        }
        await reg.update().catch(() => {});
        if (targetBuildId) {
          await reg.unregister().catch(() => {});
        }
      }
    } catch {
      // Ignore SW errors
    }
  }

  window.location.reload();
}

async function fetchLiveVersionJson(): Promise<{ version?: string; versionCode?: number; buildId?: string } | null> {
  if (typeof window === 'undefined' || import.meta.env.DEV) {
    return null;
  }
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    return (await res.json()) as { version?: string; versionCode?: number; buildId?: string };
  } catch {
    return null;
  }
}

export async function forceCheckAndApplyUpdate(): Promise<{ updated: boolean; message: string }> {
  if (typeof window === 'undefined') {
    return { updated: false, message: 'Unavailable outside browser.' };
  }

  if (import.meta.env.DEV) {
    return { updated: false, message: 'Running in development mode (auto-served live).' };
  }

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});
        if (activateWaitingWorker(reg)) {
          await clearStaleAppCaches(false);
          window.location.reload();
          return { updated: true, message: 'Updating web app...' };
        }
      }
    } catch {
      // Continue to version.json check
    }
  }

  const live = await fetchLiveVersionJson();
  if (live?.buildId && APP_BUILD_ID !== 'dev' && live.buildId !== APP_BUILD_ID) {
    await applyAppUpdate(live.buildId);
    return { updated: true, message: `Updating to v${live.version || APP_BUILD_VERSION}...` };
  }

  return { updated: false, message: `You are running the latest version (v${APP_BUILD_VERSION}).` };
}

let initialized = false;

export function initAutoUpdate(onUpdateAvailable?: (info: AppUpdateInfo) => void): () => void {
  if (initialized || typeof window === 'undefined') {
    return () => {};
  }
  initialized = true;

  const cleanups: Array<() => void> = [];
  let lastCheckAt = 0;
  let swRegistration: ServiceWorkerRegistration | undefined;

  if (!import.meta.env.DEV) {
    let reloading = false;
    let initialBootCheckDone = false;

    const triggerReloadOnce = (buildId?: string) => {
      if (reloading) return;
      if (buildId && hasReloadedForBuild(buildId)) return;
      reloading = true;
      if (buildId) markReloadedForBuild(buildId);
      window.location.reload();
    };

    const checkWebVersionAndWorker = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastCheckAt < 15_000) return;
      lastCheckAt = now;

      if (swRegistration) {
        if (activateWaitingWorker(swRegistration)) {
          return;
        }
        swRegistration.update().catch(() => {});
      } else if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration()
          .then(reg => {
            if (reg) {
              swRegistration = reg;
              if (!activateWaitingWorker(reg)) {
                reg.update().catch(() => {});
              }
            }
          })
          .catch(() => {});
      }

      const live = await fetchLiveVersionJson();
      const isInitial = !initialBootCheckDone;
      initialBootCheckDone = true;

      if (live?.buildId && APP_BUILD_ID !== 'dev' && live.buildId !== APP_BUILD_ID) {
        if (hasReloadedForBuild(live.buildId)) {
          return;
        }
        await clearStaleAppCaches();

        if (isInitial) {
          await applyAppUpdate(live.buildId);
          return;
        }

        if (onUpdateAvailable) {
          onUpdateAvailable({
            version: live.version || APP_BUILD_VERSION,
            versionCode: live.versionCode,
            buildId: live.buildId,
            downloadUrl: '#reload',
            notes: 'A newer version of MomiCore is ready to apply.',
            isWebUpdate: true,
          });
        } else {
          await applyAppUpdate(live.buildId);
        }
      }
    };

    if ('serviceWorker' in navigator) {
      const handleControllerChange = () => {
        triggerReloadOnce();
      };

      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
      cleanups.push(() => {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      });

      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          clearStaleAppCaches()
            .then(() => updateSW(true))
            .catch(() => triggerReloadOnce());
        },
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          swRegistration = registration;
          if (!activateWaitingWorker(registration)) {
            registration.update().catch(() => {});
          }
        },
      });
    }

    void checkWebVersionAndWorker(true);

    const intervalId = window.setInterval(() => {
      void checkWebVersionAndWorker(false);
    }, 3 * 60_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkWebVersionAndWorker(false);
      }
    };
    const onFocus = () => {
      void checkWebVersionAndWorker(false);
    };
    const onPageShow = (e: PageTransitionEvent) => {
      void checkWebVersionAndWorker(Boolean(e.persisted));
    };
    const onOnline = () => {
      void checkWebVersionAndWorker(true);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);

    cleanups.push(() => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
    });
  }

  return () => {
    for (const fn of cleanups) {
      fn();
    }
  };
}
