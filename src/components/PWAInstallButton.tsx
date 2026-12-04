import React, { useEffect, useState } from 'react';
import { Download, Smartphone, CheckCircle2 } from 'lucide-react';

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
  const [isInstalled, setIsInstalled] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [guideMode, setGuideMode] = useState<'ios' | 'android' | 'desktop'>('android');

  useEffect(() => {
    if (isInstalledOrNativeApp()) {
      setIsInstalled(true);
    }

    const userAgent = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(userAgent)) {
      setGuideMode('ios');
    } else if (/android/.test(userAgent)) {
      setGuideMode('android');
    } else {
      setGuideMode('desktop');
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          setDeferredPrompt(null);
        }
      } catch {
        setShowInstallGuide(true);
      }
    } else {
      setShowInstallGuide(true);
    }
  };

  if (isInstalled) {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-400 text-xs font-semibold">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>Momi Root App Installed</span>
      </div>
    );
  }

  return (
    <>
      <button
        onClick={handleInstall}
        className={`w-full min-h-[44px] py-3 px-6 momi-btn-primary font-semibold text-xs tracking-wide rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg ${className}`}
      >
        <Download className="w-4 h-4" />
        <span>Install Momi Root Web App</span>
      </button>

      {showInstallGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
          <div className="w-full max-w-sm momi-modal rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl momi-surface-elevated flex items-center justify-center momi-gold shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold momi-text">Install Momi Root on Your Phone</h3>
                <p className="text-[10px] momi-gold uppercase tracking-wider">Instant Web App Access</p>
              </div>
            </div>

            {guideMode === 'ios' ? (
              <div className="text-xs momi-muted space-y-2.5 bg-black/30 p-3.5 rounded-xl border momi-border leading-relaxed">
                <p>1. Open this app in <strong className="momi-text">Safari</strong>.</p>
                <p>2. Tap the <strong className="momi-text">Share</strong> icon at the bottom of your screen.</p>
                <p>3. Scroll down and select <strong className="momi-gold">Add to Home Screen</strong>.</p>
              </div>
            ) : guideMode === 'android' ? (
              <div className="text-xs momi-muted space-y-2.5 bg-black/30 p-3.5 rounded-xl border momi-border leading-relaxed">
                <p>1. Open this app in <strong className="momi-text">Google Chrome</strong> or Android Browser.</p>
                <p>2. Tap the <strong className="momi-text">three-dot menu (⋮)</strong> at the top right.</p>
                <p>3. Tap <strong className="momi-gold">Install app</strong> or <strong className="momi-gold">Add to Home screen</strong>.</p>
              </div>
            ) : (
              <div className="text-xs momi-muted space-y-2.5 bg-black/30 p-3.5 rounded-xl border momi-border leading-relaxed">
                <p>1. Click the <strong className="momi-text">Install icon</strong> (⊕ or monitor icon) in your browser address bar.</p>
                <p>2. Or open this page on your mobile phone browser to add Momi Root to your home screen.</p>
              </div>
            )}

            <button
              onClick={() => setShowInstallGuide(false)}
              className="w-full min-h-[44px] py-3 momi-btn-primary text-xs font-semibold rounded-xl"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
