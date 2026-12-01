import React from 'react';
import { User } from '../types';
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
    { label: 'Channels & Long Videos', icon: Tv, view: 'videos' },
    { label: 'Add Friends', icon: UserPlus, view: 'add_friends' },
    { label: 'Creator Center', icon: Sparkles, view: 'creator_center' },
    { label: 'Drafts', icon: FileText, view: 'drafts' },
    { label: 'History', icon: History, view: 'history' },
    { label: 'Orders', icon: ShoppingBag, view: 'orders' },
    { label: 'Cart', icon: ShoppingCart, view: 'cart' },
    { label: `Wallet (Coins: ${currentUser?.coins ?? 0})`, icon: Wallet, view: 'wallet' },
    { label: 'Community Guidelines', icon: ShieldCheck, view: 'guidelines' },
    { label: 'Scan QR Code', icon: QrCode, view: 'scan' },
    { label: 'Help & Feedback', icon: HelpCircle, view: 'help' },
    { label: 'Settings & APK', icon: Settings, view: 'settings' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-80 max-w-[85vw] bg-zinc-950 border-r border-zinc-800 h-full flex flex-col z-10 text-white shadow-2xl p-6 overflow-y-auto">
        <div className="flex items-center justify-between pb-6 border-b border-zinc-800">
          {currentUser ? (
            <div className="flex items-center gap-3">
              <img src={currentUser.avatar} alt={currentUser.name} className="w-12 h-12 rounded-full object-cover border border-[#FF2442]" />
              <div>
                <h3 className="font-bold text-sm truncate max-w-[150px]">{currentUser.name}</h3>
                <p className="text-xs text-zinc-400">@{currentUser.username}</p>
              </div>
            </div>
          ) : (
            <div>
              <h3 className="font-bold text-sm">Guest Visitor</h3>
              <p className="text-xs text-zinc-400">Sign in to connect Supabase</p>
            </div>
          )}
          <button onClick={onClose} className="p-2 hover:bg-zinc-800 rounded-full">
            <X className="w-5 h-5 text-zinc-400" />
          </button>
        </div>

        {currentUser?.isAdmin && (
          <div className="my-4">
            <button
              onClick={() => {
                onNavigate('admin');
                onClose();
              }}
              className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-[#FF2442]/30 transition-all"
            >
              <ShieldAlert className="w-5 h-5" />
              Admin Dashboard
            </button>
          </div>
        )}

        <div className="flex-1 py-4 space-y-1">
          {menuItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={idx}
                onClick={() => {
                  onNavigate(item.view);
                  onClose();
                }}
                className="w-full flex items-center gap-4 px-4 py-3 rounded-xl hover:bg-zinc-900 text-zinc-300 hover:text-white transition-colors text-sm font-medium"
              >
                <Icon className="w-5 h-5 text-[#FF2442]" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="pt-4 border-t border-zinc-800">
          {currentUser ? (
            <button
              onClick={() => {
                onLogout();
                onClose();
              }}
              className="w-full py-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-red-400 rounded-xl flex items-center justify-center gap-2 font-medium text-sm transition-colors"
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
              className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white rounded-xl flex items-center justify-center gap-2 font-semibold text-sm transition-colors"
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
