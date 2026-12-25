import React, { useState } from 'react';
import { FEATURES } from '../config/features';
import { Bell, BookOpen, Check, ExternalLink, LayoutGrid, ShoppingBag, X } from 'lucide-react';

export type MomiAppKey = 'core' | 'lite' | 'messenger' | 'trade';

interface AppSwitcherButtonProps {
  currentApp: MomiAppKey;
  unreadNotificationsCount?: number;
  onOpenNotifications?: () => void;
  onOpenMarket?: () => void;
  onOpenEbooks?: () => void;
  onOpenCore?: () => void;
  onOpenLite?: () => void;
  onOpenMessenger?: () => void;
  onOpenTrade?: () => void;
  compact?: boolean;
  className?: string;
}

interface AppEntry {
  key: MomiAppKey;
  name: string;
  tagline: string;
  href: string;
  icon: string;
  badge: string;
}

const ALL_MOMI_APPS: AppEntry[] = [
  {
    key: 'core',
    name: 'MomiCore',
    tagline: 'Shorts, Videos, Studios, Explore & Ebooks',
    href: '/shorts',
    icon: '/pwa-192x192.png',
    badge: 'Main App',
  },
  {
    key: 'lite',
    name: 'Momi Lite',
    tagline: 'Fast, lightweight Shorts, Images & Studio',
    href: '/lite/',
    icon: '/lite-pwa-192x192.png',
    badge: 'Installable',
  },
  {
    key: 'messenger',
    name: 'Momi Messenger',
    tagline: 'Direct chats, Groups & Creator Channels',
    href: '/messenger/',
    icon: '/messenger-pwa-192x192.png',
    badge: 'Installable',
  },
  {
    key: 'trade',
    name: 'Momi Trade',
    tagline: 'Standalone Marketplace app for buyers & sellers',
    href: '/trade/',
    icon: '/trade-pwa-192x192.png',
    badge: 'Installable',
  },
];

const MOMI_APPS: AppEntry[] = ALL_MOMI_APPS.filter(app =>
  app.key === 'messenger' ? FEATURES.MESSENGER_ENABLED : true
);

export const AppSwitcherButton: React.FC<AppSwitcherButtonProps> = ({
  currentApp,
  unreadNotificationsCount = 0,
  onOpenNotifications,
  onOpenMarket,
  onOpenEbooks,
  onOpenCore,
  onOpenLite,
  onOpenMessenger,
  onOpenTrade,
  compact = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  const handleSelect = (app: AppEntry) => {
    setOpen(false);
    if (app.key === currentApp) return;

    if (app.key === 'core' && onOpenCore) {
      onOpenCore();
      return;
    }
    if (app.key === 'lite' && onOpenLite) {
      onOpenLite();
      return;
    }
    if (app.key === 'messenger' && onOpenMessenger) {
      onOpenMessenger();
      return;
    }
    if (app.key === 'trade' && onOpenTrade) {
      onOpenTrade();
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.assign(app.href);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Switch MomiCore apps"
        title="Switch Apps"
        className={`mc-btn-raised ${
          compact ? 'w-8 h-8' : 'h-9 w-9'
        } rounded-full flex items-center justify-center shrink-0 relative ${className}`}
      >
        <LayoutGrid className={compact ? 'w-3.5 h-3.5 momi-gold' : 'w-4 h-4 momi-gold'} />
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-2xl border border-[#d89756]/60 overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 bg-[linear-gradient(180deg,#470819_0%,#063326_100%)] border-b border-[#d89756]/40 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold momi-gold leading-tight">
                  MomiCore Apps
                </h2>
                <p className="text-[10px] text-emerald-200/80">
                  Switch or install each app independently
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close app switcher"
                className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5 momi-gold" />
              </button>
            </div>

            <div className="p-3 space-y-2">
              {MOMI_APPS.map(app => {
                const isActive = app.key === currentApp;
                return (
                  <button
                    key={app.key}
                    type="button"
                    onClick={() => handleSelect(app)}
                    className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition active:scale-[0.99] ${
                      isActive
                        ? 'bg-[linear-gradient(135deg,rgba(71,8,25,0.92),rgba(6,51,38,0.92))] border-[#eeb97a]'
                        : 'momi-card border-[#d89756]/35 hover:border-[#eeb97a]/75'
                    }`}
                  >
                    <img
                      src={app.icon}
                      alt={app.name}
                      className="w-11 h-11 rounded-xl object-cover border border-[#d89756]/70 shrink-0 shadow-md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold momi-text truncate">{app.name}</span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${
                            isActive
                              ? 'bg-emerald-950/90 border-emerald-400/50 text-emerald-300'
                              : 'bg-[#2a0813]/80 border-[#d89756]/40 momi-gold'
                          }`}
                        >
                          {isActive ? 'Current' : app.badge}
                        </span>
                      </div>
                      <p className="text-[10.5px] momi-muted leading-snug mt-0.5 line-clamp-1">
                        {app.tagline}
                      </p>
                    </div>
                    {isActive ? (
                      <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                    ) : (
                      <ExternalLink className="w-3.5 h-3.5 momi-gold shrink-0" />
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  if (onOpenMarket) {
                    onOpenMarket();
                  } else if (typeof window !== 'undefined') {
                    window.location.assign('/market');
                  }
                }}
                className="w-full mc-btn-raised min-h-[36px] px-3 rounded-xl text-xs font-bold momi-gold flex items-center justify-between gap-2 mt-1"
              >
                <span className="flex items-center gap-2">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Marketplace</span>
                </span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-400/50 text-emerald-300">
                  Public
                </span>
              </button>

              {FEATURES.EBOOKS_ENABLED && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (onOpenEbooks) {
                      onOpenEbooks();
                    } else if (typeof window !== 'undefined') {
                      window.location.assign('/ebooks');
                    }
                  }}
                  className="w-full mc-btn-raised min-h-[36px] px-3 rounded-xl text-xs font-bold momi-gold flex items-center justify-between gap-2 mt-1"
                >
                  <span className="flex items-center gap-2">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Ebooks</span>
                  </span>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[#2a0813]/80 border border-[#d89756]/40 momi-gold">
                    Reader
                  </span>
                </button>
              )}

              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenNotifications();
                  }}
                  className="w-full mc-btn-raised min-h-[36px] px-3 rounded-xl text-xs font-bold momi-gold flex items-center justify-between gap-2 mt-1"
                >
                  <span className="flex items-center gap-2">
                    <Bell className="w-3.5 h-3.5" />
                    <span>Notifications Hub</span>
                  </span>
                  {unreadNotificationsCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-mono-tabular flex items-center justify-center">
                      {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
