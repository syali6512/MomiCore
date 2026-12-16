import React, { useEffect, useState } from 'react';
import { Download, X as CloseIcon, Smartphone, Sparkles, CheckCircle2 } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallPrompt: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [installCompleted, setInstallCompleted] = useState(false);

  useEffect(() => {
    // Check if running as standalone PWA already
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isStandalone) {
      return;
    }

    // Check if user dismissed previously in session
    const dismissed = sessionStorage.getItem('momicore_pwa_dismissed');
    if (dismissed === 'true') {
      return;
    }

    // Detect mobile device
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isMobileDevice = /iphone|ipad|ipod|android|mobile/.test(userAgent);
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (isMobileDevice) {
        setShowPrompt(true);
      }
    };

    const handleAppInstalled = () => {
      setInstallCompleted(true);
      setShowPrompt(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    // If mobile browser doesn't fire beforeinstallprompt automatically (e.g. some mobile browsers), still show prompt banner after 2s
    if (isMobileDevice) {
      const fallbackTimer = window.setTimeout(() => {
        setShowPrompt(true);
      }, 2500);
      return () => {
        window.clearTimeout(fallbackTimer);
        window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        window.removeEventListener('appinstalled', handleAppInstalled);
      };
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setInstallCompleted(true);
        setShowPrompt(false);
        setDeferredPrompt(null);
      }
    } else if (isIOS) {
      setShowIOSModal(true);
    } else {
      // General instructions alert / modal
      setShowIOSModal(true);
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    sessionStorage.setItem('momicore_pwa_dismissed', 'true');
  };

  if (!showPrompt || installCompleted) {
    return null;
  }

  return (
    <>
      {/* Floating Bottom Install Banner for Mobile */}
      <aside
        aria-label="Install App"
        className="fixed bottom-20 left-4 right-4 z-50 mx-auto max-w-md rounded-3xl border border-[#d99b52]/50 bg-[linear-gradient(145deg,rgba(42,8,19,0.95),rgba(9,38,30,0.95))] p-4 shadow-[0_10px_35px_rgba(0,0,0,0.7)] backdrop-blur-xl animate-in fade-in slide-in-from-bottom-6 duration-300"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#8b1738] to-[#c98b40] border border-[#f0cf7b]/60 flex items-center justify-center shrink-0 shadow-lg text-white">
            <Smartphone className="w-6 h-6" />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-sm text-[#f9eed4]">
                Install MomiCore
              </span>
              <Sparkles className="w-3.5 h-3.5 text-[#f0cf7b]" />
            </div>
            <p className="text-xs text-[#dcd0bc] leading-relaxed">
              Add MomiCore to your phone home screen for instant full-screen app access, offline support, and speed.
            </p>

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleInstallClick}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#d99b52] to-[#f0cf7b] hover:brightness-110 text-[#1d050c] text-xs font-extrabold shadow-md flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install Momicore</span>
              </button>

              <button
                type="button"
                onClick={handleDismiss}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-[#cbbba2] transition"
              >
                Not Now
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close install prompt"
            className="p-1 text-[#cbbba2] hover:text-white shrink-0"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* iOS / Browser Install Instructions Modal */}
      {showIOSModal && (
        <div
          onClick={() => setShowIOSModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-[#d99b52]/50 bg-[linear-gradient(155deg,#2a0813,#0a261e)] p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#f9eed4]">
                Install MomiCore on Phone
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-xl bg-black/40 border border-white/15 flex items-center justify-center text-[#e5d8c2]"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-[#dfd2bc] leading-relaxed">
              {isIOS ? (
                <>
                  <p className="flex items-start gap-2">
                    <span className="font-bold text-[#f0cf7b] shrink-0">1.</span>
                    <span>
                      Tap the <strong className="text-white">Share</strong> button in your Safari browser toolbar at the bottom.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold text-[#f0cf7b] shrink-0">2.</span>
                    <span>
                      Scroll down the menu and tap <strong className="text-white">Add to Home Screen</strong>.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold text-[#f0cf7b] shrink-0">3.</span>
                    <span>
                      Tap <strong className="text-white">Add</strong> in the top right corner. MomiCore will launch right from your home screen!
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <p className="flex items-start gap-2">
                    <span className="font-bold text-[#f0cf7b] shrink-0">1.</span>
                    <span>
                      Tap the browser menu (three dots <strong className="text-white">⋮</strong>) in the top right.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold text-[#f0cf7b] shrink-0">2.</span>
                    <span>
                      Tap <strong className="text-white">Install app</strong> or <strong className="text-white">Add to Home screen</strong>.
                    </span>
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] text-white font-bold text-xs shadow-lg"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
