import React, { useCallback, useEffect, useState } from 'react';
import { User, Product } from '../types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MarketView } from './MarketView';
import { MomiMessengerView, TradeInquiryProduct } from './MomiMessengerView';
import { AppSwitcherButton } from './AppSwitcherButton';
import {
  Check,
  Download,
  MessageCircle,
  Share2,
  ShoppingBag,
  Store,
  UserCheck,
  X,
} from 'lucide-react';

export type TradeTab = 'market' | 'chat';
export type TradeRole = 'buyer' | 'seller';

interface MomiTradeViewProps {
  currentUser: User | null;
  hasAuthSession?: boolean;
  initialTab?: TradeTab;
  onTabChange: (tab: TradeTab) => void;
  onUpdateUser: (user: User) => void;
  onRequireAuth: (context: 'market' | 'chat') => void;
  onLogout?: () => Promise<void> | void;
  onOpenFullApp: () => void;
}

const ROLE_STORAGE_KEY = 'momi_trade_role';

export const MomiTradeView: React.FC<MomiTradeViewProps> = ({
  currentUser,
  hasAuthSession = false,
  initialTab = 'market',
  onTabChange,
  onUpdateUser,
  onRequireAuth,
  onLogout,
  onOpenFullApp,
}) => {
  const [activeTab, setActiveTab] = useState<TradeTab>(initialTab);
  const [role, setRole] = useState<TradeRole>(() => {
    if (typeof window === 'undefined') return 'buyer';
    const saved = window.localStorage.getItem(ROLE_STORAGE_KEY);
    return saved === 'seller' ? 'seller' : 'buyer';
  });
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [inquiryProduct, setInquiryProduct] = useState<TradeInquiryProduct | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const { isInstalled, isInstallable, isIOS, isInAppBrowser, install } = usePWAInstall();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const switchTab = useCallback(
    (tab: TradeTab) => {
      setActiveTab(tab);
      onTabChange(tab);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [onTabChange]
  );

  const handleToggleRole = (nextRole: TradeRole) => {
    setRole(nextRole);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(ROLE_STORAGE_KEY, nextRole);
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleAskSeller = useCallback(
    (product: Product) => {
      setInquiryProduct({
        id: product.id,
        name: product.name,
        price: product.price,
        category: product.category,
      });
      switchTab('chat');
    },
    [switchTab]
  );

  const handleCopyTradeLink = async () => {
    const shareUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/trade/` : '/trade/';
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Fallback ignored silently
    }
  };

  const handleInstallTrade = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowInstallGuide(true);
  };

  return (
    <div className="min-h-[100dvh] momi-shell flex flex-col">
      {/* Compact Independent Header (only shown on Marketplace tab; Messenger has its own compact header) */}
      {activeTab === 'market' && (
        <header className="sticky top-0 z-30 bg-[linear-gradient(180deg,#470819_0%,#063326_100%)] border-b border-[#d89756]/45 backdrop-blur-xl shadow-md">
          <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/trade-pwa-192x192.png"
                alt="Momi Trade"
                className="w-8 h-8 rounded-lg border border-[#d89756]/70 shadow-sm shrink-0 object-cover"
              />
              <div className="min-w-0">
                <h1 className="font-display text-sm font-bold momi-gold leading-tight truncate">
                  Momi Trade
                </h1>
                <p className="text-[10px] text-emerald-200/85 leading-none truncate">
                  Marketplace &amp; Messenger · {role === 'seller' ? 'Seller' : 'Buyer'} Mode
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => void handleInstallTrade()}
                  className="mc-btn-copper min-h-[30px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 whitespace-nowrap"
                >
                  <Download className="w-3 h-3" />
                  <span className="hidden sm:inline">Install</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopyTradeLink()}
                aria-label="Copy Momi Trade link"
                title="Copy standalone link"
                className="mc-btn-raised min-h-[30px] px-2.5 rounded-full text-[10px] font-bold momi-gold flex items-center gap-1"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-300" />
                    <span className="text-emerald-300 hidden sm:inline">Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3 h-3" />
                    <span className="hidden sm:inline">Link</span>
                  </>
                )}
              </button>

              <AppSwitcherButton
                currentApp="trade"
                compact
                onOpenCore={onOpenFullApp}
                onOpenMarket={() => switchTab('market')}
              />
            </div>
          </div>

          {/* Buyer / Seller Mode Bar */}
          <div className="max-w-7xl mx-auto px-3 sm:px-4 pb-2 flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl p-0.5 bg-black/30 border border-[#d89756]/30">
              <button
                type="button"
                onClick={() => handleToggleRole('buyer')}
                className={`min-h-[28px] px-3 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition ${
                  role === 'buyer' ? 'mc-btn-copper' : 'momi-muted hover:momi-text'
                }`}
              >
                <UserCheck className="w-3 h-3" />
                <span>Buyer</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleRole('seller')}
                className={`min-h-[28px] px-3 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition ${
                  role === 'seller' ? 'mc-btn-copper' : 'momi-muted hover:momi-text'
                }`}
              >
                <Store className="w-3 h-3" />
                <span>Seller</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => switchTab('chat')}
              className="mc-btn-raised min-h-[28px] px-3 rounded-full text-[11px] font-bold momi-gold flex items-center gap-1.5 relative"
            >
              <MessageCircle className="w-3 h-3" />
              <span>Open Chat</span>
              {unreadChatCount > 0 && (
                <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-emerald-600 text-white text-[9px] font-mono-tabular flex items-center justify-center">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </button>
          </div>
        </header>
      )}

      {/* Main Content Area — Strictly Marketplace + Messenger Only */}
      <main className="flex-1">
        {activeTab === 'market' ? (
          <div className="pb-20">
            {role === 'seller' && (
              <div className="max-w-7xl mx-auto px-3 sm:px-4 pt-3">
                <div className="rounded-xl p-3 bg-[linear-gradient(135deg,rgba(6,51,38,0.82),rgba(71,8,25,0.82))] border border-[#d89756]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2.5">
                    <Store className="w-4 h-4 momi-gold shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold momi-gold">Seller Desk Active</p>
                      <p className="text-[11px] text-emerald-100/85 leading-snug">
                        Share your standalone Momi Trade link with customers and answer orders directly inside Messenger.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyTradeLink()}
                      className="mc-btn-raised min-h-[32px] px-3 rounded-lg text-[11px] font-bold momi-gold flex items-center gap-1.5"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Share2 className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'Link Copied' : 'Copy Store Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchTab('chat')}
                      className="mc-btn-copper min-h-[32px] px-3 rounded-lg text-[11px] font-bold flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Buyer Chats</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <MarketView
              currentUser={currentUser}
              onUpdateUser={onUpdateUser}
              onRequireAuth={() => onRequireAuth('market')}
              embedded
              onAskSeller={handleAskSeller}
            />
          </div>
        ) : (
          <MomiMessengerView
            currentUser={currentUser}
            hasAuthSession={hasAuthSession}
            isStandalone
            tradeMode
            inquiryProduct={inquiryProduct}
            onClearInquiry={() => setInquiryProduct(null)}
            onOpenMarket={() => switchTab('market')}
            onRequireAuth={() => onRequireAuth('chat')}
            onLogout={onLogout}
            onOpenShort={shortId => {
              if (typeof window !== 'undefined') {
                window.location.assign(`/shorts?short=${encodeURIComponent(shortId)}`);
              }
            }}
            onOpenMainApp={onOpenFullApp}
            onUnreadChange={setUnreadChatCount}
          />
        )}
      </main>

      {/* Dedicated 2-Tab Bottom Navigation Bar — ONLY Marketplace & Messenger */}
      <nav
        aria-label="Momi Trade navigation"
        className="fixed bottom-0 inset-x-0 z-40 bg-[linear-gradient(180deg,rgba(27,4,10,0.96)_0%,rgba(6,51,38,0.98)_100%)] border-t border-[#d89756]/45 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-lg mx-auto px-4 py-2 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => switchTab('market')}
            className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition ${
              activeTab === 'market'
                ? 'mc-btn-copper'
                : 'mc-btn-raised momi-gold opacity-85 hover:opacity-100'
            }`}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>Marketplace</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('chat')}
            className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition relative ${
              activeTab === 'chat'
                ? 'mc-btn-copper'
                : 'mc-btn-raised momi-gold opacity-85 hover:opacity-100'
            }`}
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>Messenger</span>
            {unreadChatCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-mono-tabular flex items-center justify-center border border-white/25">
                {unreadChatCount > 99 ? '99+' : unreadChatCount}
              </span>
            )}
          </button>
        </div>
      </nav>

      {/* Install Guide Modal (iOS Safari / Manual Browser Install) */}
      {showInstallGuide && (
        <div
          onClick={() => setShowInstallGuide(false)}
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-2xl p-5 space-y-3 border border-[#d89756]/60 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/trade-pwa-192x192.png"
                  alt="Momi Trade"
                  className="w-10 h-10 rounded-xl border border-[#d89756]/70 object-cover"
                />
                <div>
                  <h2 className="font-display text-sm font-bold momi-gold">Install Momi Trade</h2>
                  <p className="text-[10px] momi-muted">Standalone Marketplace &amp; Chat</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                aria-label="Close install guide"
                className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5 momi-gold" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs momi-muted space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>Tap the <strong className="momi-text">Share</strong> button in Safari.</li>
                <li>Scroll down and choose <strong className="momi-text">Add to Home Screen</strong>.</li>
                <li>Tap <strong className="momi-gold">Add</strong> to launch Momi Trade standalone.</li>
              </ol>
            ) : isInAppBrowser ? (
              <p className="text-xs momi-muted leading-relaxed">
                Open this link (<strong className="momi-gold font-mono-tabular">/trade/</strong>) in Chrome or Safari, then tap <strong className="momi-text">Add to Home Screen / Install app</strong>.
              </p>
            ) : (
              <p className="text-xs momi-muted leading-relaxed">
                Open your browser menu (<strong className="momi-text">⋮</strong>) and tap <strong className="momi-gold">Install app</strong> or <strong className="momi-gold">Add to Home screen</strong> to install Momi Trade on its own icon.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="w-full mc-btn-copper min-h-[38px] rounded-xl text-xs font-bold"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
