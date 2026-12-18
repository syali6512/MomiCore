import React, { useEffect, useRef, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface OfflineIndicatorProps {
  aboveBottomNav?: boolean;
  aboveMusicPlayer?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  aboveBottomNav = false,
  aboveMusicPlayer = false,
}) => {
  const isOnline = useOnlineStatus();
  const prevOnlineRef = useRef(isOnline);
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    if (!prevOnlineRef.current && isOnline) {
      setShowBackOnline(true);
      const timer = window.setTimeout(() => setShowBackOnline(false), 2600);
      prevOnlineRef.current = isOnline;
      return () => window.clearTimeout(timer);
    }
    prevOnlineRef.current = isOnline;
  }, [isOnline]);

  if (isOnline && !showBackOnline) {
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
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-4 right-4 z-[55] mx-auto max-w-sm pointer-events-none pb-[env(safe-area-inset-bottom)] ${bottomOffsetClass}`}
    >
      <div
        className={`flex items-center justify-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold shadow-xl backdrop-blur-xl border ${
          isOnline
            ? 'bg-emerald-950/92 border-emerald-400/50 text-emerald-100'
            : 'bg-amber-950/92 border-amber-400/55 text-amber-100'
        }`}
      >
        {isOnline ? (
          <>
            <Wifi className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>Back online — syncing latest feed</span>
          </>
        ) : (
          <>
            <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0 animate-pulse" />
            <span>Offline mode — showing cached content</span>
          </>
        )}
      </div>
    </div>
  );
};
