import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from '../types';
import {
  UnifiedNotification,
  fetchUnifiedNotifications,
  markNotificationsAllRead,
} from '../services/notificationsService';
import { AppSwitcherButton } from './AppSwitcherButton';
import { StudioAvatar } from './StudioMedia';
import { FEATURES } from '../config/features';
import {
  ArrowLeft,
  Award,
  Bell,
  CheckCheck,
  Heart,
  Loader2,
  MessageCircle,
  RefreshCw,
  UserPlus,
} from 'lucide-react';

interface NotificationsViewProps {
  currentUser: User | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onOpenShort: (shortId: string) => void;
  onOpenStudio: (studioIdOrHandle: string) => void;
  onOpenChat: (peerUserId: string) => void;
  onOpenProfile: () => void;
  onUnreadCountChange?: (count: number) => void;
}

type FilterTab = 'all' | 'like' | 'follow' | 'chat';

function formatRelative(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentUser,
  onBack,
  onRequireAuth,
  onOpenShort,
  onOpenStudio,
  onOpenChat,
  onOpenProfile,
  onUnreadCountChange,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [items, setItems] = useState<UnifiedNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!currentUser) {
      setItems([]);
      onUnreadCountChange?.(0);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const rawList = await fetchUnifiedNotifications(currentUser);
      const list = FEATURES.MESSENGER_ENABLED
        ? rawList
        : rawList.filter(i => i.kind !== 'chat');
      setItems(list);
      onUnreadCountChange?.(list.filter(i => i.unread).length);
    } catch (err: any) {
      setError(err?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, onUnreadCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMarkAllRead = () => {
    if (!currentUser) return;
    markNotificationsAllRead(currentUser.id);
    setItems(prev => prev.map(item => ({ ...item, unread: false })));
    onUnreadCountChange?.(0);
  };

  const handleOpenItem = (item: UnifiedNotification) => {
    if (item.targetType === 'short' && item.targetId) {
      onOpenShort(item.targetId);
    } else if (item.targetType === 'chat' && item.targetId) {
      onOpenChat(item.targetId);
    } else if (item.targetType === 'studio' && item.targetId) {
      onOpenStudio(item.targetId);
    } else {
      onOpenProfile();
    }
  };

  const counts = useMemo(
    () => ({
      all: items.filter(i => i.unread).length,
      like: items.filter(i => i.kind === 'like').length,
      follow: items.filter(i => i.kind === 'follow').length,
      chat: items.filter(i => i.kind === 'chat').length,
    }),
    [items]
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter(item => item.kind === filter);
  }, [items, filter]);

  const renderKindIcon = (kind: UnifiedNotification['kind']) => {
    if (kind === 'like') {
      return (
        <span className="w-5 h-5 rounded-full bg-rose-600 border border-[#1d070e] flex items-center justify-center">
          <Heart className="w-2.5 h-2.5 text-white fill-white" />
        </span>
      );
    }
    if (kind === 'follow') {
      return (
        <span className="w-5 h-5 rounded-full bg-emerald-600 border border-[#1d070e] flex items-center justify-center">
          <UserPlus className="w-2.5 h-2.5 text-white" />
        </span>
      );
    }
    if (kind === 'chat') {
      return (
        <span className="w-5 h-5 rounded-full bg-[#d89756] border border-[#1d070e] flex items-center justify-center">
          <MessageCircle className="w-2.5 h-2.5 text-[#1d070e]" />
        </span>
      );
    }
    return (
      <span className="w-5 h-5 rounded-full bg-[#470819] border border-[#eeb97a] flex items-center justify-center">
        <Award className="w-2.5 h-2.5 text-[#f4cf8e]" />
      </span>
    );
  };

  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-24">
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b px-3 sm:px-4 py-2.5">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="mc-btn-raised w-8 h-8 rounded-full flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4 momi-gold" />
            </button>
            <div className="min-w-0 leading-tight">
              <h1 className="font-display text-base font-bold momi-gold flex items-center gap-1.5">
                <Bell className="w-4 h-4" />
                <span>Notifications</span>
              </h1>
              <p className="text-[10px] momi-muted truncate">
                Likes, follows, chats &amp; Studio milestones
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {currentUser && counts.all > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="mc-btn-copper min-h-[30px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Read All</span>
              </button>
            )}
            {currentUser && (
              <button
                type="button"
                onClick={() => void load()}
                aria-label="Refresh notifications"
                className="mc-btn-raised w-8 h-8 rounded-full flex items-center justify-center shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 momi-gold ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <AppSwitcherButton currentApp="core" compact />
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-3 sm:px-4 pt-3.5 space-y-3">
        {!currentUser ? (
          <div className="momi-card rounded-2xl p-6 text-center space-y-3 border border-[#d89756]/45 mt-6">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#063326] border border-[#d89756]/55 flex items-center justify-center">
              <Bell className="w-5 h-5 momi-gold" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold momi-gold">
                Unified Notifications Hub
              </h2>
              <p className="text-xs momi-muted leading-relaxed">
                Sign in to see real-time likes, new Studio followers,
                {FEATURES.MESSENGER_ENABLED ? ' unread Momi Messenger chats,' : ''}
                {' '}and your Pioneer 5-video verification progress in one place.
              </p>
            </div>
            <button
              type="button"
              onClick={onRequireAuth}
              className="mc-btn-copper min-h-[36px] px-5 rounded-full text-xs font-bold"
            >
              Sign In
            </button>
          </div>
        ) : (
          <>
            {/* Filter Tabs */}
            <div className={`grid ${FEATURES.MESSENGER_ENABLED ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5`}>
              {(
                [
                  { id: 'all', label: 'All', count: counts.all },
                  { id: 'like', label: 'Likes', count: counts.like },
                  { id: 'follow', label: 'Follows', count: counts.follow },
                  ...(FEATURES.MESSENGER_ENABLED
                    ? [{ id: 'chat' as const, label: 'Chats', count: counts.chat }]
                    : []),
                ] as const
              ).map(tab => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[32px] rounded-full text-[11px] font-bold px-2 flex items-center justify-center gap-1 whitespace-nowrap ${
                      active ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count > 0 && (
                      <span className="text-[9px] font-mono-tabular opacity-85">{tab.count}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {error && (
              <div className="rounded-xl p-2.5 bg-[#3c0817]/90 border border-[#d89756]/55 text-xs text-[#f7e7c4] flex items-center justify-between gap-2">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="mc-btn-raised min-h-[26px] px-2.5 rounded-full text-[10px] font-bold"
                >
                  Retry
                </button>
              </div>
            )}

            {loading && items.length === 0 ? (
              <div className="py-14 flex flex-col items-center justify-center gap-2 text-xs momi-muted">
                <Loader2 className="w-5 h-5 animate-spin momi-gold" />
                <span>Loading activity...</span>
              </div>
            ) : filtered.length === 0 ? (
              <div className="momi-card rounded-2xl p-8 text-center space-y-2 border border-[#d89756]/40">
                <Bell className="w-7 h-7 momi-gold mx-auto opacity-80" />
                <p className="text-sm font-bold momi-text">All caught up</p>
                <p className="text-xs momi-muted">
                  {FEATURES.MESSENGER_ENABLED
                    ? 'New likes, Studio follows, and Messenger alerts will show up here.'
                    : 'New likes and Studio follows will show up here.'}
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {filtered.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenItem(item)}
                    className={`w-full text-left px-3 py-2.5 rounded-2xl border flex items-center gap-3 transition active:scale-[0.99] ${
                      item.unread
                        ? 'bg-[linear-gradient(135deg,rgba(71,8,25,0.65),rgba(6,51,38,0.65))] border-[#eeb97a]/70'
                        : 'momi-card border-[#d89756]/30 hover:border-[#eeb97a]/60'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <StudioAvatar
                        src={item.avatar}
                        name={item.title}
                        className="w-10 h-10 rounded-full border border-[#d89756]/70"
                        textClassName="text-xs"
                      />
                      <span className="absolute -bottom-0.5 -right-0.5">
                        {renderKindIcon(item.kind)}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs font-bold momi-text line-clamp-2 leading-snug">
                        {item.title}
                      </p>
                      <div className="flex items-center gap-1.5 text-[10.5px] momi-muted">
                        <span className="truncate">{item.subtitle}</span>
                        <span>·</span>
                        <span className="shrink-0 font-mono-tabular">
                          {formatRelative(item.createdAt)}
                        </span>
                      </div>
                    </div>

                    {item.thumbnail && (
                      <img
                        src={item.thumbnail}
                        alt=""
                        className="w-11 h-14 rounded-lg object-cover border border-[#d89756]/40 bg-black shrink-0"
                      />
                    )}
                    {item.unread && !item.thumbnail && (
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
