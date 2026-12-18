import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_UNTIL_KEY = 'momicore_pwa_dismissed_until';
const LEGACY_DISMISS_KEY = 'momicore_pwa_dismissed';
const DEFAULT_COOLDOWN_DAYS = 7;

export function isInstalledOrNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
    navigator: Navigator & { standalone?: boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  if (win.navigator.standalone === true) return true;
  if (document.referrer?.startsWith('android-app://')) return true;
  const ua = window.navigator.userAgent || '';
  if (/\bwv\b|Capacitor/i.test(ua)) return true;
  return false;
}

function readIsDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.sessionStorage.getItem(LEGACY_DISMISS_KEY) === 'true') return true;
    const raw = window.localStorage.getItem(DISMISS_UNTIL_KEY);
    if (!raw) return false;
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= Date.now()) {
      window.localStorage.removeItem(DISMISS_UNTIL_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function detectEnvironment() {
  if (typeof window === 'undefined') {
    return {
      isMobile: false,
      isIOS: false,
      isAndroid: false,
      isSafariIOS: false,
      isInAppBrowser: false,
    };
  }
  const ua = window.navigator.userAgent || '';
  const uaLower = ua.toLowerCase();
  const isIPadOS =
    window.navigator.platform === 'MacIntel' && (window.navigator.maxTouchPoints || 0) > 1;
  const isIOS = /iphone|ipad|ipod/i.test(ua) || isIPadOS;
  const isAndroid = /android/i.test(ua);
  const isMobile = isIOS || isAndroid || /mobile/i.test(uaLower);
  const isInAppBrowser =
    /fbav|fban|instagram|tiktok|bytedance|snapchat|whatsapp|line\/|twitter|micromessenger/i.test(
      ua
    );
  const isIOSAltBrowser = isIOS && /crios|fxios|edgios|opios/i.test(ua);
  const isSafariIOS = isIOS && !isIOSAltBrowser && !isInAppBrowser && /safari/i.test(ua);

  return { isMobile, isIOS, isAndroid, isSafariIOS, isInAppBrowser };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isInstalledOrNativeApp());
  const [isDismissed, setIsDismissed] = useState<boolean>(() => readIsDismissed());
  const [env] = useState(detectEnvironment);

  useEffect(() => {
    setIsInstalled(isInstalledOrNativeApp());

    const mql = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setIsDismissed(true);
      try {
        window.localStorage.removeItem(DISMISS_UNTIL_KEY);
        window.sessionStorage.removeItem(LEGACY_DISMISS_KEY);
      } catch {
        // Ignore storage errors
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleDisplayChange);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (typeof mql.removeEventListener === 'function') {
        mql.removeEventListener('change', handleDisplayChange);
      }
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  const dismiss = useCallback((days = DEFAULT_COOLDOWN_DAYS) => {
    setIsDismissed(true);
    try {
      const until = Date.now() + Math.max(1, days) * 24 * 60 * 60 * 1000;
      window.localStorage.setItem(DISMISS_UNTIL_KEY, String(until));
      window.sessionStorage.setItem(LEGACY_DISMISS_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  }, []);

  return {
    isInstalled,
    isInstallable: Boolean(deferredPrompt),
    isDismissed,
    isMobile: env.isMobile,
    isIOS: env.isIOS,
    isAndroid: env.isAndroid,
    isSafariIOS: env.isSafariIOS,
    isInAppBrowser: env.isInAppBrowser,
    install,
    dismiss,
  };
}
