import React, { useEffect, useState } from 'react';
import { Compass, Film, Music, Sparkles, UploadCloud, X } from 'lucide-react';
import { MomiLogo } from './MomiLogo';

const GUEST_WELCOME_DISMISSED_KEY = 'momicore_guest_welcome_dismissed';

interface GuestModeModalProps {
  isAuthenticated: boolean;
  suppressed?: boolean;
  onOpenSignIn: () => void;
}

export const GuestModeModal: React.FC<GuestModeModalProps> = ({
  isAuthenticated,
  suppressed = false,
  onOpenSignIn,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (isAuthenticated || suppressed) {
      setIsOpen(false);
      return;
    }

    try {
      const dismissed = window.localStorage.getItem(GUEST_WELCOME_DISMISSED_KEY) === 'true';
      if (dismissed) {
        setIsOpen(false);
        return;
      }
    } catch {
      // If storage is unavailable, still allow showing once per mount
    }

    const timer = window.setTimeout(() => {
      setIsOpen(true);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [isAuthenticated, suppressed]);

  const handleClose = () => {
    setIsOpen(false);
    try {
      window.localStorage.setItem(GUEST_WELCOME_DISMISSED_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  };

  if (!isOpen || isAuthenticated || suppressed) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-mode-title"
      onClick={handleClose}
      className="fixed inset-0 z-[55] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-sm momi-modal rounded-3xl p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200"
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close welcome pop-up"
          className="absolute top-3.5 right-3.5 w-9 h-9 rounded-xl momi-surface-elevated border momi-border flex items-center justify-center momi-muted hover:momi-text transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center space-y-2.5 pt-1">
          <MomiLogo size={54} />
          <div className="space-y-1">
            <h2 id="guest-mode-title" className="font-display text-xl font-bold momi-text">
              Explore MomiCore without login
            </h2>
            <p className="text-xs momi-muted leading-relaxed">
              Browse Shorts, Home, Explore, Music, and Studios freely in Guest Mode. Sign in only when you are ready to upload.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] momi-muted">
          <div className="momi-surface-elevated border momi-border rounded-xl px-3 py-2 flex items-center gap-2">
            <Film className="w-3.5 h-3.5 momi-gold shrink-0" />
            <span className="truncate momi-text font-medium">Watch Shorts</span>
          </div>
          <div className="momi-surface-elevated border momi-border rounded-xl px-3 py-2 flex items-center gap-2">
            <Compass className="w-3.5 h-3.5 momi-gold shrink-0" />
            <span className="truncate momi-text font-medium">Surf All Pages</span>
          </div>
          <div className="momi-surface-elevated border momi-border rounded-xl px-3 py-2 flex items-center gap-2">
            <Music className="w-3.5 h-3.5 momi-gold shrink-0" />
            <span className="truncate momi-text font-medium">Play Music</span>
          </div>
          <div className="momi-surface-elevated border momi-border rounded-xl px-3 py-2 flex items-center gap-2">
            <UploadCloud className="w-3.5 h-3.5 momi-gold shrink-0" />
            <span className="truncate momi-text font-medium">Login to Upload</span>
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleClose}
            className="w-full min-h-[44px] rounded-xl mc-btn-copper text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg transition active:scale-[0.98]"
          >
            <Sparkles className="w-4 h-4" />
            <span>Explore as Guest</span>
          </button>

          <button
            type="button"
            onClick={() => {
              handleClose();
              onOpenSignIn();
            }}
            className="w-full min-h-[40px] rounded-xl mc-btn-raised text-xs font-semibold momi-gold transition"
          >
            Sign in with Google or WhatsApp
          </button>
        </div>
      </div>
    </div>
  );
};
