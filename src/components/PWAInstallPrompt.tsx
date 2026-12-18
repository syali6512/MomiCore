import React, { useEffect, useState } from 'react';
import { Download, Share, ExternalLink, Smartphone, X as CloseIcon } from 'lucide-react';
import { MomiLogo } from './MomiLogo';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallPromptProps {
  aboveBottomNav?: boolean;
  aboveMusicPlayer?: boolean;
  suppressed?: boolean;
}

export const PWAInstallPrompt: React.FC<PWAInstallPromptProps> = ({
  aboveBottomNav = false,
  aboveMusicPlayer = false,
  suppressed = false,
}) => {
  const {
    isInstalled,
    isInstallable,
    isDismissed,
    isMobile,
    isIOS,
    isSafariIOS,
    isInAppBrowser,
    install,
    dismiss,
  } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const [isReadyToShow, setIsReadyToShow] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  useEffect(() => {
    if (isInstalled || isDismissed || !isMobile || !isOnline || suppressed) {
      setIsReadyToShow(false);
      return;
    }

    // Show quickly when native prompt is ready; otherwise wait gently so initial feed stays calm.
    const delayMs = isInstallable ? 1200 : 4000;
    const timer = window.setTimeout(() => {
      setIsReadyToShow(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [isInstalled, isDismissed, isMobile, isOnline, suppressed, isInstallable]);

  const handleInstallClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        setIsReadyToShow(false);
        setShowGuideModal(false);
      } else if (outcome === 'unavailable') {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const handleDismiss = () => {
    setIsReadyToShow(false);
    setShowGuideModal(false);
    dismiss(7);
  };

  if (isInstalled || isDismissed || !isMobile || !isOnline || suppressed || !isReadyToShow) {
    return null;
  }

  const bottomOffsetClass =
    aboveBottomNav && aboveMusicPlayer
      ? 'bottom-[8.75rem]'
      : aboveBottomNav
      ? 'bottom-[4.5rem]'
      : aboveMusicPlayer
      ? 'bottom-[4.5rem]'
      : 'bottom-4';

  return (
    <>
      {/* Floating Mobile PWA Install Banner */}
      <aside
        aria-label="Install MomiCore App"
        className={`fixed left-4 right-4 z-50 mx-auto max-w-md momi-modal rounded-3xl p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-xl pb-[calc(0.875rem+env(safe-area-inset-bottom))] animate-in fade-in slide-in-from-bottom-6 duration-300 ${bottomOffsetClass}`}
      >
        <div className="flex items-start gap-3">
          <MomiLogo size={42} className="shrink-0" />

          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="font-display font-bold text-sm momi-text leading-tight">
              Install MomiCore
            </h2>
            <p className="text-[11px] momi-muted leading-snug">
              Instant launch · Offline cache · Full-screen app
            </p>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleInstallClick}
                className="min-h-[38px] px-4 py-1.5 rounded-xl mc-btn-copper text-xs font-bold shadow-md flex items-center gap-1.5 transition active:scale-[0.98]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install MomiCore</span>
              </button>

              <button
                type="button"
                onClick={handleDismiss}
                className="min-h-[38px] px-3 py-1.5 rounded-xl momi-surface-elevated border momi-border text-xs font-semibold momi-muted hover:momi-text transition"
              >
                Not Now
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close install prompt"
            className="p-1 momi-muted hover:momi-text shrink-0 rounded-lg transition"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Guided Mobile Install Modal */}
      {showGuideModal && (
        <div
          onClick={() => setShowGuideModal(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl momi-surface-elevated border momi-border flex items-center justify-center momi-gold shrink-0">
                  {isInAppBrowser ? (
                    <ExternalLink className="w-4 h-4" />
                  ) : isSafariIOS ? (
                    <Share className="w-4 h-4" />
                  ) : (
                    <Smartphone className="w-4 h-4" />
                  )}
                </div>
                <h3 className="font-display text-base font-bold momi-text leading-tight">
                  Install MomiCore on Your Phone
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install instructions"
                className="w-8 h-8 rounded-xl momi-surface-elevated border momi-border flex items-center justify-center momi-muted hover:momi-text shrink-0"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs sm:text-sm momi-muted leading-relaxed momi-surface-elevated border momi-border rounded-2xl p-4">
              {isInAppBrowser ? (
                <>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">1.</span>
                    <span>
                      Tap the menu button (<strong className="momi-text">⋮</strong> or{' '}
                      <strong className="momi-text">⋯</strong>) inside this app&apos;s browser.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">2.</span>
                    <span>
                      Choose <strong className="momi-text">Open in Browser</strong> (Chrome on
                      Android or Safari on iPhone/iPad).
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">3.</span>
                    <span>Then add MomiCore to your home screen for the full app experience.</span>
                  </p>
                </>
              ) : isSafariIOS ? (
                <>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">1.</span>
                    <span>
                      Tap the <strong className="momi-text">Share</strong> icon in your Safari
                      toolbar.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">2.</span>
                    <span>
                      Scroll down and tap{' '}
                      <strong className="momi-text">Add to Home Screen</strong>.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">3.</span>
                    <span>
                      Tap <strong className="momi-text">Add</strong> in the top right corner to
                      install MomiCore.
                    </span>
                  </p>
                </>
              ) : isIOS ? (
                <>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">1.</span>
                    <span>
                      Tap the <strong className="momi-text">Share</strong> icon in your browser bar,
                      or open this page in <strong className="momi-text">Safari</strong>.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">2.</span>
                    <span>
                      Select <strong className="momi-text">Add to Home Screen</strong>.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">3.</span>
                    <span>
                      Tap <strong className="momi-text">Add</strong> to launch MomiCore full screen.
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">1.</span>
                    <span>
                      Tap the browser menu (<strong className="momi-text">⋮</strong>) in the top
                      right corner.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">2.</span>
                    <span>
                      Tap <strong className="momi-text">Install app</strong> or{' '}
                      <strong className="momi-text">Add to Home screen</strong>.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <span className="font-bold momi-gold shrink-0">3.</span>
                    <span>Confirm to add MomiCore to your device for instant launch.</span>
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[42px] rounded-xl mc-btn-copper font-bold text-xs shadow-lg"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
