import React from 'react';
import { User } from '../types';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { Plus, User as UserIcon } from 'lucide-react';

interface BottomNavBarProps {
  activeTab: 'home' | 'shorts' | 'profile';
  currentUser: User | null;
  onGoHome: () => void;
  onGoShorts: () => void;
  onUpload: () => void;
  onOpenProfile: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  currentUser,
  onGoHome,
  onGoShorts,
  onUpload,
  onOpenProfile,
}) => {
  return (
    <nav
      aria-label="Bottom navigation"
      className="fixed bottom-0 left-0 right-0 z-30 h-14 bg-[#0b0a0d]/95 backdrop-blur-md border-t border-white/10"
    >
      <div className="max-w-lg mx-auto h-full grid grid-cols-4 items-center">
        {/* 1. Home */}
        <button
          type="button"
          onClick={onGoHome}
          aria-label="Home"
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className="h-full min-w-[44px] min-h-[44px] flex items-center justify-center text-white active:scale-95 transition"
        >
          {activeTab === 'home' ? (
            <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white" aria-hidden="true">
              <path d="M12 3.172 3.293 10.64A1 1 0 0 0 4 12.382h1.5V20a1 1 0 0 0 1 1h3.75v-5.75a.75.75 0 0 1 .75-.75h2a.75.75 0 0 1 .75.75V21h3.75a1 1 0 0 0 1-1v-7.618H20a1 1 0 0 0 .707-1.742L12 3.172Z" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              className="w-6 h-6 stroke-white/75 fill-none"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 10.5 12 3l9 7.5" />
              <path d="M5.5 9.5V20h4.75v-5.75h3.5V20H18.5V9.5" />
            </svg>
          )}
        </button>

        {/* 2. Shorts */}
        <button
          type="button"
          onClick={onGoShorts}
          aria-label="Shorts"
          aria-current={activeTab === 'shorts' ? 'page' : undefined}
          className="h-full min-w-[44px] min-h-[44px] flex items-center justify-center text-white active:scale-95 transition"
        >
          <svg
            viewBox="0 0 24 24"
            className={`w-6 h-6 ${activeTab === 'shorts' ? 'text-white' : 'text-white/75'}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={activeTab === 'shorts' ? '2.2' : '1.9'}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M14.7 3.3a3.1 3.1 0 0 1 4.1 4.6l-1.4.8 1.1.6a3.1 3.1 0 0 1 0 5.4l-6.4 3.7a3.1 3.1 0 0 1-4.1-4.6l1.4-.8-1.1-.6a3.1 3.1 0 0 1 0-5.4l6.4-3.7Z" />
            <path d="M10.5 9.75v4.5l4-2.25-4-2.25Z" fill="currentColor" stroke="none" />
          </svg>
        </button>

        {/* 3. Upload (+) */}
        <button
          type="button"
          onClick={onUpload}
          aria-label="Upload"
          className="h-full min-w-[44px] min-h-[44px] flex items-center justify-center text-white active:scale-95 transition"
        >
          <span className="w-9 h-9 rounded-full border-2 border-white/90 flex items-center justify-center hover:bg-white/10 transition">
            <Plus className="w-5 h-5 stroke-[2.2]" />
          </span>
        </button>

        {/* 4. Profile */}
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Profile"
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          className="h-full min-w-[44px] min-h-[44px] flex items-center justify-center active:scale-95 transition"
        >
          {currentUser ? (
            <img
              src={sanitizeMediaSrc(currentUser.avatar, '/assets/aistudio/momiroot_custom_logo.jpg')}
              alt={currentUser.name}
              referrerPolicy="no-referrer"
              className={`w-7 h-7 rounded-full object-cover transition ${
                activeTab === 'profile'
                  ? 'ring-2 ring-white border border-black'
                  : 'border border-white/55 opacity-90'
              }`}
            />
          ) : (
            <span
              className={`w-7 h-7 rounded-full border flex items-center justify-center ${
                activeTab === 'profile'
                  ? 'border-white bg-white/15 text-white'
                  : 'border-white/65 text-white/80'
              }`}
            >
              <UserIcon className="w-4 h-4" />
            </span>
          )}
        </button>
      </div>
    </nav>
  );
};
