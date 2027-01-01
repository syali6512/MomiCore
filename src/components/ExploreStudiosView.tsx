import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import { MomiThemeMode } from '../lib/theme';
import { FEATURES } from '../config/features';
import {
  fetchStudioFollows,
  toggleStudioFollowPersisted,
} from '../services/socialPersistence';
import { MomiLogo } from './MomiLogo';
import { ThemeMenuButton } from './ThemeMenuButton';
import { AppSwitcherButton } from './AppSwitcherButton';
import { VerifiedBadge } from './VerifiedBadge';
import { StudioAvatar, StudioCover } from './StudioMedia';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { classifyPostRowKind } from '../utils/mediaInspect';
import { resolveCreatorIdentity } from '../utils/creatorIdentity';
import { AdaptiveVideoPlayer } from './AdaptiveVideoPlayer';
import { buildShareUrl, shareExactLink } from '../utils/shareLink';
import {
  buildTrendingHashtags,
  extractHashtags,
  splitCaptionWithHashtags,
} from '../utils/hashtags';
import type { StudioTargetInfo } from './StudioProfileView';
import { LiveNowStrip } from './live/LiveNowStrip';
import {
  Bell,
  Calendar,
  Compass,
  Film,
  Flame,
  Hash,
  Heart,
  MonitorPlay,
  Music,
  BookOpen,
  Play,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';

interface ExploreStudioItem {
  id: string;
  userId?: string;
  name: string;
  username: string;
  avatar: string;
  coverUrl: string;
  category: string;
  baseAudienceCount: number;
  bio: string;
  isVerified: boolean;
  videoUploadsCount: number;
}

interface ExploreMediaItem {
  id: string;
  isDbPost: boolean;
  format: 'short' | 'landscape';
  studioId: string;
  studioName: string;
  username: string;
  avatar: string;
  isVerified: boolean;
  category: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  thumbnailUrl: string;
  caption: string;
  durationSeconds: number;
  likesCount: number;
  createdAtMs: number;
  isLiked?: boolean;
}

interface ExploreStudiosViewProps {
  currentUser: User | null;
  initialQuery?: string;
  themeMode: MomiThemeMode;
  unreadNotificationsCount?: number;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  onOpenShorts?: (shortId?: string) => void;
  onOpenStudio: (studio: StudioTargetInfo) => void;
  onOpenAnime?: () => void;
  onOpenMarket?: () => void;
  onOpenEbooks?: () => void;
  onOpenMusic?: () => void;
  onOpenJanuary13?: () => void;
  onOpenNotifications?: () => void;
  onOpenAuth: () => void;
  onOpenLive?: (roomId?: string, startHost?: boolean) => void;
}

const STUDIO_CATEGORIES = [
  'All',
  'Cinema',
  'Travel',
  'Fashion',
  'Culinary',
  ...(FEATURES.MUSIC_ENABLED ? ['Music'] : []),
  ...(FEATURES.EBOOKS_ENABLED ? ['Books'] : []),
  'Learning',
];

const FEATURED_STUDIOS: ExploreStudioItem[] = [];

const CURATED_DISCOVERY_SHORTS: ExploreMediaItem[] = [];

const CURATED_DISCOVERY_VIDEOS: ExploreMediaItem[] = [];

function formatCompactCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

function formatDurationMMSS(sec: number): string {
  if (!sec || sec <= 0) return 'PHOTO';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ExploreStudiosView: React.FC<ExploreStudiosViewProps> = ({
  currentUser,
  initialQuery = '',
  themeMode,
  unreadNotificationsCount = 0,
  onSelectTheme,
  onCycleTheme,
  onOpenShorts,
  onOpenStudio,
  onOpenAnime,
  onOpenMarket,
  onOpenEbooks,
  onOpenMusic,
  onOpenJanuary13,
  onOpenNotifications,
  onOpenAuth,
  onOpenLive,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [activeCategory, setActiveCategory] = useState('All');
  const [sortMode, setSortMode] = useState<'trending' | 'newest' | 'liked'>('trending');
  const [discoveryTab, setDiscoveryTab] = useState<'all' | 'shorts' | 'videos' | 'studios'>('all');
  const [studios, setStudios] = useState<ExploreStudioItem[]>(FEATURED_STUDIOS);
  const [shortsDiscovery, setShortsDiscovery] = useState<ExploreMediaItem[]>(CURATED_DISCOVERY_SHORTS);
  const [videosDiscovery, setVideosDiscovery] = useState<ExploreMediaItem[]>(CURATED_DISCOVERY_VIDEOS);
  const [playingVideo, setPlayingVideo] = useState<ExploreMediaItem | null>(null);

  const [followed, setFollowed] = useState<Record<string, boolean>>({});
  const [followCounts, setFollowCounts] = useState<Record<string, number>>({});
  const visitorIdRef = useRef(getOrCreateVisitorId());

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const loadFollowState = useCallback(async () => {
    const snap = await fetchStudioFollows(visitorIdRef.current);
    setFollowed(snap.followedMap);
    setFollowCounts(snap.countsByStudio);
  }, []);

  useEffect(() => {
    void loadFollowState();
    const syncFollows = () => {
      void loadFollowState();
    };
    window.addEventListener('momicore-follows-updated', syncFollows);
    return () => window.removeEventListener('momicore-follows-updated', syncFollows);
  }, [loadFollowState]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    (async () => {
      try {
        const [profilesRes, studiosRes, postsRes, likesRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, username, name, avatar, banner_url, bio, is_verified, is_banned')
            .order('created_at', { ascending: false })
            .limit(40),
          supabase.from('studios').select('*').limit(60),
          supabase
            .from('posts')
            .select(
              'id, user_id, author_name, author_username, author_is_verified, media_type, media_url, thumbnail_url, caption, category, duration_seconds, likes_count, created_at'
            )
            .order('created_at', { ascending: false })
            .limit(60),
          supabase.from('post_likes').select('post_id').eq('visitor_key', visitorIdRef.current),
        ]);

        if (!active) return;

        const studioByUserId = new Map<string, any>();
        if (!studiosRes.error && Array.isArray(studiosRes.data)) {
          for (const st of studiosRes.data) {
            if (st?.user_id) studioByUserId.set(String(st.user_id), st);
          }
        }

        const profileById = new Map<string, any>();
        for (const prof of profilesRes.data || []) {
          if (prof?.id) profileById.set(String(prof.id), prof);
        }

        const likedSet = new Set<string>(
          !likesRes.error && Array.isArray(likesRes.data)
            ? likesRes.data.map((r: any) => String(r.post_id))
            : []
        );

        // Count video uploads per creator for Pioneer 5-video auto-verification
        const videoCountsByUser = new Map<string, number>();
        const dbShorts: ExploreMediaItem[] = [];
        const dbVideos: ExploreMediaItem[] = [];

        for (const row of postsRes.data || []) {
          const cat = String(row?.category || 'General');
          const catLower = cat.toLowerCase();
          if (catLower.startsWith('vibe')) continue;

          const uid = String(row.user_id || '');
          if (row.media_type === 'video' && uid) {
            videoCountsByUser.set(uid, (videoCountsByUser.get(uid) || 0) + 1);
          }
        }

        for (const row of postsRes.data || []) {
          const cat = String(row?.category || 'General');
          const kind = classifyPostRowKind({
            media_type: row.media_type,
            category: cat,
            duration_seconds: row.duration_seconds,
          });
          if (kind === 'vibe') continue;

          const uid = String(row.user_id || '');
          const prof = profileById.get(uid);
          if (prof?.is_banned) continue;

          const st = studioByUserId.get(uid);
          const dur = Number(row.duration_seconds || 0);
          const isLandscapeOrPost = kind === 'long_video' || kind === 'community';
          const cleanCategory =
            kind === 'community'
              ? 'Community Posts'
              : cat.replace(/^(Long Video|Landscape|Shorts|Community)\s*[·-]\s*/i, '').trim() ||
                'Cinema';

          const identity = resolveCreatorIdentity({
            studio: st,
            profile: prof,
            post: row,
            currentUser,
            ownerUserId: uid,
          });
          const mediaItem: ExploreMediaItem = {
            id: String(row.id),
            isDbPost: true,
            format: isLandscapeOrPost ? 'landscape' : 'short',
            studioId: uid || String(row.id),
            studioName: identity.studioName,
            username: identity.username,
            avatar: sanitizeMediaSrc(
              st?.avatar || st?.avatar_url || st?.dp_url || prof?.avatar,
              ''
            ),
            isVerified: Boolean(
              st?.is_verified ||
                prof?.is_verified ||
                row.author_is_verified ||
                (videoCountsByUser.get(uid) || 0) >= 5
            ),
            category: cleanCategory,
            mediaType: row.media_type === 'video' ? 'video' : 'image',
            mediaUrl: String(row.media_url || ''),
            thumbnailUrl: sanitizeMediaSrc(
              row.thumbnail_url || (row.media_type === 'image' ? row.media_url : ''),
              '/media/posters/poster_cinema_horizon.jpg'
            ),
            caption: String(row.caption || ''),
            durationSeconds: dur,
            likesCount: Number(row.likes_count || 0),
            createdAtMs: row.created_at ? new Date(row.created_at).getTime() || 0 : 0,
            isLiked: likedSet.has(String(row.id)),
          };

          if (isLandscapeOrPost) {
            dbVideos.push(mediaItem);
          } else {
            dbShorts.push(mediaItem);
          }
        }

        const dbStudios: ExploreStudioItem[] = (profilesRes.data || [])
          .filter((p: any) => p?.id && p?.username && !p?.is_banned)
          .map((p: any) => {
            const uid = String(p.id);
            const st = studioByUserId.get(uid);
            const uploads = videoCountsByUser.get(uid) || 0;
            return {
              id: uid,
              userId: uid,
              name: String(st?.name || p.name || p.username),
              username: String(st?.username || st?.handle || p.username),
              avatar: sanitizeMediaSrc(st?.avatar || st?.avatar_url || p.avatar, ''),
              coverUrl: sanitizeMediaSrc(st?.cover_url || st?.banner_url || p.banner_url, ''),
              category: String(st?.category || 'Cinema'),
              baseAudienceCount: Number(st?.audience_count || 0),
              bio: String(st?.bio || p.bio || 'MoMi Creator'),
              isVerified: Boolean(p.is_verified || st?.is_verified || uploads >= 5),
              videoUploadsCount: uploads,
            };
          });

        let ownerShowcaseStudios: ExploreStudioItem[] = [];
        try {
          const scRes = await fetch('/api/landing/showcase-users');
          if (scRes.ok) {
            const scRows = await scRes.json();
            if (Array.isArray(scRows)) {
              ownerShowcaseStudios = scRows
                .filter((u: any) => u?.id && u?.username && !u?.isBanned)
                .map((u: any) => ({
                  id: String(u.id),
                  name: String(u.name || u.username),
                  username: String(u.username),
                  avatar: sanitizeMediaSrc(u.avatar, ''),
                  coverUrl: sanitizeMediaSrc(u.defaultCover, ''),
                  category: String(u.category || 'Showcase'),
                  baseAudienceCount: 0,
                  bio: String(u.bio || ''),
                  isVerified: Boolean(u.isVerified),
                  videoUploadsCount: 0,
                }));
            }
          }
        } catch {
          ownerShowcaseStudios = [];
        }

        const mergedStudios = [...dbStudios];
        for (const sc of ownerShowcaseStudios) {
          if (!mergedStudios.some(d => d.username.toLowerCase() === sc.username.toLowerCase())) {
            mergedStudios.push(sc);
          }
        }

        setStudios(mergedStudios);
        setShortsDiscovery(dbShorts);
        setVideosDiscovery(dbVideos);
      } catch {
        setStudios([]);
        setShortsDiscovery([]);
        setVideosDiscovery([]);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleToggleFollow = async (studio: ExploreStudioItem) => {
    const res = await toggleStudioFollowPersisted(
      studio.id,
      visitorIdRef.current,
      studio.userId
    );
    setFollowed(res.map);
    if (typeof res.audienceCount === 'number') {
      setFollowCounts(prev => ({ ...prev, [studio.id]: res.audienceCount! }));
    }
  };

  const handleToggleLikeVideo = async (video: ExploreMediaItem) => {
    const nextLiked = !video.isLiked;
    const patchList = (list: ExploreMediaItem[]) =>
      list.map(v =>
        v.id === video.id
          ? {
              ...v,
              isLiked: nextLiked,
              likesCount: Math.max(0, v.likesCount + (nextLiked ? 1 : -1)),
            }
          : v
      );
    setVideosDiscovery(patchList);
    if (playingVideo?.id === video.id) {
      setPlayingVideo(prev =>
        prev
          ? {
              ...prev,
              isLiked: nextLiked,
              likesCount: Math.max(0, prev.likesCount + (nextLiked ? 1 : -1)),
            }
          : null
      );
    }

    if (video.isDbPost && isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.rpc('toggle_post_like', {
          p_post_id: video.id,
          p_visitor_key: visitorIdRef.current,
        });
        const row = Array.isArray(data) ? data[0] : data;
        if (!error && row) {
          const syncExact = (list: ExploreMediaItem[]) =>
            list.map(v =>
              v.id === video.id
                ? { ...v, isLiked: Boolean(row.is_liked), likesCount: Number(row.likes_count) }
                : v
            );
          setVideosDiscovery(syncExact);
        }
      } catch {
        // Keep optimistic UI
      }
    }
  };

  const allMedia = [...shortsDiscovery, ...videosDiscovery];
  const trendingHashtags = buildTrendingHashtags(allMedia);

  const likesByStudioId = new Map<string, number>();
  const tagsByStudioId = new Map<string, string[]>();
  for (const item of allMedia) {
    likesByStudioId.set(item.studioId, (likesByStudioId.get(item.studioId) || 0) + item.likesCount);
    const existingTags = tagsByStudioId.get(item.studioId) || [];
    for (const t of extractHashtags(item.caption)) {
      if (!existingTags.includes(t.toLowerCase())) existingTags.push(t.toLowerCase());
    }
    tagsByStudioId.set(item.studioId, existingTags);
  }

  const getStudioAudienceTotal = (studio: ExploreStudioItem) => {
    const isFollowing = Boolean(followed[studio.id]);
    const dbFollows = followCounts[studio.id] || 0;
    return studio.baseAudienceCount + dbFollows + (isFollowing && dbFollows === 0 ? 1 : 0);
  };

  const getStudioTrendingScore = (studio: ExploreStudioItem) =>
    (likesByStudioId.get(studio.id) || 0) +
    getStudioAudienceTotal(studio) * 3 +
    studio.videoUploadsCount * 5;

  const qTokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const matchesCatAndQuery = (category: string, fields: string[]) => {
    const matchesCat =
      activeCategory === 'All' || category.toLowerCase().includes(activeCategory.toLowerCase());
    if (!matchesCat) return false;
    if (qTokens.length === 0) return true;
    const haystack = fields.join(' ').toLowerCase();
    return qTokens.every(tok => haystack.includes(tok));
  };

  const sortMedia = (list: ExploreMediaItem[]) => {
    const copy = [...list];
    if (sortMode === 'liked') {
      return copy.sort((a, b) => b.likesCount - a.likesCount || b.createdAtMs - a.createdAtMs);
    }
    if (sortMode === 'newest') {
      return copy.sort((a, b) => b.createdAtMs - a.createdAtMs);
    }
    // trending: balance likes and recency
    const now = Date.now();
    const score = (m: ExploreMediaItem) => {
      const ageHours = m.createdAtMs ? Math.max(1, (now - m.createdAtMs) / 3_600_000) : 72;
      return (m.likesCount + 2) / Math.pow(ageHours + 2, 0.35);
    };
    return copy.sort((a, b) => score(b) - score(a));
  };

  const filteredStudios = [...studios]
    .filter(s =>
      matchesCatAndQuery(s.category, [
        s.name,
        s.username,
        `@${s.username}`,
        s.category,
        s.bio,
        ...(tagsByStudioId.get(s.id) || []),
      ])
    )
    .sort((a, b) => getStudioTrendingScore(b) - getStudioTrendingScore(a));

  const trendingStudios = [...studios]
    .sort((a, b) => getStudioTrendingScore(b) - getStudioTrendingScore(a))
    .slice(0, 8);

  const filteredShorts = sortMedia(
    shortsDiscovery.filter(s =>
      matchesCatAndQuery(s.category, [s.caption, s.studioName, s.username, `@${s.username}`, s.category])
    )
  );
  const filteredVideos = sortMedia(
    videosDiscovery.filter(v =>
      matchesCatAndQuery(v.category, [v.caption, v.studioName, v.username, `@${v.username}`, v.category])
    )
  );

  const toggleHashtagFilter = (tag: string) => {
    const clean = tag.startsWith('#') ? tag : `#${tag}`;
    setQuery(prev => (prev.trim().toLowerCase() === clean.toLowerCase() ? '' : clean));
  };

  const renderClickableCaption = (
    text: string,
    fallback: string,
    className: string,
    tagClassName = 'text-[#BA1D2F]'
  ) => {
    const source = text || fallback;
    const parts = splitCaptionWithHashtags(source);
    return (
      <p className={className}>
        {parts.map((p, idx) =>
          p.type === 'tag' ? (
            <span
              key={idx}
              role="button"
              tabIndex={0}
              onClick={e => {
                e.stopPropagation();
                toggleHashtagFilter(p.value);
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.stopPropagation();
                  toggleHashtagFilter(p.value);
                }
              }}
              className={`${tagClassName} font-bold hover:underline cursor-pointer`}
            >
              {p.value}
            </span>
          ) : (
            <React.Fragment key={idx}>{p.value}</React.Fragment>
          )
        )}
      </p>
    );
  };

  const openStudioPage = (studio: {
    id: string;
    userId?: string;
    username: string;
    name?: string;
    avatar?: string;
    coverUrl?: string;
    bio?: string;
    isVerified?: boolean;
  }) => {
    onOpenStudio({
      id: studio.id,
      userId: studio.userId,
      username: studio.username,
      name: studio.name,
      avatar: studio.avatar,
      coverUrl: studio.coverUrl,
      bio: studio.bio,
      isVerified: studio.isVerified,
    });
  };

  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-24">
      {/* Header */}
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b momi-border px-4 sm:px-6 h-16 flex items-center">
        <div className="max-w-4xl mx-auto w-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <MomiLogo size={32} />
            <div className="leading-none min-w-0">
              <h1 className="font-display text-lg font-bold momi-text flex items-center gap-1.5 truncate">
                <Compass className="w-4 h-4 text-[#BA1D2F] shrink-0" />
                <span>Explore</span>
              </h1>
              <span className="font-label text-[10px] momi-muted block mt-0.5 truncate">
                Creators, Videos &amp; Studios
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {FEATURES.MARKET_ENABLED && onOpenMarket && (
              <button
                type="button"
                onClick={onOpenMarket}
                aria-label="Marketplace"
                className="mc-btn-raised h-9 w-9 sm:w-auto px-0 sm:px-3 rounded-xl text-xs font-bold text-[#1E1B18] flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#BA1D2F]" />
                <span className="hidden sm:inline">Market</span>
              </button>
            )}

            {FEATURES.EBOOKS_ENABLED && onOpenEbooks && (
              <button
                type="button"
                onClick={onOpenEbooks}
                aria-label="Ebooks"
                className="mc-btn-raised h-9 w-9 sm:w-auto px-0 sm:px-3 rounded-xl text-xs font-bold text-[#1E1B18] flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#BA1D2F]" />
                <span className="hidden sm:inline">Books</span>
              </button>
            )}

            {FEATURES.MUSIC_ENABLED && onOpenMusic && (
              <button
                type="button"
                onClick={onOpenMusic}
                aria-label="Music"
                className="mc-btn-raised h-9 w-9 sm:w-auto px-0 sm:px-3 rounded-xl text-xs font-bold text-[#1E1B18] flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Music className="w-3.5 h-3.5 text-[#BA1D2F]" />
                <span className="hidden sm:inline">Music</span>
              </button>
            )}

            {FEATURES.ANIME_ENABLED && onOpenAnime && (
              <button
                type="button"
                onClick={onOpenAnime}
                aria-label="Anime"
                className="mc-btn-raised h-9 w-9 sm:w-auto px-0 sm:px-3 rounded-xl text-xs font-bold text-[#1E1B18] flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#BA1D2F]" />
                <span className="hidden sm:inline">Anime</span>
              </button>
            )}

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="Notifications"
                className="mc-btn-raised h-9 w-9 rounded-xl flex items-center justify-center relative shrink-0"
              >
                <Bell className="w-4 h-4 text-[#1E1B18]" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#BA1D2F] border border-white text-white text-[9px] font-mono-tabular font-bold flex items-center justify-center leading-none">
                    {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}

            {FEATURES.JAN13_ENABLED && onOpenJanuary13 && (
              <button
                type="button"
                onClick={onOpenJanuary13}
                className="hidden sm:inline-flex h-9 px-3 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200] active:translate-y-[2px] text-xs font-bold items-center gap-1.5 whitespace-nowrap transition"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Jan 13</span>
              </button>
            )}

            <ThemeMenuButton
              themeMode={themeMode}
              onSelectTheme={onSelectTheme}
              onCycleTheme={onCycleTheme}
              compactOnXs
            />
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-3 sm:px-6 pt-5 space-y-5">
        {/* Search Input with Clear Button */}
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#BA1D2F] pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search #hashtags, Shorts, Videos, @Studios..."
            className="w-full min-h-[46px] rounded-2xl momi-input pl-11 pr-11 text-sm shadow-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-xl bg-[#F1E5D8] hover:bg-[#E9DDD2] border border-[#E9DDD2] flex items-center justify-center text-[#1E1B18] transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Live Now Strip (hidden when LIVE_ENABLED is false) */}
        {FEATURES.LIVE_ENABLED && onOpenLive && (
          <LiveNowStrip
            compact
            onOpenLive={onOpenLive}
          />
        )}

        {/* Discovery Format Switcher */}
        <div className={`grid ${FEATURES.SHORTS_ENABLED ? 'grid-cols-4' : 'grid-cols-3'} gap-2`}>
          {[
            { id: 'all', label: 'All' },
            ...(FEATURES.SHORTS_ENABLED
              ? [{ id: 'shorts', label: `Shorts (${filteredShorts.length})` }]
              : []),
            { id: 'videos', label: `Videos (${filteredVideos.length})` },
            { id: 'studios', label: `Studios (${filteredStudios.length})` },
          ].map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDiscoveryTab(item.id as typeof discoveryTab)}
              className={`min-h-[38px] rounded-xl text-xs font-bold px-2 whitespace-nowrap truncate transition active:translate-y-[2px] ${
                discoveryTab === item.id
                  ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                  : 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Sort + Category Filter Row */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {(
              [
                { id: 'trending', label: 'Trending', icon: Flame },
                { id: 'newest', label: 'Newest', icon: TrendingUp },
                { id: 'liked', label: 'Most Liked', icon: Heart },
              ] as const
            ).map(item => {
              const Icon = item.icon;
              const active = sortMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSortMode(item.id)}
                  className={`min-h-[34px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition active:translate-y-[2px] ${
                    active
                      ? 'bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200]'
                      : 'bg-white text-[#6E6259] border border-[#E9DDD2] hover:text-[#1E1B18]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <span className="h-5 w-px bg-[#E9DDD2] shrink-0 mx-0.5" />
            {STUDIO_CATEGORIES.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  activeCategory === cat
                    ? 'bg-[#1E1B18] text-white'
                    : 'bg-white text-[#6E6259] border border-[#E9DDD2] hover:text-[#1E1B18]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Trending Hashtags Strip (extracted from real posts) */}
          {trendingHashtags.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <span className="font-label text-[10px] font-bold uppercase tracking-wider text-[#BA1D2F] flex items-center gap-1 shrink-0 pr-0.5">
                <Hash className="w-3 h-3" />
                <span>Tags</span>
              </span>
              {trendingHashtags.map(ht => {
                const isSelected = query.trim().toLowerCase() === ht.tag;
                return (
                  <button
                    key={ht.tag}
                    type="button"
                    onClick={() => toggleHashtagFilter(ht.display)}
                    className={`min-h-[30px] px-3 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition ${
                      isSelected
                        ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white border-[#680915] shadow-[0_2px_0_#53060F]'
                        : 'bg-[#FFFDFB] border-[#E9DDD2] text-[#1E1B18] hover:border-[#D6C3B1] hover:bg-[#F1E5D8]'
                    }`}
                  >
                    <span>{ht.display}</span>
                    <span className="text-[10px] font-mono-tabular opacity-75">{ht.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Trending Studios Quick Strip (when browsing All without active query) */}
        {discoveryTab === 'all' && qTokens.length === 0 && activeCategory === 'All' && trendingStudios.length > 0 && (
          <section aria-label="Trending Studios" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold momi-text flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#BA1D2F]" />
                <span>Trending Studios</span>
              </h2>
              <button
                type="button"
                onClick={() => setDiscoveryTab('studios')}
                className="text-xs font-semibold text-[#BA1D2F] hover:underline"
              >
                All ({studios.length})
              </button>
            </div>
            <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {trendingStudios.map((studio, rank) => {
                const isFollowing = Boolean(followed[studio.id]);
                const audienceTotal = getStudioAudienceTotal(studio);
                const videoProgress = Math.min(5, studio.videoUploadsCount);
                return (
                  <div
                    key={studio.id}
                    className="w-[150px] shrink-0 momi-card rounded-2xl p-2.5 border border-[#d89756]/40 flex flex-col justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => openStudioPage(studio)}
                      className="text-left space-y-1.5 w-full"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <StudioAvatar
                          src={studio.avatar}
                          name={studio.name}
                          className="w-10 h-10 rounded-full border-2 border-[#d89756]"
                          textClassName="text-xs"
                        />
                        <span className="text-[9.5px] font-mono-tabular font-bold px-2 py-0.5 rounded-full bg-[#F8B42E]/20 border border-[#D68907]/45 text-[#3A2200]">
                          #{rank + 1}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <p className="text-xs font-bold momi-text truncate">{studio.name}</p>
                          <VerifiedBadge isVerified={studio.isVerified} mode="icon" />
                        </div>
                        <p className="text-[10px] momi-gold font-mono-tabular truncate">
                          {formatCompactCount(audienceTotal)} Audience
                        </p>
                      </div>
                      <p className="text-[9.5px] momi-muted truncate">
                        {studio.isVerified ? 'Verified Studio' : `${videoProgress}/5 Videos to Verified`}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleFollow(studio)}
                      className={`w-full min-h-[26px] rounded-full text-[10px] font-bold ${
                        isFollowing ? 'mc-btn-raised momi-gold' : 'mc-btn-copper'
                      }`}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 1. Trending Shorts (hidden when SHORTS_ENABLED is false) */}
        {FEATURES.SHORTS_ENABLED && onOpenShorts && (discoveryTab === 'all' || discoveryTab === 'shorts') && (
          <section aria-label="Trending Shorts" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold momi-text flex items-center gap-1.5">
                <Film className="w-4 h-4 momi-gold" />
                <span>Trending Shorts (9:16)</span>
              </h2>
              <button
                type="button"
                onClick={() => onOpenShorts()}
                className="text-xs font-semibold momi-gold hover:underline"
              >
                Watch Feed
              </button>
            </div>

            {filteredShorts.length === 0 ? (
              <div className="momi-card rounded-2xl p-6 text-center text-xs momi-muted">
                No 9:16 Shorts matched this filter.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(discoveryTab === 'all' ? filteredShorts.slice(0, 4) : filteredShorts).map(short => (
                  <button
                    key={short.id}
                    type="button"
                    onClick={() => onOpenShorts?.(short.isDbPost ? short.id : undefined)}
                    className="relative aspect-[9/16] rounded-2xl overflow-hidden bg-black border border-[#d89756]/40 text-left group"
                  >
                    <img
                      src={sanitizeMediaSrc(
                        short.mediaType === 'image' ? short.mediaUrl : short.thumbnailUrl,
                        '/media/posters/poster_cinema_horizon.jpg'
                      )}
                      alt={short.caption || short.studioName}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 border border-white/15 text-[9px] font-bold uppercase tracking-wider text-[#eeb97a]">
                      9:16
                    </span>
                    <span className="absolute top-2 right-2 w-6 h-6 rounded-full mc-btn-copper flex items-center justify-center">
                      <Play className="w-3 h-3 fill-current ml-0.5" />
                    </span>

                    <div className="absolute bottom-2 left-2 right-2 space-y-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-[10px] font-bold text-[#eeb97a] truncate">
                          @{short.username}
                        </span>
                        <VerifiedBadge isVerified={short.isVerified} mode="icon" />
                      </div>
                      {renderClickableCaption(
                        short.caption,
                        'MoMi 9:16 Short',
                        'text-xs font-semibold text-white line-clamp-2 leading-snug',
                        'text-[#f4cf8e]'
                      )}
                      <span className="text-[10px] font-mono-tabular font-bold text-white/90 flex items-center gap-1">
                        <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                        <span>{formatCompactCount(short.likesCount)}</span>
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 2. Featured Landscape Videos (16:9 Only) */}
        {(discoveryTab === 'all' || discoveryTab === 'videos') && (
          <section aria-label="Featured Videos" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold momi-text flex items-center gap-1.5">
                <MonitorPlay className="w-4 h-4 momi-gold" />
                <span>Featured Videos (16:9)</span>
              </h2>
              {discoveryTab === 'all' && filteredVideos.length > 2 && (
                <button
                  type="button"
                  onClick={() => setDiscoveryTab('videos')}
                  className="text-xs font-semibold momi-gold hover:underline"
                >
                  See All
                </button>
              )}
            </div>

            {filteredVideos.length === 0 ? (
              <div className="momi-card rounded-2xl p-6 text-center text-xs momi-muted">
                No 16:9 Videos matched this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {(discoveryTab === 'all' ? filteredVideos.slice(0, 3) : filteredVideos).map(vid => (
                  <article key={vid.id} className="momi-card rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setPlayingVideo(vid)}
                      className="relative aspect-video w-full bg-black block group text-left overflow-hidden"
                    >
                      <img
                        src={sanitizeMediaSrc(
                          vid.mediaType === 'image' ? vid.mediaUrl : vid.thumbnailUrl,
                          '/media/posters/poster_cinema_horizon.jpg'
                        )}
                        alt={vid.caption || vid.studioName}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10px] font-bold text-[#eeb97a]">
                        16:9 · {vid.category}
                      </span>
                      <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full mc-btn-copper text-[10px] font-bold flex items-center gap-1">
                        <Play className="w-3 h-3 fill-current" />
                        <span>{formatDurationMMSS(vid.durationSeconds)}</span>
                      </span>
                    </button>

                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openStudioPage({
                            id: vid.studioId,
                            userId: vid.isDbPost ? vid.studioId : undefined,
                            username: vid.username,
                            name: vid.studioName,
                            avatar: vid.avatar,
                            isVerified: vid.isVerified,
                          })
                        }
                        className="flex items-center gap-2.5 min-w-0 text-left group"
                      >
                        <StudioAvatar
                          src={vid.avatar}
                          name={vid.studioName}
                          className="w-9 h-9 rounded-full border border-[#d89756]/75 shrink-0"
                          textClassName="text-xs"
                        />
                        <div className="min-w-0">
                          {renderClickableCaption(
                            vid.caption,
                            `${vid.studioName} Feature`,
                            'text-xs font-bold momi-text truncate group-hover:underline'
                          )}
                          <div className="flex items-center gap-1 text-[11px] momi-gold">
                            <span className="truncate">@{vid.username}</span>
                            <VerifiedBadge isVerified={vid.isVerified} mode="icon" />
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleLikeVideo(vid)}
                          className="mc-btn-raised min-h-[32px] px-2.5 rounded-full text-[11px] font-bold font-mono-tabular flex items-center gap-1"
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              vid.isLiked ? 'text-rose-500 fill-rose-500' : 'momi-gold'
                            }`}
                          />
                          <span>{formatCompactCount(vid.likesCount)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const shareUrl = buildShareUrl(
                              vid.mediaType === 'video' ? 'video' : 'post',
                              vid.id
                            );
                            await shareExactLink({
                              title: vid.caption || `${vid.studioName} on MoMi`,
                              text: vid.caption || `@${vid.username}`,
                              url: shareUrl,
                            });
                          }}
                          aria-label="Share video"
                          className="mc-btn-raised min-h-[32px] px-2.5 rounded-full text-[11px] font-bold flex items-center gap-1"
                        >
                          <Share2 className="w-3.5 h-3.5 momi-gold" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 3. Studios Directory (Tap any Studio to open its Full Studio Page) */}
        {(discoveryTab === 'all' || discoveryTab === 'studios') && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold momi-text flex items-center gap-1.5">
                <Users className="w-4 h-4 momi-gold" />
                <span>Studios ({filteredStudios.length})</span>
              </h2>
              {FEATURES.JAN13_ENABLED && onOpenJanuary13 && (
                <button
                  type="button"
                  onClick={onOpenJanuary13}
                  className="text-xs font-semibold momi-gold hover:underline"
                >
                  Pioneer +25%
                </button>
              )}
            </div>

            {filteredStudios.length === 0 ? (
              <div className="momi-card rounded-2xl p-8 text-center text-xs momi-muted">
                No Studios matched &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredStudios.map(studio => {
                  const isFollowing = Boolean(followed[studio.id]);
                  const dbFollows = followCounts[studio.id] || 0;
                  const audienceTotal =
                    studio.baseAudienceCount + dbFollows + (isFollowing && dbFollows === 0 ? 1 : 0);

                  return (
                    <article key={studio.id} className="momi-card rounded-2xl overflow-hidden flex flex-col">
                      <button
                        type="button"
                        onClick={() => openStudioPage(studio)}
                        className="text-left block w-full"
                      >
                        <StudioCover src={studio.coverUrl} alt={studio.name} className="h-20 w-full">
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/65 border border-[#d89756]/45 text-[10px] font-semibold text-[#eeb97a]">
                            {studio.category}
                          </span>
                        </StudioCover>
                      </button>

                      <div className="px-3.5 pb-3.5 -mt-6 relative z-10 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="flex items-end justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openStudioPage(studio)}
                            aria-label={`Open ${studio.name} Studio`}
                            className="shrink-0"
                          >
                            <StudioAvatar
                              src={studio.avatar}
                              name={studio.name}
                              alt={studio.name}
                              className="w-12 h-12 rounded-full border-2 border-[#d89756]"
                              textClassName="text-base"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleFollow(studio)}
                            className={`min-h-[32px] px-3.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                              isFollowing ? 'mc-btn-raised momi-gold' : 'mc-btn-copper'
                            }`}
                          >
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => openStudioPage(studio)}
                          className="space-y-1 text-left w-full"
                        >
                          <div className="flex items-center gap-1">
                            <h3 className="text-sm font-bold momi-text truncate hover:underline">
                              {studio.name}
                            </h3>
                            <VerifiedBadge isVerified={studio.isVerified} mode="icon" />
                          </div>
                          <p className="text-[11px] momi-gold font-mono-tabular">
                            @{studio.username} · {formatCompactCount(audienceTotal)} Audience
                          </p>
                          <p className="text-xs momi-muted line-clamp-2 leading-relaxed">
                            {studio.bio}
                          </p>
                          {!studio.isVerified && (
                            <div className="pt-1 flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-[#F1E5D8] overflow-hidden border border-[#E9DDD2]">
                                <div
                                  className="h-full bg-[linear-gradient(90deg,#F8B42E,#BA1D2F)]"
                                  style={{
                                    width: `${Math.min(100, (studio.videoUploadsCount / 5) * 100)}%`,
                                  }}
                                />
                              </div>
                              <span className="text-[9.5px] font-mono-tabular font-semibold text-[#7B0D1B] shrink-0">
                                {Math.min(5, studio.videoUploadsCount)}/5 Verified
                              </span>
                            </div>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Quick Join CTA for Visitors */}
        {!currentUser && (
          <div className="momi-surface rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-bold momi-text">Start your MoMi Studio</p>
              <p className="momi-muted">5 videos unlock Verified + EXTRA 25%.</p>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="mc-btn-copper px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Join Now</span>
            </button>
          </div>
        )}
      </main>

      {/* Inline 16:9 Discovery Video Modal */}
      {playingVideo && (
        <div
          onClick={() => setPlayingVideo(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-xl momi-modal rounded-3xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b momi-border gap-2">
              <button
                type="button"
                onClick={() => {
                  const v = playingVideo;
                  setPlayingVideo(null);
                  openStudioPage({
                    id: v.studioId,
                    userId: v.isDbPost ? v.studioId : undefined,
                    username: v.username,
                    name: v.studioName,
                    avatar: v.avatar,
                    isVerified: v.isVerified,
                  });
                }}
                className="flex items-center gap-2 min-w-0 text-left"
              >
                <StudioAvatar
                  src={playingVideo.avatar}
                  name={playingVideo.studioName}
                  className="w-8 h-8 rounded-full border border-[#d89756] shrink-0"
                  textClassName="text-xs"
                />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold momi-gold truncate">
                    {playingVideo.caption || playingVideo.studioName}
                  </p>
                  <p className="text-[10px] momi-muted truncate">@{playingVideo.username}</p>
                </div>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const shareUrl = buildShareUrl(
                      playingVideo.mediaType === 'video' ? 'video' : 'post',
                      playingVideo.id
                    );
                    await shareExactLink({
                      title: playingVideo.caption || `${playingVideo.studioName} on MoMi`,
                      text: playingVideo.caption || `@${playingVideo.username}`,
                      url: shareUrl,
                    });
                  }}
                  aria-label="Share video"
                  className="min-h-[32px] px-2.5 rounded-full momi-btn-secondary text-[11px] font-bold flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5 momi-gold" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPlayingVideo(null)}
                  aria-label="Close video"
                  className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {playingVideo.mediaType === 'video' ? (
              <AdaptiveVideoPlayer
                src={playingVideo.mediaUrl}
                poster={playingVideo.thumbnailUrl || undefined}
                controls
                autoPlay
                playsInline
                maxHeightClass="max-h-[75dvh]"
              />
            ) : (
              <img
                src={sanitizeMediaSrc(playingVideo.mediaUrl, '/media/posters/poster_cinema_horizon.jpg')}
                alt={playingVideo.caption}
                className="w-full max-h-[75dvh] object-contain bg-black mx-auto"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
