import React, { useEffect, useState } from 'react';
import { Download, CheckCircle2, Smartphone } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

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
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    } else {
      setShowInstallGuide(true);
    }
  };

  if (isInstalled) {
    return (
      <div className={`flex items-center justify-center gap-2 py-3 px-6 bg-zinc-900 border border-zinc-800 rounded-2xl text-emerald-400 text-xs font-bold ${className}`}>
        <CheckCircle2 className="w-4 h-4" />
        <span>App Installed ✓</span>
      </div>
    );
  }

  return (
    <>
      <button
        onClick={handleInstall}
        className={`w-full py-3 px-6 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-bold text-xs rounded-2xl shadow-lg shadow-[#FF2442]/30 flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${className}`}
      >
        <Download className="w-4 h-4" />
        <span>Install Momi App</span>
      </button>

      {showInstallGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-6 text-white shadow-2xl">
            <div className="flex items-center gap-2 mb-3">
              <Smartphone className="w-5 h-5 text-[#FF2442]" />
              <h3 className="text-lg font-bold">
                {isIOS ? 'Install MoMi on iOS' : 'Install MoMi App'}
              </h3>
            </div>
            {isIOS ? (
              <p className="text-xs text-zinc-300 mb-4 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari toolbar.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-xs text-zinc-300 mb-4 leading-relaxed">
                Open your browser menu (<strong>⋮</strong>) and tap <strong>Install App</strong> or <strong>Add to Home Screen</strong>, or use the GitHub Actions Android APK workflow in Settings.
              </p>
            )}
            <button
              onClick={() => setShowInstallGuide(false)}
              className="w-full py-3 bg-[#FF2442] text-xs font-semibold rounded-xl"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
