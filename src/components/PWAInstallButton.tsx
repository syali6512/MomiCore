import React, { useState } from 'react';
import { Download, Smartphone, Share, ExternalLink, CheckCircle2 } from 'lucide-react';
import { isInstalledOrNativeApp, usePWAInstall } from '../hooks/usePWAInstall';

export { isInstalledOrNativeApp };

export const PWAInstallButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { isInstalled, isInstallable, isIOS, isAndroid, isSafariIOS, isInAppBrowser, install } =
    usePWAInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const handleInstall = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowInstallGuide(true);
      }
      return;
    }
    setShowInstallGuide(true);
  };

  if (isInstalled) {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-400 text-xs font-semibold">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>MomiCore App Installed</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstall}
        className={`w-full min-h-[44px] py-3 px-6 momi-btn-primary font-semibold text-xs tracking-wide rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg ${className}`}
      >
        <Download className="w-4 h-4" />
        <span>Install MomiCore Web App</span>
      </button>

      {showInstallGuide && (
        <div
          onClick={() => setShowInstallGuide(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl momi-surface-elevated border momi-border flex items-center justify-center momi-gold shrink-0">
                {isInAppBrowser ? (
                  <ExternalLink className="w-5 h-5" />
                ) : isSafariIOS ? (
                  <Share className="w-5 h-5" />
                ) : (
                  <Smartphone className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="font-display text-base font-bold momi-text">
                  Install MomiCore on Your Device
                </h3>
                <p className="text-[10px] momi-gold uppercase tracking-wider">
                  Instant Web App Access
                </p>
              </div>
            </div>

            {isInAppBrowser ? (
              <div className="text-xs momi-muted space-y-2.5 momi-surface-elevated p-3.5 rounded-xl border momi-border leading-relaxed">
                <p>
                  1. Tap the menu icon (<strong className="momi-text">⋮</strong> or{' '}
                  <strong className="momi-text">⋯</strong>) in this app&apos;s browser.
                </p>
                <p>
                  2. Choose <strong className="momi-text">Open in Browser</strong> (Safari on iOS or
                  Chrome on Android).
                </p>
                <p>
                  3. Then select <strong className="momi-gold">Add to Home Screen</strong>.
                </p>
              </div>
            ) : isSafariIOS ? (
              <div className="text-xs momi-muted space-y-2.5 momi-surface-elevated p-3.5 rounded-xl border momi-border leading-relaxed">
                <p>
                  1. Tap the <strong className="momi-text">Share</strong> icon in your Safari
                  toolbar.
                </p>
                <p>
                  2. Scroll down and select{' '}
                  <strong className="momi-gold">Add to Home Screen</strong>.
                </p>
                <p>
                  3. Tap <strong className="momi-text">Add</strong> in the top right corner.
                </p>
              </div>
            ) : isIOS ? (
              <div className="text-xs momi-muted space-y-2.5 momi-surface-elevated p-3.5 rounded-xl border momi-border leading-relaxed">
                <p>
                  1. Tap the <strong className="momi-text">Share</strong> icon or open this page in{' '}
                  <strong className="momi-text">Safari</strong>.
                </p>
                <p>
                  2. Select <strong className="momi-gold">Add to Home Screen</strong>.
                </p>
                <p>
                  3. Tap <strong className="momi-text">Add</strong> to install MomiCore.
                </p>
              </div>
            ) : isAndroid ? (
              <div className="text-xs momi-muted space-y-2.5 momi-surface-elevated p-3.5 rounded-xl border momi-border leading-relaxed">
                <p>
                  1. Open this app in <strong className="momi-text">Google Chrome</strong> or
                  Android Browser.
                </p>
                <p>
                  2. Tap the <strong className="momi-text">three-dot menu (⋮)</strong> at the top
                  right.
                </p>
                <p>
                  3. Tap <strong className="momi-gold">Install app</strong> or{' '}
                  <strong className="momi-gold">Add to Home screen</strong>.
                </p>
              </div>
            ) : (
              <div className="text-xs momi-muted space-y-2.5 momi-surface-elevated p-3.5 rounded-xl border momi-border leading-relaxed">
                <p>
                  1. Click the <strong className="momi-text">Install icon</strong> (⊕ or monitor
                  icon) in your browser address bar.
                </p>
                <p>
                  2. Or open this page on your mobile browser to add MomiCore to your home screen.
                </p>
              </div>
            )}

            <button
              type="button"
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
