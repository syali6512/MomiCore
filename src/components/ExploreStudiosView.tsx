import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import { MomiThemeMode } from '../lib/theme';
import {
  fetchStudioFollows,
  toggleStudioFollowPersisted,
} from '../services/socialPersistence';
import { MomiLogo } from './MomiLogo';
import { ThemeMenuButton } from './ThemeMenuButton';
import { VerifiedBadge } from './VerifiedBadge';
import { StudioAvatar, StudioCover } from './StudioMedia';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { classifyPostRowKind } from '../utils/mediaInspect';
import { resolveCreatorIdentity } from '../utils/creatorIdentity';
import { buildShareUrl, shareExactLink } from '../utils/shareLink';
import type { StudioTargetInfo } from './StudioProfileView';
import {
  Calendar,
  Compass,
  Film,
  Heart,
  MonitorPlay,
  Music,
  Play,
  Search,
  Share2,
  Sparkles,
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
  isLiked?: boolean;
}

interface ExploreStudiosViewProps {
  currentUser: User | null;
  initialQuery?: string;
  themeMode: MomiThemeMode;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  onOpenShorts: (shortId?: string) => void;
  onOpenStudio: (studio: StudioTargetInfo) => void;
  onOpenAnime?: () => void;
  onOpenMusic: () => void;
  onOpenJanuary13: () => void;
  onOpenAuth: () => void;
}

const STUDIO_CATEGORIES = ['All', 'Cinema', 'Travel', 'Fashion', 'Culinary', 'Music', 'Learning'];

const FEATURED_STUDIOS: ExploreStudioItem[] = [
  {
    id: 'dir-aria',
    name: 'Aria Lens',
    username: 'aria.lens',
    avatar: '/media/posters/poster_travel_expedition.jpg',
    coverUrl: '/media/posters/poster_travel_expedition.jpg',
    category: 'Travel',
    baseAudienceCount: 142000,
    bio: 'Mediterranean coastal cinematography & landscape Vibes.',
    isVerified: true,
    videoUploadsCount: 8,
  },
  {
    id: 'dir-kai',
    name: 'Kai Creates',
    username: 'kai.creates',
    avatar: '/media/posters/poster_cinema_horizon.jpg',
    coverUrl: '/media/posters/poster_cinema_horizon.jpg',
    category: 'Cinema',
    baseAudienceCount: 185000,
    bio: 'Anamorphic short films and behind-the-lens craft from Kyoto.',
    isVerified: true,
    videoUploadsCount: 12,
  },
  {
    id: 'dir-mia',
    name: 'Mia Films',
    username: 'mia.films',
    avatar: '/media/posters/poster_fashion_atelier.jpg',
    coverUrl: '/media/posters/poster_fashion_atelier.jpg',
    category: 'Fashion',
    baseAudienceCount: 128000,
    bio: 'Atelier lookbooks, editorial reels, and studio design.',
    isVerified: true,
    videoUploadsCount: 7,
  },
  {
    id: 'dir-leo',
    name: 'Leo Travels',
    username: 'leo.travels',
    avatar: '/media/posters/poster_drama_courtyard.jpg',
    coverUrl: '/media/posters/poster_drama_courtyard.jpg',
    category: 'Travel',
    baseAudienceCount: 96000,
    bio: 'Slow-travel expeditions across alpine passes & historic towns.',
    isVerified: true,
    videoUploadsCount: 6,
  },
  {
    id: 'dir-nova',
    name: 'Nova Studio',
    username: 'nova.studio',
    avatar: '/media/posters/poster_music_nocturne.jpg',
    coverUrl: '/media/posters/poster_music_nocturne.jpg',
    category: 'Music',
    baseAudienceCount: 210000,
    bio: 'Nocturnal studio sessions, acoustic scores, and sound design.',
    isVerified: true,
    videoUploadsCount: 9,
  },
  {
    id: 'dir-academy',
    name: 'Amina Academy',
    username: 'amina.studio',
    avatar: '/media/posters/poster_academy_studio.jpg',
    coverUrl: '/media/posters/poster_academy_studio.jpg',
    category: 'Learning',
    baseAudienceCount: 64000,
    bio: 'Creator workshops on color grading, editing & filmmaking.',
    isVerified: true,
    videoUploadsCount: 5,
  },
];

const CURATED_DISCOVERY_SHORTS: ExploreMediaItem[] = [
  {
    id: 'ex-short-1',
    isDbPost: false,
    format: 'short',
    studioId: 'dir-mia',
    studioName: 'Mia Films',
    username: 'mia.films',
    avatar: '/media/posters/poster_fashion_atelier.jpg',
    isVerified: true,
    category: 'Fashion',
    mediaType: 'video',
    mediaUrl: '/media/video/intro_kinetic_creator_5s.mp4',
    thumbnailUrl: '/media/posters/poster_fashion_atelier.jpg',
    caption: 'Atelier morning routine & bronze lighting',
    durationSeconds: 18,
    likesCount: 2450,
  },
  {
    id: 'ex-short-2',
    isDbPost: false,
    format: 'short',
    studioId: 'dir-kai',
    studioName: 'Kai Creates',
    username: 'kai.creates',
    avatar: '/media/posters/poster_cinema_horizon.jpg',
    isVerified: true,
    category: 'Culinary',
    mediaType: 'video',
    mediaUrl: '/media/video/amber_spectrum_motion.mp4',
    thumbnailUrl: '/media/posters/poster_culinary_alchemy.jpg',
    caption: '60-sec Chef Signature Plating',
    durationSeconds: 45,
    likesCount: 8920,
  },
  {
    id: 'ex-short-3',
    isDbPost: false,
    format: 'short',
    studioId: 'dir-leo',
    studioName: 'Leo Travels',
    username: 'leo.travels',
    avatar: '/media/posters/poster_drama_courtyard.jpg',
    isVerified: true,
    category: 'Travel',
    mediaType: 'video',
    mediaUrl: '/media/video/golden_horizon_broll.mp4',
    thumbnailUrl: '/media/posters/poster_travel_expedition.jpg',
    caption: 'Japan Alps Ridge Sunrise 9:16',
    durationSeconds: 29,
    likesCount: 11400,
  },
  {
    id: 'ex-short-4',
    isDbPost: false,
    format: 'short',
    studioId: 'dir-nova',
    studioName: 'Nova Studio',
    username: 'nova.studio',
    avatar: '/media/posters/poster_music_nocturne.jpg',
    isVerified: true,
    category: 'Music',
    mediaType: 'video',
    mediaUrl: '/media/video/crimson_ember_waves.mp4',
    thumbnailUrl: '/media/posters/poster_music_nocturne.jpg',
    caption: 'Live Midnight Acoustic Session',
    durationSeconds: 38,
    likesCount: 3560,
  },
];

const CURATED_DISCOVERY_VIDEOS: ExploreMediaItem[] = [
  {
    id: 'ex-vid-1',
    isDbPost: false,
    format: 'landscape',
    studioId: 'dir-aria',
    studioName: 'Aria Lens',
    username: 'aria.lens',
    avatar: '/media/posters/poster_travel_expedition.jpg',
    isVerified: true,
    category: 'Travel',
    mediaType: 'video',
    mediaUrl: '/media/video/golden_horizon_broll.mp4',
    thumbnailUrl: '/media/posters/poster_travel_expedition.jpg',
    caption: 'Golden hour in Santorini — Full 16:9 Cinema Feature',
    durationSeconds: 142,
    likesCount: 12400,
  },
  {
    id: 'ex-vid-2',
    isDbPost: false,
    format: 'landscape',
    studioId: 'dir-kai',
    studioName: 'Kai Creates',
    username: 'kai.creates',
    avatar: '/media/posters/poster_cinema_horizon.jpg',
    isVerified: true,
    category: 'Cinema',
    mediaType: 'video',
    mediaUrl: '/media/video/atelier_editorial_reel.mp4',
    thumbnailUrl: '/media/posters/poster_cinema_horizon.jpg',
    caption: 'New short film shot in Kyoto — Anamorphic 16:9 Cut',
    durationSeconds: 198,
    likesCount: 9840,
  },
];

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
  onSelectTheme,
  onCycleTheme,
  onOpenShorts,
  onOpenStudio,
  onOpenAnime,
  onOpenMusic,
  onOpenJanuary13,
  onOpenAuth,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [activeCategory, setActiveCategory] = useState('All');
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
              bio: String(st?.bio || p.bio || 'MomiCore Pioneer Studio'),
              isVerified: Boolean(p.is_verified || st?.is_verified || uploads >= 5),
              videoUploadsCount: uploads,
            };
          });

        setStudios([
          ...dbStudios,
          ...FEATURED_STUDIOS.filter(f => !dbStudios.some(d => d.username === f.username)),
        ]);
        setShortsDiscovery([...dbShorts, ...CURATED_DISCOVERY_SHORTS]);
        setVideosDiscovery([...dbVideos, ...CURATED_DISCOVERY_VIDEOS]);
      } catch {
        // Keep curated fallback discovery feed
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

  const q = query.trim().toLowerCase();
  const matchesCatAndQuery = (category: string, fields: string[]) => {
    const matchesCat =
      activeCategory === 'All' || category.toLowerCase().includes(activeCategory.toLowerCase());
    const matchesQuery = !q || fields.some(f => f.toLowerCase().includes(q));
    return matchesCat && matchesQuery;
  };

  const filteredStudios = studios.filter(s =>
    matchesCatAndQuery(s.category, [s.name, s.username, s.category, s.bio])
  );
  const filteredShorts = shortsDiscovery.filter(s =>
    matchesCatAndQuery(s.category, [s.caption, s.studioName, s.username, s.category])
  );
  const filteredVideos = videosDiscovery.filter(v =>
    matchesCatAndQuery(v.category, [v.caption, v.studioName, v.username, v.category])
  );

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
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b px-3 sm:px-4 py-2.5">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MomiLogo size={32} />
            <div className="leading-none">
              <h1 className="font-display text-base font-bold momi-gold flex items-center gap-1.5">
                <Compass className="w-4 h-4" />
                <span>Explore</span>
              </h1>
              <span className="text-[10px] momi-muted block mt-0.5">
                Discover Shorts, Videos &amp; Studios
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenMusic}
              aria-label="Music"
              className="mc-btn-raised h-9 w-9 sm:w-auto px-0 sm:px-2.5 rounded-full text-[11px] font-bold momi-gold flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Music className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Music</span>
            </button>

            {onOpenAnime && (
              <button
                type="button"
                onClick={onOpenAnime}
                aria-label="Anime"
                className="mc-btn-raised h-9 w-9 sm:w-auto px-0 sm:px-2.5 rounded-full text-[11px] font-bold momi-gold flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Anime</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenJanuary13}
              className="mc-btn-copper h-9 px-2.5 rounded-full text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Jan 13</span>
            </button>

            <ThemeMenuButton
              themeMode={themeMode}
              onSelectTheme={onSelectTheme}
              onCycleTheme={onCycleTheme}
            />
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-3 sm:px-4 pt-3.5 space-y-4">
        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-3 w-4 h-4 momi-gold pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search Shorts, Videos, Studios..."
            className="w-full min-h-[42px] rounded-full momi-input pl-10 pr-4 text-xs"
          />
        </div>

        {/* Discovery Format Switcher (Keeps 9:16 Shorts and 16:9 Videos strictly separate) */}
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: 'all', label: 'All' },
            { id: 'shorts', label: `Shorts (${filteredShorts.length})` },
            { id: 'videos', label: `Videos (${filteredVideos.length})` },
            { id: 'studios', label: `Studios (${filteredStudios.length})` },
          ].map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDiscoveryTab(item.id as typeof discoveryTab)}
              className={`min-h-[34px] rounded-full text-[11px] font-bold px-2 whitespace-nowrap truncate ${
                discoveryTab === item.id ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {STUDIO_CATEGORIES.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 ${
                activeCategory === cat ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* 1. Trending Shorts (9:16 Vertical Only) */}
        {(discoveryTab === 'all' || discoveryTab === 'shorts') && (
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
                    onClick={() => onOpenShorts(short.isDbPost ? short.id : undefined)}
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
                      <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                        {short.caption || 'MomiCore 9:16 Short'}
                      </p>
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
                          <p className="text-xs font-bold momi-text truncate group-hover:underline">
                            {vid.caption || `${vid.studioName} Feature`}
                          </p>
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
                              title: vid.caption || `${vid.studioName} on MomiCore`,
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
              <button
                type="button"
                onClick={onOpenJanuary13}
                className="text-xs font-semibold momi-gold hover:underline"
              >
                Pioneer +25%
              </button>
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
              <p className="font-bold momi-text">Start your MomiCore Studio</p>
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
                      title: playingVideo.caption || `${playingVideo.studioName} on MomiCore`,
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
              <video
                src={sanitizeMediaSrc(playingVideo.mediaUrl, '')}
                poster={sanitizeMediaSrc(playingVideo.thumbnailUrl, '')}
                controls
                autoPlay
                playsInline
                className="w-full aspect-video bg-black"
              />
            ) : (
              <img
                src={sanitizeMediaSrc(playingVideo.mediaUrl, '/media/posters/poster_cinema_horizon.jpg')}
                alt={playingVideo.caption}
                className="w-full aspect-video object-cover"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
