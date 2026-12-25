import React from 'react';
import { User } from '../types';
import { FEATURES } from '../config/features';
import { PWAInstallButton } from './PWAInstallButton';
import { VerifiedBadge } from './VerifiedBadge';
import {
  X,
  UserPlus,
  Sparkles,
  FileText,
  History,
  ShoppingBag,
  ShoppingCart,
  Wallet,
  ShieldCheck,
  QrCode,
  HelpCircle,
  Settings,
  ShieldAlert,
  LogOut,
  LogIn,
  Tv,
  Music2,
  BookOpen,
} from 'lucide-react';

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onNavigate: (view: string) => void;
  onLogout: () => void;
  onOpenAuth: () => void;
}

export const Drawer: React.FC<DrawerProps> = ({ isOpen, onClose, currentUser, onNavigate, onLogout, onOpenAuth }) => {
  if (!isOpen) return null;

  const menuItems = [
    { label: 'Studios & Long Videos', icon: Tv, view: 'videos' },
    ...(FEATURES.EBOOKS_ENABLED ? [{ label: 'Ebooks', icon: BookOpen, view: 'ebooks' }] : []),
    ...(FEATURES.MUSIC_ENABLED ? [{ label: 'No-Copyright Video & Audio', icon: Music2, view: 'library' }] : []),
    { label: 'Add Friends', icon: UserPlus, view: 'add_friends' },
    { label: 'Creator Center', icon: Sparkles, view: 'creator_center' },
    { label: 'Drafts', icon: FileText, view: 'drafts' },
    { label: 'History', icon: History, view: 'history' },
    ...(FEATURES.MARKET_ENABLED
      ? [
          { label: 'Orders', icon: ShoppingBag, view: 'orders' },
          { label: 'Cart', icon: ShoppingCart, view: 'cart' },
          {
            label: currentUser?.isAdmin ? 'Wallet (Unlimited Credits ∞)' : `Wallet (Coins: ${currentUser?.coins ?? 0})`,
            icon: Wallet,
            view: 'wallet',
          },
        ]
      : []),
    { label: 'Community Guidelines', icon: ShieldCheck, view: 'guidelines' },
    { label: 'Scan QR Code', icon: QrCode, view: 'scan' },
    { label: 'Help & Feedback', icon: HelpCircle, view: 'help' },
    { label: 'Settings & Distribution', icon: Settings, view: 'settings' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-80 max-w-[85vw] momi-modal border-r h-full flex flex-col z-10 p-6 overflow-y-auto">
        <div className="flex items-center justify-between pb-5 border-b momi-border">
          {currentUser ? (
            <div className="flex items-center gap-3 min-w-0">
              <img src={currentUser.avatar} alt={currentUser.name} className="w-12 h-12 rounded-xl object-cover border momi-border-strong shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <h3 className="font-display font-bold text-sm truncate momi-text">{currentUser.name}</h3>
                  <VerifiedBadge isVerified={currentUser.isVerified} isAdmin={currentUser.isAdmin} badgeTitle={currentUser.badgeTitle} mode="icon" />
                </div>
                <p className="text-xs momi-gold font-mono-tabular truncate">@{currentUser.username}</p>
              </div>
            </div>
          ) : (
            <div>
              <h3 className="font-display font-bold text-sm momi-text">Guest Visitor</h3>
              <p className="text-xs momi-muted">Sign in to connect Supabase</p>
            </div>
          )}
          <button
            onClick={onClose}
            aria-label="Close drawer"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center momi-btn-secondary rounded-xl shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {currentUser?.isAdmin && (
          <div className="my-3 space-y-2">
            <div className="p-3 bg-gradient-to-r from-amber-500/15 via-emerald-500/10 to-amber-500/15 border border-amber-500/40 rounded-xl">
              <div className="flex items-center gap-2 mb-1 text-amber-300 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                <span>Owner Master Clearance</span>
              </div>
              <p className="text-[11px] momi-muted leading-tight">
                Unlimited Credits active (∞). Full access to Treasury, Audit Ledger &amp; Management.
              </p>
            </div>
            <button
              onClick={() => {
                onNavigate('admin');
                onClose();
              }}
              className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold rounded-xl flex items-center justify-center gap-2 transition-all text-xs tracking-wide shadow-lg"
            >
              <ShieldAlert className="w-4 h-4" />
              Admin &amp; Treasury Console
            </button>
          </div>
        )}

        <div className="my-3">
          <PWAInstallButton />
        </div>

        <div className="flex-1 py-2 space-y-1">
          {menuItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={idx}
                onClick={() => {
                  onNavigate(item.view);
                  onClose();
                }}
                className="w-full min-h-[44px] flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl hover:bg-white/5 momi-text transition-colors text-xs font-medium text-left"
              >
                <Icon className="w-4 h-4 momi-gold shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="pt-4 border-t momi-border">
          {currentUser ? (
            <button
              onClick={() => {
                onLogout();
                onClose();
              }}
              className="w-full min-h-[44px] py-3 momi-btn-secondary hover:text-red-400 rounded-xl flex items-center justify-center gap-2 font-semibold text-xs transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          ) : (
            <button
              onClick={() => {
                onOpenAuth();
                onClose();
              }}
              className="w-full min-h-[44px] py-3 momi-btn-primary rounded-xl flex items-center justify-center gap-2 font-semibold text-xs transition-colors"
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
