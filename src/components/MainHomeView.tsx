import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import { MomiThemeMode } from '../lib/theme';
import {
  fetchStudioFollows,
  toggleStudioFollowPersisted,
  fetchTargetComments,
  postTargetComment,
  fetchVibeLikes,
  toggleVibeLikePersisted,
  syncPioneerAutoVerification,
  getCachedFollowedStudios,
} from '../services/socialPersistence';
import { MomiLogo } from './MomiLogo';
import { ThemeMenuButton } from './ThemeMenuButton';
import { VerifiedBadge } from './VerifiedBadge';
import { StudioAvatar } from './StudioMedia';
import type { StudioTargetInfo } from './StudioProfileView';
import {
  AudiusTrack,
  fetchTrendingAudiusTracks,
} from '../services/audiusApi';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { VideoThumbnailPicker } from './VideoThumbnailPicker';
import {
  UploadQueueItem,
  UploadQueueList,
  createQueueItem,
  revokeQueueItemUrls,
} from './UploadQueueList';
import { uploadVideoResumable } from '../services/resumableUpload';
import { AdaptiveVideoPlayer } from './AdaptiveVideoPlayer';
import {
  inspectMediaUpload,
  DetectedOrientation,
  detectUploadDestination,
  classifyPostRowKind,
  captureVideoFrameBlob,
  inferVideoContentType,
  processCustomThumbnail,
  MAX_VIDEO_SIZE_LABEL,
  MEDIA_FILE_ACCEPT,
} from '../utils/mediaInspect';
import { resolveCreatorIdentity } from '../utils/creatorIdentity';
import { buildShareUrl, shareExactLink } from '../utils/shareLink';
import {
  AlertCircle,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Eye,
  Film,
  Gamepad2,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Music,
  ShoppingBag,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Share2,
  Sparkles,
  Star,
  UploadCloud,
  X,
} from 'lucide-react';

interface VibeItem {
  id: string;
  userId?: string;
  studioName: string;
  username: string;
  avatar: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  caption: string;
  isVerified: boolean;
  createdAtMs: number;
  likesCount: number;
}

interface LandscapePost {
  id: string;
  isDbPost: boolean;
  postKind: 'community' | 'long_video';
  userId: string;
  studioName: string;
  username: string;
  avatar: string;
  isVerified: boolean;
  timeLocation: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  thumbnailUrl: string;
  durationLabel: string;
  viewsLabel: string;
  likesCount: number;
  isLiked: boolean;
  caption: string;
}

interface StudioCard {
  id: string;
  userId?: string;
  name: string;
  username: string;
  avatar: string;
  coverUrl?: string;
  bio?: string;
  category: string;
  audienceLabel: string;
  isVerified: boolean;
}

interface ShortShelfCard {
  id: string;
  title: string;
  viewsLabel: string;
  thumbUrl: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
}

interface HomeAnimeCard {
  id: string;
  title: string;
  rating: string;
  subtype: string;
  posterUrl: string;
}

interface MainHomeViewProps {
  currentUser: User | null;
  isOwner: boolean;
  isAdminVerified?: boolean;
  themeMode: MomiThemeMode;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  onOpenAuth: () => void;
  onOpenShorts: (shortId?: string) => void;
  onOpenExplore: (searchQuery?: string) => void;
  onOpenStudio: (studio: StudioTargetInfo) => void;
  onOpenAnime?: () => void;
  onOpenMarket?: () => void;
  onOpenMusic: () => void;
  onOpenGames?: () => void;
  onOpenMomiSphere?: () => void;
  currentMusicTrack?: AudiusTrack | null;
  isMusicPlaying?: boolean;
  onPlayMusicTrack?: (track: AudiusTrack, playlist: AudiusTrack[]) => void;
  onOpenJanuary13: () => void;
  onOpenProfile: () => void;
  onOpenOwnerDashboard: () => void;
  onRefreshProfile?: () => void;
  openCreateNonce?: number;
  onConsumeCreateNonce?: () => void;
  initialPostId?: string | null;
  onClearInitialPostId?: () => void;
  initialVibeId?: string | null;
  onClearInitialVibeId?: () => void;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const NOW_MS = Date.now();

const CURATED_VIBES: VibeItem[] = [];

const CURATED_LANDSCAPE_POSTS: LandscapePost[] = [];

const CURATED_STUDIOS: StudioCard[] = [];

const CURATED_SHORTS_SHELF: ShortShelfCard[] = [];

function formatCompactCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

function formatDurationLabel(sec: number): string {
  if (!sec || sec <= 0) return 'PHOTO';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MainHomeView: React.FC<MainHomeViewProps> = ({
  currentUser,
  isOwner,
  isAdminVerified = false,
  themeMode,
  onSelectTheme,
  onCycleTheme,
  onOpenAuth,
  onOpenShorts,
  onOpenExplore,
  onOpenStudio,
  onOpenAnime,
  onOpenMarket,
  onOpenMusic,
  onOpenGames,
  onOpenMomiSphere,
  currentMusicTrack = null,
  isMusicPlaying = false,
  onPlayMusicTrack,
  onOpenJanuary13,
  onOpenProfile,
  onOpenOwnerDashboard,
  onRefreshProfile,
  openCreateNonce = 0,
  onConsumeCreateNonce,
  initialPostId = null,
  onClearInitialPostId,
  initialVibeId = null,
  onClearInitialVibeId,
}) => {
  const [landscapePosts, setLandscapePosts] = useState<LandscapePost[]>(CURATED_LANDSCAPE_POSTS);
  const [suggestedStudios, setSuggestedStudios] = useState<StudioCard[]>(CURATED_STUDIOS);
  const [shortsShelf, setShortsShelf] = useState<ShortShelfCard[]>(CURATED_SHORTS_SHELF);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [musicShelf, setMusicShelf] = useState<AudiusTrack[]>([]);
  const [loadingMusicShelf, setLoadingMusicShelf] = useState(true);
  const [failedMusicCovers, setFailedMusicCovers] = useState<Record<string, boolean>>({});
  const [animeShelf, setAnimeShelf] = useState<HomeAnimeCard[]>([]);
  const [loadingAnimeShelf, setLoadingAnimeShelf] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [followedStudios, setFollowedStudios] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem('momicore_followed_studios');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [savedPostIds, setSavedPostIds] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem('momicore_saved_posts');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [playingPostId, setPlayingPostId] = useState<string | null>(null);
  const [vibesList, setVibesList] = useState<VibeItem[]>(() => {
    try {
      const saved = window.localStorage.getItem('momicore_vibes_24h');
      const localVibes: VibeItem[] = saved ? JSON.parse(saved) : [];
      const merged = [...localVibes, ...CURATED_VIBES].filter(
        v => Date.now() - v.createdAtMs < TWENTY_FOUR_HOURS_MS
      );
      return merged;
    } catch {
      return CURATED_VIBES;
    }
  });
  const [activeVibeIndex, setActiveVibeIndex] = useState<number | null>(null);
  const [likedVibeIds, setLikedVibeIds] = useState<Record<string, boolean>>({});
  const [savedVibeIds, setSavedVibeIds] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem('momicore_saved_vibes');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [vibeCommentsOpen, setVibeCommentsOpen] = useState(false);
  const [vibeCommentsMap, setVibeCommentsMap] = useState<
    Record<string, Array<{ id: string; author: string; text: string }>>
  >({});
  const [vibeCommentDraft, setVibeCommentDraft] = useState('');
  const [commentPost, setCommentPost] = useState<LandscapePost | null>(null);
  const [commentsList, setCommentsList] = useState<Array<{ id: string; author: string; text: string }>>([]);
  const [commentInput, setCommentInput] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [postAspectRatios, setPostAspectRatios] = useState<Record<string, number>>({});

  // Main Upload Modal + Separate Vibes Upload Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isVibeUploadOpen, setIsVibeUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video' | null>(null);
  const [detectedDuration, setDetectedDuration] = useState(0);
  const [detectedOrientation, setDetectedOrientation] = useState<DetectedOrientation | null>(null);
  const [detectedDims, setDetectedDims] = useState<{ w: number; h: number } | null>(null);
  const [detectedThumbBlob, setDetectedThumbBlob] = useState<Blob | null>(null);
  const [autoThumbPreviewUrl, setAutoThumbPreviewUrl] = useState('');
  const [customThumbBlob, setCustomThumbBlob] = useState<Blob | null>(null);
  const [customThumbPreviewUrl, setCustomThumbPreviewUrl] = useState('');
  const [inspectingMedia, setInspectingMedia] = useState(false);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadDoneLabel, setUploadDoneLabel] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [showSuccessOverlay, setShowSuccessOverlay] = useState(false);

  // Sequential multi-file upload queue (used for main Upload modal; Vibes stays single-file)
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [queueRunning, setQueueRunning] = useState(false);
  const [queueSummaryLabel, setQueueSummaryLabel] = useState<string | null>(null);
  const uploadQueueRef = useRef<UploadQueueItem[]>([]);
  uploadQueueRef.current = uploadQueue;
  const inspectingQueueRef = useRef(false);

  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);
  const lastHandledCreateNonceRef = useRef(0);
  const uploadVideoRef = useRef<HTMLVideoElement | null>(null);
  const onOpenAuthRef = useRef(onOpenAuth);
  onOpenAuthRef.current = onOpenAuth;
  const visitorIdRef = useRef(getOrCreateVisitorId());

  // Fetch Audius trending music for Home Music shelf
  useEffect(() => {
    let cancelled = false;
    setLoadingMusicShelf(true);
    fetchTrendingAudiusTracks(4)
      .then(list => {
        if (!cancelled) setMusicShelf(list.slice(0, 4));
      })
      .catch(() => {
        if (!cancelled) setMusicShelf([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingMusicShelf(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch Kitsu trending anime ONLY when verified admin is logged in
  useEffect(() => {
    if (!isAdminVerified) {
      setAnimeShelf([]);
      setLoadingAnimeShelf(false);
      return;
    }
    let cancelled = false;
    setLoadingAnimeShelf(true);
    fetch('https://kitsu.io/api/edge/trending/anime')
      .then(res => (res.ok ? res.json() : null))
      .then(payload => {
        if (cancelled) return;
        const rows = Array.isArray(payload?.data) ? payload.data : [];
        const mapped: HomeAnimeCard[] = rows.slice(0, 4).map((row: any) => {
          const attrs = row?.attributes || {};
          const titles = attrs.titles || {};
          const posterObj = attrs.posterImage || {};
          const rawPoster = String(
            posterObj.large || posterObj.medium || posterObj.original || posterObj.small || ''
          ).trim();
          const avgNum = attrs.averageRating ? Number(attrs.averageRating) : NaN;
          return {
            id: String(row?.id || Math.random().toString(36).slice(2)),
            title: String(
              attrs.canonicalTitle || titles.en || titles.en_jp || titles.ja_jp || 'Untitled Anime'
            ).trim(),
            rating: Number.isFinite(avgNum) && avgNum > 0 ? `${avgNum.toFixed(1)}%` : 'Trending',
            subtype: String(attrs.subtype || 'Anime').toUpperCase(),
            posterUrl: /^https?:\/\//i.test(rawPoster) ? rawPoster : '',
          };
        });
        setAnimeShelf(mapped);
      })
      .catch(() => {
        if (!cancelled) setAnimeShelf([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingAnimeShelf(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdminVerified]);

  const showToast = useCallback((text: string) => {
    setToastMsg(text);
    window.setTimeout(() => {
      setToastMsg(prev => (prev === text ? null : prev));
    }, 3000);
  }, []);

  const loadHomeData = useCallback(async () => {
    const [followsSnapshot, vibeLikesSnapshot] = await Promise.all([
      fetchStudioFollows(visitorIdRef.current),
      fetchVibeLikes(visitorIdRef.current),
    ]);
    setFollowedStudios(followsSnapshot.followedMap);
    setLikedVibeIds(vibeLikesSnapshot.likedMap);

    if (!isSupabaseConfigured) {
      setLandscapePosts(CURATED_LANDSCAPE_POSTS);
      setSuggestedStudios(CURATED_STUDIOS);
      setShortsShelf(CURATED_SHORTS_SHELF);
      setLoadingFeed(false);
      return;
    }

    try {
      const [postsRes, vibesRes, studiosRes, profilesRes, likesRes] = await Promise.all([
        supabase.from('posts').select('*').order('created_at', { ascending: false }).limit(80),
        supabase.from('vibes').select('*').order('created_at', { ascending: false }).limit(20),
        supabase.from('studios').select('*').limit(50),
        supabase
          .from('profiles')
          .select('id, username, name, avatar, banner_url, bio, is_verified')
          .order('created_at', { ascending: false })
          .limit(20),
        supabase
          .from('post_likes')
          .select('post_id')
          .eq('visitor_key', visitorIdRef.current),
      ]);

      const videoCountsByUser = new Map<string, number>();
      for (const row of postsRes.data || []) {
        const uid = String(row.user_id || '');
        const cat = String(row.category || '').toLowerCase();
        if (uid && row.media_type === 'video' && !cat.startsWith('vibe')) {
          videoCountsByUser.set(uid, (videoCountsByUser.get(uid) || 0) + 1);
        }
      }

      const studioByKey = new Map<string, any>();
      const dbStudios: StudioCard[] = [];
      if (!studiosRes.error && Array.isArray(studiosRes.data)) {
        for (const st of studiosRes.data) {
          const keys = [st?.user_id, st?.owner_id, st?.profile_id, st?.id, st?.username, st?.handle];
          for (const k of keys) {
            if (k) studioByKey.set(String(k), st);
          }
          const stHandle = st?.username || st?.handle;
          if (stHandle && dbStudios.length < 6) {
            const stUid = st.user_id ? String(st.user_id) : '';
            const stKey = String(st.user_id || st.id || stHandle);
            const liveCount = followsSnapshot.countsByStudio[stKey] || Number(st.audience_count || 0);
            dbStudios.push({
              id: stKey,
              userId: stUid || undefined,
              name: st.name || stHandle,
              username: String(stHandle),
              avatar: sanitizeMediaSrc(st.avatar || st.avatar_url || st.dp_url, ''),
              coverUrl: sanitizeMediaSrc(st.cover_url || st.banner_url, ''),
              bio: st.bio || '',
              category: String(st.category || 'Studio'),
              audienceLabel: `${formatCompactCount(liveCount)} Audience`,
              isVerified: Boolean(st.is_verified || (stUid && (videoCountsByUser.get(stUid) || 0) >= 5)),
            });
          }
        }
      }

      const profileById = new Map<string, any>();
      for (const prof of profilesRes.data || []) {
        if (!prof?.id) continue;
        profileById.set(String(prof.id), prof);
        const st = studioByKey.get(String(prof.id)) || studioByKey.get(String(prof.username || ''));
        if (prof.username && dbStudios.length < 6 && !dbStudios.some(d => d.username === prof.username)) {
          const liveCount = followsSnapshot.countsByStudio[String(prof.id)] || Number(st?.audience_count || 0);
          dbStudios.push({
            id: String(prof.id),
            userId: String(prof.id),
            name: st?.name || prof.name || prof.username,
            username: prof.username,
            avatar: sanitizeMediaSrc(st?.avatar || st?.avatar_url || st?.dp_url || prof.avatar, ''),
            coverUrl: sanitizeMediaSrc(st?.cover_url || st?.banner_url || prof.banner_url, ''),
            bio: st?.bio || prof.bio || '',
            category: String(st?.category || 'Studio'),
            audienceLabel: `${formatCompactCount(liveCount)} Audience`,
            isVerified: Boolean(
              st?.is_verified || prof.is_verified || (videoCountsByUser.get(String(prof.id)) || 0) >= 5
            ),
          });
        }
      }

      const likedSet = new Set<string>(
        !likesRes.error && Array.isArray(likesRes.data)
          ? likesRes.data.map((r: any) => String(r.post_id))
          : []
      );

      const dbLandscape: LandscapePost[] = [];
      const dbShorts: ShortShelfCard[] = [];
      const dbVibes: VibeItem[] = [];
      const nowEpoch = Date.now();

      if (!vibesRes.error && Array.isArray(vibesRes.data)) {
        for (const vRow of vibesRes.data) {
          const createdMs = vRow.created_at ? new Date(vRow.created_at).getTime() : nowEpoch;
          const expiresMs = vRow.expires_at
            ? new Date(vRow.expires_at).getTime()
            : createdMs + TWENTY_FOUR_HOURS_MS;
          if (nowEpoch - createdMs >= TWENTY_FOUR_HOURS_MS || nowEpoch > expiresMs) continue;

          const uid = String(vRow.user_id || '');
          const prof = profileById.get(uid);
          const studio =
            studioByKey.get(uid) ||
            studioByKey.get(String(vRow.author_username || ''));
          const vibeKey = `db-vibe-${String(vRow.id)}`;
          const vibeIdentity = resolveCreatorIdentity({
            studio,
            profile: prof,
            post: vRow,
            currentUser,
            ownerUserId: uid,
          });

          dbVibes.push({
            id: vibeKey,
            userId: uid || undefined,
            studioName: vibeIdentity.studioName,
            username: vibeIdentity.username,
            avatar: sanitizeMediaSrc(
              studio?.avatar || studio?.avatar_url || studio?.dp_url || prof?.avatar,
              ''
            ),
            mediaType: vRow.media_type === 'video' ? 'video' : 'image',
            mediaUrl: String(vRow.media_url || ''),
            caption: String(vRow.caption || ''),
            isVerified: Boolean(
              studio?.is_verified ||
                prof?.is_verified ||
                vRow.author_is_verified ||
                (uid && (videoCountsByUser.get(uid) || 0) >= 5)
            ),
            createdAtMs: createdMs,
            likesCount: Math.max(
              Number(vRow.likes_count || 0),
              vibeLikesSnapshot.countsByVibe[vibeKey] || 0
            ),
          });
        }
      }

      for (const row of postsRes.data || []) {
        const uid = String(row.user_id || '');
        const prof = profileById.get(uid);
        const studio =
          studioByKey.get(uid) ||
          studioByKey.get(String(row.profile_id || '')) ||
          studioByKey.get(String(row.author_username || ''));
        const rowIdentity = resolveCreatorIdentity({
          studio,
          profile: prof,
          post: row,
          currentUser,
          ownerUserId: uid,
        });
        const cat = String(row.category || 'General');
        const catLower = cat.toLowerCase();
        const dur = Number(row.duration_seconds || 0);
        const rowVerified = Boolean(
          studio?.is_verified ||
            prof?.is_verified ||
            row.author_is_verified ||
            (uid && (videoCountsByUser.get(uid) || 0) >= 5)
        );

        const postKind = classifyPostRowKind({
          media_type: row.media_type,
          category: cat,
          duration_seconds: dur,
        });

        if (postKind === 'vibe') {
          const createdMs = row.created_at ? new Date(row.created_at).getTime() : nowEpoch;
          if (nowEpoch - createdMs < TWENTY_FOUR_HOURS_MS) {
            const vibeKey = `post-vibe-${String(row.id)}`;
            dbVibes.push({
              id: vibeKey,
              userId: uid || undefined,
              studioName: rowIdentity.studioName,
              username: rowIdentity.username,
              avatar: sanitizeMediaSrc(
                studio?.avatar || studio?.avatar_url || studio?.dp_url || prof?.avatar,
                ''
              ),
              mediaType: row.media_type === 'video' ? 'video' : 'image',
              mediaUrl: String(row.media_url || ''),
              caption: String(row.caption || ''),
              isVerified: rowVerified,
              createdAtMs: createdMs,
              likesCount: Math.max(
                Number(row.likes_count || 0),
                vibeLikesSnapshot.countsByVibe[vibeKey] || 0
              ),
            });
          }
          continue;
        }

        if (postKind === 'community' || postKind === 'long_video') {
          dbLandscape.push({
            id: String(row.id),
            isDbPost: true,
            postKind,
            userId: uid,
            studioName: rowIdentity.studioName,
            username: rowIdentity.username,
            avatar: sanitizeMediaSrc(
              studio?.avatar || studio?.avatar_url || studio?.dp_url || prof?.avatar,
              ''
            ),
            isVerified: rowVerified,
            timeLocation:
              postKind === 'community'
                ? 'Community Posts'
                : cat.replace(/^(Long Video|Landscape)\s*[·-]\s*/i, '') || 'Long Video',
            mediaType: row.media_type === 'video' ? 'video' : 'image',
            mediaUrl: String(row.media_url || ''),
            thumbnailUrl: String(
              row.thumbnail_url || (row.media_type === 'image' ? row.media_url : '')
            ),
            durationLabel: formatDurationLabel(dur),
            viewsLabel: formatCompactCount(Math.max(120, Number(row.likes_count || 0) * 14 + 340)),
            likesCount: Number(row.likes_count || 0),
            isLiked: likedSet.has(String(row.id)),
            caption: String(row.caption || ''),
          });
        } else if (dbShorts.length < 4) {
          dbShorts.push({
            id: String(row.id),
            title: String(row.caption || 'Momi Short').slice(0, 32),
            viewsLabel: formatCompactCount(Math.max(420, Number(row.likes_count || 0) * 28 + 820)),
            thumbUrl: sanitizeMediaSrc(
              row.thumbnail_url ||
                (row.media_type === 'image'
                  ? row.media_url
                  : '/media/posters/poster_academy_studio.jpg'),
              '/media/posters/poster_academy_studio.jpg'
            ),
            mediaUrl: String(row.media_url || ''),
            mediaType: row.media_type === 'video' ? 'video' : 'image',
          });
        }
      }

      let localVibes: VibeItem[] = [];
      try {
        const savedVibes = window.localStorage.getItem('momicore_vibes_24h');
        localVibes = savedVibes ? JSON.parse(savedVibes) : [];
      } catch {
        localVibes = [];
      }
      const seenVibeKeys = new Set<string>();
      const mergedVibes = [...dbVibes, ...localVibes, ...CURATED_VIBES]
        .filter(v => {
          if (nowEpoch - v.createdAtMs >= TWENTY_FOUR_HOURS_MS) return false;
          const dedupeKey = `${v.id}|${v.mediaUrl}`;
          if (seenVibeKeys.has(dedupeKey)) return false;
          seenVibeKeys.add(dedupeKey);
          return true;
        })
        .map(v => ({
          ...v,
          likesCount: Math.max(Number(v.likesCount || 0), vibeLikesSnapshot.countsByVibe[v.id] || 0),
        }));
      setVibesList(mergedVibes);

      // Load optional owner-created showcase profiles (empty unless Owner explicitly adds one)
      let ownerShowcaseStudios: StudioCard[] = [];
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
                bio: String(u.bio || ''),
                audienceLabel: 'Showcase',
                isVerified: Boolean(u.isVerified),
              }));
          }
        }
      } catch {
        ownerShowcaseStudios = [];
      }

      setLandscapePosts(dbLandscape);
      const mergedStudios = [...dbStudios];
      for (const sc of ownerShowcaseStudios) {
        if (!mergedStudios.some(d => d.username.toLowerCase() === sc.username.toLowerCase())) {
          mergedStudios.push(sc);
        }
      }
      setSuggestedStudios(mergedStudios.slice(0, 6));
      setShortsShelf(dbShorts.slice(0, 4));
    } catch {
      setLandscapePosts([]);
      setSuggestedStudios([]);
      setShortsShelf([]);
    } finally {
      setLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    void loadHomeData();
  }, [loadHomeData]);

  useEffect(() => {
    if (openCreateNonce <= 0) {
      lastHandledCreateNonceRef.current = 0;
      return;
    }
    if (openCreateNonce === lastHandledCreateNonceRef.current) return;
    lastHandledCreateNonceRef.current = openCreateNonce;
    onConsumeCreateNonce?.();

    if (!currentUser) {
      onOpenAuthRef.current();
      return;
    }
    setUploadError('');
    setUploadDoneLabel(null);
    setUploadProgress(0);
    setIsVibeUploadOpen(false);
    setIsCreateOpen(true);
  }, [openCreateNonce, currentUser, onConsumeCreateNonce]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (autoThumbPreviewUrl && autoThumbPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(autoThumbPreviewUrl);
      }
    };
  }, [autoThumbPreviewUrl]);

  useEffect(() => {
    return () => {
      if (customThumbPreviewUrl && customThumbPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(customThumbPreviewUrl);
      }
    };
  }, [customThumbPreviewUrl]);

  const handleBrandLogoTap = () => {
    if (!isOwner) return;
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current) window.clearTimeout(logoTapTimerRef.current);
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      onOpenOwnerDashboard();
      return;
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
    }, 1800);
  };

  useEffect(() => {
    const syncFollows = () => {
      setFollowedStudios(getCachedFollowedStudios());
    };
    window.addEventListener('momicore-follows-updated', syncFollows);
    return () => window.removeEventListener('momicore-follows-updated', syncFollows);
  }, []);

  const handleToggleFollowStudio = async (
    studioId: string,
    studioName: string,
    studioUserId?: string
  ) => {
    const res = await toggleStudioFollowPersisted(studioId, visitorIdRef.current, studioUserId);
    setFollowedStudios(res.map);
    showToast(res.isFollowing ? `Following ${studioName}` : `Unfollowed ${studioName}`);
  };

  const handleToggleSavePost = (postId: string) => {
    setSavedPostIds(prev => {
      const next = { ...prev, [postId]: !prev[postId] };
      try {
        window.localStorage.setItem('momicore_saved_posts', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleToggleLikePost = async (post: LandscapePost) => {
    const nextLiked = !post.isLiked;
    setLandscapePosts(prev =>
      prev.map(p =>
        p.id === post.id
          ? {
              ...p,
              isLiked: nextLiked,
              likesCount: Math.max(0, p.likesCount + (nextLiked ? 1 : -1)),
            }
          : p
      )
    );
    if (post.isDbPost && isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.rpc('toggle_post_like', {
          p_post_id: post.id,
          p_visitor_key: visitorIdRef.current,
        });
        const row = Array.isArray(data) ? data[0] : data;
        if (!error && row) {
          setLandscapePosts(prev =>
            prev.map(p =>
              p.id === post.id
                ? { ...p, isLiked: Boolean(row.is_liked), likesCount: Number(row.likes_count) }
                : p
            )
          );
        }
      } catch {
        // Keep optimistic UI state
      }
    }
  };

  const handleSharePost = async (post: LandscapePost) => {
    const shareUrl = buildShareUrl(post.postKind === 'long_video' ? 'video' : 'post', post.id);
    if (typeof window !== 'undefined' && window.location.pathname === '/') {
      window.history.replaceState({}, document.title, `/?post=${encodeURIComponent(post.id)}`);
    }
    const result = await shareExactLink({
      title: `${post.studioName} on MomiCore`,
      text: post.caption || `Check out @${post.username} on MomiCore`,
      url: shareUrl,
    });
    if (result === 'copied') {
      showToast('Post link copied!');
    } else if (result === 'failed') {
      showToast(`Link: ${shareUrl}`);
    }
  };

  useEffect(() => {
    if (!initialPostId || loadingFeed) return;
    const match = landscapePosts.find(p => p.id === initialPostId);
    if (!match) return;
    const el = document.getElementById(`momi-post-${match.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (match.mediaType === 'video') {
      setPlayingPostId(match.id);
    }
    onClearInitialPostId?.();
  }, [initialPostId, landscapePosts, loadingFeed, onClearInitialPostId]);

  useEffect(() => {
    if (!initialVibeId || loadingFeed) return;
    const idx = vibesList.findIndex(v => v.id === initialVibeId);
    if (idx === -1) return;
    setActiveVibeIndex(idx);
    onClearInitialVibeId?.();
  }, [initialVibeId, vibesList, loadingFeed, onClearInitialVibeId]);

  const handleOpenComments = async (post: LandscapePost) => {
    setCommentPost(post);
    setCommentInput('');
    const seed: Array<{ id: string; author: string; text: string }> = [];
    setCommentsList(seed);
    const persisted = await fetchTargetComments(`post:${post.id}`, seed);
    setCommentsList(persisted);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim() || !commentPost) return;
    const textVal = commentInput.trim();
    setCommentInput('');
    const saved = await postTargetComment({
      targetKey: `post:${commentPost.id}`,
      postId: commentPost.isDbPost ? commentPost.id : undefined,
      authorName: currentUser?.name || 'Visitor',
      authorUsername: currentUser?.username || 'visitor',
      text: textVal,
      userId: currentUser?.id,
      visitorKey: visitorIdRef.current,
    });
    setCommentsList(prev => [...prev, saved]);
  };

  const updateQueueItem = useCallback(
    (id: string, patch: Partial<UploadQueueItem>) => {
      setUploadQueue(prev =>
        prev.map(item => (item.id === id ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const inspectQueuedItemsSequentially = useCallback(
    async (newItems: UploadQueueItem[]) => {
      inspectingQueueRef.current = true;
      setInspectingMedia(true);
      try {
        for (const item of newItems) {
          try {
            const info = await inspectMediaUpload(item.file);
            updateQueueItem(item.id, {
              file: info.normalizedFile || item.file,
              previewUrl: info.previewUrl,
              mediaType: info.mediaType,
              orientation: info.orientation,
              dims: { w: info.width, h: info.height },
              durationSeconds: info.durationSeconds,
              autoThumbBlob: info.thumbnailBlob,
              autoThumbPreviewUrl: info.thumbnailPreviewUrl || '',
              status: 'queued',
              error: '',
            });
          } catch (err: any) {
            updateQueueItem(item.id, {
              status: 'error',
              error: err?.message || 'Unable to inspect this file.',
            });
          }
        }
      } finally {
        inspectingQueueRef.current = false;
        setInspectingMedia(false);
      }
    },
    [updateQueueItem]
  );

  const handlePickMultipleMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []) as File[];
    e.target.value = '';
    if (fileList.length === 0) return;
    setUploadError('');
    setUploadDoneLabel(null);
    setQueueSummaryLabel(null);

    const created = fileList.map(file => createQueueItem(file));
    setUploadQueue(prev => [...prev, ...created]);
    await inspectQueuedItemsSequentially(created);
  };

  const handlePickQueueCustomThumb = async (
    id: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    try {
      const processed = await processCustomThumbnail(file, 1280);
      const existing = uploadQueueRef.current.find(i => i.id === id);
      if (existing?.customThumbPreviewUrl && existing.customThumbPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(existing.customThumbPreviewUrl);
      }
      updateQueueItem(id, {
        customThumbBlob: processed.blob,
        customThumbPreviewUrl: processed.previewUrl,
      });
    } catch (err: any) {
      setUploadError(err?.message || 'Could not load custom thumbnail image.');
    }
  };

  const handleCaptureQueueFrame = async (id: string, videoEl: HTMLVideoElement | null) => {
    if (!videoEl) return;
    setUploadError('');
    const { blob } = await captureVideoFrameBlob(videoEl, 960);
    if (!blob) {
      setUploadError('Play or pause the video on a frame first, then tap Use Frame.');
      return;
    }
    const existing = uploadQueueRef.current.find(i => i.id === id);
    if (existing?.customThumbPreviewUrl && existing.customThumbPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(existing.customThumbPreviewUrl);
    }
    updateQueueItem(id, {
      customThumbBlob: blob,
      customThumbPreviewUrl: URL.createObjectURL(blob),
    });
    showToast('Thumbnail captured from current frame');
  };

  const handleResetQueueThumbToAuto = (id: string) => {
    const existing = uploadQueueRef.current.find(i => i.id === id);
    if (existing?.customThumbPreviewUrl && existing.customThumbPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(existing.customThumbPreviewUrl);
    }
    updateQueueItem(id, {
      customThumbBlob: null,
      customThumbPreviewUrl: '',
    });
  };

  const handleRemoveQueueItem = (id: string) => {
    setUploadQueue(prev => {
      const target = prev.find(i => i.id === id);
      if (target) revokeQueueItemUrls(target);
      return prev.filter(i => i.id !== id);
    });
  };

  const handleRetryQueueItem = (id: string) => {
    updateQueueItem(id, { status: 'queued', progress: 0, error: '' });
  };

  const handlePickMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    setUploadDoneLabel(null);
    setCustomThumbBlob(null);
    setCustomThumbPreviewUrl('');
    setInspectingMedia(true);
    try {
      const info = await inspectMediaUpload(file);
      setSelectedFile(info.normalizedFile || file);
      setPreviewUrl(info.previewUrl);
      setMediaType(info.mediaType);
      setDetectedDuration(info.durationSeconds);
      setDetectedOrientation(info.orientation);
      setDetectedDims({ w: info.width, h: info.height });
      setDetectedThumbBlob(info.thumbnailBlob);
      setAutoThumbPreviewUrl(info.thumbnailPreviewUrl || '');
    } catch (err: any) {
      setSelectedFile(null);
      setPreviewUrl('');
      setMediaType(null);
      setDetectedDuration(0);
      setDetectedOrientation(null);
      setDetectedDims(null);
      setDetectedThumbBlob(null);
      setAutoThumbPreviewUrl('');
      setUploadError(err?.message || 'Unable to inspect selected photo or video.');
    } finally {
      setInspectingMedia(false);
    }
  };

  const handlePickCustomThumbnail = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    try {
      const processed = await processCustomThumbnail(file, 1280);
      setCustomThumbBlob(processed.blob);
      setCustomThumbPreviewUrl(processed.previewUrl);
    } catch (err: any) {
      setUploadError(err?.message || 'Could not load custom thumbnail image.');
    }
  };

  const handleCaptureCurrentFrame = async () => {
    const videoEl = uploadVideoRef.current;
    if (!videoEl) return;
    setUploadError('');
    const { blob } = await captureVideoFrameBlob(videoEl, 960);
    if (!blob) {
      setUploadError('Play or pause the video on a frame first, then tap Use Frame.');
      return;
    }
    setCustomThumbBlob(blob);
    setCustomThumbPreviewUrl(URL.createObjectURL(blob));
    showToast('Thumbnail captured from current frame');
  };

  const handleResetThumbnailToAuto = () => {
    setCustomThumbBlob(null);
    setCustomThumbPreviewUrl('');
  };

  const resetCreateForm = useCallback(() => {
    uploadQueueRef.current.forEach(revokeQueueItemUrls);
    setUploadQueue([]);
    setQueueRunning(false);
    setQueueSummaryLabel(null);
    setSelectedFile(null);
    setPreviewUrl('');
    setMediaType(null);
    setDetectedDuration(0);
    setDetectedOrientation(null);
    setDetectedDims(null);
    setDetectedThumbBlob(null);
    setAutoThumbPreviewUrl('');
    setCustomThumbBlob(null);
    setCustomThumbPreviewUrl('');
    setInspectingMedia(false);
    setCaption('');
    setUploadError('');
    setUploadProgress(0);
    setUploadDoneLabel(null);
  }, []);

  const handleCloseCreateModal = useCallback(
    (e?: React.SyntheticEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (queueRunning || uploading) return;
      resetCreateForm();
      setIsCreateOpen(false);
      setIsVibeUploadOpen(false);
      onConsumeCreateNonce?.();
    },
    [resetCreateForm, onConsumeCreateNonce, queueRunning, uploading]
  );

  const runUpload = async (e: React.FormEvent, isVibeMode: boolean) => {
    e.preventDefault();
    setUploadError('');
    if (!currentUser) {
      setIsCreateOpen(false);
      setIsVibeUploadOpen(false);
      onOpenAuth();
      return;
    }
    if (!selectedFile || !mediaType) {
      setUploadError('Please choose a photo or video first.');
      return;
    }
    if (!isSupabaseConfigured) {
      setUploadError('Supabase is not configured.');
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const sessionUser = sessionData?.session?.user;
    if (!sessionUser) {
      setUploadError('Your session expired. Please sign in again.');
      return;
    }

    setUploading(true);
    setUploadProgress(1);
    try {
      let publicUrl = '';
      if (mediaType === 'video') {
        const accessToken = sessionData?.session?.access_token;
        if (!accessToken) {
          throw new Error('Your session expired. Please sign in again.');
        }
        const resumable = await uploadVideoResumable({
          bucketName: 'shorts',
          userId: sessionUser.id,
          file: selectedFile,
          contentType: inferVideoContentType(selectedFile),
          accessToken,
          objectPathPrefix: 'uploads/studio',
          onProgress: info => {
            if (info.percent >= 0) {
              setUploadProgress(Math.min(90, info.percent));
            }
          },
        });
        publicUrl = resumable.publicUrl;
      } else {
        const ext = selectedFile.name.split('.').pop() || 'jpg';
        const filePath = `uploads/studio_${sessionUser.id}_${Date.now()}.${ext}`;
        setUploadProgress(35);
        const { error: upErr } = await supabase.storage.from('shorts').upload(filePath, selectedFile, {
          cacheControl: '3600',
          upsert: true,
          contentType: selectedFile.type || 'image/jpeg',
        });
        if (upErr) throw new Error(upErr.message);

        const { data: pubData } = supabase.storage.from('shorts').getPublicUrl(filePath);
        publicUrl = pubData?.publicUrl || '';
      }
      if (!publicUrl) throw new Error('Failed to get media URL.');

      setUploadProgress(65);
      // Upload custom thumbnail if selected, otherwise auto-captured video frame thumbnail
      let uploadedThumbUrl = mediaType === 'image' ? publicUrl : '';
      const finalThumbBlob = customThumbBlob || detectedThumbBlob;
      if (mediaType === 'video' && finalThumbBlob) {
        const thumbPath = `uploads/thumb_${sessionUser.id}_${Date.now()}.jpg`;
        const { error: thumbErr } = await supabase.storage
          .from('shorts')
          .upload(thumbPath, finalThumbBlob, {
            cacheControl: '3600',
            upsert: true,
            contentType: 'image/jpeg',
          });
        if (!thumbErr) {
          const { data: thumbPub } = supabase.storage.from('shorts').getPublicUrl(thumbPath);
          if (thumbPub?.publicUrl) uploadedThumbUrl = thumbPub.publicUrl;
        }
      }

      setUploadProgress(85);
      const nowIso = new Date().toISOString();
      const finalDuration = mediaType === 'image' ? 0 : Math.max(1, detectedDuration);

      if (isVibeMode) {
        const expiresIso = new Date(Date.now() + TWENTY_FOUR_HOURS_MS).toISOString();
        let savedToVibesTable = false;
        const aspectRatioLabel = detectedOrientation === 'landscape' ? '16:9' : '9:16';

        const vibePayload = {
          user_id: sessionUser.id,
          author_name: currentUser.name,
          author_username: currentUser.username,
          media_type: mediaType,
          media_url: publicUrl,
          thumbnail_url: uploadedThumbUrl,
          caption: caption.trim(),
          aspect_ratio: aspectRatioLabel,
          duration_seconds: finalDuration,
          created_at: nowIso,
          expires_at: expiresIso,
        };

        let { data: vibeInserted, error: vibeErr } = await supabase
          .from('vibes')
          .insert(vibePayload)
          .select('id, created_at')
          .single();

        if (vibeErr && /column|schema cache/i.test(vibeErr.message || '')) {
          const retryVibe = await supabase
            .from('vibes')
            .insert({
              user_id: sessionUser.id,
              media_type: mediaType,
              media_url: publicUrl,
              caption: caption.trim(),
              duration_seconds: finalDuration,
              created_at: nowIso,
              expires_at: expiresIso,
            })
            .select('id, created_at')
            .single();
          vibeInserted = retryVibe.data;
          vibeErr = retryVibe.error;
        }

        if (!vibeErr && vibeInserted) {
          savedToVibesTable = true;
        } else {
          let { data: postVibe, error: postVibeErr } = await supabase
            .from('posts')
            .insert({
              user_id: sessionUser.id,
              profile_id: sessionUser.id,
              author_name: currentUser.name,
              author_username: currentUser.username,
              author_cover: currentUser.bannerUrl || '',
              author_bio: currentUser.bio || 'MomiCore Studio Creator',
              author_is_verified: Boolean(currentUser.isVerified),
              media_type: mediaType,
              media_url: publicUrl,
              thumbnail_url: uploadedThumbUrl,
              caption: caption.trim(),
              category: 'Vibe · 24h',
              duration_seconds: finalDuration,
              likes_count: 0,
              created_at: nowIso,
            })
            .select('id, created_at')
            .single();

          if (postVibeErr && /column|schema cache/i.test(postVibeErr.message || '')) {
            const retryPostVibe = await supabase
              .from('posts')
              .insert({
                user_id: sessionUser.id,
                media_type: mediaType,
                media_url: publicUrl,
                thumbnail_url: uploadedThumbUrl,
                caption: caption.trim(),
                category: 'Vibe · 24h',
                duration_seconds: finalDuration,
                likes_count: 0,
                created_at: nowIso,
              })
              .select('id, created_at')
              .single();
            postVibe = retryPostVibe.data;
            postVibeErr = retryPostVibe.error;
          }

          if (postVibeErr || !postVibe) {
            throw new Error(postVibeErr?.message || vibeErr?.message || 'Could not save Vibe.');
          }
          vibeInserted = postVibe;
        }

        const newVibe: VibeItem = {
          id: `${savedToVibesTable ? 'db-vibe' : 'post-vibe'}-${String(vibeInserted?.id || Date.now())}`,
          studioName: currentUser.name,
          username: currentUser.username,
          avatar: sanitizeMediaSrc(currentUser.avatar, ''),
          mediaType,
          mediaUrl: publicUrl,
          caption: caption.trim(),
          isVerified: Boolean(currentUser.isVerified),
          createdAtMs: Date.now(),
          likesCount: 0,
        };

        setVibesList(prev => {
          const next = [newVibe, ...prev.filter(v => v.id !== newVibe.id)];
          try {
            window.localStorage.setItem(
              'momicore_vibes_24h',
              JSON.stringify(next.filter(v => !v.id.startsWith('vibe-')))
            );
          } catch {
            // Ignore
          }
          return next;
        });

        setUploadProgress(100);
        await loadHomeData();
        setUploadDoneLabel('24h Vibes');
        setShowSuccessOverlay(true);
        window.setTimeout(() => setShowSuccessOverlay(false), 1400);
        return;
      }

      const detectedDest = detectUploadDestination(
        mediaType,
        detectedOrientation,
        finalDuration
      );

      const postPayload = {
        user_id: sessionUser.id,
        profile_id: sessionUser.id,
        author_name: currentUser.name,
        author_username: currentUser.username,
        author_cover: currentUser.bannerUrl || '',
        author_bio: currentUser.bio || 'MomiCore Studio Creator',
        author_is_verified: Boolean(currentUser.isVerified),
        media_type: mediaType,
        media_url: publicUrl,
        thumbnail_url: uploadedThumbUrl,
        caption: caption.trim(),
        category: detectedDest.category,
        duration_seconds: finalDuration,
        likes_count: 0,
        created_at: nowIso,
      };

      let { data: inserted, error: insertErr } = await supabase
        .from('posts')
        .insert(postPayload)
        .select('id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at')
        .single();

      if (insertErr && /column|schema cache/i.test(insertErr.message || '')) {
        const retryRes = await supabase
          .from('posts')
          .insert({
            user_id: sessionUser.id,
            media_type: mediaType,
            media_url: publicUrl,
            thumbnail_url: uploadedThumbUrl || (mediaType === 'image' ? publicUrl : null),
            caption: caption.trim(),
            category: detectedDest.category,
            duration_seconds: finalDuration,
            likes_count: 0,
            created_at: nowIso,
          })
          .select('id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at')
          .single();
        inserted = retryRes.data;
        insertErr = retryRes.error;
      }

      if (insertErr && /thumbnail_url/i.test(insertErr.message || '')) {
        const retryNoThumb = await supabase
          .from('posts')
          .insert({
            user_id: sessionUser.id,
            media_type: mediaType,
            media_url: publicUrl,
            caption: caption.trim(),
            category: detectedDest.category,
            duration_seconds: finalDuration,
            likes_count: 0,
            created_at: nowIso,
          })
          .select('id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at')
          .single();
        inserted = retryNoThumb.data;
        insertErr = retryNoThumb.error;
      }

      if (insertErr || !inserted) {
        throw new Error(insertErr?.message || 'Supabase did not confirm saved post.');
      }

      setUploadProgress(100);

      let pioneerUnlockedNow = false;
      if (mediaType === 'video') {
        const pioneerRes = await syncPioneerAutoVerification(sessionUser.id);
        pioneerUnlockedNow = pioneerRes.newlyUnlocked;
        if (pioneerUnlockedNow) {
          onRefreshProfile?.();
        }
      }

      await loadHomeData();
      setUploadDoneLabel(detectedDest.label);
      setShowSuccessOverlay(true);
      window.setTimeout(() => setShowSuccessOverlay(false), 1400);
      if (pioneerUnlockedNow) {
        showToast('Verified + BADGE Unlocked! 5 videos live — Extra 25% active!');
      }
    } catch (err: any) {
      setUploadProgress(0);
      setUploadError(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const runUploadQueue = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError('');
    if (!currentUser) {
      setIsCreateOpen(false);
      setIsVibeUploadOpen(false);
      onOpenAuth();
      return;
    }
    if (!isSupabaseConfigured) {
      setUploadError('Supabase is not configured.');
      return;
    }
    const pendingItems = uploadQueueRef.current.filter(
      item => item.status === 'queued' && item.mediaType
    );
    if (pendingItems.length === 0) {
      setUploadError('Please pick one or more photos or videos first.');
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const sessionUser = sessionData?.session?.user;
    if (!sessionUser) {
      setUploadError('Your session expired. Please sign in again.');
      return;
    }

    setQueueRunning(true);
    setUploading(true);
    setUploadDoneLabel(null);
    setQueueSummaryLabel(null);

    let successCount = 0;
    let failCount = 0;
    let uploadedAnyVideo = false;
    const destCounts: Record<string, number> = {};

    try {
      for (const seedItem of pendingItems) {
        // Re-read latest item from ref so edits made while earlier items upload are respected
        const current = uploadQueueRef.current.find(i => i.id === seedItem.id);
        if (!current || current.status !== 'queued' || !current.mediaType) continue;

        updateQueueItem(current.id, {
          status: 'uploading',
          progress: 1,
          bytesUploaded: 0,
          bytesTotal: current.file.size,
          statusNote:
            current.mediaType === 'video' ? 'Starting resumable chunks...' : 'Uploading photo...',
          error: '',
        });
        try {
          const itemMediaType = current.mediaType;
          let publicUrl = '';

          if (itemMediaType === 'video') {
            const accessToken = sessionData?.session?.access_token;
            if (!accessToken) {
              throw new Error('Your session expired. Please sign in again.');
            }
            const resumable = await uploadVideoResumable({
              bucketName: 'shorts',
              userId: sessionUser.id,
              file: current.file,
              contentType: inferVideoContentType(current.file),
              accessToken,
              objectPathPrefix: 'uploads/studio',
              onProgress: info => {
                const patch: Partial<UploadQueueItem> = {
                  bytesTotal: info.bytesTotal || current.file.size,
                };
                if (info.percent >= 0) {
                  patch.progress = Math.min(92, Math.max(1, info.percent));
                }
                if (info.bytesUploaded >= 0) {
                  patch.bytesUploaded = info.bytesUploaded;
                }
                if (info.offlinePaused) {
                  patch.statusNote = 'Offline — waiting to resume from same spot...';
                } else if (info.retrying) {
                  patch.statusNote = 'Connection dropped — resuming chunk...';
                } else if (info.resumed) {
                  patch.statusNote = 'Resumed — uploading chunks...';
                } else {
                  patch.statusNote = 'Uploading 6MB chunks...';
                }
                updateQueueItem(current.id, patch);
              },
            });
            publicUrl = resumable.publicUrl;
          } else {
            const ext = current.file.name.split('.').pop() || 'jpg';
            const filePath = `uploads/studio_${sessionUser.id}_${Date.now()}_${Math.random()
              .toString(36)
              .slice(2, 7)}.${ext}`;

            updateQueueItem(current.id, { progress: 40 });
            const { error: upErr } = await supabase.storage
              .from('shorts')
              .upload(filePath, current.file, {
                cacheControl: '3600',
                upsert: true,
                contentType: current.file.type || 'image/jpeg',
              });
            if (upErr) throw new Error(upErr.message);

            const { data: pubData } = supabase.storage.from('shorts').getPublicUrl(filePath);
            publicUrl = pubData?.publicUrl || '';
          }
          if (!publicUrl) throw new Error('Failed to get media URL.');

          updateQueueItem(current.id, {
            progress: 94,
            statusNote: itemMediaType === 'video' ? 'Saving thumbnail & URL...' : 'Saving post...',
          });
          let uploadedThumbUrl = itemMediaType === 'image' ? publicUrl : '';
          const finalThumbBlob = current.customThumbBlob || current.autoThumbBlob;
          if (itemMediaType === 'video' && finalThumbBlob) {
            const thumbPath = `uploads/thumb_${sessionUser.id}_${Date.now()}_${Math.random()
              .toString(36)
              .slice(2, 6)}.jpg`;
            const { error: thumbErr } = await supabase.storage
              .from('shorts')
              .upload(thumbPath, finalThumbBlob, {
                cacheControl: '3600',
                upsert: true,
                contentType: 'image/jpeg',
              });
            if (!thumbErr) {
              const { data: thumbPub } = supabase.storage.from('shorts').getPublicUrl(thumbPath);
              if (thumbPub?.publicUrl) uploadedThumbUrl = thumbPub.publicUrl;
            }
          }

          updateQueueItem(current.id, { progress: 96, statusNote: 'Saving URL to database...' });
          const nowIso = new Date().toISOString();
          const finalDuration =
            itemMediaType === 'image' ? 0 : Math.max(1, current.durationSeconds);
          const detectedDest = detectUploadDestination(
            itemMediaType,
            current.orientation,
            finalDuration
          );

          const optionalCaption = current.caption.trim();
          const postPayload = {
            user_id: sessionUser.id,
            profile_id: sessionUser.id,
            author_name: currentUser.name,
            author_username: currentUser.username,
            author_cover: currentUser.bannerUrl || '',
            author_bio: currentUser.bio || 'MomiCore Studio Creator',
            author_is_verified: Boolean(currentUser.isVerified),
            media_type: itemMediaType,
            media_url: publicUrl,
            thumbnail_url: uploadedThumbUrl,
            caption: optionalCaption,
            category: detectedDest.category,
            duration_seconds: finalDuration,
            likes_count: 0,
            created_at: nowIso,
          };

          let { data: inserted, error: insertErr } = await supabase
            .from('posts')
            .insert(postPayload)
            .select(
              'id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at'
            )
            .single();

          if (insertErr && /column|schema cache/i.test(insertErr.message || '')) {
            const retryRes = await supabase
              .from('posts')
              .insert({
                user_id: sessionUser.id,
                media_type: itemMediaType,
                media_url: publicUrl,
                thumbnail_url: uploadedThumbUrl || (itemMediaType === 'image' ? publicUrl : null),
                caption: optionalCaption,
                category: detectedDest.category,
                duration_seconds: finalDuration,
                likes_count: 0,
                created_at: nowIso,
              })
              .select(
                'id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at'
              )
              .single();
            inserted = retryRes.data;
            insertErr = retryRes.error;
          }

          if (insertErr && /thumbnail_url/i.test(insertErr.message || '')) {
            const retryNoThumb = await supabase
              .from('posts')
              .insert({
                user_id: sessionUser.id,
                media_type: itemMediaType,
                media_url: publicUrl,
                caption: optionalCaption,
                category: detectedDest.category,
                duration_seconds: finalDuration,
                likes_count: 0,
                created_at: nowIso,
              })
              .select(
                'id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at'
              )
              .single();
            inserted = retryNoThumb.data;
            insertErr = retryNoThumb.error;
          }

          if (insertErr || !inserted) {
            throw new Error(insertErr?.message || 'Supabase did not confirm saved post.');
          }

          successCount += 1;
          if (itemMediaType === 'video') uploadedAnyVideo = true;
          destCounts[detectedDest.label] = (destCounts[detectedDest.label] || 0) + 1;
          updateQueueItem(current.id, {
            status: 'done',
            progress: 100,
            destinationLabel: detectedDest.label,
            error: '',
          });

          // Brief pause so sequential uploads publish one by one cleanly in order
          await new Promise(resolve => window.setTimeout(resolve, 250));
        } catch (err: any) {
          failCount += 1;
          updateQueueItem(current.id, {
            status: 'error',
            progress: 0,
            error: err?.message || 'Upload failed.',
          });
        }
      }

      let pioneerUnlockedNow = false;
      if (uploadedAnyVideo) {
        const pioneerRes = await syncPioneerAutoVerification(sessionUser.id);
        pioneerUnlockedNow = pioneerRes.newlyUnlocked;
        if (pioneerUnlockedNow) {
          onRefreshProfile?.();
        }
      }

      if (successCount > 0) {
        await loadHomeData();
        setShowSuccessOverlay(true);
        window.setTimeout(() => setShowSuccessOverlay(false), 1400);
      }

      const breakdown = Object.entries(destCounts)
        .map(([label, count]) => `${count} to ${label}`)
        .join(' · ');

      if (failCount === 0 && successCount > 0) {
        setUploadDoneLabel(
          successCount === 1
            ? Object.keys(destCounts)[0] || 'Studio'
            : `${successCount} items (${breakdown})`
        );
      } else if (successCount > 0 && failCount > 0) {
        setQueueSummaryLabel(`${successCount} uploaded · ${failCount} failed. Tap Retry to finish.`);
      } else if (failCount > 0) {
        setUploadError(`${failCount} item(s) failed to upload.`);
      }

      if (pioneerUnlockedNow) {
        showToast('Verified + BADGE Unlocked! 5 videos live — Extra 25% active!');
      }
    } finally {
      setQueueRunning(false);
      setUploading(false);
    }
  };

  const renderLandscapeCard = (post: LandscapePost) => {
    const isPlaying = playingPostId === post.id;
    const isSaved = Boolean(savedPostIds[post.id]);

    return (
      <article
        key={post.id}
        id={`momi-post-${post.id}`}
        className="momi-card rounded-2xl overflow-hidden scroll-mt-20"
      >
        {/* Card Header */}
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenStudio({
                id: post.userId || post.username,
                userId: post.userId || undefined,
                username: post.username,
                name: post.studioName,
                avatar: post.avatar,
                isVerified: post.isVerified,
              })
            }
            className="flex items-center gap-2.5 min-w-0 text-left group"
          >
            <StudioAvatar
              src={post.avatar}
              name={post.studioName}
              className="w-9 h-9 rounded-full border border-[#d89756]/70 shrink-0 group-hover:scale-105 transition-transform"
              textClassName="text-xs"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-xs sm:text-sm font-bold momi-text truncate group-hover:underline">
                  {post.studioName}
                </span>
                <VerifiedBadge isVerified={post.isVerified} mode="icon" />
              </div>
              <p className="text-[11px] momi-muted truncate">
                <span className="momi-gold font-medium">@{post.username}</span> · {post.timeLocation}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenStudio({
                id: post.userId || post.username,
                userId: post.userId || undefined,
                username: post.username,
                name: post.studioName,
                avatar: post.avatar,
                isVerified: post.isVerified,
              })
            }
            aria-label="Open Studio page"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center momi-muted hover:momi-text rounded-full"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        </div>

        {/* Adaptive Orientation Media (Landscape, Portrait, Square) */}
        <div
          className="relative w-full bg-black overflow-hidden"
          style={
            post.mediaType === 'video' && isPlaying
              ? undefined
              : {
                  aspectRatio: postAspectRatios[post.id]
                    ? `${postAspectRatios[post.id]}`
                    : '16 / 9',
                  maxHeight: '72dvh',
                }
          }
        >
          {post.mediaType === 'video' && isPlaying ? (
            <AdaptiveVideoPlayer
              src={post.mediaUrl}
              poster={
                post.thumbnailUrl && !(post.isDbPost && post.thumbnailUrl.includes('poster_cinema_horizon.jpg'))
                  ? post.thumbnailUrl
                  : undefined
              }
              autoPlay
              controls
              playsInline
              initialAspectRatio={postAspectRatios[post.id]}
              maxHeightClass="max-h-[75dvh]"
              onOrientationDetected={({ width, height }) => {
                if (width > 0 && height > 0) {
                  const ratio = Math.max(0.5, Math.min(2.4, width / height));
                  setPostAspectRatios(prev => (prev[post.id] === ratio ? prev : { ...prev, [post.id]: ratio }));
                }
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                if (post.mediaType === 'video') setPlayingPostId(post.id);
              }}
              className="relative w-full h-full flex items-center justify-center bg-black group text-left"
            >
              {post.mediaType === 'video' &&
              (!post.thumbnailUrl ||
                (post.isDbPost && post.thumbnailUrl.includes('poster_cinema_horizon.jpg'))) ? (
                <video
                  src={sanitizeMediaSrc(post.mediaUrl, '')}
                  preload="metadata"
                  muted
                  playsInline
                  onLoadedMetadata={e => {
                    const el = e.currentTarget;
                    if (el.videoWidth > 0 && el.videoHeight > 0) {
                      const ratio = Math.max(0.5, Math.min(2.4, el.videoWidth / el.videoHeight));
                      setPostAspectRatios(prev => (prev[post.id] === ratio ? prev : { ...prev, [post.id]: ratio }));
                    }
                  }}
                  className="w-full h-full object-contain bg-black group-hover:scale-[1.01] transition-transform duration-300"
                />
              ) : (
                <img
                  src={sanitizeMediaSrc(
                    post.mediaType === 'image' ? post.mediaUrl : post.thumbnailUrl,
                    ''
                  )}
                  alt={post.caption || post.studioName}
                  onLoad={e => {
                    const el = e.currentTarget;
                    if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                      const ratio = Math.max(0.5, Math.min(2.4, el.naturalWidth / el.naturalHeight));
                      setPostAspectRatios(prev => (prev[post.id] === ratio ? prev : { ...prev, [post.id]: ratio }));
                    }
                  }}
                  className="w-full h-full object-contain bg-black group-hover:scale-[1.01] transition-transform duration-300"
                />
              )}
              {post.mediaType === 'video' && (
                <>
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10px] font-bold tracking-wider uppercase text-white">
                    {post.postKind === 'long_video' ? 'LONG VIDEO' : 'VIDEO'}
                  </span>
                  <span className="w-12 h-12 rounded-full bg-black/65 border border-[#d89756]/70 flex items-center justify-center absolute inset-0 m-auto pointer-events-none shadow-lg group-hover:scale-105 transition-transform">
                    <Play className="w-5 h-5 fill-[#f9eed4] text-[#f9eed4] ml-0.5" />
                  </span>
                  <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[11px] font-mono-tabular font-semibold text-white flex items-center gap-1">
                    <Play className="w-3 h-3 fill-white" />
                    <span>{post.durationLabel}</span>
                  </span>
                </>
              )}
              <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[11px] font-mono-tabular font-semibold text-white flex items-center gap-1">
                <span>{post.viewsLabel}</span>
                <Eye className="w-3 h-3" />
              </span>
            </button>
          )}
        </div>

        {/* Action Row + Caption */}
        <div className="px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => void handleToggleLikePost(post)}
                aria-label={post.isLiked ? 'Unlike post' : 'Like post'}
                className="min-h-[36px] flex items-center gap-1.5 momi-text hover:opacity-80 active:scale-95 transition"
              >
                <Heart
                  className={`w-5 h-5 ${
                    post.isLiked ? 'text-rose-500 fill-rose-500' : ''
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => handleOpenComments(post)}
                aria-label="Comment"
                className="min-h-[36px] flex items-center gap-1.5 momi-text hover:opacity-80 transition"
              >
                <MessageCircle className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => void handleSharePost(post)}
                aria-label="Share"
                className="min-h-[36px] flex items-center gap-1.5 momi-text hover:opacity-80 active:scale-95 transition"
              >
                <Share2 className="w-5 h-5" />
                <span className="text-xs font-semibold">Share</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleToggleSavePost(post.id)}
              aria-label={isSaved ? 'Remove bookmark' : 'Save post'}
              className="min-h-[36px] flex items-center justify-center momi-text hover:opacity-80 transition"
            >
              <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-[#d89756] text-[#d89756]' : ''}`} />
            </button>
          </div>

          <p className="text-xs font-bold momi-text font-mono-tabular">
            {formatCompactCount(post.likesCount)} likes
          </p>
          {post.caption && (
            <p className="text-xs momi-text leading-relaxed line-clamp-2 opacity-95">
              {post.caption}
            </p>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className={`min-h-[100dvh] w-full momi-shell ${currentMusicTrack ? 'pb-40' : 'pb-24'}`}>
      {/* Top Bar (Maroon Header) */}
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b px-3 sm:px-4 py-2.5">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleBrandLogoTap}
            className="flex items-center gap-2 text-left min-w-0"
          >
            <MomiLogo size={32} />
            <div className="min-w-0 leading-none">
              <span className="font-display text-base sm:text-lg font-bold tracking-tight momi-gold block truncate">
                MomiCore.
              </span>
              <span className="text-[9px] tracking-[0.22em] sm:tracking-[0.26em] uppercase momi-muted block mt-0.5">
                BE FIRST.
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(v => !v)}
              aria-label="Search MomiCore"
              className="mc-btn-raised w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center"
            >
              <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 momi-gold" />
            </button>

            {onOpenMarket && (
              <button
                type="button"
                onClick={onOpenMarket}
                aria-label="Marketplace"
                className="mc-btn-raised h-8 sm:h-9 w-8 sm:w-auto px-0 sm:px-2.5 rounded-full text-[11px] font-bold momi-gold flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Market</span>
              </button>
            )}

            {onOpenGames && (
              <button
                type="button"
                onClick={onOpenGames}
                aria-label="Games"
                className="mc-btn-raised h-8 sm:h-9 w-8 sm:w-auto px-0 sm:px-2.5 rounded-full text-[11px] font-bold momi-gold flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Games</span>
              </button>
            )}

            {onOpenMomiSphere && (
              <button
                type="button"
                onClick={onOpenMomiSphere}
                aria-label="MomiSphere"
                className="mc-btn-raised h-8 sm:h-9 w-8 sm:w-auto px-0 sm:px-2.5 rounded-full text-[11px] font-bold momi-gold flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">MomiSphere</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenMusic}
              aria-label="Music"
              className="mc-btn-raised h-8 sm:h-9 w-8 sm:w-auto px-0 sm:px-2.5 rounded-full text-[11px] font-bold momi-gold flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Music className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Music</span>
            </button>

            {isAdminVerified && onOpenAnime && (
              <button
                type="button"
                onClick={onOpenAnime}
                aria-label="Anime"
                className="mc-btn-raised h-8 sm:h-9 w-8 sm:w-auto px-0 sm:px-2.5 rounded-full text-[11px] font-bold momi-gold flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Anime</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenJanuary13}
              className="mc-btn-copper h-8 sm:h-9 px-2 sm:px-2.5 rounded-full text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Jan 13</span>
            </button>

            <ThemeMenuButton
              themeMode={themeMode}
              onSelectTheme={onSelectTheme}
              onCycleTheme={onCycleTheme}
              compactOnXs
            />

            {!currentUser && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="mc-btn-raised h-8 sm:h-9 px-2 sm:px-2.5 rounded-full text-[11px] font-bold momi-gold whitespace-nowrap"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Optional Quick Search Input */}
        {searchOpen && (
          <form
            onSubmit={e => {
              e.preventDefault();
              onOpenExplore(searchQuery.trim());
            }}
            className="max-w-lg mx-auto mt-2.5 flex items-center gap-2"
          >
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search Studios, posts, Shorts..."
              className="flex-1 min-h-[38px] rounded-xl momi-input px-3.5 text-xs"
            />
            <button
              type="submit"
              className="mc-btn-copper min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap"
            >
              Explore
            </button>
          </form>
        )}
      </header>

      {/* Celebratory Checkmark on Post Success */}
      {showSuccessOverlay && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
        >
          <div className="w-20 h-20 rounded-full bg-emerald-600/95 border-2 border-emerald-200/80 shadow-2xl flex items-center justify-center animate-heart-pop">
            <CheckCircle2 className="w-11 h-11 text-white" />
          </div>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#1b080d]/95 border border-[#d89756]/60 text-[#fbf4e8] text-xs font-semibold shadow-xl">
          {toastMsg}
        </div>
      )}

      <main className="max-w-lg mx-auto px-3 sm:px-4 pt-3 space-y-4">
        {/* 1. Vibes Row (Facebook Stories style: Create Vibe, Your Vibe, then other Vibes) */}
        <section
          aria-label="Vibes"
          className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar py-1"
        >
          {(() => {
            const activeVibes = vibesList.filter(
              v => Date.now() - v.createdAtMs < TWENTY_FOUR_HOURS_MS
            );
            const currentUid = currentUser?.id || '';
            const currentUsername = (currentUser?.username || '').toLowerCase();

            const ownVibeIdx = currentUser
              ? activeVibes.findIndex(
                  v =>
                    (currentUid && v.userId === currentUid) ||
                    (currentUsername && v.username.toLowerCase() === currentUsername)
                )
              : -1;
            const ownVibe = ownVibeIdx >= 0 ? activeVibes[ownVibeIdx] : null;

            const openCreateVibeModal = () => {
              if (!currentUser) {
                onOpenAuth();
                return;
              }
              resetCreateForm();
              setIsCreateOpen(false);
              setIsVibeUploadOpen(true);
            };

            const openVibeFullscreen = (vibe: VibeItem) => {
              const idx = vibesList.findIndex(v => v.id === vibe.id);
              if (idx < 0) return;
              setVibeCommentsOpen(false);
              setActiveVibeIndex(idx);
              void fetchTargetComments(`vibe:${vibe.id}`, []).then(comments => {
                setVibeCommentsMap(prev => ({ ...prev, [vibe.id]: comments }));
              });
            };

            const otherVibes = activeVibes.filter(v => !ownVibe || v.id !== ownVibe.id);

            return (
              <>
                {/* Card 1: Create Vibe */}
                <button
                  type="button"
                  onClick={openCreateVibeModal}
                  className="relative w-[98px] h-[152px] shrink-0 rounded-2xl overflow-hidden border border-[#d89756]/45 bg-[#1c0910] flex flex-col text-center group shadow-md active:scale-[0.98] transition"
                >
                  <div className="relative h-[104px] w-full overflow-hidden bg-gradient-to-br from-[#4b091a] to-[#072e23]">
                    {currentUser?.avatar && !currentUser.avatar.includes('momiroot_custom_logo') ? (
                      <img
                        src={sanitizeMediaSrc(currentUser.avatar, '')}
                        alt={currentUser.name || 'Create Vibe'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <StudioAvatar
                          src={currentUser?.avatar}
                          name={currentUser?.name || currentUser?.username || 'MC'}
                          className="w-12 h-12 rounded-full border border-[#d89756]/60"
                          textClassName="text-sm"
                        />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
                  </div>

                  <span className="absolute top-[88px] left-1/2 -translate-x-1/2 w-8 h-8 rounded-full mc-btn-copper border-2 border-[#1c0910] flex items-center justify-center shadow-lg">
                    <Plus className="w-4 h-4 stroke-[2.8]" />
                  </span>

                  <div className="flex-1 w-full bg-[linear-gradient(180deg,rgba(28,9,16,0.96)_0%,rgba(6,32,24,0.96)_100%)] pt-4 px-1.5 flex items-center justify-center">
                    <span className="text-[11px] font-bold momi-text leading-tight">
                      Create Vibe
                    </span>
                  </div>
                </button>

                {/* Card 2: Your Vibe */}
                <button
                  type="button"
                  onClick={() => {
                    if (ownVibe) {
                      openVibeFullscreen(ownVibe);
                    } else {
                      openCreateVibeModal();
                    }
                  }}
                  className="relative w-[98px] h-[152px] shrink-0 rounded-2xl overflow-hidden border border-[#eab97c]/65 bg-black text-left group shadow-md active:scale-[0.98] transition"
                >
                  {ownVibe ? (
                    ownVibe.mediaType === 'video' ? (
                      <video
                        src={sanitizeMediaSrc(ownVibe.mediaUrl, '')}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <img
                        src={sanitizeMediaSrc(ownVibe.mediaUrl, '/media/posters/poster_cinema_horizon.jpg')}
                        alt="Your Vibe"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    )
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#3a0a18] via-[#170910] to-[#063124] flex items-center justify-center">
                      <StudioAvatar
                        src={currentUser?.avatar}
                        name={currentUser?.name || currentUser?.username || 'You'}
                        className="w-12 h-12 rounded-full border-2 border-[#d89756]/55"
                        textClassName="text-sm"
                      />
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/25" />

                  <div className="absolute top-2 left-2 w-8 h-8 rounded-full p-0.5 bg-gradient-to-tr from-[#9e5d24] via-[#eab97c] to-[#0d8b63] shadow">
                    <StudioAvatar
                      src={ownVibe?.avatar || currentUser?.avatar}
                      name={ownVibe?.studioName || currentUser?.name || 'You'}
                      className="w-full h-full rounded-full border border-[#160c11]"
                      textClassName="text-[10px]"
                    />
                  </div>

                  <div className="absolute bottom-2 left-2 right-2">
                    <p className="text-[11px] font-bold text-white leading-tight truncate drop-shadow">
                      Your Vibe
                    </p>
                    {!ownVibe && (
                      <p className="text-[9px] text-[#f4cf8e] font-medium truncate">
                        Tap to share
                      </p>
                    )}
                  </div>
                </button>

                {/* Cards 3+: Other Creators' Active 24h Vibes */}
                {otherVibes.map(vibe => (
                  <button
                    key={vibe.id}
                    type="button"
                    onClick={() => openVibeFullscreen(vibe)}
                    className="relative w-[98px] h-[152px] shrink-0 rounded-2xl overflow-hidden border border-[#d89756]/40 bg-black text-left group shadow-md active:scale-[0.98] transition"
                  >
                    {vibe.mediaType === 'video' ? (
                      <video
                        src={sanitizeMediaSrc(vibe.mediaUrl, '')}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <img
                        src={sanitizeMediaSrc(vibe.mediaUrl, '/media/posters/poster_cinema_horizon.jpg')}
                        alt={vibe.studioName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/25" />

                    <div className="absolute top-2 left-2 w-8 h-8 rounded-full p-0.5 bg-gradient-to-tr from-[#9e5d24] via-[#eab97c] to-[#0d8b63] shadow">
                      <StudioAvatar
                        src={vibe.avatar}
                        name={vibe.studioName}
                        className="w-full h-full rounded-full border border-[#160c11]"
                        textClassName="text-[10px]"
                      />
                    </div>

                    <div className="absolute bottom-2 left-2 right-2">
                      <p className="text-[11px] font-bold text-white leading-tight line-clamp-2 drop-shadow">
                        {vibe.studioName}
                      </p>
                    </div>
                  </button>
                ))}
              </>
            );
          })()}
        </section>

        {/* 2. First Landscape Post (16:9 Only) */}
        {loadingFeed && landscapePosts.length === 0 ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs momi-muted">
            <Loader2 className="w-5 h-5 animate-spin momi-gold" />
            <span>Loading MomiCore Feed...</span>
          </div>
        ) : landscapePosts.length === 0 ? (
          <div className="momi-card rounded-2xl p-6 text-center space-y-2">
            <p className="text-sm font-semibold momi-text">No posts yet</p>
            <p className="text-xs momi-muted">Real videos and posts uploaded by creators will appear here.</p>
          </div>
        ) : (
          landscapePosts.slice(0, 2).map(post => renderLandscapeCard(post))
        )}

        {/* 3. Suggested Studios Carousel (Hidden when empty) */}
        {suggestedStudios.length > 0 && (
        <section aria-label="Suggested Studios" className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm sm:text-base font-bold momi-text">
              Suggested Studios
            </h2>
            <button
              type="button"
              onClick={() => onOpenExplore()}
              className="text-xs font-semibold momi-gold flex items-center gap-0.5 hover:underline"
            >
              <span>See All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {suggestedStudios.map(studio => {
              const isFollowing = Boolean(followedStudios[studio.id]);
              return (
                <div
                  key={studio.id}
                  className="momi-card w-[132px] shrink-0 rounded-2xl p-3 flex flex-col items-center text-center justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpenStudio({
                        id: studio.id,
                        userId: studio.userId,
                        username: studio.username,
                        name: studio.name,
                        avatar: studio.avatar,
                        coverUrl: studio.coverUrl,
                        bio: studio.bio,
                        isVerified: studio.isVerified,
                      })
                    }
                    className="flex flex-col items-center gap-1.5 min-w-0 w-full"
                  >
                    <StudioAvatar
                      src={studio.avatar}
                      name={studio.name}
                      className="w-12 h-12 rounded-full border border-[#d89756]/75"
                      textClassName="text-sm"
                    />
                    <div className="flex items-center justify-center gap-1 max-w-full">
                      <span className="text-xs font-bold momi-text truncate">
                        {studio.name}
                      </span>
                      <VerifiedBadge isVerified={studio.isVerified} mode="icon" />
                    </div>
                    <p className="text-[10px] momi-muted truncate w-full">
                      {studio.category} · {studio.audienceLabel}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleFollowStudio(studio.id, studio.name, studio.userId)}
                    className={`w-full min-h-[32px] py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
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

        {/* 4. Shorts Shelf 2x2 Separate */}
        <section aria-label="Shorts Shelf" className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm sm:text-base font-bold momi-text flex items-center gap-1.5">
              <Film className="w-4 h-4 momi-gold" />
              <span>Shorts</span>
            </h2>
            <button
              type="button"
              onClick={() => onOpenShorts()}
              className="text-xs font-semibold momi-gold hover:underline"
            >
              See All
            </button>
          </div>

          {shortsShelf.length === 0 ? (
            <div className="momi-card rounded-2xl p-6 text-center text-xs momi-muted">
              No Shorts uploaded yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {shortsShelf.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenShorts(item.id)}
                  className="relative aspect-[4/3] rounded-2xl overflow-hidden border border-[#d89756]/35 bg-black text-left group"
                >
                  <img
                    src={sanitizeMediaSrc(item.thumbUrl, '/media/posters/poster_academy_studio.jpg')}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                  <span className="absolute top-2 left-2 w-6 h-6 rounded-full bg-black/65 border border-white/20 flex items-center justify-center text-white">
                    <Play className="w-3 h-3 fill-white ml-0.5" />
                  </span>
                  <div className="absolute bottom-2 left-2.5 right-2.5">
                    <p className="text-[11px] font-bold text-white flex items-center gap-1 font-mono-tabular">
                      <Play className="w-2.5 h-2.5 fill-white" />
                      <span>{item.viewsLabel}</span>
                    </p>
                    <p className="text-xs font-semibold text-white/95 truncate">{item.title}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 5. Music Section (Audius Trending Songs — same card style as Shorts) */}
        <section aria-label="Music" className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm sm:text-base font-bold momi-text flex items-center gap-1.5">
              <Music className="w-4 h-4 momi-gold" />
              <span>Music</span>
            </h2>
            <button
              type="button"
              onClick={onOpenMusic}
              className="text-xs font-semibold momi-gold hover:underline"
            >
              See All
            </button>
          </div>

          {loadingMusicShelf ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs momi-muted momi-card rounded-2xl">
              <Loader2 className="w-4 h-4 animate-spin momi-gold" />
              <span>Loading trending music...</span>
            </div>
          ) : musicShelf.length === 0 ? (
            <div className="py-6 text-center text-xs momi-muted momi-card rounded-2xl">
              No trending songs available right now.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {musicShelf.map(track => {
                const isCurrent = currentMusicTrack?.id === track.id;
                const isTrackPlaying = isCurrent && isMusicPlaying;
                const imgBroken = !track.coverUrl || Boolean(failedMusicCovers[track.id]);

                return (
                  <div
                    key={track.id}
                    className={`relative aspect-[4/3] rounded-2xl overflow-hidden border bg-black text-left group ${
                      isCurrent ? 'border-[#eab97c] ring-1 ring-[#eab97c]/70' : 'border-[#d89756]/35'
                    }`}
                  >
                    {imgBroken ? (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#4b091a] via-[#1f0911] to-[#062e22]">
                        <Music className="w-8 h-8 momi-gold opacity-80" />
                      </div>
                    ) : (
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        onError={() =>
                          setFailedMusicCovers(prev => ({ ...prev, [track.id]: true }))
                        }
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/20 to-transparent" />

                    <button
                      type="button"
                      onClick={() => onPlayMusicTrack?.(track, musicShelf)}
                      aria-label={isTrackPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                      className={`absolute top-2 left-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition ${
                        isCurrent
                          ? 'mc-btn-copper'
                          : 'bg-black/70 border border-white/25 text-white hover:bg-black/90'
                      }`}
                    >
                      {isTrackPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onPlayMusicTrack?.(track, musicShelf)}
                      className="absolute bottom-2 left-2.5 right-2.5 text-left"
                    >
                      <p className="text-xs font-bold text-white truncate drop-shadow">
                        {track.title}
                      </p>
                      <p className="text-[11px] font-medium text-white/85 truncate">
                        {track.artistName}
                      </p>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 6. Anime Section (Kitsu Trending Anime — ADMIN ONLY, hidden for everyone else) */}
        {isAdminVerified && onOpenAnime && (
          <section aria-label="Anime" className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm sm:text-base font-bold momi-text flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 momi-gold" />
                <span>Anime</span>
                <span className="text-[10px] font-semibold momi-muted">· Admin</span>
              </h2>
              <button
                type="button"
                onClick={onOpenAnime}
                className="text-xs font-semibold momi-gold hover:underline"
              >
                See All
              </button>
            </div>

            {loadingAnimeShelf ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs momi-muted momi-card rounded-2xl">
                <Loader2 className="w-4 h-4 animate-spin momi-gold" />
                <span>Loading trending anime...</span>
              </div>
            ) : animeShelf.length === 0 ? (
              <div className="py-6 text-center text-xs momi-muted momi-card rounded-2xl">
                No trending anime available right now.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {animeShelf.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={onOpenAnime}
                    className="relative aspect-[4/3] rounded-2xl overflow-hidden border border-[#d89756]/35 bg-black text-left group"
                  >
                    {item.posterUrl ? (
                      <img
                        src={item.posterUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#4b091a] via-[#1f0911] to-[#062e22]">
                        <Sparkles className="w-8 h-8 momi-gold opacity-80" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/15 to-transparent" />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 border border-white/20 text-[10px] font-bold text-[#f4cf8e] flex items-center gap-1 font-mono-tabular">
                      <Star className="w-2.5 h-2.5 fill-[#f4cf8e] text-[#f4cf8e]" />
                      <span>{item.rating}</span>
                    </span>
                    <div className="absolute bottom-2 left-2.5 right-2.5">
                      <p className="text-[10px] font-semibold text-white/80 uppercase tracking-wide">
                        {item.subtype}
                      </p>
                      <p className="text-xs font-bold text-white truncate drop-shadow">
                        {item.title}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Remaining Landscape Posts (if any uploaded by creators) */}
        {landscapePosts.length > 2 && (
          <div className="space-y-4 pt-1">
            {landscapePosts.slice(2).map(post => renderLandscapeCard(post))}
          </div>
        )}
      </main>

      {/* Full-Screen 24-Hour Vibe Viewer (Like / Comment / Share / Save on right) */}
      {activeVibeIndex !== null && vibesList[activeVibeIndex] && (() => {
        const activeVibe = vibesList[activeVibeIndex];
        const remainingHours = Math.max(
          1,
          Math.ceil((activeVibe.createdAtMs + TWENTY_FOUR_HOURS_MS - Date.now()) / (60 * 60 * 1000))
        );
        const isVibeLiked = Boolean(likedVibeIds[activeVibe.id]);
        const isVibeSaved = Boolean(savedVibeIds[activeVibe.id]);
        const vibeLikeTotal = activeVibe.likesCount + (isVibeLiked ? 1 : 0);
        const activeComments = vibeCommentsMap[activeVibe.id] || [];

        return (
          <div
            onClick={() => {
              setVibeCommentsOpen(false);
              setActiveVibeIndex(null);
            }}
            className="fixed inset-0 z-50 bg-black flex items-center justify-center"
          >
            <div
              onClick={e => e.stopPropagation()}
              className="relative w-full max-w-[430px] h-[100dvh] bg-black overflow-hidden md:border-x md:border-[#d89756]/45"
            >
              {activeVibe.mediaType === 'video' ? (
                <video
                  src={sanitizeMediaSrc(activeVibe.mediaUrl, '')}
                  autoPlay
                  loop
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={sanitizeMediaSrc(activeVibe.mediaUrl, '/media/posters/poster_cinema_horizon.jpg')}
                  alt={activeVibe.studioName}
                  className="w-full h-full object-cover"
                />
              )}

              {/* Top 24h Progress + Studio Bar */}
              <div className="absolute inset-x-0 top-0 z-20 p-3.5 pt-4 bg-gradient-to-b from-black/85 via-black/40 to-transparent space-y-2.5">
                <div className="flex items-center gap-1">
                  {vibesList.map((v, i) => (
                    <div
                      key={v.id}
                      className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden"
                    >
                      <div
                        className={`h-full transition-all ${
                          i <= activeVibeIndex ? 'w-full bg-[#eab97c]' : 'w-0'
                        }`}
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVibeCommentsOpen(false);
                      setActiveVibeIndex(null);
                      onOpenStudio({
                        id: activeVibe.userId || activeVibe.username,
                        userId: activeVibe.userId,
                        username: activeVibe.username,
                        name: activeVibe.studioName,
                        avatar: activeVibe.avatar,
                        isVerified: activeVibe.isVerified,
                      });
                    }}
                    className="flex items-center gap-2.5 min-w-0 text-left"
                  >
                    <StudioAvatar
                      src={activeVibe.avatar}
                      name={activeVibe.studioName}
                      className="w-9 h-9 rounded-full border border-[#d89756] shrink-0"
                      textClassName="text-xs"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold text-white truncate hover:underline">
                          {activeVibe.studioName}
                        </span>
                        <VerifiedBadge isVerified={activeVibe.isVerified} mode="icon" />
                        <span className="px-1.5 py-0.5 rounded-full bg-[#2f0613]/85 border border-[#d89756]/60 text-[9px] font-bold text-[#eab97c]">
                          24h · {remainingHours}h left
                        </span>
                      </div>
                      <span className="text-[10px] text-[#eab97c] block truncate">
                        @{activeVibe.username}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setVibeCommentsOpen(false);
                      setActiveVibeIndex(null);
                    }}
                    aria-label="Close Vibe"
                    className="w-9 h-9 rounded-full bg-black/60 border border-white/20 text-white flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Left / Right Tap Areas to Navigate 24h Vibes */}
              <div className="absolute inset-y-20 left-0 w-1/3 z-10" onClick={() => {
                if (activeVibeIndex > 0) setActiveVibeIndex(activeVibeIndex - 1);
              }} />
              <div className="absolute inset-y-20 left-1/3 right-20 z-10" onClick={() => {
                if (activeVibeIndex < vibesList.length - 1) {
                  setActiveVibeIndex(activeVibeIndex + 1);
                } else {
                  setActiveVibeIndex(null);
                }
              }} />

              {/* Right-Side Action Rail: Like / Comment / Share / Save */}
              <div
                onClick={e => e.stopPropagation()}
                className="absolute right-3 bottom-8 z-20 flex flex-col items-center gap-4"
              >
                <button
                  type="button"
                  onClick={() => {
                    const currentId = activeVibe.id;
                    const nextLiked = !likedVibeIds[currentId];
                    setLikedVibeIds(prev => ({ ...prev, [currentId]: nextLiked }));
                    void toggleVibeLikePersisted(currentId, visitorIdRef.current).then(res => {
                      setLikedVibeIds(prev => ({ ...prev, [currentId]: res.isLiked }));
                      if (typeof res.likesCount === 'number') {
                        setVibesList(prev =>
                          prev.map(v =>
                            v.id === currentId ? { ...v, likesCount: res.likesCount! } : v
                          )
                        );
                      }
                    });
                  }}
                  aria-label="Like Vibe"
                  className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
                >
                  <span
                    className={`w-10 h-10 rounded-full border backdrop-blur-md flex items-center justify-center ${
                      isVibeLiked
                        ? 'bg-rose-600/95 border-rose-300/75 text-white'
                        : 'bg-black/55 border-white/20 text-white'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${isVibeLiked ? 'fill-white' : ''}`} />
                  </span>
                  <span className="text-[11px] font-bold font-mono-tabular text-white drop-shadow">
                    {vibeLikeTotal}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const opening = !vibeCommentsOpen;
                    setVibeCommentsOpen(opening);
                    if (opening) {
                      void fetchTargetComments(`vibe:${activeVibe.id}`, activeComments).then(
                        comments => {
                          setVibeCommentsMap(prev => ({ ...prev, [activeVibe.id]: comments }));
                        }
                      );
                    }
                  }}
                  aria-label="Comment on Vibe"
                  className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
                >
                  <span className="w-10 h-10 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center justify-center text-white">
                    <MessageCircle className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-bold text-white/95 drop-shadow">
                    {activeComments.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const shareUrl = buildShareUrl('vibe', activeVibe.id);
                    const result = await shareExactLink({
                      title: `${activeVibe.studioName} Vibe`,
                      text: activeVibe.caption || `Check out @${activeVibe.username}'s Vibe on MomiCore`,
                      url: shareUrl,
                    });
                    if (result === 'copied') {
                      showToast('Vibe link copied!');
                    } else if (result === 'failed') {
                      showToast(`Link: ${shareUrl}`);
                    }
                  }}
                  aria-label="Share Vibe"
                  className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
                >
                  <span className="w-10 h-10 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center justify-center text-white">
                    <Share2 className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-bold text-white/95 drop-shadow">Share</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSavedVibeIds(prev => {
                      const next = { ...prev, [activeVibe.id]: !prev[activeVibe.id] };
                      try {
                        window.localStorage.setItem('momicore_saved_vibes', JSON.stringify(next));
                      } catch {
                        // Ignore
                      }
                      showToast(next[activeVibe.id] ? 'Saved Vibe!' : 'Removed saved Vibe');
                      return next;
                    });
                  }}
                  aria-label="Save Vibe"
                  className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
                >
                  <span
                    className={`w-10 h-10 rounded-full border backdrop-blur-md flex items-center justify-center ${
                      isVibeSaved
                        ? 'mc-btn-copper'
                        : 'bg-black/55 border-white/20 text-white'
                    }`}
                  >
                    <Bookmark className={`w-5 h-5 ${isVibeSaved ? 'fill-current' : ''}`} />
                  </span>
                  <span className="text-[11px] font-bold text-white/95 drop-shadow">
                    {isVibeSaved ? 'Saved' : 'Save'}
                  </span>
                </button>
              </div>

              {/* Bottom Caption */}
              <div className="absolute inset-x-0 bottom-0 z-10 p-5 pr-20 bg-gradient-to-t from-black/95 via-black/50 to-transparent pointer-events-none">
                <p className="text-sm text-white font-medium drop-shadow">{activeVibe.caption}</p>
                <p className="text-[10px] text-[#eab97c] mt-1 font-semibold">
                  Vibe · Visible 24 hours only
                </p>
              </div>

              {/* Vibe Comment Sheet */}
              {vibeCommentsOpen && (
                <div
                  onClick={e => e.stopPropagation()}
                  className="absolute inset-x-0 bottom-0 z-30 momi-modal rounded-t-3xl p-4 space-y-3 max-h-[58dvh] flex flex-col"
                >
                  <div className="flex items-center justify-between border-b momi-border pb-2">
                    <span className="font-display text-xs font-bold momi-gold">
                      Vibe Comments
                    </span>
                    <button
                      type="button"
                      onClick={() => setVibeCommentsOpen(false)}
                      aria-label="Close Vibe comments"
                      className="w-7 h-7 rounded-full momi-btn-secondary flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto space-y-2">
                    {activeComments.map(c => (
                      <div key={c.id} className="momi-surface rounded-xl p-2.5 text-xs">
                        <span className="font-bold momi-gold">@{c.author}</span>{' '}
                        <span className="momi-text">{c.text}</span>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      if (!vibeCommentDraft.trim()) return;
                      const draftText = vibeCommentDraft.trim();
                      const currentVibeId = activeVibe.id;
                      setVibeCommentDraft('');
                      void postTargetComment({
                        targetKey: `vibe:${currentVibeId}`,
                        authorName: currentUser?.name || 'Visitor',
                        authorUsername: currentUser?.username || 'visitor',
                        text: draftText,
                        userId: currentUser?.id,
                        visitorKey: visitorIdRef.current,
                      }).then(saved => {
                        setVibeCommentsMap(prev => ({
                          ...prev,
                          [currentVibeId]: [...(prev[currentVibeId] || activeComments), saved],
                        }));
                      });
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={vibeCommentDraft}
                      onChange={e => setVibeCommentDraft(e.target.value)}
                      placeholder="Reply to Vibe..."
                      className="flex-1 min-h-[38px] rounded-xl momi-input px-3 text-xs"
                    />
                    <button
                      type="submit"
                      className="mc-btn-copper min-h-[38px] px-3.5 rounded-xl text-xs font-bold"
                    >
                      Post
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Comments Drawer Modal */}
      {commentPost && (
        <div
          onClick={() => setCommentPost(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[80dvh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b momi-border pb-3">
              <div>
                <h3 className="font-display text-sm font-bold momi-text">Comments</h3>
                <p className="text-[11px] momi-muted truncate">{commentPost.studioName}</p>
              </div>
              <button
                type="button"
                onClick={() => setCommentPost(null)}
                aria-label="Close comments"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 py-1">
              {commentsList.map(c => (
                <div key={c.id} className="momi-surface rounded-xl p-3 text-xs space-y-1">
                  <span className="font-bold momi-gold">@{c.author}</span>
                  <p className="momi-text">{c.text}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-2 border-t momi-border">
              <input
                type="text"
                value={commentInput}
                onChange={e => setCommentInput(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 min-h-[42px] rounded-xl momi-input px-3.5 text-xs"
              />
              <button
                type="submit"
                className="mc-btn-copper min-h-[42px] px-4 rounded-xl text-xs font-bold whitespace-nowrap"
              >
                Post
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Main Auto-Detect Upload Modal (Multi-File Queue) + Separate 24h Vibes Modal */}
      {(isCreateOpen || isVibeUploadOpen) && (() => {
        const isVibeMode = isVibeUploadOpen && !isCreateOpen;
        const queuedReadyCount = uploadQueue.filter(
          i => i.status === 'queued' && i.mediaType
        ).length;
        const doneQueueCount = uploadQueue.filter(i => i.status === 'done').length;
        const totalQueueCount = uploadQueue.length;
        const activeUploadingIndex = uploadQueue.findIndex(i => i.status === 'uploading');
        const singleQueueItem = !isVibeMode && uploadQueue.length === 1 ? uploadQueue[0] : null;
        const singleAutoDest =
          singleQueueItem?.mediaType
            ? detectUploadDestination(
                singleQueueItem.mediaType,
                singleQueueItem.orientation,
                singleQueueItem.durationSeconds
              )
            : null;

        return (
          <div
            onPointerDown={e => e.stopPropagation()}
            onTouchStart={e => e.stopPropagation()}
            onClick={handleCloseCreateModal}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center"
          >
            <div
              onPointerDown={e => e.stopPropagation()}
              onTouchStart={e => e.stopPropagation()}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md max-h-[94dvh] overflow-y-auto momi-modal rounded-t-3xl sm:rounded-3xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-bold momi-gold">
                    {isVibeMode ? 'Post 24h Vibe' : 'Upload to Studio'}
                  </h2>
                  <p className="text-xs momi-muted">
                    {isVibeMode
                      ? 'Visible for 24 hours in Vibes'
                      : 'Pick 1 or multiple files — uploads one by one automatically'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={queueRunning || uploading}
                  onPointerDown={e => e.stopPropagation()}
                  onTouchStart={e => e.stopPropagation()}
                  onClick={handleCloseCreateModal}
                  aria-label="Close upload dialog"
                  className="w-9 h-9 rounded-full momi-btn-secondary flex items-center justify-center disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {uploadDoneLabel ? (
                <div className="py-6 px-3 text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-600/95 border-2 border-emerald-200/80 flex items-center justify-center text-white shadow-xl">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-xl font-bold momi-gold">Done</h3>
                    <p className="text-xs momi-text opacity-90">
                      Published <span className="font-bold momi-gold">{uploadDoneLabel}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseCreateModal}
                    className="w-full min-h-[46px] rounded-full mc-btn-copper text-sm font-bold"
                  >
                    Done
                  </button>
                </div>
              ) : isVibeMode ? (
                <>
                  {uploadError && (
                    <div className="p-3 rounded-xl bg-rose-950/85 border border-rose-400/50 text-rose-100 text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                      <span>{uploadError}</span>
                    </div>
                  )}

                  <form onSubmit={e => void runUpload(e, true)} className="space-y-3.5">
                    <div
                      style={
                        detectedDims
                          ? { aspectRatio: `${detectedDims.w} / ${detectedDims.h}` }
                          : undefined
                      }
                      className={`relative ${
                        detectedDims
                          ? detectedOrientation === 'portrait'
                            ? 'h-[240px] max-w-full mx-auto'
                            : 'w-full max-h-[240px]'
                          : 'w-full aspect-video'
                      } rounded-2xl overflow-hidden bg-black/75 border border-[#d89756]/45 flex items-center justify-center`}
                    >
                      {inspectingMedia ? (
                        <div className="flex flex-col items-center gap-2 p-6 text-center momi-gold">
                          <Loader2 className="w-7 h-7 animate-spin" />
                          <span className="text-xs font-semibold">Auto-detecting media...</span>
                        </div>
                      ) : previewUrl && mediaType ? (
                        mediaType === 'video' ? (
                          <video
                            ref={uploadVideoRef}
                            src={previewUrl}
                            muted
                            playsInline
                            controls
                            className="w-full h-full object-contain bg-black"
                          />
                        ) : (
                          <img
                            src={previewUrl}
                            alt="Preview"
                            className="w-full h-full object-contain bg-black"
                          />
                        )
                      ) : (
                        <label className="absolute inset-0 cursor-pointer flex flex-col items-center justify-center gap-2 text-center p-4">
                          <input
                            type="file"
                            accept={MEDIA_FILE_ACCEPT}
                            onChange={handlePickMedia}
                            className="hidden"
                          />
                          <UploadCloud className="w-8 h-8 momi-gold" />
                          <span className="text-xs font-semibold momi-text">
                            Tap to pick photo or video
                          </span>
                        </label>
                      )}
                    </div>

                    <label className="block cursor-pointer">
                      <input
                        type="file"
                        accept={MEDIA_FILE_ACCEPT}
                        onChange={handlePickMedia}
                        className="hidden"
                      />
                      <div className="w-full min-h-[44px] rounded-xl mc-btn-raised px-4 py-2.5 flex items-center justify-center gap-2 text-xs font-bold">
                        <UploadCloud className="w-4 h-4 momi-gold" />
                        <span>
                          {selectedFile ? 'Change Photo or Video' : 'Choose Photo or Video'}
                        </span>
                      </div>
                    </label>

                    <div>
                      <label className="block text-xs font-medium momi-muted mb-1">
                        Title <span className="opacity-70">(optional)</span>
                      </label>
                      <input
                        type="text"
                        value={caption}
                        onChange={e => setCaption(e.target.value)}
                        placeholder="Vibe title (optional)..."
                        className="w-full min-h-[44px] rounded-xl momi-input px-4 text-sm"
                      />
                    </div>

                    {uploading && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold momi-gold">
                          <span>Uploading...</span>
                          <span className="font-mono-tabular">{uploadProgress}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-black/50 border border-[#d89756]/35 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#8b1738] via-[#d89756] to-[#10b981] transition-all duration-300"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={uploading || inspectingMedia || !selectedFile}
                      className="w-full min-h-[48px] rounded-full mc-btn-copper text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-45"
                    >
                      {uploading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Uploading {uploadProgress}%</span>
                        </>
                      ) : (
                        <span>Post Vibe</span>
                      )}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  {uploadError && (
                    <div className="p-3 rounded-xl bg-rose-950/85 border border-rose-400/50 text-rose-100 text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                      <span>{uploadError}</span>
                    </div>
                  )}

                  {queueSummaryLabel && (
                    <div className="p-3 rounded-xl bg-amber-950/60 border border-[#d89756]/50 text-[#f9eed4] text-xs font-medium">
                      {queueSummaryLabel}
                    </div>
                  )}

                  <form onSubmit={e => void runUploadQueue(e)} className="space-y-3.5">
                    {totalQueueCount === 0 ? (
                      <label className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black/75 border border-dashed border-[#d89756]/55 flex flex-col items-center justify-center gap-2 text-center p-4 cursor-pointer hover:bg-black/60 transition">
                        <input
                          type="file"
                          accept={MEDIA_FILE_ACCEPT}
                          multiple
                          onChange={handlePickMultipleMedia}
                          className="hidden"
                        />
                        <UploadCloud className="w-9 h-9 momi-gold" />
                        <span className="text-sm font-bold momi-text">
                          Tap to pick photo(s) or video(s)
                        </span>
                        <span className="text-[11px] momi-muted">
                          All video formats supported · Max {MAX_VIDEO_SIZE_LABEL} · resumable chunks
                        </span>
                      </label>
                    ) : singleQueueItem ? (
                      <>
                        <div
                          style={
                            singleQueueItem.dims
                              ? { aspectRatio: `${singleQueueItem.dims.w} / ${singleQueueItem.dims.h}` }
                              : undefined
                          }
                          className={`relative ${
                            singleQueueItem.dims
                              ? singleQueueItem.orientation === 'portrait'
                                ? 'h-[230px] max-w-full mx-auto'
                                : 'w-full max-h-[230px]'
                              : 'w-full aspect-video'
                          } rounded-2xl overflow-hidden bg-black/75 border border-[#d89756]/45 flex items-center justify-center`}
                        >
                          {singleQueueItem.status === 'inspecting' ? (
                            <div className="flex flex-col items-center gap-2 p-6 text-center momi-gold">
                              <Loader2 className="w-7 h-7 animate-spin" />
                              <span className="text-xs font-semibold">Auto-detecting media...</span>
                            </div>
                          ) : singleQueueItem.previewUrl && singleQueueItem.mediaType ? (
                            singleQueueItem.mediaType === 'video' ? (
                              <video
                                ref={uploadVideoRef}
                                src={singleQueueItem.previewUrl}
                                muted
                                playsInline
                                controls
                                className="w-full h-full object-contain bg-black"
                              />
                            ) : (
                              <img
                                src={singleQueueItem.previewUrl}
                                alt="Preview"
                                className="w-full h-full object-contain bg-black"
                              />
                            )
                          ) : (
                            <div className="p-4 text-center text-xs text-rose-200">
                              {singleQueueItem.error || 'Unable to preview file.'}
                            </div>
                          )}
                        </div>

                        {singleAutoDest && (
                          <div className="rounded-xl px-3.5 py-2.5 border border-[#d89756]/45 bg-black/35 flex items-center justify-between gap-2 text-xs">
                            <span className="momi-muted font-medium">Auto-detected:</span>
                            <span className="font-bold momi-gold">{singleAutoDest.label}</span>
                          </div>
                        )}

                        {singleQueueItem.mediaType === 'video' && (
                          <VideoThumbnailPicker
                            orientation={singleQueueItem.orientation}
                            autoPreviewUrl={singleQueueItem.autoThumbPreviewUrl}
                            customPreviewUrl={singleQueueItem.customThumbPreviewUrl}
                            onSelectCustomFile={e =>
                              void handlePickQueueCustomThumb(singleQueueItem.id, e)
                            }
                            onCaptureCurrentFrame={() =>
                              void handleCaptureQueueFrame(
                                singleQueueItem.id,
                                uploadVideoRef.current
                              )
                            }
                            onResetToAuto={() => handleResetQueueThumbToAuto(singleQueueItem.id)}
                          />
                        )}

                        <div>
                          <label className="block text-xs font-medium momi-muted mb-1">
                            Title <span className="opacity-70">(optional)</span>
                          </label>
                          <input
                            type="text"
                            value={singleQueueItem.caption}
                            disabled={queueRunning}
                            onChange={e =>
                              updateQueueItem(singleQueueItem.id, { caption: e.target.value })
                            }
                            placeholder="Add a title (optional)..."
                            className="w-full min-h-[44px] rounded-xl momi-input px-4 text-sm disabled:opacity-60"
                          />
                        </div>

                        {singleQueueItem.status === 'uploading' && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-bold momi-gold">
                              <span className="truncate pr-2">
                                {singleQueueItem.statusNote || 'Uploading chunks...'}
                              </span>
                              <span className="font-mono-tabular shrink-0">
                                {singleQueueItem.progress}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-black/50 border border-[#d89756]/35 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#8b1738] via-[#d89756] to-[#10b981] transition-all duration-300"
                                style={{ width: `${singleQueueItem.progress}%` }}
                              />
                            </div>
                            {singleQueueItem.bytesTotal && singleQueueItem.bytesTotal > 0 && (
                              <div className="flex items-center justify-end text-[10px] momi-muted font-mono-tabular">
                                <span>
                                  {((singleQueueItem.bytesUploaded || 0) / (1024 * 1024)).toFixed(1)}{' '}
                                  / {(singleQueueItem.bytesTotal / (1024 * 1024)).toFixed(1)} MB
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between text-xs px-1">
                          <span className="font-bold momi-gold">
                            Queue: {totalQueueCount} files
                          </span>
                          <span className="momi-muted font-mono-tabular">
                            {queueRunning && activeUploadingIndex >= 0
                              ? `Uploading ${activeUploadingIndex + 1} of ${totalQueueCount}`
                              : `${doneQueueCount} done · ${queuedReadyCount} queued`}
                          </span>
                        </div>

                        <UploadQueueList
                          items={uploadQueue}
                          isRunning={queueRunning}
                          onUpdateCaption={(id, value) => updateQueueItem(id, { caption: value })}
                          onRemoveItem={handleRemoveQueueItem}
                          onRetryItem={handleRetryQueueItem}
                          onSelectCustomThumb={(id, ev) => void handlePickQueueCustomThumb(id, ev)}
                          onCaptureFrame={(id, el) => void handleCaptureQueueFrame(id, el)}
                          onResetThumbToAuto={handleResetQueueThumbToAuto}
                        />
                      </>
                    )}

                    {/* Pick / Add More + Clear actions */}
                    {!queueRunning && (
                      <div className="flex items-center gap-2">
                        <label className="flex-1 block cursor-pointer">
                          <input
                            type="file"
                            accept={MEDIA_FILE_ACCEPT}
                            multiple
                            onChange={handlePickMultipleMedia}
                            className="hidden"
                          />
                          <div className="w-full min-h-[42px] rounded-xl mc-btn-raised px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-bold">
                            <UploadCloud className="w-4 h-4 momi-gold" />
                            <span>{totalQueueCount === 0 ? 'Choose Files' : 'Add More Files'}</span>
                          </div>
                        </label>
                        {totalQueueCount > 0 && (
                          <button
                            type="button"
                            onClick={resetCreateForm}
                            className="min-h-[42px] px-3.5 rounded-xl border border-white/15 bg-black/40 text-xs font-semibold momi-muted hover:text-white"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={queueRunning || inspectingMedia || queuedReadyCount === 0}
                      className="w-full min-h-[48px] rounded-full mc-btn-copper text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-45"
                    >
                      {queueRunning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            Uploading{' '}
                            {activeUploadingIndex >= 0
                              ? `${activeUploadingIndex + 1} of ${totalQueueCount}`
                              : '...'}
                          </span>
                        </>
                      ) : queuedReadyCount > 1 ? (
                        <span>Upload All ({queuedReadyCount}) One by One</span>
                      ) : (
                        <span>Upload</span>
                      )}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
