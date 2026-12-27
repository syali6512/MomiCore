import React from 'react';
import { User } from '../types';
import { FEATURES } from '../config/features';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { BookOpen, Compass, Film, Home, Library, MessageCircle, Plus, User as UserIcon } from 'lucide-react';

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
  onGoShorts: () => void;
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
  onGoShorts,
  onGoMomiSphere,
  onGoEbooks,
  onGoChat,
  onOpenProfile,
}) => {
  const showSphereTab = FEATURES.MOMISPHERE_ENABLED && Boolean(onGoMomiSphere);
  const showChatTab = !showSphereTab && FEATURES.MESSENGER_ENABLED;
  const showBooksTab = !showSphereTab && !showChatTab && FEATURES.EBOOKS_ENABLED && Boolean(onGoEbooks);
  const gridCols = showSphereTab || showChatTab || showBooksTab ? 'grid-cols-6' : 'grid-cols-5';

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-30 h-16 pb-safe momi-nav backdrop-blur-xl border-t momi-border"
    >
      <div className={`max-w-lg mx-auto h-full grid ${gridCols} items-center px-0.5`}>
        {/* 1. Home */}
        <button
          type="button"
          onClick={onGoHome}
          aria-label="Home"
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={`h-full min-w-[40px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
            activeTab === 'home' ? 'text-[#BA1D2F]' : 'momi-muted hover:momi-text'
          }`}
        >
          <Home className={`w-[18px] h-[18px] ${activeTab === 'home' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          <span className="font-label text-[9px] font-semibold leading-none tracking-tight whitespace-nowrap">
            Home
          </span>
        </button>

        {/* 2. Explore */}
        <button
          type="button"
          onClick={onGoExplore}
          aria-label="Explore"
          aria-current={activeTab === 'explore' ? 'page' : undefined}
          className={`h-full min-w-[40px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
            activeTab === 'explore' ? 'text-[#BA1D2F]' : 'momi-muted hover:momi-text'
          }`}
        >
          <Compass className={`w-[18px] h-[18px] ${activeTab === 'explore' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          <span className="font-label text-[9px] font-semibold leading-none tracking-tight whitespace-nowrap">
            Explore
          </span>
        </button>

        {/* 3. Center Upload Button (3D Crimson) */}
        <button
          type="button"
          onClick={onCreate}
          aria-label="Upload Video"
          className="h-full min-w-[40px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:translate-y-[2px] transition"
        >
          <span className="w-8 h-7 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] flex items-center justify-center">
            <Plus className="w-4 h-4 stroke-[2.8]" />
          </span>
          <span className="font-label text-[9px] font-bold leading-none tracking-tight text-[#BA1D2F] whitespace-nowrap mt-0.5">
            Upload
          </span>
        </button>

        {/* 4. Shorts */}
        <button
          type="button"
          onClick={onGoShorts}
          aria-label="Shorts"
          aria-current={activeTab === 'shorts' ? 'page' : undefined}
          className={`h-full min-w-[40px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
            activeTab === 'shorts' ? 'text-[#BA1D2F]' : 'momi-muted hover:momi-text'
          }`}
        >
          <Film className={`w-[18px] h-[18px] ${activeTab === 'shorts' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          <span className="font-label text-[9px] font-semibold leading-none tracking-tight whitespace-nowrap">
            Shorts
          </span>
        </button>

        {/* 5. MomiSphere (Ebooks, Audiobooks & Music) */}
        {showSphereTab && (
          <button
            type="button"
            onClick={onGoMomiSphere}
            aria-label="MomiSphere"
            aria-current={activeTab === 'sphere' ? 'page' : undefined}
            className={`h-full min-w-[40px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
              activeTab === 'sphere' ? 'text-[#BA1D2F]' : 'momi-muted hover:momi-text'
            }`}
          >
            <Library
              className={`w-[18px] h-[18px] ${activeTab === 'sphere' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
            <span className="font-label text-[9px] font-semibold leading-none tracking-tight whitespace-nowrap">
              Sphere
            </span>
          </button>
        )}

        {/* 5 (legacy fallback). Ebooks */}
        {showBooksTab && (
          <button
            type="button"
            onClick={onGoEbooks}
            aria-label="Books"
            aria-current={activeTab === 'ebooks' ? 'page' : undefined}
            className={`h-full min-w-[40px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
              activeTab === 'ebooks' ? 'text-[#BA1D2F]' : 'momi-muted hover:momi-text'
            }`}
          >
            <BookOpen
              className={`w-[18px] h-[18px] ${activeTab === 'ebooks' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
            <span className="font-label text-[9px] font-semibold leading-none tracking-tight whitespace-nowrap">
              Books
            </span>
          </button>
        )}

        {/* 5 (legacy fallback). Chat */}
        {showChatTab && (
          <button
            type="button"
            onClick={onGoChat}
            aria-label="Chat"
            aria-current={activeTab === 'chat' ? 'page' : undefined}
            className={`h-full min-w-[40px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition relative ${
              activeTab === 'chat' ? 'text-[#BA1D2F]' : 'momi-muted hover:momi-text'
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <MessageCircle
                className={`w-[18px] h-[18px] ${activeTab === 'chat' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
              />
              {unreadChatCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#BA1D2F] border border-white text-[8.5px] font-mono-tabular font-bold text-white flex items-center justify-center leading-none shadow-sm">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </span>
            <span className="font-label text-[9px] font-semibold leading-none tracking-tight whitespace-nowrap">
              Chat
            </span>
          </button>
        )}

        {/* 6. Profile */}
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Profile"
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          className={`h-full min-w-[40px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
            activeTab === 'profile' ? 'text-[#BA1D2F]' : 'momi-muted hover:momi-text'
          }`}
        >
          {currentUser?.avatar && !currentUser.avatar.includes('momiroot_custom_logo') ? (
            <img
              src={sanitizeMediaSrc(currentUser.avatar, '')}
              alt={currentUser.name}
              referrerPolicy="no-referrer"
              className={`w-5 h-5 rounded-full object-cover transition ${
                activeTab === 'profile'
                  ? 'ring-2 ring-[#BA1D2F]'
                  : 'border border-[#D6C3B1]'
              }`}
            />
          ) : (
            <UserIcon
              className={`w-[18px] h-[18px] ${activeTab === 'profile' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
          )}
          <span className="font-label text-[9px] font-semibold leading-none tracking-tight whitespace-nowrap">
            Profile
          </span>
        </button>
      </div>
    </nav>
  );
};
