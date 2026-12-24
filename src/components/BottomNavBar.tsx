import React from 'react';
import { User } from '../types';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { Compass, Home, MessageCircle, Users, User as UserIcon, Clapperboard } from 'lucide-react';

export type BottomNavTab = 'home' | 'explore' | 'studio' | 'communities' | 'chats' | 'me';

interface BottomNavBarProps {
  activeTab: BottomNavTab;
  currentUser: User | null;
  unreadChatCount?: number;
  onGoHome: () => void;
  onGoExplore: () => void;
  onGoStudio: () => void;
  onGoCommunities: () => void;
  onGoChat: () => void;
  onOpenProfile: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  currentUser,
  unreadChatCount = 0,
  onGoHome,
  onGoExplore,
  onGoStudio,
  onGoCommunities,
  onGoChat,
  onOpenProfile,
}) => {
  const items = [
    { key: 'home' as const, label: 'Home', icon: Home, action: onGoHome },
    { key: 'explore' as const, label: 'Explore', icon: Compass, action: onGoExplore },
    { key: 'studio' as const, label: 'Studio', icon: Clapperboard, action: onGoStudio },
    { key: 'communities' as const, label: 'Communities', icon: Users, action: onGoCommunities },
    { key: 'chats' as const, label: 'Chats', icon: MessageCircle, action: onGoChat },
    { key: 'me' as const, label: 'Me', icon: UserIcon, action: onOpenProfile },
  ];

  return (
    <nav aria-label="Primary navigation" className="fixed bottom-0 left-0 right-0 z-30 min-h-16 pb-safe backdrop-blur-xl border-t" style={{ background: 'var(--momi-nav)', borderColor: 'var(--momi-border)' }}>
      <div className="max-w-xl mx-auto h-16 grid grid-cols-6 items-center px-1">
        {items.map(({ key, label, icon: Icon, action }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={action}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              className={`h-full min-w-0 min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${active ? 'font-bold' : 'momi-muted'}`}
              style={active ? { color: '#E3174A' } : undefined}
            >
              <span className="relative inline-flex items-center justify-center">
                {key === 'me' && currentUser?.avatar && !currentUser.avatar.includes('momiroot_custom_logo') ? (
                  <img src={sanitizeMediaSrc(currentUser.avatar, '')} alt={currentUser.name} referrerPolicy="no-referrer" className={`w-5 h-5 rounded-full object-cover ${active ? 'ring-2 ring-[#E3174A]' : 'border border-[var(--momi-border-strong)]'}`} />
                ) : (
                  <Icon className={`w-[19px] h-[19px] ${active ? 'stroke-[2.5]' : 'stroke-[1.9]'}`} />
                )}
                {key === 'chats' && unreadChatCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[#E3174A] text-[9px] font-bold text-white flex items-center justify-center leading-none">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </span>
              <span className="text-[9px] leading-none tracking-tight whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
