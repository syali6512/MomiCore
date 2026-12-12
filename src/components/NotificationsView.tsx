import React, { useMemo, useState } from 'react';
import { Note, LongVideo, User } from '../types';
import { BUILTIN_ROYALTY_FREE_MEDIA } from '../lib/royaltyFreeCatalog';
import { VerifiedBadge } from './VerifiedBadge';
import { ArrowLeft, Bell, Search, Film, Music2, Sparkles, X } from 'lucide-react';

interface NotificationsViewProps {
  currentUser: User | null;
  notes: Note[];
  longVideos: LongVideo[];
  onBack: () => void;
  onSelectNote: (note: Note) => void;
  onOpenVideos: () => void;
  onOpenLibrary: (channel: 'video' | 'audio') => void;
}

type NotificationFilter = 'all' | 'uploads' | 'mentions';

interface ActivityRow {
  id: string;
  section: 'Important' | 'Today';
  kind: 'uploads' | 'mentions';
  title: string;
  subtitle: string;
  timeLabel: string;
  avatar: string;
  isVerified?: boolean;
  thumbnail?: string;
  unread?: boolean;
  onOpen: () => void;
}

function formatRelative(iso?: string): string {
  if (!iso) return 'Just now';
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentUser,
  notes,
  longVideos,
  onBack,
  onSelectNote,
  onOpenVideos,
  onOpenLibrary,
}) => {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const rows = useMemo<ActivityRow[]>(() => {
    const list: ActivityRow[] = [];

    // Recent Creator Videos
    longVideos.slice(0, 6).forEach((vid, idx) => {
      list.push({
        id: `notif_vid_${vid.id}`,
        section: idx < 2 ? 'Important' : 'Today',
        kind: 'uploads',
        title: `${vid.channelName || vid.author.name} uploaded: ${vid.title}`,
        subtitle: formatRelative(vid.createdAt),
        timeLabel: formatRelative(vid.createdAt),
        avatar: vid.author.avatar || '/assets/aistudio/momiroot_custom_logo.jpg',
        isVerified: vid.author.isVerified,
        thumbnail: vid.thumbnailUrl,
        unread: idx < 3,
        onOpen: onOpenVideos,
      });
    });

    // Recent Creator Kit Releases (Green Screen, Intros, Outros)
    BUILTIN_ROYALTY_FREE_MEDIA.slice(6, 9).forEach((item, idx) => {
      list.push({
        id: `notif_kit_${item.id}`,
        section: idx === 0 ? 'Important' : 'Today',
        kind: 'uploads',
        title: `No-Copyright Studio added: ${item.title}`,
        subtitle: `${item.category} · Free to use`,
        timeLabel: 'New',
        avatar: '/assets/aistudio/momiroot_custom_logo.jpg',
        isVerified: true,
        thumbnail: item.thumbnailUrl,
        unread: idx === 0,
        onOpen: () => onOpenLibrary(item.mediaType),
      });
    });

    // Recent Notes / Mentions
    notes.slice(0, 8).forEach((note, idx) => {
      const mentionsMe =
        currentUser &&
        (note.content.toLowerCase().includes(`@${currentUser.username.toLowerCase()}`) ||
          note.userId === currentUser.id);
      list.push({
        id: `notif_note_${note.id}`,
        section: mentionsMe && idx < 2 ? 'Important' : 'Today',
        kind: 'mentions',
        title: `${note.author.name}: ${note.title}`,
        subtitle: formatRelative(note.createdAt),
        timeLabel: formatRelative(note.createdAt),
        avatar: note.author.avatar,
        isVerified: note.author.isVerified,
        thumbnail: note.images?.[0],
        unread: idx < 2,
        onOpen: () => onSelectNote(note),
      });
    });

    return list;
  }, [longVideos, notes, currentUser, onOpenVideos, onOpenLibrary, onSelectNote]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(r => {
      if (filter !== 'all' && r.kind !== filter) return false;
      if (q && !r.title.toLowerCase().includes(q) && !r.subtitle.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, filter, query]);

  const importantRows = filtered.filter(r => r.section === 'Important');
  const todayRows = filtered.filter(r => r.section === 'Today');

  const renderRow = (row: ActivityRow) => (
    <button
      key={row.id}
      type="button"
      onClick={row.onOpen}
      className="w-full px-3 sm:px-4 py-3 flex items-center gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.06] transition-colors"
    >
      <div className="relative shrink-0">
        <img
          src={row.avatar}
          alt=""
          className="w-10 h-10 rounded-full object-cover bg-black border momi-border"
          referrerPolicy="no-referrer"
        />
        {row.unread && (
          <span className="w-2 h-2 rounded-full bg-[var(--momi-gold)] absolute -left-1.5 top-1/2 -translate-y-1/2" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[13px] font-medium momi-text line-clamp-2 leading-snug">
          {row.title}
        </p>
        <div className="flex items-center gap-1.5 text-[11px] momi-muted">
          <span>{row.subtitle}</span>
          {row.isVerified && <VerifiedBadge isVerified mode="icon" />}
        </div>
      </div>

      {row.thumbnail ? (
        <img
          src={row.thumbnail}
          alt=""
          className="w-20 h-12 rounded-lg object-cover bg-black shrink-0 border momi-border"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="w-20 h-12 rounded-lg momi-surface-elevated flex items-center justify-center shrink-0 border momi-border">
          {row.kind === 'uploads' ? (
            <Film className="w-4 h-4 momi-gold opacity-75" />
          ) : (
            <Sparkles className="w-4 h-4 momi-gold opacity-75" />
          )}
        </div>
      )}
    </button>
  );

  return (
    <div className="w-full max-w-3xl mx-auto pb-24 pt-2 sm:pt-4 px-1 sm:px-4 space-y-3 overflow-x-clip">
      {/* Sub-header */}
      <div className="flex items-center justify-between gap-2 px-2 sm:px-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Home"
            className="min-h-[40px] min-w-[40px] rounded-xl momi-btn-secondary flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h2 className="font-display text-lg font-bold momi-text truncate">Notifications</h2>
        </div>

        <button
          type="button"
          onClick={() => setSearchOpen(v => !v)}
          aria-label="Search notifications"
          className="min-h-[40px] min-w-[40px] rounded-xl momi-btn-secondary flex items-center justify-center shrink-0"
        >
          {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
        </button>
      </div>

      {searchOpen && (
        <div className="px-2 sm:px-0">
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Filter activity..."
            className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
            autoFocus
          />
        </div>
      )}

      {/* Filter Strip */}
      <div className="flex items-center gap-2 px-2 sm:px-0 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'uploads', label: 'Channel Uploads' },
            { id: 'mentions', label: 'Posts & Mentions' },
          ] as const
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[36px] px-4 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              filter === tab.id ? 'momi-btn-primary' : 'momi-btn-secondary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Activity Feed */}
      {filtered.length === 0 ? (
        <div className="mx-2 sm:mx-0 momi-card rounded-2xl p-10 text-center space-y-2">
          <Bell className="w-8 h-8 momi-gold mx-auto opacity-75" />
          <p className="text-sm font-semibold momi-text">You&apos;re all caught up</p>
          <p className="text-xs momi-muted">
            New channel uploads, creator kit additions, and community posts appear here.
          </p>
          <div className="pt-2 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onOpenLibrary('video')}
              className="min-h-[38px] px-3.5 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
            >
              <Music2 className="w-3.5 h-3.5 momi-gold" />
              <span>Browse Studio Kit</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {importantRows.length > 0 && (
            <section className="space-y-1">
              <h3 className="px-3 sm:px-1 text-xs font-bold uppercase tracking-wider momi-muted">
                Important
              </h3>
              <div className="momi-card rounded-2xl divide-y momi-border overflow-hidden">
                {importantRows.map(renderRow)}
              </div>
            </section>
          )}

          {todayRows.length > 0 && (
            <section className="space-y-1">
              <h3 className="px-3 sm:px-1 text-xs font-bold uppercase tracking-wider momi-muted">
                Recent
              </h3>
              <div className="momi-card rounded-2xl divide-y momi-border overflow-hidden">
                {todayRows.map(renderRow)}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
