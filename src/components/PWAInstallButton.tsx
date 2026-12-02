import React, { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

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

export const PWAInstallButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [hideBanner, setHideBanner] = useState(true);
  const [isIOS, setIsIOS] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  useEffect(() => {
    if (isInstalledOrNativeApp()) {
      setHideBanner(true);
      return;
    }

    const userAgent = window.navigator.userAgent.toLowerCase();
    const iosBrowser = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(iosBrowser);
    setHideBanner(!iosBrowser);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setHideBanner(false);
    };

    const handleAppInstalled = () => {
      setHideBanner(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (hideBanner) {
    return null;
  }

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setHideBanner(true);
        setDeferredPrompt(null);
      }
    } else if (isIOS) {
      setShowInstallGuide(true);
    }
  };

  return (
    <>
      <button
        onClick={handleInstall}
        className={`w-full min-h-[44px] py-3 px-6 momi-btn-primary font-semibold text-xs tracking-wide rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${className}`}
      >
        <Download className="w-4 h-4" />
        <span>Add Web App to Home Screen</span>
      </button>

      {showInstallGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-sm momi-modal rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-3">
              <Smartphone className="w-5 h-5 momi-gold" />
              <h3 className="font-display text-lg font-bold">Install MoMi on iOS</h3>
            </div>
            <p className="text-xs momi-muted mb-5 leading-relaxed">
              1. Tap the <strong className="momi-text">Share</strong> icon in Safari.<br />
              2. Select <strong className="momi-text">Add to Home Screen</strong>.
            </p>
            <button
              onClick={() => setShowInstallGuide(false)}
              className="w-full min-h-[44px] py-3 momi-btn-primary text-xs font-semibold rounded-xl"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};
