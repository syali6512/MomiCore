import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import { MomiThemeMode } from '../lib/theme';
import { FEATURES } from '../config/features';
import { useDailyWelcomeEdition } from '../config/dailyWelcome';
import {
  PublicEbookSummary,
  STARTER_EBOOKS,
  fetchPublicEbooks,
} from '../services/ebooksService';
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
import { LiveNowStrip } from './live/LiveNowStrip';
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
import { ShortsRecorderModal } from './shorts/ShortsRecorderModal';
import { VideoEffectsPanel } from './shorts/VideoEffectsPanel';
import { ChromaKeyCanvasOverlay } from './shorts/ChromaKeyCanvasOverlay';
import {
  ChromaKeyConfig,
  DEFAULT_CHROMA_KEY,
  SlowMoSpeed,
  appendEffectsToMediaUrl,
  bakeChromaKeyIntoImageFile,
  cycleSlowMoSpeed,
  formatSpeedLabel,
  parseEffectsFromMediaUrl,
  renderVideoWithEffectsToFile,
} from './shorts/videoEffects';
import { parseFilterFromMediaUrl } from './shorts/videoFilters';
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Coins,
  Eye,
  Film,
  Gauge,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Music,
  ShoppingBag,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  Send,
  Share2,
  Sparkles,
  Star,
  UploadCloud,
  Video,
  Wallet,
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
  onOpenShorts?: (shortId?: string) => void;
  onOpenExplore: (searchQuery?: string) => void;
  onOpenStudio: (studio: StudioTargetInfo) => void;
  onOpenAnime?: () => void;
  onOpenMarket?: () => void;
  onOpenEbooks?: () => void;
  onOpenMomiSphere?: () => void;
  onOpenMessenger?: () => void;
  onOpenLive?: (roomId?: string, startHost?: boolean) => void;
  unreadChatCount?: number;
  onOpenMusic?: () => void;
  currentMusicTrack?: AudiusTrack | null;
  isMusicPlaying?: boolean;
  onPlayMusicTrack?: (track: AudiusTrack, playlist: AudiusTrack[]) => void;
  onOpenJanuary13?: () => void;
  onOpenPioneers?: () => void;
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
  onOpenEbooks,
  onOpenMomiSphere,
  onOpenMessenger,
  onOpenLive,
  unreadChatCount = 0,
  onOpenMusic,
  currentMusicTrack = null,
  isMusicPlaying = false,
  onPlayMusicTrack,
  onOpenJanuary13,
  onOpenPioneers,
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
  const [pioneersVisible, setPioneersVisible] = useState(false);

  useEffect(() => {
    let active = true;
    const checkVis = async () => {
      try {
        const res = await fetch('/api/pioneers', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (active) setPioneersVisible(data?.visibility === 'public');
      } catch {
        // Ignore silent fetch errors
      }
    };
    void checkVis();
    window.addEventListener('momicore-pioneers-updated', checkVis);
    return () => {
      active = false;
      window.removeEventListener('momicore-pioneers-updated', checkVis);
    };
  }, []);
  const [musicShelf, setMusicShelf] = useState<AudiusTrack[]>([]);
  const [loadingMusicShelf, setLoadingMusicShelf] = useState(true);
  const [failedMusicCovers, setFailedMusicCovers] = useState<Record<string, boolean>>({});
  const [animeShelf, setAnimeShelf] = useState<HomeAnimeCard[]>([]);
  const [loadingAnimeShelf, setLoadingAnimeShelf] = useState(false);
  const [freeBooksShelf, setFreeBooksShelf] = useState<PublicEbookSummary[]>([]);

  const { edition: dailyBanner } = useDailyWelcomeEdition();
  const [showOwnBanner, setShowOwnBanner] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedFilter, setFeedFilter] = useState<'all' | 'videos' | 'photos'>('all');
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

  // Vibes FX state (Slow-Mo + Chroma Key + Recorder)
  const [vibeSpeed, setVibeSpeed] = useState<SlowMoSpeed>(1);
  const [vibeChromaKey, setVibeChromaKey] = useState<ChromaKeyConfig>({ ...DEFAULT_CHROMA_KEY });
  const [vibeEyedropperActive, setVibeEyedropperActive] = useState(false);
  const [vibeBaking, setVibeBaking] = useState(false);
  const [vibeBakeProgress, setVibeBakeProgress] = useState(0);
  const [vibeImageChromaPreviewUrl, setVibeImageChromaPreviewUrl] = useState('');
  const [isVibeRecorderOpen, setIsVibeRecorderOpen] = useState(false);
  const [vibeSpeedOverrides, setVibeSpeedOverrides] = useState<Record<string, SlowMoSpeed>>({});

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
  const activeVibeVideoRef = useRef<HTMLVideoElement | null>(null);
  const onOpenAuthRef = useRef(onOpenAuth);
  onOpenAuthRef.current = onOpenAuth;
  const visitorIdRef = useRef(getOrCreateVisitorId());

  // Sync Vibe upload preview playbackRate with selected Slow-Mo speed
  useEffect(() => {
    if (!isVibeUploadOpen) return;
    const vid = uploadVideoRef.current;
    if (!vid) return;
    vid.playbackRate = vibeSpeed;
    if ('preservesPitch' in vid) {
      (vid as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = true;
    }
  }, [vibeSpeed, isVibeUploadOpen, previewUrl]);

  // Live debounced chroma-key preview for Vibe photo uploads
  useEffect(() => {
    if (!isVibeUploadOpen || mediaType !== 'image' || !selectedFile || !vibeChromaKey.enabled) {
      setVibeImageChromaPreviewUrl(prev => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return '';
      });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const baked = await bakeChromaKeyIntoImageFile(selectedFile, vibeChromaKey);
        if (cancelled) return;
        const url = URL.createObjectURL(baked);
        setVibeImageChromaPreviewUrl(prev => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return url;
        });
      } catch {
        // Keep original preview
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isVibeUploadOpen, mediaType, selectedFile, vibeChromaKey]);

  // Sync fullscreen Vibe viewer playbackRate when switching Vibes or overriding speed
  useEffect(() => {
    if (activeVibeIndex === null) return;
    const activeVibe = vibesList[activeVibeIndex];
    if (!activeVibe || activeVibe.mediaType !== 'video') return;
    const vid = activeVibeVideoRef.current;
    if (!vid) return;
    const parsedFx = parseEffectsFromMediaUrl(activeVibe.mediaUrl);
    const effectiveSpeed = vibeSpeedOverrides[activeVibe.id] ?? parsedFx.speed;
    vid.playbackRate = effectiveSpeed;
    if ('preservesPitch' in vid) {
      (vid as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = true;
    }
  }, [activeVibeIndex, vibesList, vibeSpeedOverrides]);

  // Fetch Audius trending music for Home Music shelf (only when enabled)
  useEffect(() => {
    if (!FEATURES.MUSIC_ENABLED) {
      setMusicShelf([]);
      setLoadingMusicShelf(false);
      return;
    }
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

  // Load 4 popular royalty-free classic books for the Home Ebooks shelf
  useEffect(() => {
    if (!FEATURES.EBOOKS_ENABLED) return;
    let cancelled = false;
    fetchPublicEbooks({ topic: 'Popular', page: 1 })
      .then(res => {
        if (!cancelled) setFreeBooksShelf(res.books.slice(0, 4));
      })
      .catch(() => {
        if (!cancelled) setFreeBooksShelf([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch Kitsu trending anime ONLY when enabled and verified admin is logged in
  useEffect(() => {
    if (!FEATURES.ANIME_ENABLED || !isAdminVerified) {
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
    const syncProfileCard = (ev: Event) => {
      const detail = (ev as CustomEvent<{ id?: string; name?: string; bio?: string; avatar?: string; bannerUrl?: string }>).detail;
      if (!detail?.id) return;
      setSuggestedStudios(prev =>
        prev.map(st =>
          st.userId === detail.id || st.id === detail.id
            ? {
                ...st,
                name: detail.name || st.name,
                bio: detail.bio ?? st.bio,
                avatar: detail.avatar !== undefined ? sanitizeMediaSrc(detail.avatar, st.avatar) : st.avatar,
                coverUrl: detail.bannerUrl !== undefined ? sanitizeMediaSrc(detail.bannerUrl, '') : st.coverUrl,
              }
            : st
        )
      );
    };
    window.addEventListener('momicore-follows-updated', syncFollows);
    window.addEventListener('momicore-profile-updated', syncProfileCard);
    return () => {
      window.removeEventListener('momicore-follows-updated', syncFollows);
      window.removeEventListener('momicore-profile-updated', syncProfileCard);
    };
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
      title: `${post.studioName} on MoMi`,
      text: post.caption || `Check out @${post.username} on MoMi`,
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

  const handleUseRecordedVibe = async (file: File) => {
    setIsVibeRecorderOpen(false);
    setIsVibeUploadOpen(true);
    setUploadError('');
    setUploadDoneLabel(null);
    setCustomThumbBlob(null);
    setCustomThumbPreviewUrl('');
    setVibeSpeed(1);
    setVibeChromaKey({ ...DEFAULT_CHROMA_KEY });
    setVibeEyedropperActive(false);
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
      setUploadError(err?.message || 'Unable to load recorded Vibe.');
    } finally {
      setInspectingMedia(false);
    }
  };

  const handleBakeVibeEffects = async () => {
    if (!selectedFile || mediaType !== 'video') return;
    if (vibeSpeed === 1 && !vibeChromaKey.enabled) return;
    setUploadError('');
    setVibeBaking(true);
    setVibeBakeProgress(5);
    try {
      const bakedFile = await renderVideoWithEffectsToFile(selectedFile, {
        speed: vibeSpeed,
        chromaKey: vibeChromaKey,
        onProgress: pct => setVibeBakeProgress(pct),
      });
      const nextUrl = URL.createObjectURL(bakedFile);
      if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
      setSelectedFile(bakedFile);
      setPreviewUrl(nextUrl);
      if (detectedDuration > 0 && vibeSpeed !== 1) {
        setDetectedDuration(Math.round((detectedDuration / vibeSpeed) * 10) / 10);
      }
      // Reset live FX flags so upload does not double-apply baked effects
      setVibeSpeed(1);
      setVibeChromaKey({ ...DEFAULT_CHROMA_KEY });
      setVibeEyedropperActive(false);
      showToast('Effects baked into your Vibe video');
    } catch (err: any) {
      setUploadError(err?.message || 'Could not bake Vibe effects.');
    } finally {
      setVibeBaking(false);
      setVibeBakeProgress(0);
    }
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
    setVibeSpeed(1);
    setVibeChromaKey({ ...DEFAULT_CHROMA_KEY });
    setVibeEyedropperActive(false);
    setVibeBaking(false);
    setVibeBakeProgress(0);
    setVibeImageChromaPreviewUrl(prev => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return '';
    });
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
        let fileToUpload = selectedFile;
        let effectsBaked = false;
        if (isVibeMode && vibeChromaKey.enabled && vibeChromaKey.backgroundId === 'image') {
          setUploadProgress(2);
          fileToUpload = await renderVideoWithEffectsToFile(selectedFile, {
            speed: vibeSpeed,
            chromaKey: vibeChromaKey,
            onProgress: pct => setUploadProgress(Math.max(2, Math.min(25, Math.round(pct * 0.25)))),
          });
          effectsBaked = true;
        }
        const resumable = await uploadVideoResumable({
          bucketName: 'shorts',
          userId: sessionUser.id,
          file: fileToUpload,
          contentType: inferVideoContentType(fileToUpload),
          accessToken,
          objectPathPrefix: 'uploads/studio',
          onProgress: info => {
            if (info.percent >= 0) {
              setUploadProgress(Math.min(90, info.percent));
            }
          },
        });
        publicUrl =
          isVibeMode && !effectsBaked
            ? appendEffectsToMediaUrl(resumable.publicUrl, {
                speed: vibeSpeed,
                chromaKey: vibeChromaKey,
              })
            : resumable.publicUrl;
      } else {
        let imageToUpload = selectedFile;
        if (isVibeMode && vibeChromaKey.enabled) {
          setUploadProgress(15);
          imageToUpload = await bakeChromaKeyIntoImageFile(selectedFile, vibeChromaKey);
        }
        const ext = imageToUpload.name.split('.').pop() || 'jpg';
        const filePath = `uploads/studio_${sessionUser.id}_${Date.now()}.${ext}`;
        setUploadProgress(35);
        const { error: upErr } = await supabase.storage.from('shorts').upload(filePath, imageToUpload, {
          cacheControl: '3600',
          upsert: true,
          contentType: imageToUpload.type || 'image/jpeg',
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
              author_bio: currentUser.bio || 'MoMi Creator',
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
        author_bio: currentUser.bio || 'MoMi Creator',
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
            author_bio: currentUser.bio || 'MoMi Creator',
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (commentPost) {
        setCommentPost(null);
      } else if (vibeCommentsOpen) {
        setVibeCommentsOpen(false);
      } else if (activeVibeIndex !== null) {
        setActiveVibeIndex(null);
      } else if ((isCreateOpen || isVibeUploadOpen) && !queueRunning && !uploading) {
        handleCloseCreateModal();
      } else if (searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commentPost, vibeCommentsOpen, activeVibeIndex, isCreateOpen, isVibeUploadOpen, queueRunning, uploading, searchOpen]);

  const renderLandscapeCard = (post: LandscapePost) => {
    const isPlaying = playingPostId === post.id;
    const isSaved = Boolean(savedPostIds[post.id]);

    return (
      <article
        key={post.id}
        id={`momi-post-${post.id}`}
        className="momi-card rounded-3xl border border-[#E9DDD2] overflow-hidden scroll-mt-20"
      >
        {/* Card Header */}
        <div className="px-4 py-3 flex items-center justify-between gap-2">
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
                  <span className="w-14 h-14 rounded-full bg-black/60 backdrop-blur-sm border border-white/30 flex items-center justify-center absolute inset-0 m-auto pointer-events-none shadow-xl group-hover:scale-105 transition-transform duration-200">
                    <Play className="w-6 h-6 fill-white text-white ml-0.5" />
                  </span>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 to-transparent" />
                  <span className="absolute bottom-3 left-3 text-[11px] font-mono-tabular font-semibold text-white/95 flex items-center gap-1.5 drop-shadow">
                    <span>{post.durationLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{post.viewsLabel} views</span>
                  </span>
                </>
              )}
              {post.mediaType !== 'video' && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/55 to-transparent flex items-end justify-end px-3 pb-2.5">
                  <span className="text-[11px] font-mono-tabular font-medium text-white/90 flex items-center gap-1 drop-shadow">
                    <Eye className="w-3 h-3" />
                    <span>{post.viewsLabel}</span>
                  </span>
                </div>
              )}
            </button>
          )}
        </div>

        {/* Action Row + Caption */}
        <div className="px-4 py-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleLikePost(post)}
                aria-label={post.isLiked ? 'Unlike post' : 'Like post'}
                className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] active:shadow-[0_1px_0_#D6C3B1] flex items-center gap-1.5 text-xs font-semibold transition"
              >
                <Heart
                  className={`w-4 h-4 ${
                    post.isLiked ? 'text-[#BA1D2F] fill-[#BA1D2F]' : 'text-[#1E1B18]'
                  }`}
                />
                <span>{post.isLiked ? 'Liked' : 'Like'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenComments(post)}
                aria-label="Comment"
                className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] active:shadow-[0_1px_0_#D6C3B1] flex items-center gap-1.5 text-xs font-semibold transition"
              >
                <MessageCircle className="w-4 h-4 text-[#1E1B18]" />
                <span>Comment</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSharePost(post)}
                aria-label="Share"
                className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] active:shadow-[0_1px_0_#D6C3B1] flex items-center gap-1.5 text-xs font-semibold transition"
              >
                <Share2 className="w-4 h-4 text-[#1E1B18]" />
                <span>Share</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleToggleSavePost(post.id)}
              aria-label={isSaved ? 'Remove bookmark' : 'Save post'}
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] active:shadow-[0_1px_0_#D6C3B1] flex items-center justify-center transition shrink-0"
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#D68907] text-[#D68907]' : 'text-[#1E1B18]'}`} />
            </button>
          </div>

          <div className="space-y-1 pt-0.5">
            <p className="text-[11px] font-bold momi-text font-mono-tabular uppercase tracking-wide">
              {formatCompactCount(post.likesCount)} likes
            </p>
            {post.caption && (
              <p className="text-sm momi-text leading-relaxed line-clamp-2">
                {post.caption}
              </p>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className={`min-h-[100dvh] w-full momi-shell ${currentMusicTrack ? 'pb-40' : 'pb-24'}`}>
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b momi-border px-4 sm:px-6 h-16 flex items-center">
        <div className="max-w-6xl mx-auto w-full flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={handleBrandLogoTap}
            className="flex items-center gap-2 text-left shrink-0 whitespace-nowrap"
          >
            <MomiLogo size={30} />
            <span className="font-display text-xl font-bold tracking-tight momi-text whitespace-nowrap">
              MoMi<span className="text-[#BA1D2F]">.</span>
            </span>
          </button>

          {/* Zone 2: Quiet Desktop Navigation Links (5 core screens only) */}
          <nav
            aria-label="Desktop navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium momi-muted"
          >
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="text-[#BA1D2F] font-semibold whitespace-nowrap shrink-0 transition"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onOpenExplore()}
              className="hover:momi-text whitespace-nowrap shrink-0 transition"
            >
              Explore
            </button>
            {FEATURES.SHORTS_ENABLED && onOpenShorts && (
              <button
                type="button"
                onClick={() => onOpenShorts()}
                className="hover:momi-text whitespace-nowrap shrink-0 transition"
              >
                Shorts
              </button>
            )}
            {FEATURES.MOMISPHERE_ENABLED && onOpenMomiSphere && (
              <button
                type="button"
                onClick={onOpenMomiSphere}
                className="hover:momi-text whitespace-nowrap shrink-0 transition"
              >
                MomiSphere
              </button>
            )}
            {FEATURES.MARKET_ENABLED && onOpenMarket && (
              <button
                type="button"
                onClick={onOpenMarket}
                className="hover:momi-text whitespace-nowrap shrink-0 transition"
              >
                Market
              </button>
            )}
            {FEATURES.PIONEERS_ENABLED && onOpenPioneers && (isOwner || pioneersVisible) && (
              <button
                type="button"
                onClick={onOpenPioneers}
                className="text-[#0B6E4F] hover:text-[#05402E] font-semibold whitespace-nowrap shrink-0 transition"
              >
                Pioneers
              </button>
            )}
            {FEATURES.MESSENGER_ENABLED && onOpenMessenger && (
              <button
                type="button"
                onClick={onOpenMessenger}
                className="hover:momi-text whitespace-nowrap shrink-0 transition"
              >
                Chat
              </button>
            )}
            <button
              type="button"
              onClick={onOpenProfile}
              className="hover:momi-text whitespace-nowrap shrink-0 transition"
            >
              Profile
            </button>
          </nav>

          {/* Zone 3: Minimal Utility Controls + Upload Video */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(v => !v)}
              aria-label="Search"
              className="mc-btn-raised w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            >
              <Search className="w-4 h-4 text-[#1E1B18]" />
            </button>

            {FEATURES.MESSENGER_ENABLED && onOpenMessenger && (
              <button
                type="button"
                onClick={onOpenMessenger}
                aria-label="Open Messenger"
                className="relative mc-btn-raised w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              >
                <MessageCircle className="w-4 h-4 text-[#1E1B18]" />
                {unreadChatCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#BA1D2F] border border-white text-[9px] font-mono-tabular font-bold text-white flex items-center justify-center leading-none">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </button>
            )}

            <ThemeMenuButton
              themeMode={themeMode}
              onSelectTheme={onSelectTheme}
              onCycleTheme={onCycleTheme}
              compactOnXs
            />

            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onOpenAuth();
                  return;
                }
                resetCreateForm();
                setIsCreateOpen(true);
              }}
              className="hidden sm:inline-flex h-9 px-3.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold items-center gap-1.5 whitespace-nowrap shrink-0 transition"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload Video</span>
            </button>

            {!currentUser && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="h-9 px-3.5 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_4px_0_#9E6200] active:translate-y-[3px] active:shadow-[0_1px_0_#9E6200] text-xs font-bold whitespace-nowrap shrink-0 transition"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Expandable Search Bar */}
      {searchOpen && (
        <div className="sticky top-16 z-20 momi-header backdrop-blur-xl border-b momi-border px-4 sm:px-6 py-2.5">
          <form
            onSubmit={e => {
              e.preventDefault();
              onOpenExplore(searchQuery.trim());
            }}
            className="max-w-2xl mx-auto flex items-center gap-2"
          >
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search creators, videos, Shorts..."
              className="flex-1 min-h-[42px] rounded-xl momi-input px-4 text-sm"
            />
            <button
              type="submit"
              className="mc-btn-copper min-h-[42px] px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
            >
              Search
            </button>
          </form>
        </div>
      )}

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
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-2xl bg-[#1E1B18] border border-[#E9DDD2]/25 text-[#FFFDFB] text-xs font-semibold shadow-[0_12px_28px_-8px_rgba(30,27,24,0.45)] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#F8B42E] shrink-0" />
          <span className="truncate">{toastMsg}</span>
        </div>
      )}

      {/* Responsive Cinematic Home Canvas */}
      <main className="max-w-6xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6">
        <div className="flex items-start justify-center gap-8">
          {/* Primary Cinematic Social Column */}
          <div className="flex-1 min-w-0 max-w-2xl space-y-6">
            {/* 0. Charming Formal Studio Welcome (for signed-in creators & their uploads) */}
            {currentUser && (() => {
              const hour = new Date().getHours();
              const salutation =
                hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
              const displayName = (currentUser.name || currentUser.username || 'Creator').trim();
              const firstName = displayName.split(/\s+/)[0] || displayName;
              const currentUid = currentUser.id || '';
              const currentHandle = (currentUser.username || '').toLowerCase();

              const ownPosts = landscapePosts.filter(
                p =>
                  (currentUid && p.userId === currentUid) ||
                  (currentHandle && p.username.toLowerCase() === currentHandle)
              );
              const hasUploads = ownPosts.length > 0;
              const customCoverSrc = currentUser.bannerUrl
                ? sanitizeMediaSrc(currentUser.bannerUrl, '')
                : hasUploads && ownPosts[0].mediaType === 'image'
                ? sanitizeMediaSrc(ownPosts[0].mediaUrl, '')
                : hasUploads && ownPosts[0].thumbnailUrl && !ownPosts[0].thumbnailUrl.includes('poster_cinema_horizon.jpg')
                ? sanitizeMediaSrc(ownPosts[0].thumbnailUrl, '')
                : '';
              const usingCustomCover = Boolean(showOwnBanner && customCoverSrc);
              const backdropSrc = usingCustomCover ? customCoverSrc : dailyBanner.artworkUrl;
              const focalClass = usingCustomCover ? 'object-top' : dailyBanner.focalClass;

              const openMyStudio = () =>
                onOpenStudio({
                  id: currentUser.id,
                  userId: currentUser.id,
                  username: currentUser.username,
                  name: displayName,
                  avatar: currentUser.avatar,
                  coverUrl: currentUser.bannerUrl,
                  bio: currentUser.bio,
                  isVerified: currentUser.isVerified,
                });

              return (
                <section
                  aria-label="Welcome to your studio"
                  className="momi-card relative rounded-3xl overflow-hidden border border-[#E9DDD2]"
                >
                  {/* Uncropped wide hero frame preserving upper half of banner artwork */}
                  <div className="relative aspect-[16/9] sm:aspect-[16/7] min-h-[180px] sm:min-h-[224px] max-h-[300px] w-full overflow-hidden border-b border-[#E9DDD2] bg-[#1E1B18]">
                    <img
                      src={backdropSrc}
                      alt={usingCustomCover ? `${displayName} studio cover` : dailyBanner.dayLabel}
                      className={`w-full h-full object-cover transition-opacity duration-500 ${focalClass}`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/68 via-black/18 to-black/10" />
                    <div className="absolute inset-x-4 sm:inset-x-5 bottom-3 flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-label text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F8B42E] drop-shadow">
                          {usingCustomCover ? 'Creator Studio Cover' : `${dailyBanner.kicker} · Daily Edition`}
                        </p>
                        <p className="text-xs sm:text-sm font-medium text-white/95 line-clamp-1 drop-shadow">
                          {usingCustomCover ? displayName : dailyBanner.dayLabel}
                        </p>
                      </div>
                      {customCoverSrc && (
                        <button
                          type="button"
                          onClick={() => setShowOwnBanner(v => !v)}
                          className="min-h-[34px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-[11px] font-bold whitespace-nowrap shrink-0 transition"
                        >
                          {usingCustomCover ? 'Daily Art' : 'My Cover'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-5 sm:p-6 space-y-4">
                    {/* Formal Salutation + 24h Rotating Greeting Note */}
                    <div className="space-y-1.5">
                      <p className="font-label text-[11px] font-semibold uppercase tracking-[0.14em] text-[#BA1D2F]">
                        Welcome back to your studio
                      </p>
                      <h1 className="font-display text-2xl sm:text-[28px] font-bold momi-text leading-tight text-balance">
                        {salutation}, {firstName}.
                      </h1>
                      <p className="text-xs sm:text-sm momi-muted leading-relaxed">
                        {dailyBanner.note}
                      </p>
                    </div>

                    {/* Studio Identity + Quiet Real Stats + 3D Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t momi-border">
                      <button
                        type="button"
                        onClick={openMyStudio}
                        className="flex items-center gap-3 min-w-0 text-left group"
                      >
                        <StudioAvatar
                          src={currentUser.avatar}
                          name={displayName}
                          className="w-12 h-12 rounded-full border-2 border-[#E9DDD2] shrink-0 group-hover:scale-105 transition-transform"
                          textClassName="text-sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-base font-bold momi-text truncate group-hover:underline">
                              {displayName}
                            </span>
                            <VerifiedBadge isVerified={currentUser.isVerified} mode="icon" />
                          </div>
                          <p className="text-[11px] momi-muted truncate font-mono-tabular">
                            <span>@{currentUser.username}</span>
                            {currentUser.followersCount > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{formatCompactCount(currentUser.followersCount)} followers</span>
                              </>
                            )}
                            {hasUploads && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>
                                  {ownPosts.length} {ownPosts.length === 1 ? 'upload' : 'uploads'}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={openMyStudio}
                          className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] active:shadow-[0_1px_0_#D6C3B1] text-xs font-bold whitespace-nowrap transition"
                        >
                          Open Studio
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resetCreateForm();
                            setIsCreateOpen(true);
                          }}
                          className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                        >
                          <UploadCloud className="w-4 h-4" />
                          <span>Upload Video</span>
                        </button>
                      </div>
                    </div>

                    {/* Recent Uploads Preview Strip (only when creator has uploads) */}
                    {hasUploads && (
                      <div className="space-y-2.5 pt-3 border-t momi-border">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-label font-semibold uppercase tracking-[0.1em] momi-muted">
                            Your Recent Uploads
                          </span>
                          <button
                            type="button"
                            onClick={openMyStudio}
                            className="font-semibold text-[#BA1D2F] hover:underline"
                          >
                            View Studio
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-2.5">
                          {ownPosts.slice(0, 3).map(post => {
                            const thumb =
                              post.mediaType === 'image'
                                ? post.mediaUrl
                                : post.thumbnailUrl && !post.thumbnailUrl.includes('poster_cinema_horizon.jpg')
                                ? post.thumbnailUrl
                                : '';
                            return (
                              <button
                                key={post.id}
                                type="button"
                                onClick={() => {
                                  if (post.mediaType === 'video') setPlayingPostId(post.id);
                                  const el = document.getElementById('home-feed');
                                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }}
                                className="relative aspect-[16/10] rounded-2xl overflow-hidden bg-black border border-[#E9DDD2] group text-left"
                              >
                                {post.mediaType === 'video' && !thumb ? (
                                  <video
                                    src={sanitizeMediaSrc(post.mediaUrl, '')}
                                    muted
                                    playsInline
                                    preload="metadata"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                ) : (
                                  <img
                                    src={sanitizeMediaSrc(thumb, '/media/posters/poster_cinema_horizon.jpg')}
                                    alt={post.caption || post.studioName}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                )}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                                <span className="absolute bottom-1.5 left-2 right-2 text-[10px] font-medium text-white/95 truncate drop-shadow flex items-center gap-1">
                                  {post.mediaType === 'video' && (
                                    <Play className="w-2.5 h-2.5 fill-white shrink-0" />
                                  )}
                                  <span className="truncate">{post.caption || post.viewsLabel}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              );
            })()}

            {/* Live Now Strip (hidden when LIVE_ENABLED is false) */}
            {FEATURES.LIVE_ENABLED && onOpenLive && (
              <LiveNowStrip
                onOpenLive={onOpenLive}
              />
            )}

            {/* Mobile-first Creator Profile & Credits Wallet Cards (Desktop displays these in right sidebar) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:hidden">
              {(() => {
                const currentUid = currentUser?.id || '';
                const currentHandle = (currentUser?.username || '').toLowerCase();
                const ownUploadsCount = currentUser
                  ? landscapePosts.filter(
                      p =>
                        (currentUid && p.userId === currentUid) ||
                        (currentHandle && p.username.toLowerCase() === currentHandle)
                    ).length
                  : 0;
                const openMyStudio = () => {
                  if (!currentUser) {
                    onOpenAuth();
                    return;
                  }
                  onOpenStudio({
                    id: currentUser.id,
                    userId: currentUser.id,
                    username: currentUser.username,
                    name: currentUser.name || currentUser.username,
                    avatar: currentUser.avatar,
                    coverUrl: currentUser.bannerUrl,
                    bio: currentUser.bio,
                    isVerified: currentUser.isVerified,
                  });
                };

                return (
                  <>
                    {/* Creator Profile Card */}
                    <section className="momi-card rounded-3xl border border-[#E9DDD2] p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label text-[10px] font-semibold uppercase tracking-[0.14em] momi-muted">
                          Creator Profile
                        </span>
                        {currentUser?.isVerified && (
                          <VerifiedBadge isVerified={currentUser.isVerified} mode="icon" />
                        )}
                      </div>

                      {currentUser ? (
                        <>
                          <div className="flex items-center gap-3 min-w-0">
                            <StudioAvatar
                              src={currentUser.avatar}
                              name={currentUser.name || currentUser.username}
                              className="w-12 h-12 rounded-full border-2 border-[#E9DDD2] shrink-0"
                              textClassName="text-sm"
                            />
                            <div className="min-w-0">
                              <h2 className="font-display text-base font-bold momi-text truncate">
                                {currentUser.name || currentUser.username}
                              </h2>
                              <p className="font-mono-tabular text-[11px] momi-muted truncate">
                                @{currentUser.username}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 py-2.5 border-y momi-border text-center">
                            <div>
                              <p className="font-mono-tabular text-sm font-bold momi-text">
                                {formatCompactCount(currentUser.followersCount || 0)}
                              </p>
                              <p className="font-label text-[9px] uppercase tracking-wider momi-muted">
                                Followers
                              </p>
                            </div>
                            <div>
                              <p className="font-mono-tabular text-sm font-bold momi-text">
                                {formatCompactCount(currentUser.followingCount || 0)}
                              </p>
                              <p className="font-label text-[9px] uppercase tracking-wider momi-muted">
                                Following
                              </p>
                            </div>
                            <div>
                              <p className="font-mono-tabular text-sm font-bold momi-text">
                                {formatCompactCount(ownUploadsCount)}
                              </p>
                              <p className="font-label text-[9px] uppercase tracking-wider momi-muted">
                                Videos
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={openMyStudio}
                            className="w-full min-h-[40px] rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] active:shadow-[0_1px_0_#D6C3B1] text-xs font-bold transition"
                          >
                            View Studio
                          </button>
                        </>
                      ) : (
                        <>
                          <div className="space-y-1">
                            <h2 className="font-display text-lg font-bold momi-text">
                              Start Your Studio
                            </h2>
                            <p className="text-xs momi-muted leading-relaxed">
                              Sign in to upload videos, track followers, and customize your channel.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={onOpenAuth}
                            className="w-full min-h-[42px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                          >
                            <UploadCloud className="w-4 h-4" />
                            <span>Sign In &amp; Upload Video</span>
                          </button>
                        </>
                      )}
                    </section>

                    {/* Credits / Wallet Card */}
                    <section className="momi-card rounded-3xl border border-[#E9DDD2] p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-[10px] font-semibold uppercase tracking-[0.14em] momi-muted">
                            Credits Wallet
                          </span>
                          <span className="w-8 h-8 rounded-xl bg-[#F8B42E]/20 border border-[#D68907]/30 flex items-center justify-center">
                            <Wallet className="w-4 h-4 text-[#9E6200]" />
                          </span>
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="font-display text-3xl font-bold momi-text font-mono-tabular">
                            {currentUser ? formatCompactCount(currentUser.coins || 0) : '—'}
                          </span>
                          <span className="font-label text-[11px] font-semibold uppercase tracking-wider text-[#9E6200]">
                            Credits
                          </span>
                        </div>
                        <p className="text-xs momi-muted">
                          {currentUser
                            ? 'Available balance for Marketplace items and creator perks.'
                            : 'Sign in to view your creator credits and wallet balance.'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            onOpenAuth();
                            return;
                          }
                          if (onOpenMarket) {
                            onOpenMarket();
                            return;
                          }
                          openMyStudio();
                        }}
                        className="w-full min-h-[42px] rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_4px_0_#9E6200] active:translate-y-[3px] active:shadow-[0_1px_0_#9E6200] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        <Coins className="w-4 h-4" />
                        <span>{currentUser ? (onOpenMarket ? 'Open Wallet & Market' : 'Manage Credits') : 'Sign In for Wallet'}</span>
                      </button>
                    </section>
                  </>
                );
              })()}
            </div>

            {/* 1. 24h Vibes (Stories Strip) */}
            <section
              aria-label="Vibes"
              className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1"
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
                    {/* Create Vibe */}
                    <button
                      type="button"
                      onClick={openCreateVibeModal}
                      className="relative w-[92px] h-[140px] shrink-0 rounded-2xl overflow-hidden momi-card border border-[#E9DDD2] flex flex-col text-center group active:scale-[0.98] transition"
                    >
                      <div className="relative h-[94px] w-full overflow-hidden bg-[#F1E5D8]">
                        {currentUser?.avatar && !currentUser.avatar.includes('momiroot_custom_logo') ? (
                          <img
                            src={sanitizeMediaSrc(currentUser.avatar, '')}
                            alt={currentUser.name || 'Add Vibe'}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <StudioAvatar
                              src={currentUser?.avatar}
                              name={currentUser?.name || currentUser?.username || 'MC'}
                              className="w-11 h-11 rounded-full border border-[#D6C3B1]"
                              textClassName="text-sm"
                            />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/25 to-transparent" />
                      </div>
                      <span className="absolute top-[79px] left-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white border-2 border-white flex items-center justify-center shadow-sm">
                        <Plus className="w-3.5 h-3.5 stroke-[2.8]" />
                      </span>
                      <div className="flex-1 w-full pt-3 px-1 flex items-center justify-center">
                        <span className="text-[11px] font-semibold momi-text leading-tight">
                          Add Vibe
                        </span>
                      </div>
                    </button>

                    {/* Your Vibe (only shown when user has an active vibe) */}
                    {ownVibe && (
                      <button
                        type="button"
                        onClick={() => openVibeFullscreen(ownVibe)}
                        className="relative w-[92px] h-[140px] shrink-0 rounded-2xl overflow-hidden border border-[#eab97c]/65 bg-black text-left group active:scale-[0.98] transition"
                      >
                        {ownVibe.mediaType === 'video' ? (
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
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/20" />
                        <div className="absolute top-2 left-2 w-8 h-8 rounded-full p-0.5 bg-gradient-to-tr from-[#9e5d24] via-[#eab97c] to-[#0d8b63]">
                          <StudioAvatar
                            src={ownVibe.avatar || currentUser?.avatar}
                            name={ownVibe.studioName || currentUser?.name || 'You'}
                            className="w-full h-full rounded-full border border-[#160c11]"
                            textClassName="text-[10px]"
                          />
                        </div>
                        <p className="absolute bottom-2 left-2 right-2 text-[11px] font-bold text-white truncate drop-shadow">
                          Your Vibe
                        </p>
                      </button>
                    )}

                    {/* Other Creators' Active 24h Vibes */}
                    {otherVibes.map(vibe => (
                      <button
                        key={vibe.id}
                        type="button"
                        onClick={() => openVibeFullscreen(vibe)}
                        className="relative w-[92px] h-[140px] shrink-0 rounded-2xl overflow-hidden border border-[#d89756]/35 bg-black text-left group active:scale-[0.98] transition"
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
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/20" />
                        <div className="absolute top-2 left-2 w-8 h-8 rounded-full p-0.5 bg-gradient-to-tr from-[#9e5d24] via-[#eab97c] to-[#0d8b63]">
                          <StudioAvatar
                            src={vibe.avatar}
                            name={vibe.studioName}
                            className="w-full h-full rounded-full border border-[#160c11]"
                            textClassName="text-[10px]"
                          />
                        </div>
                        <p className="absolute bottom-2 left-2 right-2 text-[11px] font-bold text-white leading-tight line-clamp-2 drop-shadow">
                          {vibe.studioName}
                        </p>
                      </button>
                    ))}
                  </>
                );
              })()}
            </section>

            {/* 2. One Cinematic Spotlight Hero */}
            {(() => {
              const featuredPost = landscapePosts[0] || null;
              if (featuredPost) {
                const heroImg =
                  featuredPost.mediaType === 'image'
                    ? featuredPost.mediaUrl
                    : featuredPost.thumbnailUrl && !featuredPost.thumbnailUrl.includes('poster_cinema_horizon.jpg')
                    ? featuredPost.thumbnailUrl
                    : '/media/posters/poster_cinema_horizon.jpg';

                return (
                  <section
                    aria-label="Featured"
                    className="relative aspect-[16/9] w-full rounded-3xl overflow-hidden bg-black group shadow-[0_14px_34px_-12px_rgba(30,27,24,0.28)] border border-[#E9DDD2]"
                  >
                    {featuredPost.mediaType === 'video' &&
                    (!featuredPost.thumbnailUrl ||
                      featuredPost.thumbnailUrl.includes('poster_cinema_horizon.jpg')) ? (
                      <video
                        src={sanitizeMediaSrc(featuredPost.mediaUrl, '')}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    ) : (
                      <img
                        src={sanitizeMediaSrc(heroImg, '/media/posters/poster_cinema_horizon.jpg')}
                        alt={featuredPost.caption || featuredPost.studioName}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/15" />

                    <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1.5 min-w-0 max-w-md">
                        <p className="font-label text-[11px] font-medium text-[#F8B42E] flex items-center gap-1.5 truncate uppercase tracking-wider">
                          <span>Featured</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{featuredPost.studioName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{featuredPost.viewsLabel} views</span>
                        </p>
                        <h1 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug line-clamp-2 text-balance">
                          {featuredPost.caption || `${featuredPost.studioName} Spotlight`}
                        </h1>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (featuredPost.mediaType === 'video') {
                            setPlayingPostId(featuredPost.id);
                          }
                          const el = document.getElementById('home-feed');
                          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="min-h-[44px] px-5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>{featuredPost.mediaType === 'video' ? 'Watch Now' : 'View Post'}</span>
                      </button>
                    </div>
                  </section>
                );
              }

              // Calm cinematic showcase rotating every 24 hours when no posts have been uploaded yet
              return (
                <section
                  aria-label="Welcome to MoMi"
                  className="relative aspect-[16/9] sm:aspect-[16/8] min-h-[220px] max-h-[380px] w-full rounded-3xl overflow-hidden bg-[#1E1B18] shadow-[0_14px_34px_-12px_rgba(30,27,24,0.28)] border border-[#E9DDD2]"
                >
                  <img
                    src={dailyBanner.artworkUrl}
                    alt={dailyBanner.dayLabel}
                    className={`w-full h-full object-cover ${dailyBanner.focalClass}`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/38 to-black/10" />
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="space-y-1.5 max-w-md">
                      <p className="font-label text-[11px] font-medium text-[#F8B42E] uppercase tracking-wider">
                        {dailyBanner.kicker}
                      </p>
                      <h1 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight text-balance">
                        {dailyBanner.visitorHeadline}
                      </h1>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {FEATURES.SHORTS_ENABLED && onOpenShorts ? (
                        <button
                          type="button"
                          onClick={() => onOpenShorts()}
                          className="min-h-[44px] px-5 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_4px_0_#9E6200] active:translate-y-[3px] active:shadow-[0_1px_0_#9E6200] text-xs font-bold flex items-center gap-2 whitespace-nowrap transition"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          <span>Watch Shorts</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenExplore()}
                          className="min-h-[44px] px-5 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_4px_0_#9E6200] active:translate-y-[3px] active:shadow-[0_1px_0_#9E6200] text-xs font-bold flex items-center gap-2 whitespace-nowrap transition"
                        >
                          <Search className="w-4 h-4" />
                          <span>Explore</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            onOpenAuth();
                            return;
                          }
                          resetCreateForm();
                          setIsCreateOpen(true);
                        }}
                        className="min-h-[44px] px-4 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                      >
                        <UploadCloud className="w-4 h-4" />
                        <span>Upload Video</span>
                      </button>
                    </div>
                  </div>
                </section>
              );
            })()}

            {/* 3. Simple Feed Filter Bar */}
            <div
              id="home-feed"
              className="flex items-center justify-between gap-3 border-b momi-border pb-3 scroll-mt-20"
            >
              <div className="flex items-center gap-1.5 p-1 rounded-2xl momi-surface border momi-border">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'videos', label: 'Videos' },
                    { id: 'photos', label: 'Photos' },
                  ] as const
                ).map(tab => {
                  const active = feedFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFeedFilter(tab.id)}
                      className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                        active
                          ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px]'
                          : 'momi-muted hover:momi-text'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onOpenExplore()}
                className="text-xs font-semibold text-[#BA1D2F] hover:underline flex items-center gap-0.5 whitespace-nowrap"
              >
                <span>Explore</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 4. Clean Social Feed + Cinematic Shorts Strip */}
            {(() => {
              const filteredPosts =
                feedFilter === 'videos'
                  ? landscapePosts.filter(p => p.mediaType === 'video')
                  : feedFilter === 'photos'
                  ? landscapePosts.filter(p => p.mediaType === 'image')
                  : landscapePosts;

              return (
                <div className="space-y-6">
                  {loadingFeed && landscapePosts.length === 0 ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-xs momi-muted">
                      <Loader2 className="w-5 h-5 animate-spin momi-gold" />
                      <span>Loading feed...</span>
                    </div>
                  ) : filteredPosts.length === 0 ? (
                    <div className="momi-card rounded-3xl p-8 text-center space-y-3 border border-[#E9DDD2]">
                      <p className="font-display text-lg font-bold momi-text">
                        {feedFilter === 'all'
                          ? 'No posts yet'
                          : `No ${feedFilter} uploaded yet`}
                      </p>
                      <p className="text-xs momi-muted max-w-sm mx-auto">
                        Posts and videos shared by creators appear here automatically.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            onOpenAuth();
                            return;
                          }
                          resetCreateForm();
                          setIsCreateOpen(true);
                        }}
                        className="inline-flex min-h-[42px] px-5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold items-center gap-2 transition"
                      >
                        <UploadCloud className="w-4 h-4" />
                        <span>Upload Video</span>
                      </button>
                    </div>
                  ) : (
                    filteredPosts.slice(0, 2).map(post => renderLandscapeCard(post))
                  )}

                  {/* Vertical Cinematic Shorts Strip (hidden when SHORTS_ENABLED is false) */}
                  {FEATURES.SHORTS_ENABLED && onOpenShorts && shortsShelf.length > 0 && (
                    <section aria-label="Shorts" className="space-y-3 pt-1">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-base font-bold momi-text flex items-center gap-2">
                          <Film className="w-4 h-4 text-[#BA1D2F]" />
                          <span>Shorts</span>
                        </h2>
                        <button
                          type="button"
                          onClick={() => onOpenShorts()}
                          className="text-xs font-semibold text-[#BA1D2F] hover:underline flex items-center gap-0.5"
                        >
                          <span>See All</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
                        {shortsShelf.map(item => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onOpenShorts(item.id)}
                            className="relative w-[150px] sm:w-[172px] shrink-0 aspect-[9/14] rounded-3xl overflow-hidden border border-[#E9DDD2] bg-black text-left group shadow-sm"
                          >
                            <img
                              src={sanitizeMediaSrc(item.thumbUrl, '/media/posters/poster_academy_studio.jpg')}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />
                            <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-0.5">
                              <p className="text-xs font-bold text-white line-clamp-2 leading-snug drop-shadow">
                                {item.title}
                              </p>
                              <p className="text-[11px] font-mono-tabular text-white/80 flex items-center gap-1">
                                <Play className="w-2.5 h-2.5 fill-white" />
                                <span>{item.viewsLabel}</span>
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Mobile-only Suggested Creators (desktop shows in right sidebar) */}
                  {suggestedStudios.length > 0 && (
                    <section aria-label="Creators to follow" className="lg:hidden space-y-3 pt-1">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-base font-bold momi-text">
                          Creators to Follow
                        </h2>
                        <button
                          type="button"
                          onClick={() => onOpenExplore()}
                          className="text-xs font-semibold momi-gold hover:underline"
                        >
                          See All
                        </button>
                      </div>
                      <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
                        {suggestedStudios.map(studio => {
                          const isFollowing = Boolean(followedStudios[studio.id]);
                          return (
                            <div
                              key={studio.id}
                              className="momi-card w-[148px] shrink-0 rounded-3xl border border-[#E9DDD2] p-3.5 flex flex-col items-center text-center justify-between gap-2.5"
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
                                  className="w-12 h-12 rounded-full border-2 border-[#E9DDD2]"
                                  textClassName="text-sm"
                                />
                                <div className="flex items-center justify-center gap-1 max-w-full">
                                  <span className="text-xs font-bold momi-text truncate">
                                    {studio.name}
                                  </span>
                                  <VerifiedBadge isVerified={studio.isVerified} mode="icon" />
                                </div>
                                <p className="text-[11px] momi-muted truncate w-full">
                                  {studio.category}
                                </p>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleFollowStudio(studio.id, studio.name, studio.userId)}
                                className={`w-full min-h-[36px] py-1 rounded-xl text-xs font-bold whitespace-nowrap transition active:translate-y-[3px] ${
                                  isFollowing
                                    ? 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1]'
                                    : 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F]'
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

                  {/* Remaining Feed Posts */}
                  {filteredPosts.length > 2 && (
                    <div className="space-y-6">
                      {filteredPosts.slice(2).map(post => renderLandscapeCard(post))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Desktop Right Sidebar: Creator Profile, Credits Wallet, Suggested Creators, Discover */}
          <aside className="hidden lg:flex flex-col gap-5 w-80 shrink-0 sticky top-20 self-start">
            {(() => {
              const currentUid = currentUser?.id || '';
              const currentHandle = (currentUser?.username || '').toLowerCase();
              const ownUploadsCount = currentUser
                ? landscapePosts.filter(
                    p =>
                      (currentUid && p.userId === currentUid) ||
                      (currentHandle && p.username.toLowerCase() === currentHandle)
                  ).length
                : 0;
              const openMyStudio = () => {
                if (!currentUser) {
                  onOpenAuth();
                  return;
                }
                onOpenStudio({
                  id: currentUser.id,
                  userId: currentUser.id,
                  username: currentUser.username,
                  name: currentUser.name || currentUser.username,
                  avatar: currentUser.avatar,
                  coverUrl: currentUser.bannerUrl,
                  bio: currentUser.bio,
                  isVerified: currentUser.isVerified,
                });
              };

              return (
                <>
                  {/* Creator Profile Card */}
                  <section className="momi-card rounded-3xl border border-[#E9DDD2] p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-[10px] font-semibold uppercase tracking-[0.14em] momi-muted">
                        Creator Profile
                      </span>
                      {currentUser?.isVerified && (
                        <VerifiedBadge isVerified={currentUser.isVerified} mode="icon" />
                      )}
                    </div>

                    {currentUser ? (
                      <>
                        <button
                          type="button"
                          onClick={openMyStudio}
                          className="flex items-center gap-3 min-w-0 text-left group w-full"
                        >
                          <StudioAvatar
                            src={currentUser.avatar}
                            name={currentUser.name || currentUser.username}
                            className="w-14 h-14 rounded-full border-2 border-[#E9DDD2] shrink-0 group-hover:scale-105 transition-transform"
                            textClassName="text-base"
                          />
                          <div className="min-w-0">
                            <h2 className="font-display text-lg font-bold momi-text truncate group-hover:underline">
                              {currentUser.name || currentUser.username}
                            </h2>
                            <p className="font-mono-tabular text-[11px] momi-muted truncate">
                              @{currentUser.username}
                            </p>
                          </div>
                        </button>

                        <div className="grid grid-cols-3 gap-2 py-3 border-y momi-border text-center">
                          <div>
                            <p className="font-mono-tabular text-base font-bold momi-text">
                              {formatCompactCount(currentUser.followersCount || 0)}
                            </p>
                            <p className="font-label text-[9px] uppercase tracking-wider momi-muted">
                              Followers
                            </p>
                          </div>
                          <div>
                            <p className="font-mono-tabular text-base font-bold momi-text">
                              {formatCompactCount(currentUser.followingCount || 0)}
                            </p>
                            <p className="font-label text-[9px] uppercase tracking-wider momi-muted">
                              Following
                            </p>
                          </div>
                          <div>
                            <p className="font-mono-tabular text-base font-bold momi-text">
                              {formatCompactCount(ownUploadsCount)}
                            </p>
                            <p className="font-label text-[9px] uppercase tracking-wider momi-muted">
                              Videos
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={openMyStudio}
                            className="min-h-[40px] rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] active:shadow-[0_1px_0_#D6C3B1] text-xs font-bold transition"
                          >
                            View Studio
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              resetCreateForm();
                              setIsCreateOpen(true);
                            }}
                            className="min-h-[40px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold flex items-center justify-center gap-1 transition"
                          >
                            <UploadCloud className="w-3.5 h-3.5" />
                            <span>Upload</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="space-y-1.5">
                          <h2 className="font-display text-lg font-bold momi-text">
                            Welcome, Creator
                          </h2>
                          <p className="text-xs momi-muted leading-relaxed">
                            Sign in to launch your studio, upload videos, and connect with followers.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenAuth}
                          className="w-full min-h-[42px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <UploadCloud className="w-4 h-4" />
                          <span>Sign In &amp; Upload Video</span>
                        </button>
                      </>
                    )}
                  </section>

                  {/* Credits / Wallet Card */}
                  <section className="momi-card rounded-3xl border border-[#E9DDD2] p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-[10px] font-semibold uppercase tracking-[0.14em] momi-muted">
                        Credits Wallet
                      </span>
                      <span className="w-8 h-8 rounded-xl bg-[#F8B42E]/20 border border-[#D68907]/30 flex items-center justify-center">
                        <Wallet className="w-4 h-4 text-[#9E6200]" />
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-display text-3xl font-bold momi-text font-mono-tabular">
                          {currentUser ? formatCompactCount(currentUser.coins || 0) : '—'}
                        </span>
                        <span className="font-label text-[11px] font-semibold uppercase tracking-wider text-[#9E6200]">
                          Credits
                        </span>
                      </div>
                      <p className="text-xs momi-muted">
                        {currentUser
                          ? 'Your balance for Marketplace items and studio perks.'
                          : 'Sign in to check your credits balance and rewards.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onOpenAuth();
                          return;
                        }
                        if (onOpenMarket) {
                          onOpenMarket();
                          return;
                        }
                        openMyStudio();
                      }}
                      className="w-full min-h-[42px] rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_4px_0_#9E6200] active:translate-y-[3px] active:shadow-[0_1px_0_#9E6200] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <Coins className="w-4 h-4" />
                      <span>{currentUser ? (onOpenMarket ? 'Open Wallet & Market' : 'Manage Credits') : 'Sign In for Wallet'}</span>
                    </button>
                  </section>
                </>
              );
            })()}

            {/* Creators to Follow */}
            {suggestedStudios.length > 0 && (
              <section className="momi-card rounded-3xl border border-[#E9DDD2] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold momi-text">
                    Creators to Follow
                  </h2>
                  <button
                    type="button"
                    onClick={() => onOpenExplore()}
                    className="text-xs font-semibold text-[#BA1D2F] hover:underline"
                  >
                    See All
                  </button>
                </div>
                <div className="divide-y divide-[#E9DDD2]">
                  {suggestedStudios.slice(0, 5).map(studio => {
                    const isFollowing = Boolean(followedStudios[studio.id]);
                    return (
                      <div key={studio.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5">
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
                          className="flex items-center gap-2.5 min-w-0 text-left group"
                        >
                          <StudioAvatar
                            src={studio.avatar}
                            name={studio.name}
                            className="w-10 h-10 rounded-full border border-[#E9DDD2] shrink-0"
                            textClassName="text-xs"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-bold momi-text truncate group-hover:underline">
                                {studio.name}
                              </span>
                              <VerifiedBadge isVerified={studio.isVerified} mode="icon" />
                            </div>
                            <p className="text-[11px] momi-muted truncate font-mono-tabular">
                              {studio.category} · {studio.audienceLabel}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleFollowStudio(studio.id, studio.name, studio.userId)}
                          className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 transition active:translate-y-[3px] ${
                            isFollowing
                              ? 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1]'
                              : 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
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

            {/* Simple Quick Links */}
            <section className="momi-card rounded-3xl border border-[#E9DDD2] p-5 space-y-1">
              <h2 className="font-display text-base font-bold momi-text px-1 pb-2">
                Discover
              </h2>
              {FEATURES.SHORTS_ENABLED && onOpenShorts && (
                <button
                  type="button"
                  onClick={() => onOpenShorts()}
                  className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-xl text-xs font-semibold momi-text hover:bg-[#F6F1EC] transition"
                >
                  <span className="flex items-center gap-2.5">
                    <Film className="w-4 h-4 text-[#BA1D2F]" />
                    <span>Watch Shorts</span>
                  </span>
                  <ChevronRight className="w-4 h-4 momi-muted" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenExplore()}
                className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-xl text-xs font-semibold momi-text hover:bg-[#F6F1EC] transition"
              >
                <span className="flex items-center gap-2.5">
                  <Search className="w-4 h-4 text-[#BA1D2F]" />
                  <span>Explore Creators</span>
                </span>
                <ChevronRight className="w-4 h-4 momi-muted" />
              </button>
              {FEATURES.MESSENGER_ENABLED && onOpenMessenger && (
                <button
                  type="button"
                  onClick={onOpenMessenger}
                  className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-xl text-xs font-semibold momi-text hover:bg-[#F6F1EC] transition"
                >
                  <span className="flex items-center gap-2.5">
                    <MessageCircle className="w-4 h-4 text-[#BA1D2F]" />
                    <span>Open Chat</span>
                  </span>
                  <ChevronRight className="w-4 h-4 momi-muted" />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenProfile}
                className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-xl text-xs font-semibold momi-text hover:bg-[#F6F1EC] transition"
              >
                <span className="flex items-center gap-2.5">
                  <Star className="w-4 h-4 text-[#BA1D2F]" />
                  <span>My Profile</span>
                </span>
                <ChevronRight className="w-4 h-4 momi-muted" />
              </button>
              {FEATURES.MARKET_ENABLED && onOpenMarket && (
                <button
                  type="button"
                  onClick={onOpenMarket}
                  className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-xl text-xs font-semibold momi-text hover:bg-[#F6F1EC] transition"
                >
                  <span className="flex items-center gap-2.5">
                    <ShoppingBag className="w-4 h-4 text-[#BA1D2F]" />
                    <span>Marketplace</span>
                  </span>
                  <ChevronRight className="w-4 h-4 momi-muted" />
                </button>
              )}
              {FEATURES.JAN13_ENABLED && onOpenJanuary13 && (
                <button
                  type="button"
                  onClick={onOpenJanuary13}
                  className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-xl text-xs font-semibold momi-text hover:bg-[#F6F1EC] transition"
                >
                  <span className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 text-[#BA1D2F]" />
                    <span>Jan 13 Launch</span>
                  </span>
                  <ChevronRight className="w-4 h-4 momi-muted" />
                </button>
              )}
            </section>

            <p className="font-label text-[10px] uppercase tracking-wider momi-muted px-2">
              MoMi · Share moments that last
            </p>
          </aside>
        </div>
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
              {activeVibe.mediaType === 'video' ? (() => {
                const vibeMediaSrc = sanitizeMediaSrc(activeVibe.mediaUrl, '');
                const activeVibeFx = parseEffectsFromMediaUrl(vibeMediaSrc);
                const activeVibeFilter = parseFilterFromMediaUrl(vibeMediaSrc);
                const effectiveVibeSpeed = vibeSpeedOverrides[activeVibe.id] ?? activeVibeFx.speed;
                return (
                  <>
                    <video
                      ref={activeVibeVideoRef}
                      src={vibeMediaSrc}
                      crossOrigin={activeVibeFx.chromaKey ? 'anonymous' : undefined}
                      autoPlay
                      loop
                      playsInline
                      onLoadedMetadata={e => {
                        e.currentTarget.playbackRate = effectiveVibeSpeed;
                      }}
                      onPlay={e => {
                        if (e.currentTarget.playbackRate !== effectiveVibeSpeed) {
                          e.currentTarget.playbackRate = effectiveVibeSpeed;
                        }
                      }}
                      style={
                        activeVibeFilter ? { filter: activeVibeFilter.cssFilter } : undefined
                      }
                      className="w-full h-full object-cover"
                    />
                    {activeVibeFx.chromaKey && (
                      <ChromaKeyCanvasOverlay
                        videoRef={activeVibeVideoRef}
                        chromaKey={activeVibeFx.chromaKey}
                        filterPreset={activeVibeFilter?.preset}
                        filterIntensity={activeVibeFilter?.intensity ?? 100}
                        className="absolute inset-0 pointer-events-none object-cover"
                      />
                    )}
                  </>
                );
              })() : (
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
                      text: activeVibe.caption || `Check out @${activeVibe.username}'s Vibe on MoMi`,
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

                {activeVibe.mediaType === 'video' && (() => {
                  const baseVibeSpeed = parseEffectsFromMediaUrl(activeVibe.mediaUrl).speed;
                  const currentVibeSpeed = vibeSpeedOverrides[activeVibe.id] ?? baseVibeSpeed;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const nextSpeed = cycleSlowMoSpeed(currentVibeSpeed);
                        setVibeSpeedOverrides(prev => ({ ...prev, [activeVibe.id]: nextSpeed }));
                        if (activeVibeVideoRef.current) {
                          activeVibeVideoRef.current.playbackRate = nextSpeed;
                        }
                      }}
                      aria-label={`Playback speed ${formatSpeedLabel(currentVibeSpeed)}. Tap to change`}
                      title="Cycle Slow-Mo Speed"
                      className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
                    >
                      <span
                        className={`w-10 h-10 rounded-full border backdrop-blur-md flex flex-col items-center justify-center leading-none ${
                          currentVibeSpeed !== 1
                            ? 'mc-btn-copper border-[#f6d4a0]'
                            : 'bg-black/55 border-white/20 text-white'
                        }`}
                      >
                        <Gauge className="w-3.5 h-3.5 mb-0.5" />
                        <span className="text-[9px] font-mono font-bold tabular-nums">
                          {formatSpeedLabel(currentVibeSpeed)}
                        </span>
                      </span>
                    </button>
                  );
                })()}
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
                    {activeComments.length === 0 ? (
                      <div className="py-6 text-center text-xs momi-muted">
                        No replies yet — start the conversation.
                      </div>
                    ) : (
                      activeComments.map(c => (
                        <div key={c.id} className="momi-surface rounded-2xl border momi-border p-3 text-xs space-y-0.5">
                          <span className="font-label text-[10px] font-bold text-[#BA1D2F]">@{c.author}</span>
                          <p className="momi-text leading-relaxed">{c.text}</p>
                        </div>
                      ))
                    )}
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
          className="fixed inset-0 z-50 bg-[#1E1B18]/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Comments"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-t-3xl sm:rounded-3xl border border-[#E9DDD2] p-5 space-y-4 max-h-[80dvh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b momi-border pb-3">
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold momi-text">Comments</h3>
                <p className="font-label text-[10px] uppercase tracking-wider momi-muted truncate">
                  {commentPost.studioName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCommentPost(null)}
                aria-label="Close comments"
                className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center text-[#1E1B18] transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 py-1">
              {commentsList.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-1.5">
                  <MessageCircle className="w-7 h-7 momi-muted mx-auto opacity-60" />
                  <p className="text-sm font-semibold momi-text">No comments yet</p>
                  <p className="text-xs momi-muted">Be the first to leave a kind note.</p>
                </div>
              ) : (
                commentsList.map(c => (
                  <div key={c.id} className="momi-surface rounded-2xl border momi-border p-3 text-xs space-y-1">
                    <span className="font-label text-[10px] font-bold text-[#BA1D2F]">@{c.author}</span>
                    <p className="momi-text leading-relaxed">{c.text}</p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-3 border-t momi-border">
              <input
                type="text"
                value={commentInput}
                onChange={e => setCommentInput(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 min-h-[42px] rounded-xl momi-input px-3.5 text-sm"
              />
              <button
                type="submit"
                disabled={!commentInput.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold whitespace-nowrap disabled:opacity-45 transition"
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
            className="fixed inset-0 z-50 bg-[#1E1B18]/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={isVibeMode ? 'Post 24h Vibe' : 'Upload to Studio'}
              onPointerDown={e => e.stopPropagation()}
              onTouchStart={e => e.stopPropagation()}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md max-h-[94dvh] overflow-y-auto momi-modal rounded-t-3xl sm:rounded-3xl border border-[#E9DDD2] p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-3 border-b momi-border pb-3">
                <div>
                  <span className="font-label text-[10px] font-semibold uppercase tracking-[0.14em] text-[#BA1D2F]">
                    {isVibeMode ? '24-Hour Story' : 'Creator Studio'}
                  </span>
                  <h2 className="font-display text-xl font-bold momi-text">
                    {isVibeMode ? 'Post 24h Vibe' : 'Upload to Studio'}
                  </h2>
                  <p className="text-xs momi-muted mt-0.5">
                    {isVibeMode
                      ? 'Visible for 24 hours in Vibes'
                      : 'Choose 1 or more photos or videos — uploads automatically'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={queueRunning || uploading}
                  onPointerDown={e => e.stopPropagation()}
                  onTouchStart={e => e.stopPropagation()}
                  onClick={handleCloseCreateModal}
                  aria-label="Close upload dialog"
                  className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center text-[#1E1B18] disabled:opacity-40 transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {uploadDoneLabel ? (
                <div className="py-6 px-3 text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-600 border-2 border-emerald-200 flex items-center justify-center text-white shadow-lg">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-2xl font-bold momi-text">Published</h3>
                    <p className="text-xs momi-muted">
                      Live in <span className="font-bold text-[#BA1D2F]">{uploadDoneLabel}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseCreateModal}
                    className="w-full min-h-[46px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-sm font-bold transition"
                  >
                    Done
                  </button>
                </div>
              ) : isVibeMode ? (
                <>
                  {uploadError && (
                    <div className="p-3 rounded-xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/25 text-[#7B0D1B] text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#BA1D2F]" />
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
                          <>
                            <video
                              ref={uploadVideoRef}
                              src={previewUrl}
                              muted
                              playsInline
                              controls
                              onLoadedMetadata={e => {
                                e.currentTarget.playbackRate = vibeSpeed;
                              }}
                              className="w-full h-full object-contain bg-black"
                            />
                            {vibeChromaKey.enabled && (
                              <ChromaKeyCanvasOverlay
                                videoRef={uploadVideoRef}
                                chromaKey={vibeChromaKey}
                                eyedropperActive={vibeEyedropperActive}
                                onPickColor={hex => {
                                  setVibeChromaKey(prev => ({
                                    ...prev,
                                    enabled: true,
                                    keyColor: hex,
                                  }));
                                  setVibeEyedropperActive(false);
                                }}
                                className="absolute inset-0 object-contain"
                              />
                            )}
                          </>
                        ) : (
                          <img
                            src={
                              vibeChromaKey.enabled && vibeImageChromaPreviewUrl
                                ? vibeImageChromaPreviewUrl
                                : previewUrl
                            }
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

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block cursor-pointer">
                        <input
                          type="file"
                          accept={MEDIA_FILE_ACCEPT}
                          onChange={handlePickMedia}
                          className="hidden"
                        />
                        <div className="w-full min-h-[44px] rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] px-3 py-2.5 flex items-center justify-center gap-1.5 text-xs font-bold transition">
                          <UploadCloud className="w-4 h-4 text-[#BA1D2F] shrink-0" />
                          <span className="truncate">
                            {selectedFile ? 'Change Media' : 'Pick Media'}
                          </span>
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={() => setIsVibeRecorderOpen(true)}
                        className="w-full min-h-[44px] rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] px-3 py-2.5 flex items-center justify-center gap-1.5 text-xs font-bold transition"
                      >
                        <Video className="w-4 h-4 text-[#BA1D2F] shrink-0" />
                        <span className="truncate">Record with FX</span>
                      </button>
                    </div>

                    {FEATURES.LIVE_ENABLED && onOpenLive && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreateOpen(false);
                          onOpenLive(undefined, true);
                        }}
                        className="w-full min-h-[44px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] px-3 py-2.5 flex items-center justify-center gap-2 text-xs font-bold transition"
                      >
                        <Radio className="w-4 h-4 shrink-0" />
                        <span>Go Live · Beauty, Scary & Funny FX</span>
                      </button>
                    )}

                    {mediaType && (
                      <VideoEffectsPanel
                        mediaType={mediaType}
                        durationSeconds={detectedDuration}
                        speed={vibeSpeed}
                        chromaKey={vibeChromaKey}
                        eyedropperActive={vibeEyedropperActive}
                        baking={vibeBaking}
                        bakeProgress={vibeBakeProgress}
                        onChangeSpeed={nextSpeed => {
                          setVibeSpeed(nextSpeed);
                          if (uploadVideoRef.current) {
                            uploadVideoRef.current.playbackRate = nextSpeed;
                          }
                        }}
                        onChangeChromaKey={setVibeChromaKey}
                        onToggleEyedropper={
                          mediaType === 'video'
                            ? () => setVibeEyedropperActive(prev => !prev)
                            : undefined
                        }
                        onBakeVideo={
                          mediaType === 'video'
                            ? () => void handleBakeVibeEffects()
                            : undefined
                        }
                        compact
                      />
                    )}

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
                        <div className="flex items-center justify-between text-xs font-bold text-[#BA1D2F]">
                          <span>Uploading...</span>
                          <span className="font-mono-tabular">{uploadProgress}%</span>
                        </div>
                        <div className="h-2.5 rounded-full bg-[#E9DDD2] overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#BA1D2F] via-[#D68907] to-[#F8B42E] transition-all duration-300"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={uploading || inspectingMedia || !selectedFile}
                      className="w-full min-h-[48px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-45 transition"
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
                    <div className="p-3 rounded-xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/25 text-[#7B0D1B] text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#BA1D2F]" />
                      <span>{uploadError}</span>
                    </div>
                  )}

                  {queueSummaryLabel && (
                    <div className="p-3 rounded-xl bg-[#F8B42E]/18 border border-[#D68907]/35 text-[#3A2200] text-xs font-medium">
                      {queueSummaryLabel}
                    </div>
                  )}

                  <form onSubmit={e => void runUploadQueue(e)} className="space-y-3.5">
                    {totalQueueCount === 0 ? (
                      <label className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#F6F1EC] border-2 border-dashed border-[#D6C3B1] flex flex-col items-center justify-center gap-2 text-center p-5 cursor-pointer hover:bg-[#F1E5D8] transition">
                        <input
                          type="file"
                          accept={MEDIA_FILE_ACCEPT}
                          multiple
                          onChange={handlePickMultipleMedia}
                          className="hidden"
                        />
                        <span className="w-12 h-12 rounded-2xl bg-white border border-[#E9DDD2] shadow-sm flex items-center justify-center">
                          <UploadCloud className="w-6 h-6 text-[#BA1D2F]" />
                        </span>
                        <span className="text-sm font-bold momi-text">
                          Tap to choose photo(s) or video(s)
                        </span>
                        <span className="text-[11px] momi-muted">
                          All video formats supported · Up to {MAX_VIDEO_SIZE_LABEL}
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
                          <div className="rounded-xl px-3.5 py-2.5 border border-[#E9DDD2] bg-[#F6F1EC] flex items-center justify-between gap-2 text-xs">
                            <span className="font-label text-[10px] uppercase tracking-wider momi-muted font-semibold">
                              Auto-detected
                            </span>
                            <span className="font-bold text-[#BA1D2F]">{singleAutoDest.label}</span>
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
                            <div className="h-2.5 rounded-full bg-[#E9DDD2] overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#BA1D2F] via-[#D68907] to-[#F8B42E] transition-all duration-300"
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
                          <div className="w-full min-h-[42px] rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-bold transition">
                            <UploadCloud className="w-4 h-4 text-[#BA1D2F]" />
                            <span>{totalQueueCount === 0 ? 'Choose Files' : 'Add More Files'}</span>
                          </div>
                        </label>
                        {totalQueueCount > 0 && (
                          <button
                            type="button"
                            onClick={resetCreateForm}
                            className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-xs font-bold transition"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={queueRunning || inspectingMedia || queuedReadyCount === 0}
                      className="w-full min-h-[48px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-45 transition"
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

      {/* Vibes FX Recorder Modal (Slow-Mo + Live Chroma Key) */}
      <ShortsRecorderModal
        isOpen={isVibeRecorderOpen}
        titleLabel="Vibes Recorder"
        onClose={() => setIsVibeRecorderOpen(false)}
        onUseRecordedVideo={file => {
          void handleUseRecordedVibe(file);
        }}
      />
    </div>
  );
};
