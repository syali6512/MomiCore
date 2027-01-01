import React from 'react';
import { User } from '../types';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { Compass, Home, MessageCircle, Plus, User as UserIcon } from 'lucide-react';

export type BottomNavTab =
  | 'home'
  | 'explore'
  | 'shorts'
  | 'sphere'
  | 'ebooks'
  | 'chat'
  | 'profile'
  | 'anime'
  | 'music';

interface BottomNavBarProps {
  activeTab: BottomNavTab;
  currentUser: User | null;
  unreadChatCount?: number;
  onGoHome: () => void;
  onGoExplore: () => void;
  onCreate: () => void;
  onGoShorts?: () => void;
  onGoMomiSphere?: () => void;
  onGoEbooks?: () => void;
  onGoChat: () => void;
  onOpenProfile: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  currentUser,
  unreadChatCount = 0,
  onGoHome,
  onGoExplore,
  onCreate,
  onGoChat,
  onOpenProfile,
}) => {
  const isHome = activeTab === 'home';
  const isExplore = activeTab === 'explore';
  const isChat = activeTab === 'chat';
  const isProfile = activeTab === 'profile';

  const activeCls = 'text-[#e5b97a]';
  const inactiveCls = 'text-[#e5dac5] hover:text-[#f3e3c2]';

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-30 select-none shadow-[0_-8px_28px_rgba(0,0,0,0.42)]"
    >
      {/* Emerald & Gold 5-Item Navigation Bar */}
      <div className="bg-[linear-gradient(180deg,#062a20_0%,#031a14_100%)] border-t border-[#d8a663]/30">
        <div className="max-w-lg mx-auto h-[68px] grid grid-cols-5 items-center px-1">
          {/* 1. Home */}
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Home"
            aria-current={isHome ? 'page' : undefined}
            className={`h-full min-w-[44px] flex flex-col items-center justify-center gap-1 active:scale-95 transition ${
              isHome ? activeCls : inactiveCls
            }`}
          >
            <Home className={`w-[22px] h-[22px] ${isHome ? 'stroke-[2.2]' : 'stroke-[1.75]'}`} />
            <span className="font-sans text-[11px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap">
              Home
            </span>
          </button>

          {/* 2. Explore */}
          <button
            type="button"
            onClick={onGoExplore}
            aria-label="Explore"
            aria-current={isExplore ? 'page' : undefined}
            className={`h-full min-w-[44px] flex flex-col items-center justify-center gap-1 active:scale-95 transition ${
              isExplore ? activeCls : inactiveCls
            }`}
          >
            <Compass className={`w-[22px] h-[22px] ${isExplore ? 'stroke-[2.2]' : 'stroke-[1.75]'}`} />
            <span className="font-sans text-[11px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap">
              Explore
            </span>
          </button>

          {/* 3. Center Raised Circular Gold Upload Button */}
          <button
            type="button"
            onClick={onCreate}
            aria-label="Upload"
            className="h-full min-w-[44px] flex flex-col items-center justify-center gap-0.5 active:translate-y-[1px] transition group"
          >
            <span className="w-[42px] h-[42px] -mt-1 rounded-full bg-[linear-gradient(180deg,#ecc182_0%,#c98c44_55%,#9f6425_100%)] border border-[#f5d59c]/85 shadow-[inset_0_2px_3px_rgba(255,244,218,0.55),inset_0_-3px_5px_rgba(74,40,8,0.45),0_4px_12px_rgba(0,0,0,0.48)] flex items-center justify-center group-hover:brightness-105 transition">
              <Plus className="w-5 h-5 text-[#231305] stroke-[2.5]" />
            </span>
            <span className="font-sans text-[11px] font-semibold leading-none tracking-[0.01em] text-[#e5b97a] whitespace-nowrap">
              Upload
            </span>
          </button>

          {/* 4. Chat */}
          <button
            type="button"
            onClick={onGoChat}
            aria-label="Chat"
            aria-current={isChat ? 'page' : undefined}
            className={`h-full min-w-[44px] flex flex-col items-center justify-center gap-1 active:scale-95 transition relative ${
              isChat ? activeCls : inactiveCls
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <MessageCircle
                className={`w-[22px] h-[22px] ${isChat ? 'stroke-[2.2]' : 'stroke-[1.75]'}`}
              />
              {unreadChatCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-0.5 rounded-full bg-[#BA1D2F] border border-[#f3dfb8] text-[9px] font-mono-tabular font-bold text-white flex items-center justify-center leading-none shadow-sm">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </span>
            <span className="font-sans text-[11px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap">
              Chat
            </span>
          </button>

          {/* 5. Profile */}
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Profile"
            aria-current={isProfile ? 'page' : undefined}
            className={`h-full min-w-[44px] flex flex-col items-center justify-center gap-1 active:scale-95 transition ${
              isProfile ? activeCls : inactiveCls
            }`}
          >
            {currentUser?.avatar && !currentUser.avatar.includes('momiroot_custom_logo') ? (
              <img
                src={sanitizeMediaSrc(currentUser.avatar, '')}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className={`w-[22px] h-[22px] rounded-full object-cover transition ${
                  isProfile
                    ? 'ring-2 ring-[#e5b97a]'
                    : 'ring-1 ring-[#e5dac5]/60'
                }`}
              />
            ) : (
              <UserIcon
                className={`w-[22px] h-[22px] ${isProfile ? 'stroke-[2.2]' : 'stroke-[1.75]'}`}
              />
            )}
            <span className="font-sans text-[11px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap">
              Profile
            </span>
          </button>
        </div>
      </div>

      {/* Crimson Bottom Safe-Area Strip matching reference menu */}
      <div className="bg-[#520d1d] w-full pb-safe">
        <div className="h-[10px] w-full flex items-center justify-center">
          <span className="w-28 h-[3px] rounded-full bg-white/35" aria-hidden="true" />
        </div>
      </div>
    </nav>
  );
};
