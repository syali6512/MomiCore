import React from 'react';
import { User } from '../types';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { Compass, Film, Home, Plus, User as UserIcon } from 'lucide-react';

export type BottomNavTab = 'home' | 'explore' | 'shorts' | 'profile' | 'anime' | 'music';

interface BottomNavBarProps {
  activeTab: BottomNavTab;
  currentUser: User | null;
  onGoHome: () => void;
  onGoExplore: () => void;
  onCreate: () => void;
  onGoShorts: () => void;
  onOpenProfile: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  currentUser,
  onGoHome,
  onGoExplore,
  onCreate,
  onGoShorts,
  onOpenProfile,
}) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-30 h-16 pb-safe momi-nav backdrop-blur-xl border-t border-[#d89756]/35"
    >
      <div className="max-w-lg mx-auto h-full grid grid-cols-5 items-center px-1">
        {/* 1. Home */}
        <button
          type="button"
          onClick={onGoHome}
          aria-label="Home"
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={`h-full min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
            activeTab === 'home' ? 'momi-gold' : 'momi-muted hover:momi-text'
          }`}
        >
          <Home className={`w-5 h-5 ${activeTab === 'home' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          <span className="text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap">
            Home
          </span>
        </button>

        {/* 2. Explore */}
        <button
          type="button"
          onClick={onGoExplore}
          aria-label="Explore"
          aria-current={activeTab === 'explore' ? 'page' : undefined}
          className={`h-full min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
            activeTab === 'explore' ? 'momi-gold' : 'momi-muted hover:momi-text'
          }`}
        >
          <Compass className={`w-5 h-5 ${activeTab === 'explore' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          <span className="text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap">
            Explore
          </span>
        </button>

        {/* 3. One Upload Button Only (Embossed Raised Copper Gold Center Button) */}
        <button
          type="button"
          onClick={onCreate}
          aria-label="Upload"
          className="h-full min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
        >
          <span className="w-8 h-8 rounded-full mc-btn-copper flex items-center justify-center">
            <Plus className="w-4 h-4 stroke-[2.8]" />
          </span>
          <span className="text-[10px] font-semibold leading-none tracking-tight momi-gold whitespace-nowrap">
            Upload
          </span>
        </button>

        {/* 4. Shorts */}
        <button
          type="button"
          onClick={onGoShorts}
          aria-label="Shorts"
          aria-current={activeTab === 'shorts' ? 'page' : undefined}
          className={`h-full min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
            activeTab === 'shorts' ? 'momi-gold' : 'momi-muted hover:momi-text'
          }`}
        >
          <Film className={`w-5 h-5 ${activeTab === 'shorts' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          <span className="text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap">
            Shorts
          </span>
        </button>

        {/* 5. Profile */}
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Profile"
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          className={`h-full min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
            activeTab === 'profile' ? 'momi-gold' : 'momi-muted hover:momi-text'
          }`}
        >
          {currentUser?.avatar && !currentUser.avatar.includes('momiroot_custom_logo') ? (
            <img
              src={sanitizeMediaSrc(currentUser.avatar, '')}
              alt={currentUser.name}
              referrerPolicy="no-referrer"
              className={`w-6 h-6 rounded-full object-cover transition ${
                activeTab === 'profile'
                  ? 'ring-2 ring-[#d89756]'
                  : 'border border-[#d89756]/55'
              }`}
            />
          ) : (
            <UserIcon
              className={`w-5 h-5 ${activeTab === 'profile' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
          )}
          <span className="text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap">
            Profile
          </span>
        </button>
      </div>
    </nav>
  );
};
