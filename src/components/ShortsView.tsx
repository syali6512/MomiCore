import React, { useEffect, useState, useRef, useCallback } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { supabaseService, isOwnerEmail } from '../services/supabaseService';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import {
  fetchStudioFollows,
  toggleStudioFollowPersisted,
  fetchTargetComments,
  postTargetComment,
  syncPioneerAutoVerification,
  getCachedFollowedStudios,
} from '../services/socialPersistence';
import { sanitizeMediaSrc } from '../utils/safeUrl';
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
import { VerifiedBadge } from './VerifiedBadge';
import { MomiLogo } from './MomiLogo';
import { AppSwitcherButton } from './AppSwitcherButton';
import { StudioAvatar, StudioCover } from './StudioMedia';
import { VideoThumbnailPicker } from './VideoThumbnailPicker';
import {
  UploadQueueItem,
  UploadQueueList,
  createQueueItem,
  revokeQueueItemUrls,
} from './UploadQueueList';
import { ShortsRecorderModal } from './shorts/ShortsRecorderModal';
import { BeautyCamModal } from './shorts/BeautyCamModal';
import { UploadFilterPanel } from './shorts/UploadFilterPanel';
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
import {
  appendFilterToMediaUrl,
  buildCssFilterString,
  getFilterById,
  getFilterOverlayProps,
  parseFilterFromMediaUrl,
} from './shorts/videoFilters';
import { bakeFilterIntoImageFile } from './shorts/beautyCamEngine';
import { publishStudioPhoto } from '../utils/publishStudioPhoto';
import { splitCaptionWithHashtags } from '../utils/hashtags';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  Heart,
  MessageCircle,
  Search,
  Share2,
  Volume2,
  VolumeX,
  Plus,
  Play,
  Film,
  Image as ImageIcon,
  X,
  UploadCloud,
  Loader2,
  ChevronUp,
  ChevronDown,
  Edit3,
  Camera,
  CheckCircle2,
  AlertCircle,
  User as UserIcon,
  Clock,
  Sparkles,
  Gauge,
} from 'lucide-react';

export interface ShortsProfile {
  id: string;
  userId: string;
  username: string;
  name: string;
  avatar: string;
  coverUrl: string;
  category: string;
  bio: string;
  isVerified: boolean;
  updatedAt?: string;
}

export interface ShortItem {
  id: string;
  userId: string;
  profileId: string;
  mediaType: 'video' | 'image';
  mediaUrl: string;
  thumbnailUrl?: string;
  caption: string;
  category: string;
  durationSeconds: number;
  likesCount: number;
  isLiked?: boolean;
  createdAt: string;
  author: ShortsProfile;
}

export interface ShortsLongVideoItem {
  id: string;
  userId: string;
  profileId: string;
  title: string;
  caption: string;
  category: string;
  videoUrl: string;
  thumbnailUrl: string;
  durationSeconds: number;
  likesCount: number;
  createdAt: string;
  author: ShortsProfile;
}

interface ShortsViewProps {
  currentUser: User | null;
  initialShortId?: string | null;
  unreadNotificationsCount?: number;
  onClearInitialShortId?: () => void;
  onRequireAuth: () => void;
  onBackToLanding: () => void;
  onSearchTag?: (tag: string) => void;
  onOpenNotifications?: () => void;
  onUpdateUser?: (user: User) => void;
  openUploadNonce?: number;
  openProfileNonce?: number;
  closeProfileNonce?: number;
  onProfileVisibilityChange?: (isOpen: boolean) => void;
}

function formatDurationMMSS(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

async function getValidAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  } catch {
    return null;
  }
}

async function uploadBinaryToShortsServer(
  blobOrFile: Blob,
  mimeType: string,
  _accessToken: string
): Promise<{ mediaUrl: string; mediaType: 'image' | 'video' }> {
  const ext = mimeType.includes('video') ? 'mp4' : mimeType.includes('png') ? 'png' : 'jpg';
  const fileName = `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const filePath = `uploads/${fileName}`;

  if (isSupabaseConfigured) {
    const { error } = await supabase.storage.from('shorts').upload(filePath, blobOrFile, {
      contentType: mimeType || 'application/octet-stream',
      upsert: true,
    });
    if (!error) {
      const { data: publicData } = supabase.storage.from('shorts').getPublicUrl(filePath);
      if (publicData?.publicUrl) {
        return {
          mediaUrl: publicData.publicUrl,
          mediaType: mimeType.includes('video') ? 'video' : 'image',
        };
      }
    }
  }

  // Fallback to server upload proxy if storage public URL fails
  const res = await fetch('/api/shorts/upload-media', {
    method: 'POST',
    headers: {
      'Content-Type': mimeType || 'application/octet-stream',
      Authorization: `Bearer ${_accessToken}`,
    },
    body: blobOrFile,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || 'Failed to upload media file.');
  }
  return {
    mediaUrl: payload.mediaUrl,
    mediaType: payload.mediaType,
  };
}

export const ShortsView: React.FC<ShortsViewProps> = ({
  currentUser,
  initialShortId = null,
  unreadNotificationsCount = 0,
  onClearInitialShortId,
  onRequireAuth,
  onBackToLanding,
  onSearchTag,
  onOpenNotifications,
  onUpdateUser,
  openUploadNonce = 0,
  openProfileNonce = 0,
  closeProfileNonce = 0,
  onProfileVisibilityChange,
}) => {
  const [shorts, setShorts] = useState<ShortItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [pausedIds, setPausedIds] = useState<Record<string, boolean>>({});
  const [landscapeShortIds, setLandscapeShortIds] = useState<Record<string, boolean>>({});
  const [bufferingShortIds, setBufferingShortIds] = useState<Record<string, boolean>>({});
  const [errorShortIds, setErrorShortIds] = useState<Record<string, boolean>>({});
  const [likeAnimKeys, setLikeAnimKeys] = useState<Record<string, number>>({});
  const [heartBursts, setHeartBursts] = useState<
    Array<{
      key: number;
      shortId: string;
      x: number;
      y: number;
      tilt: number;
      particles: Array<{
        id: number;
        dx: number;
        dy: number;
        rot: number;
        size: number;
        delay: number;
        tone: 'rose' | 'copper' | 'blush';
      }>;
    }>
  >([]);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [showUploadSuccessAnim, setShowUploadSuccessAnim] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem('momicore_saved_shorts');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [followedCreators, setFollowedCreators] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem('momicore_followed_studios');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [commentItem, setCommentItem] = useState<ShortItem | null>(null);
  const [commentList, setCommentList] = useState<Array<{ id: string; author: string; text: string }>>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [feedMode, setFeedMode] = useState<'foryou' | 'following' | 'trending'>('foryou');

  // Upload, Recorder & Beauty Cam state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isRecorderOpen, setIsRecorderOpen] = useState(false);
  const [isBeautyCamOpen, setIsBeautyCamOpen] = useState(false);
  const [beautyTargetQueueId, setBeautyTargetQueueId] = useState<string | null>(null);
  const [beautyInitialFile, setBeautyInitialFile] = useState<File | null>(null);
  const [isComparingUploadFilter, setIsComparingUploadFilter] = useState(false);
  const [isEffectsEyedropperActive, setIsEffectsEyedropperActive] = useState(false);
  const [bakingUploadFx, setBakingUploadFx] = useState(false);
  const [bakeUploadProgress, setBakeUploadProgress] = useState(0);
  const [uploadImageChromaPreviewUrl, setUploadImageChromaPreviewUrl] = useState('');
  const [shortSpeedOverrides, setShortSpeedOverrides] = useState<Record<string, SlowMoSpeed>>({});
  const [recordedFilterBadge, setRecordedFilterBadge] = useState('');
  const [pendingUploadAfterLogin, setPendingUploadAfterLogin] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState('');
  const [detectedMediaType, setDetectedMediaType] = useState<'image' | 'video' | null>(null);
  const [detectedDuration, setDetectedDuration] = useState(0);
  const [detectedOrientation, setDetectedOrientation] = useState<DetectedOrientation | null>(null);
  const [detectedDims, setDetectedDims] = useState<{ w: number; h: number } | null>(null);
  const [thumbnailBlob, setThumbnailBlob] = useState<Blob | null>(null);
  const [autoThumbPreviewUrl, setAutoThumbPreviewUrl] = useState('');
  const [customThumbBlob, setCustomThumbBlob] = useState<Blob | null>(null);
  const [customThumbPreviewUrl, setCustomThumbPreviewUrl] = useState('');
  const [inspectingFile, setInspectingFile] = useState(false);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadDoneLabel, setUploadDoneLabel] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [queueRunning, setQueueRunning] = useState(false);
  const [queueSummaryLabel, setQueueSummaryLabel] = useState<string | null>(null);
  const uploadQueueRef = useRef<UploadQueueItem[]>([]);
  uploadQueueRef.current = uploadQueue;

  // Profile overlay & Edit modal state
  const [profileLoading, setProfileLoading] = useState(false);
  const [activeProfile, setActiveProfile] = useState<ShortsProfile | null>(null);
  const [profileShorts, setProfileShorts] = useState<ShortItem[]>([]);
  const [profileLongVideos, setProfileLongVideos] = useState<ShortsLongVideoItem[]>([]);
  const [profileTab, setProfileTab] = useState<'shorts' | 'long'>('shorts');
  const [playingLongVideo, setPlayingLongVideo] = useState<ShortsLongVideoItem | null>(null);

  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatarPreview, setEditAvatarPreview] = useState('');
  const [editAvatarFile, setEditAvatarFile] = useState<File | null>(null);
  const [editCoverPreview, setEditCoverPreview] = useState('');
  const [editCoverFile, setEditCoverFile] = useState<File | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editError, setEditError] = useState('');

  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const videoRefObjs = useRef<Record<string, React.MutableRefObject<HTMLVideoElement | null>>>({});
  const getVideoRefObj = useCallback((id: string) => {
    if (!videoRefObjs.current[id]) {
      videoRefObjs.current[id] = { current: null };
    }
    return videoRefObjs.current[id];
  }, []);
  const uploadVideoRef = useRef<HTMLVideoElement | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ shortId: string; time: number } | null>(null);
  const lastHandledUploadNonceRef = useRef(0);
  const visitorIdRef = useRef<string>(getOrCreateVisitorId());

  const showToast = useCallback((type: 'success' | 'info' | 'error', text: string) => {
    setToastMsg({ type, text });
    window.setTimeout(() => {
      setToastMsg(prev => (prev?.text === text ? null : prev));
    }, 3600);
  }, []);

  const loadShortsFeed = useCallback(async () => {
    setFeedError(null);
    const followsSnapshot = await fetchStudioFollows(visitorIdRef.current);
    setFollowedCreators(followsSnapshot.followedMap);

    if (!isSupabaseConfigured) {
      setShorts([]);
      setFeedError('Supabase is not configured. Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
      setLoadingFeed(false);
      return;
    }

    try {
      const [postsRes, studiosRes, profilesRes, likesRes] = await Promise.all([
        supabase
          .from('posts')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('studios')
          .select('*')
          .limit(100),
        supabase
          .from('profiles')
          .select('id, username, name, avatar, banner_url, bio, is_verified'),
        supabase
          .from('post_likes')
          .select('post_id')
          .eq('visitor_key', visitorIdRef.current),
      ]);

      if (postsRes.error) {
        setShorts([]);
        setFeedError(postsRes.error.message || 'Could not load posts from Supabase.');
        return;
      }

      const videoCountsByUser = new Map<string, number>();
      for (const r of postsRes.data || []) {
        const uid = String(r.user_id || '');
        const cat = String(r.category || '').toLowerCase();
        if (uid && r.media_type === 'video' && !cat.startsWith('vibe')) {
          videoCountsByUser.set(uid, (videoCountsByUser.get(uid) || 0) + 1);
        }
      }

      const studioByKey = new Map<string, any>();
      if (!studiosRes.error && Array.isArray(studiosRes.data)) {
        for (const st of studiosRes.data) {
          const keys = [st?.user_id, st?.owner_id, st?.profile_id, st?.id, st?.username, st?.handle];
          for (const k of keys) {
            if (k) studioByKey.set(String(k), st);
          }
        }
      }

      const profileById = new Map<string, any>();
      for (const prof of profilesRes.data || []) {
        if (prof?.id) profileById.set(String(prof.id), prof);
      }

      const likedSet = new Set<string>(
        !likesRes.error && Array.isArray(likesRes.data)
          ? likesRes.data.map((row: any) => String(row.post_id))
          : []
      );

      const mapped: ShortItem[] = (postsRes.data || [])
        .filter((row: any) =>
          classifyPostRowKind({
            media_type: row.media_type,
            category: row.category,
            duration_seconds: row.duration_seconds,
          }) === 'short'
        )
        .map((row: any) => {
          const uid = String(row.user_id || '');
          const prof = profileById.get(uid);
          const studio =
            studioByKey.get(uid) ||
            studioByKey.get(String(row.profile_id || '')) ||
            studioByKey.get(String(row.author_username || ''));
          const identity = resolveCreatorIdentity({
            studio,
            profile: prof,
            post: row,
            currentUser,
            ownerUserId: uid,
          });
          const authorName = identity.studioName;
          const authorUsername = identity.username;
          const authorAvatar =
            studio?.avatar ||
            studio?.avatar_url ||
            studio?.dp_url ||
            prof?.avatar ||
            '';
          const authorCover =
            studio?.cover_url ||
            studio?.banner_url ||
            prof?.banner_url ||
            row.author_cover ||
            '';
          const authorBio = studio?.bio || prof?.bio || row.author_bio || 'MomiCore Studio';
          const authorVerified = Boolean(
            studio?.is_verified ||
              prof?.is_verified ||
              row.author_is_verified ||
              (uid && (videoCountsByUser.get(uid) || 0) >= 5)
          );

          return {
            id: String(row.id),
            userId: uid,
            profileId: String(row.profile_id || uid),
            mediaType: row.media_type === 'video' ? 'video' : 'image',
            mediaUrl: String(row.media_url || ''),
            thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : undefined,
            caption: String(row.caption || ''),
            category: String(row.category || 'General'),
            durationSeconds: Number(row.duration_seconds || 0),
            likesCount: Number(row.likes_count || 0),
            isLiked: likedSet.has(String(row.id)),
            createdAt: String(row.created_at || new Date().toISOString()),
            author: {
              id: uid,
              userId: uid,
              username: authorUsername,
              name: authorName,
              avatar: authorAvatar,
              coverUrl: authorCover,
              category: String(row.category || 'General'),
              bio: authorBio,
              isVerified: authorVerified,
            },
          };
        });

      setShorts(mapped);
    } catch (err: any) {
      setShorts([]);
      setFeedError(err?.message || 'Could not load posts from Supabase.');
    } finally {
      setLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    void loadShortsFeed();
  }, [loadShortsFeed]);

  useEffect(() => {
    if (!initialShortId || shorts.length === 0) return;
    const targetIdx = shorts.findIndex(s => s.id === initialShortId);
    if (targetIdx >= 0) {
      setActiveIndex(targetIdx);
      window.setTimeout(() => {
        const el = slideRefs.current[targetIdx];
        if (el) el.scrollIntoView({ behavior: 'auto', block: 'start' });
      }, 60);
    }
    onClearInitialShortId?.();
  }, [initialShortId, shorts, onClearInitialShortId]);

  // If user tapped Upload while logged out and then signed in, open Upload sheet automatically
  useEffect(() => {
    if (currentUser && pendingUploadAfterLogin) {
      setPendingUploadAfterLogin(false);
      setIsUploadOpen(true);
    }
  }, [currentUser, pendingUploadAfterLogin]);

  // Respond to bottom navigation bar Upload (+), Profile, and Shorts reset triggers
  useEffect(() => {
    if (openUploadNonce <= 0) {
      lastHandledUploadNonceRef.current = 0;
      return;
    }
    if (openUploadNonce === lastHandledUploadNonceRef.current) return;
    lastHandledUploadNonceRef.current = openUploadNonce;
    setActiveProfile(null);
    if (!currentUser) {
      setPendingUploadAfterLogin(true);
      onRequireAuth();
    } else {
      setUploadError('');
      setIsUploadOpen(true);
    }
  }, [openUploadNonce, currentUser, onRequireAuth]);

  useEffect(() => {
    if (openProfileNonce <= 0) return;
    setIsUploadOpen(false);
    if (!currentUser) {
      onRequireAuth();
    } else {
      void openProfile(currentUser.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openProfileNonce]);

  useEffect(() => {
    if (closeProfileNonce <= 0) return;
    setActiveProfile(null);
    setIsUploadOpen(false);
  }, [closeProfileNonce]);

  useEffect(() => {
    onProfileVisibilityChange?.(Boolean(activeProfile || profileLoading));
  }, [activeProfile, profileLoading, onProfileVisibilityChange]);

  // Cleanup preview ObjectURL
  useEffect(() => {
    return () => {
      if (filePreviewUrl && filePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(filePreviewUrl);
      }
    };
  }, [filePreviewUrl]);

  // Track visible reel with IntersectionObserver
  useEffect(() => {
    const root = feedContainerRef.current;
    if (!root || shorts.length === 0) return;

    const observer = new IntersectionObserver(
      entries => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && entry.intersectionRatio >= bestRatio) {
            const idxAttr = entry.target.getAttribute('data-index');
            const idx = idxAttr !== null ? Number(idxAttr) : -1;
            if (idx >= 0 && idx < shorts.length) {
              bestIdx = idx;
              bestRatio = entry.intersectionRatio;
            }
          }
        }
        if (bestIdx >= 0) {
          setActiveIndex(bestIdx);
        }
      },
      { root, threshold: [0.5, 0.75, 0.95] }
    );

    shorts.forEach((_, idx) => {
      const el = slideRefs.current[idx];
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [shorts]);

  // Autoplay active video, pause others, sync mute state & Slow-Mo speed
  useEffect(() => {
    shorts.forEach((item, idx) => {
      if (item.mediaType !== 'video') return;
      const vid = videoRefs.current[item.id];
      if (!vid) return;
      vid.muted = isMuted;
      const parsedFx = parseEffectsFromMediaUrl(item.mediaUrl);
      const effectiveSpeed = shortSpeedOverrides[item.id] ?? parsedFx.speed;
      if (vid.playbackRate !== effectiveSpeed) {
        vid.playbackRate = effectiveSpeed;
      }
      if ('preservesPitch' in vid) {
        (vid as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = true;
      }
      const isManuallyPaused = Boolean(pausedIds[item.id]);
      if (idx === activeIndex && !isManuallyPaused && !isUploadOpen && !isRecorderOpen && !isBeautyCamOpen && !activeProfile) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    });
  }, [activeIndex, shorts, isMuted, pausedIds, isUploadOpen, isRecorderOpen, isBeautyCamOpen, activeProfile, shortSpeedOverrides]);

  // Keep single-item upload preview video playbackRate in sync with Slow-Mo setting
  const singleQueueSpeed = uploadQueue.length === 1 ? (uploadQueue[0].playbackSpeed ?? 1) : 1;
  useEffect(() => {
    const vid = uploadVideoRef.current;
    if (!vid) return;
    vid.playbackRate = singleQueueSpeed;
    if ('preservesPitch' in vid) {
      (vid as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = true;
    }
  }, [singleQueueSpeed, uploadQueue.length, isUploadOpen]);

  // Live pixel-accurate preview when Chroma Key is enabled on a queued photo upload
  const singlePreviewImageItem =
    uploadQueue.length === 1 && uploadQueue[0].mediaType === 'image' ? uploadQueue[0] : null;
  useEffect(() => {
    const item = singlePreviewImageItem;
    if (!item || !item.chromaKey?.enabled) {
      setUploadImageChromaPreviewUrl(prev => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return '';
      });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const baked = await bakeChromaKeyIntoImageFile(item.file, item.chromaKey!);
        if (cancelled) return;
        const url = URL.createObjectURL(baked);
        setUploadImageChromaPreviewUrl(prev => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return url;
        });
      } catch {
        // Keep original preview on error
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [singlePreviewImageItem?.id, singlePreviewImageItem?.file, singlePreviewImageItem?.chromaKey]);

  const scrollToSlide = useCallback(
    (targetIndex: number) => {
      const clamped = Math.max(0, Math.min(shorts.length - 1, targetIndex));
      const el = slideRefs.current[clamped];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [shorts.length]
  );

  // Desktop ArrowUp/ArrowDown keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isUploadOpen || isRecorderOpen || isBeautyCamOpen || activeProfile || isEditProfileOpen || playingLongVideo) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToSlide(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToSlide(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, isUploadOpen, isRecorderOpen, isBeautyCamOpen, activeProfile, isEditProfileOpen, playingLongVideo, scrollToSlide]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  const handleTogglePlay = (shortId: string) => {
    setPausedIds(prev => ({ ...prev, [shortId]: !prev[shortId] }));
  };

  const triggerHeartPopAnimation = useCallback((shortId: string) => {
    setLikeAnimKeys(prev => ({ ...prev, [shortId]: (prev[shortId] || 0) + 1 }));
  }, []);

  const spawnFloatingHeartBurst = useCallback((shortId: string, x: number, y: number) => {
    const key = Date.now() + Math.random();
    const tilt = Math.round((Math.random() - 0.5) * 24);
    const tones: Array<'rose' | 'copper' | 'blush'> = ['rose', 'copper', 'blush'];
    const baseVectors = [
      { dx: -76, dy: -68, size: 18, delay: 0 },
      { dx: -44, dy: -118, size: 24, delay: 35 },
      { dx: -14, dy: -136, size: 16, delay: 70 },
      { dx: 20, dy: -130, size: 22, delay: 20 },
      { dx: 56, dy: -108, size: 26, delay: 55 },
      { dx: 82, dy: -64, size: 17, delay: 90 },
      { dx: -62, dy: -32, size: 15, delay: 110 },
      { dx: 64, dy: -26, size: 15, delay: 125 },
      { dx: 0, dy: -92, size: 20, delay: 45 },
    ];
    const particles = baseVectors.map((v, idx) => ({
      id: idx,
      dx: v.dx + Math.round((Math.random() - 0.5) * 18),
      dy: v.dy + Math.round((Math.random() - 0.5) * 18),
      rot: Math.round((Math.random() - 0.5) * 44),
      size: v.size,
      delay: v.delay,
      tone: tones[idx % tones.length],
    }));

    setHeartBursts(prev => [...prev.slice(-5), { key, shortId, x, y, tilt, particles }]);
    window.setTimeout(() => {
      setHeartBursts(prev => prev.filter(b => b.key !== key));
    }, 1050);
  }, []);

  const handleToggleLike = async (shortId: string, forceLikeOnly = false) => {
    const current = shorts.find(s => s.id === shortId);
    if (!current) return;

    if (forceLikeOnly && current.isLiked) {
      triggerHeartPopAnimation(shortId);
      return;
    }

    const nextLiked = forceLikeOnly ? true : !current.isLiked;
    if (nextLiked) {
      triggerHeartPopAnimation(shortId);
    }

    // Optimistic UI update
    setShorts(prev =>
      prev.map(s => {
        if (s.id !== shortId) return s;
        return {
          ...s,
          isLiked: nextLiked,
          likesCount: Math.max(0, s.likesCount + (nextLiked ? 1 : -1)),
        };
      })
    );
    try {
      if (isSupabaseConfigured) {
        const { data, error } = await supabase.rpc('toggle_post_like', {
          p_post_id: shortId,
          p_visitor_key: visitorIdRef.current,
        });
        const row = Array.isArray(data) ? data[0] : data;
        if (!error && row) {
          setShorts(prev =>
            prev.map(s =>
              s.id === shortId
                ? { ...s, isLiked: Boolean(row.is_liked), likesCount: Number(row.likes_count) }
                : s
            )
          );
          return;
        }
      }
    } catch {
      // Ignore RPC failures if table/RPC not yet provisioned
    }
  };

  const handleMediaTap = (e: React.MouseEvent<HTMLDivElement>, item: ShortItem) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(36, Math.min(rect.width - 36, e.clientX - rect.left));
    const y = Math.max(48, Math.min(rect.height - 64, e.clientY - rect.top));
    const now = Date.now();
    const last = lastTapRef.current;

    if (last && last.shortId === item.id && now - last.time < 290) {
      e.preventDefault();
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = null;
      spawnFloatingHeartBurst(item.id, x, y);
      void handleToggleLike(item.id, true);
      return;
    }

    lastTapRef.current = { shortId: item.id, time: now };
    if (item.mediaType === 'video') {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
      tapTimerRef.current = window.setTimeout(() => {
        tapTimerRef.current = null;
        handleTogglePlay(item.id);
      }, 240);
    }
  };

  const handleUploadButtonPress = () => {
    if (!currentUser) {
      setPendingUploadAfterLogin(true);
      onRequireAuth();
      return;
    }
    setUploadError('');
    setIsUploadOpen(true);
  };

  useEffect(() => {
    return () => {
      if (filePreviewUrl && filePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(filePreviewUrl);
      }
    };
  }, [filePreviewUrl]);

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
      setInspectingFile(true);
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
              error: err?.message || 'Unable to inspect selected file.',
            });
          }
        }
      } finally {
        setInspectingFile(false);
      }
    },
    [updateQueueItem]
  );

  const resetUploadForm = () => {
    uploadQueueRef.current.forEach(revokeQueueItemUrls);
    setUploadQueue([]);
    setQueueRunning(false);
    setQueueSummaryLabel(null);
    setSelectedFile(null);
    setFilePreviewUrl('');
    setDetectedMediaType(null);
    setDetectedDuration(0);
    setDetectedOrientation(null);
    setDetectedDims(null);
    setThumbnailBlob(null);
    setAutoThumbPreviewUrl('');
    setCustomThumbBlob(null);
    setCustomThumbPreviewUrl('');
    setRecordedFilterBadge('');
    setCaption('');
    setUploadError('');
    setUploadProgress(0);
    setUploadDoneLabel(null);
  };

  const handleOpenRecorder = () => {
    setIsUploadOpen(false);
    setIsRecorderOpen(true);
  };

  const handleOpenBeautyCam = (queueItem?: UploadQueueItem) => {
    if (queueItem) {
      setBeautyTargetQueueId(queueItem.id);
      setBeautyInitialFile(queueItem.file);
    } else {
      setBeautyTargetQueueId(null);
      setBeautyInitialFile(null);
    }
    setIsUploadOpen(false);
    setIsBeautyCamOpen(true);
  };

  const handleUseBeautyPhoto = async (file: File, label: string) => {
    setIsBeautyCamOpen(false);
    setUploadError('');
    setUploadDoneLabel(null);
    setQueueSummaryLabel(null);
    const targetId = beautyTargetQueueId;
    setBeautyTargetQueueId(null);
    setBeautyInitialFile(null);
    setIsUploadOpen(true);

    if (targetId) {
      const existing = uploadQueueRef.current.find(i => i.id === targetId);
      if (existing) revokeQueueItemUrls(existing);
      const replacement = createQueueItem(file, label);
      setUploadQueue(prev => prev.map(i => (i.id === targetId ? replacement : i)));
      await inspectQueuedItemsSequentially([replacement]);
      return;
    }

    const created = createQueueItem(file, label);
    setUploadQueue(prev => [...prev, created]);
    await inspectQueuedItemsSequentially([created]);
  };

  const handlePublishBeautyPhoto = async (file: File, label: string): Promise<boolean> => {
    if (!currentUser) {
      setIsBeautyCamOpen(false);
      setBeautyTargetQueueId(null);
      setBeautyInitialFile(null);
      const created = createQueueItem(file, label);
      setUploadQueue(prev => [...prev, created]);
      void inspectQueuedItemsSequentially([created]);
      setPendingUploadAfterLogin(true);
      showToast('success', 'Sign in to publish your photo to Studio.');
      onRequireAuth();
      return false;
    }

    await publishStudioPhoto(file, currentUser, label);
    await loadShortsFeed();
    showToast('success', 'Published to Studio Posts!');
    window.setTimeout(() => {
      setIsBeautyCamOpen(false);
      setBeautyTargetQueueId(null);
      setBeautyInitialFile(null);
    }, 750);
    return true;
  };

  const handleUseRecordedVideo = async (file: File, filterName: string) => {
    setIsRecorderOpen(false);
    setUploadError('');
    setUploadDoneLabel(null);
    setQueueSummaryLabel(null);
    setIsUploadOpen(true);
    const created = createQueueItem(file, filterName);
    setUploadQueue(prev => [...prev, created]);
    await inspectQueuedItemsSequentially([created]);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
    showToast('success', 'Thumbnail captured from current frame');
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

  const handleBakeQueueEffects = async (itemId: string) => {
    const target = uploadQueueRef.current.find(i => i.id === itemId);
    if (!target || target.mediaType !== 'video') return;
    const speed = target.playbackSpeed ?? 1;
    const chroma = target.chromaKey ?? DEFAULT_CHROMA_KEY;
    const filterId = target.filterId || 'original';
    if (speed === 1 && !chroma.enabled && filterId === 'original') return;

    setUploadError('');
    setBakingUploadFx(true);
    setBakeUploadProgress(5);
    try {
      const bakedFile = await renderVideoWithEffectsToFile(target.file, {
        speed,
        chromaKey: chroma,
        filterId,
        filterIntensity: target.filterIntensity ?? 100,
        onProgress: pct => setBakeUploadProgress(pct),
      });
      const nextPreviewUrl = URL.createObjectURL(bakedFile);
      if (target.previewUrl && target.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      const nextDuration =
        target.durationSeconds > 0 ? Math.round((target.durationSeconds / speed) * 10) / 10 : 0;
      const labels: string[] = [];
      if (speed !== 1) labels.push(`${speed}x Slow-Mo`);
      if (chroma.enabled) labels.push('Chroma Key');
      if (filterId !== 'original') labels.push(getFilterById(filterId).name);
      updateQueueItem(itemId, {
        file: bakedFile,
        previewUrl: nextPreviewUrl,
        durationSeconds: nextDuration,
        // Reset live FX flags so upload does not double-apply baked effects
        playbackSpeed: 1,
        chromaKey: undefined,
        filterId: 'original',
        filterBadge: `Baked: ${labels.join(' + ')}`,
      });
      setIsEffectsEyedropperActive(false);
      showToast('success', 'Effects baked directly into your video');
    } catch (err: any) {
      setUploadError(err?.message || 'Could not bake video effects.');
    } finally {
      setBakingUploadFx(false);
      setBakeUploadProgress(0);
    }
  };

  const handleSubmitUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError('');

    if (!currentUser) {
      setIsUploadOpen(false);
      setPendingUploadAfterLogin(true);
      onRequireAuth();
      return;
    }

    const pendingItems = uploadQueueRef.current.filter(
      item => item.status === 'queued' && item.mediaType
    );
    if (pendingItems.length === 0) {
      setUploadError('Please select one or more photos or videos from your phone.');
      return;
    }

    if (!isSupabaseConfigured) {
      setUploadError('Supabase is not configured. Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
      return;
    }

    const { data: sessionRes, error: sessionErr } = await supabase.auth.getSession();
    const sessionUser = sessionRes?.session?.user;
    if (sessionErr || !sessionUser) {
      setUploadError('Your login session expired. Please sign in again.');
      onRequireAuth();
      return;
    }

    setQueueRunning(true);
    setUploading(true);
    setUploadDoneLabel(null);
    setQueueSummaryLabel(null);

    let successCount = 0;
    let failCount = 0;
    let uploadedAnyVideo = false;
    let uploadedAnyShort = false;
    const destCounts: Record<string, number> = {};

    try {
      for (const seedItem of pendingItems) {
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
            const accessToken = sessionRes?.session?.access_token;
            if (!accessToken) {
              throw new Error('Your login session expired. Please sign in again.');
            }
            let fileToUpload = current.file;
            let effectsBaked = false;
            const itemSpeed = current.playbackSpeed ?? 1;
            const itemChroma = current.chromaKey;
            if (itemChroma?.enabled && itemChroma.backgroundId === 'image') {
              updateQueueItem(current.id, {
                progress: 2,
                statusNote: 'Baking custom background & FX into video...',
              });
              fileToUpload = await renderVideoWithEffectsToFile(current.file, {
                speed: itemSpeed,
                chromaKey: itemChroma,
                filterId: current.filterId || 'original',
                filterIntensity: current.filterIntensity ?? 100,
                onProgress: pct => {
                  updateQueueItem(current.id, {
                    progress: Math.max(2, Math.min(25, Math.round(pct * 0.25))),
                    statusNote: `Baking FX ${pct}%...`,
                  });
                },
              });
              effectsBaked = true;
            }
            const resumable = await uploadVideoResumable({
              bucketName: 'shorts',
              userId: sessionUser.id,
              file: fileToUpload,
              contentType: inferVideoContentType(fileToUpload),
              accessToken,
              objectPathPrefix: 'uploads/creator',
              onProgress: info => {
                const patch: Partial<UploadQueueItem> = {
                  bytesTotal: info.bytesTotal || fileToUpload.size,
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
            const withFilter = effectsBaked
              ? resumable.publicUrl
              : appendFilterToMediaUrl(
                  resumable.publicUrl,
                  current.filterId,
                  current.filterIntensity ?? 100
                );
            publicUrl = effectsBaked
              ? withFilter
              : appendEffectsToMediaUrl(withFilter, {
                  speed: itemSpeed,
                  chromaKey: itemChroma,
                });
          } else {
            let imageToUpload = current.file;
            if (current.chromaKey?.enabled) {
              updateQueueItem(current.id, { progress: 15, statusNote: 'Applying chroma key...' });
              imageToUpload = await bakeChromaKeyIntoImageFile(imageToUpload, current.chromaKey);
            }
            if (current.filterId && current.filterId !== 'original') {
              updateQueueItem(current.id, { progress: 25, statusNote: 'Applying color grade...' });
              imageToUpload = await bakeFilterIntoImageFile(
                imageToUpload,
                current.filterId,
                current.filterIntensity ?? 100
              );
            }
            const fileExt = imageToUpload.name.split('.').pop() || 'jpg';
            const fileName = `creator_${sessionUser.id}_${Date.now()}_${Math.random()
              .toString(36)
              .slice(2, 8)}.${fileExt}`;
            const filePath = `uploads/${fileName}`;

            updateQueueItem(current.id, { progress: 40 });
            const { error: storageErr } = await supabase.storage
              .from('shorts')
              .upload(filePath, imageToUpload, {
                cacheControl: '3600',
                upsert: true,
                contentType: imageToUpload.type || 'image/jpeg',
              });

            if (storageErr) {
              throw new Error(`Storage upload error: ${storageErr.message}`);
            }

            const { data: pubData } = supabase.storage.from('shorts').getPublicUrl(filePath);
            publicUrl = pubData?.publicUrl || '';
          }
          if (!publicUrl) {
            throw new Error('Could not retrieve public URL from Supabase Storage bucket "shorts".');
          }

          updateQueueItem(current.id, {
            progress: 94,
            statusNote: itemMediaType === 'video' ? 'Saving thumbnail & URL...' : 'Saving post...',
          });
          let uploadedThumbUrl = itemMediaType === 'image' ? publicUrl : '';
          const finalThumbBlob = current.customThumbBlob || current.autoThumbBlob;
          if (itemMediaType === 'video' && finalThumbBlob) {
            const thumbName = `thumb_${sessionUser.id}_${Date.now()}_${Math.random()
              .toString(36)
              .slice(2, 6)}.jpg`;
            const thumbPath = `uploads/${thumbName}`;
            const { error: thumbErr } = await supabase.storage
              .from('shorts')
              .upload(thumbPath, finalThumbBlob, {
                cacheControl: '3600',
                upsert: true,
                contentType: 'image/jpeg',
              });
            if (!thumbErr) {
              const { data: thumbPub } = supabase.storage.from('shorts').getPublicUrl(thumbPath);
              uploadedThumbUrl = thumbPub?.publicUrl || '';
            }
          }

          updateQueueItem(current.id, { progress: 96, statusNote: 'Saving URL to database...' });
          const nowIso = new Date().toISOString();
          const finalDuration =
            itemMediaType === 'image' ? 0 : Math.max(1, current.durationSeconds);
          const autoDest = detectUploadDestination(
            itemMediaType,
            current.orientation,
            finalDuration
          );
          const optionalCaption = current.caption.trim();

          let { data: insertedPost, error: insertError } = await supabase
            .from('posts')
            .insert({
              user_id: sessionUser.id,
              profile_id: sessionUser.id,
              author_name: currentUser.name,
              author_username: currentUser.username,
              author_cover: currentUser.bannerUrl || '',
              author_bio: currentUser.bio || 'MomiCore Studio Creator',
              author_is_verified: Boolean(currentUser.isVerified),
              media_type: itemMediaType,
              media_url: publicUrl,
              thumbnail_url: uploadedThumbUrl || (itemMediaType === 'image' ? publicUrl : null),
              caption: optionalCaption,
              category: autoDest.category,
              duration_seconds: finalDuration,
              likes_count: 0,
              created_at: nowIso,
            })
            .select(
              'id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at'
            )
            .single();

          if (insertError && /column|schema cache/i.test(insertError.message || '')) {
            const retryRes = await supabase
              .from('posts')
              .insert({
                user_id: sessionUser.id,
                media_type: itemMediaType,
                media_url: publicUrl,
                thumbnail_url: uploadedThumbUrl || (itemMediaType === 'image' ? publicUrl : null),
                caption: optionalCaption,
                category: autoDest.category,
                duration_seconds: finalDuration,
                likes_count: 0,
                created_at: nowIso,
              })
              .select(
                'id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at'
              )
              .single();
            insertedPost = retryRes.data;
            insertError = retryRes.error;
          }

          if (insertError && /thumbnail_url/i.test(insertError.message || '')) {
            const retryNoThumb = await supabase
              .from('posts')
              .insert({
                user_id: sessionUser.id,
                media_type: itemMediaType,
                media_url: publicUrl,
                caption: optionalCaption,
                category: autoDest.category,
                duration_seconds: finalDuration,
                likes_count: 0,
                created_at: nowIso,
              })
              .select(
                'id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at'
              )
              .single();
            insertedPost = retryNoThumb.data;
            insertError = retryNoThumb.error;
          }

          if (insertError) {
            throw new Error(`Supabase insert failed: ${insertError.message}`);
          }
          if (!insertedPost) {
            throw new Error('Supabase did not confirm the saved post.');
          }

          successCount += 1;
          if (itemMediaType === 'video') uploadedAnyVideo = true;
          if (autoDest.destination === 'shorts') uploadedAnyShort = true;
          destCounts[autoDest.label] = (destCounts[autoDest.label] || 0) + 1;
          updateQueueItem(current.id, {
            status: 'done',
            progress: 100,
            destinationLabel: autoDest.label,
            error: '',
          });

          // Brief pause so sequential uploads publish one by one cleanly in order
          await new Promise(resolve => window.setTimeout(resolve, 250));
        } catch (err: any) {
          failCount += 1;
          updateQueueItem(current.id, {
            status: 'error',
            progress: 0,
            error: err?.message || 'Upload failed. Please try again.',
          });
        }
      }

      let pioneerUnlockedNow = false;
      if (uploadedAnyVideo) {
        const pioneerRes = await syncPioneerAutoVerification(sessionUser.id);
        pioneerUnlockedNow = pioneerRes.newlyUnlocked;
      }

      if (successCount > 0) {
        await loadShortsFeed();
        setShowUploadSuccessAnim(true);
        window.setTimeout(() => setShowUploadSuccessAnim(false), 1400);
      }

      const breakdown = Object.entries(destCounts)
        .map(([label, count]) => `${count} to ${label}`)
        .join(' · ');

      if (failCount === 0 && successCount > 0) {
        setUploadDoneLabel(
          successCount === 1
            ? Object.keys(destCounts)[0] || 'Shorts'
            : `${successCount} items (${breakdown})`
        );
      } else if (successCount > 0 && failCount > 0) {
        setQueueSummaryLabel(`${successCount} uploaded · ${failCount} failed. Tap Retry to finish.`);
      } else if (failCount > 0) {
        setUploadError(`${failCount} item(s) failed to upload.`);
      }

      if (pioneerUnlockedNow) {
        showToast('success', 'Verified + BADGE Unlocked! 5 videos live — Extra 25% active!');
      } else if (uploadedAnyShort) {
        setActiveIndex(0);
        window.setTimeout(() => scrollToSlide(0), 120);
      }
    } finally {
      setQueueRunning(false);
      setUploading(false);
    }
  };

  const openProfile = async (profileId: string) => {
    setProfileLoading(true);
    setProfileTab('shorts');
    try {
      if (isSupabaseConfigured) {
        const [studioRes, profRes, postsRes, longRes] = await Promise.all([
          supabase.from('studios').select('*').eq('user_id', profileId).maybeSingle(),
          supabase.from('profiles').select('*').eq('id', profileId).maybeSingle(),
          supabase
            .from('posts')
            .select('*')
            .eq('user_id', profileId)
            .order('created_at', { ascending: false }),
          supabase
            .from('long_videos')
            .select('*')
            .eq('user_id', profileId)
            .order('created_at', { ascending: false }),
        ]);

        const studioRow = !studioRes.error ? studioRes.data : null;
        const profRow = profRes.data;
        const postRows = Array.isArray(postsRes.data) ? postsRes.data : [];
        const firstPost = postRows[0];
        const isSelf = Boolean(currentUser && currentUser.id === profileId);

        const profileIdentity = resolveCreatorIdentity({
          studio: studioRow,
          profile: profRow,
          post: firstPost,
          currentUser,
          ownerUserId: profileId,
        });

        const resolvedProfile: ShortsProfile = {
          id: profileId,
          userId: profileId,
          username: profileIdentity.username,
          name: profileIdentity.studioName,
          avatar:
            studioRow?.avatar ||
            studioRow?.avatar_url ||
            studioRow?.dp_url ||
            profRow?.avatar ||
            (isSelf ? currentUser!.avatar : ''),
          coverUrl:
            studioRow?.cover_url ||
            studioRow?.banner_url ||
            profRow?.banner_url ||
            firstPost?.author_cover ||
            (isSelf && currentUser!.bannerUrl ? currentUser!.bannerUrl : ''),
          category: studioRow?.category || firstPost?.category || 'General',
          bio:
            studioRow?.bio ||
            profRow?.bio ||
            firstPost?.author_bio ||
            (isSelf ? currentUser!.bio : 'MomiCore Creator'),
          isVerified: Boolean(
            studioRow?.is_verified ||
              profRow?.is_verified ||
              firstPost?.author_is_verified ||
              (isSelf && currentUser!.isVerified) ||
              postRows.filter((r: any) => {
                const c = String(r?.category || '').toLowerCase();
                return r?.media_type === 'video' && !c.startsWith('vibe');
              }).length >= 5
          ),
        };

        setActiveProfile(resolvedProfile);
        const mappedProfileShorts: ShortItem[] = [];
        const mappedPostLongVideos: ShortsLongVideoItem[] = [];
        for (const row of postRows) {
          const kind = classifyPostRowKind({
            media_type: row.media_type,
            category: row.category,
            duration_seconds: row.duration_seconds,
          });
          if (kind === 'vibe') continue;
          if (kind === 'long_video') {
            mappedPostLongVideos.push({
              id: String(row.id),
              userId: String(row.user_id || profileId),
              profileId: String(row.profile_id || profileId),
              title: String(row.caption || 'MomiCore Long Video'),
              caption: String(row.caption || ''),
              category: 'Long Video',
              videoUrl: String(row.media_url || ''),
              thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : '',
              durationSeconds: Number(row.duration_seconds || 0),
              likesCount: Number(row.likes_count || 0),
              createdAt: String(row.created_at || new Date().toISOString()),
              author: resolvedProfile,
            });
            continue;
          }
          mappedProfileShorts.push({
            id: String(row.id),
            userId: String(row.user_id || profileId),
            profileId: String(row.profile_id || profileId),
            mediaType: row.media_type === 'video' ? 'video' : 'image',
            mediaUrl: String(row.media_url || ''),
            thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : undefined,
            caption: String(row.caption || ''),
            category: String(row.category || 'General'),
            durationSeconds: Number(row.duration_seconds || 0),
            likesCount: Number(row.likes_count || 0),
            createdAt: String(row.created_at || new Date().toISOString()),
            author: resolvedProfile,
          });
        }
        const legacyLongVideos: ShortsLongVideoItem[] = (
          Array.isArray(longRes.data) ? longRes.data : []
        ).map((lv: any) => ({
          id: String(lv.id),
          userId: String(lv.user_id || profileId),
          profileId,
          title: String(lv.title || 'MomiCore Video'),
          caption: String(lv.description || ''),
          category: 'Long Video',
          videoUrl: String(lv.video_url || ''),
          thumbnailUrl: lv.thumbnail_url ? String(lv.thumbnail_url) : '',
          durationSeconds: Number(lv.duration || 0),
          likesCount: Number(lv.likes || 0),
          createdAt: String(lv.created_at || new Date().toISOString()),
          author: resolvedProfile,
        }));
        const seenLongIds = new Set<string>();
        const mergedLongVideos = [...mappedPostLongVideos, ...legacyLongVideos].filter(lv => {
          if (seenLongIds.has(lv.id)) return false;
          seenLongIds.add(lv.id);
          return true;
        });
        setProfileShorts(mappedProfileShorts);
        setProfileLongVideos(mergedLongVideos);
        return;
      }

      if (currentUser && (currentUser.id === profileId || currentUser.username === profileId)) {
        setActiveProfile({
          id: currentUser.id,
          userId: currentUser.id,
          username: currentUser.username,
          name: currentUser.name,
          avatar: currentUser.avatar || '',
          coverUrl: currentUser.bannerUrl || '',
          category: 'General',
          bio: currentUser.bio || 'MomiCore Creator',
          isVerified: currentUser.isVerified,
        });
        setProfileShorts(shorts.filter(s => s.userId === currentUser.id || s.profileId === currentUser.id));
        setProfileLongVideos([]);
      }
    } catch {
      showToast('error', 'Could not load creator profile.');
    } finally {
      setProfileLoading(false);
    }
  };

  const canEditActiveProfile = Boolean(
    activeProfile &&
      currentUser &&
      (currentUser.id === activeProfile.userId ||
        currentUser.id === activeProfile.id ||
        currentUser.isOwner ||
        isOwnerEmail(currentUser.email))
  );

  const openEditProfileModal = () => {
    if (!activeProfile) return;
    setEditName(activeProfile.name);
    setEditCategory(activeProfile.category || 'General');
    setEditBio(activeProfile.bio || '');
    setEditAvatarPreview(activeProfile.avatar);
    setEditAvatarFile(null);
    setEditCoverPreview(activeProfile.coverUrl);
    setEditCoverFile(null);
    setEditError('');
    setIsEditProfileOpen(true);
  };

  const handleEditImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'avatar' | 'cover'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setEditError('');
    try {
      const inspected = await inspectMediaUpload(file, kind === 'avatar' ? 720 : 1600);
      const cleanFile = inspected.normalizedFile || file;
      if (kind === 'avatar') {
        if (editAvatarPreview.startsWith('blob:')) URL.revokeObjectURL(editAvatarPreview);
        setEditAvatarFile(cleanFile);
        setEditAvatarPreview(inspected.previewUrl);
      } else {
        if (editCoverPreview.startsWith('blob:')) URL.revokeObjectURL(editCoverPreview);
        setEditCoverFile(cleanFile);
        setEditCoverPreview(inspected.previewUrl);
      }
    } catch (err: any) {
      setEditError(err?.message || 'Could not load the selected photo.');
    }
  };

  const handleSaveProfileEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile || !currentUser) return;
    setEditError('');

    const token = await getValidAccessToken();
    if (!token) {
      setEditError('Please sign in again to save profile changes.');
      onRequireAuth();
      return;
    }

    setSavingProfile(true);
    try {
      let nextAvatar = activeProfile.avatar;
      let nextCover = activeProfile.coverUrl;

      if (editAvatarFile) {
        const up = await uploadBinaryToShortsServer(
          editAvatarFile,
          editAvatarFile.type || 'image/jpeg',
          token
        );
        nextAvatar = up.mediaUrl;
      }

      if (editCoverFile) {
        const up = await uploadBinaryToShortsServer(
          editCoverFile,
          editCoverFile.type || 'image/jpeg',
          token
        );
        nextCover = up.mediaUrl;
      }

      // Sync directly to Supabase public.profiles so all users see updated DP, cover & bio
      let updated: ShortsProfile = {
        ...activeProfile,
        name: editName.trim() || activeProfile.name,
        category: editCategory.trim() || activeProfile.category,
        bio: editBio.trim(),
        avatar: nextAvatar,
        coverUrl: nextCover,
        updatedAt: new Date().toISOString(),
      };

      if (currentUser.id === activeProfile.userId || currentUser.id === activeProfile.id) {
        const synced = await supabaseService.updateProfile(currentUser.id, {
          name: updated.name,
          bio: updated.bio,
          avatar: updated.avatar,
          bannerUrl: updated.coverUrl,
        });
        updated = {
          ...updated,
          name: synced.name || updated.name,
          bio: synced.bio ?? updated.bio,
          avatar: synced.avatar || updated.avatar,
          coverUrl: synced.bannerUrl || updated.coverUrl,
        };
        onUpdateUser?.(synced);
      }

      // Best-effort sync to optional Express store
      const res = await fetch(`/api/shorts/profiles/${encodeURIComponent(activeProfile.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: updated.name,
          category: updated.category,
          bio: updated.bio,
          avatar: nextAvatar,
          coverUrl: nextCover,
        }),
      }).catch(() => null);
      if (res && res.ok) {
        const payload = await res.json().catch(() => null);
        if (payload?.profile) {
          updated = { ...updated, category: payload.profile.category || updated.category };
        }
      }

      setActiveProfile(updated);
      if (editAvatarPreview.startsWith('blob:')) URL.revokeObjectURL(editAvatarPreview);
      if (editCoverPreview.startsWith('blob:')) URL.revokeObjectURL(editCoverPreview);
      setEditAvatarFile(null);
      setEditCoverFile(null);
      setIsEditProfileOpen(false);
      showToast('success', 'Profile DP & Cover updated!');
      await loadShortsFeed();
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleSaveShort = (shortId: string) => {
    setSavedIds(prev => {
      const next = { ...prev, [shortId]: !prev[shortId] };
      try {
        window.localStorage.setItem('momicore_saved_shorts', JSON.stringify(next));
      } catch {
        // Ignore
      }
      showToast('success', next[shortId] ? 'Saved Short!' : 'Removed from Saved');
      return next;
    });
  };

  useEffect(() => {
    const syncFollows = () => {
      setFollowedCreators(getCachedFollowedStudios());
    };
    window.addEventListener('momicore-follows-updated', syncFollows);
    return () => window.removeEventListener('momicore-follows-updated', syncFollows);
  }, []);

  const handleToggleFollowCreator = async (profileId: string, name: string) => {
    const res = await toggleStudioFollowPersisted(profileId, visitorIdRef.current, profileId);
    setFollowedCreators(res.map);
    showToast('success', res.isFollowing ? `Following ${name}` : `Unfollowed ${name}`);
  };

  const handleShareShort = async (item: ShortItem) => {
    const shareUrl = buildShareUrl('short', item.id);
    if (typeof window !== 'undefined' && window.location.pathname === '/shorts') {
      window.history.replaceState({}, document.title, `/shorts?short=${encodeURIComponent(item.id)}`);
    }
    const result = await shareExactLink({
      title: `${item.author?.name || item.author?.username || 'MomiCore'} Short`,
      text: item.caption || 'Watch on MomiCore Shorts',
      url: shareUrl,
    });
    if (result === 'copied') {
      showToast('success', 'Short link copied!');
    } else if (result === 'failed') {
      showToast('info', `Link: ${shareUrl}`);
    }
  };

  const handleOpenComments = async (item: ShortItem) => {
    setCommentItem(item);
    setCommentDraft('');
    const seed: Array<{ id: string; author: string; text: string }> = [];
    setCommentList([]);
    const persisted = await fetchTargetComments(`post:${item.id}`, seed);
    setCommentList(persisted);
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentDraft.trim() || !commentItem) return;
    const textVal = commentDraft.trim();
    setCommentDraft('');
    const saved = await postTargetComment({
      targetKey: `post:${commentItem.id}`,
      postId: commentItem.id,
      authorName: currentUser?.name || 'Visitor',
      authorUsername: currentUser?.username || 'visitor',
      text: textVal,
      userId: currentUser?.id,
      visitorKey: visitorIdRef.current,
    });
    setCommentList(prev => [...prev, saved]);
  };

  const visibleShorts = (() => {
    let base = shorts;
    if (feedMode === 'following') {
      base = base.filter(s => {
        const cid = s.author?.userId || s.author?.id || '';
        return cid && Boolean(followedCreators[cid]);
      });
    }
    if (searchFilter.trim()) {
      const q = searchFilter.trim().toLowerCase();
      base = base.filter(
        s =>
          s.caption.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.author?.name?.toLowerCase().includes(q) ||
          s.author?.username?.toLowerCase().includes(q)
      );
    }
    if (feedMode === 'trending') {
      const now = Date.now();
      return [...base].sort((a, b) => {
        const ageA = a.createdAt ? Math.max(1, (now - new Date(a.createdAt).getTime()) / 3_600_000) : 72;
        const ageB = b.createdAt ? Math.max(1, (now - new Date(b.createdAt).getTime()) / 3_600_000) : 72;
        const scoreA = (a.likesCount + 2) / Math.pow(ageA + 2, 0.35);
        const scoreB = (b.likesCount + 2) / Math.pow(ageB + 2, 0.35);
        return scoreB - scoreA;
      });
    }
    return base;
  })();

  const handleHashtagTap = (tag: string) => {
    if (onSearchTag) {
      onSearchTag(tag);
      return;
    }
    setSearchFilter(tag);
    setIsSearchOpen(true);
  };

  return (
    <div className="relative h-[calc(100dvh-4rem)] w-full bg-[#060408] text-white overflow-hidden select-none">
      {/* Top Bar Matching Page 3 (MC Logo + Shorts + Feed Tabs + Record/Search/Bell/Apps) */}
      <div className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-3 sm:px-6 pt-3 pb-6 bg-gradient-to-b from-[#2f0613]/90 via-black/45 to-transparent">
        <div className="max-w-[430px] mx-auto flex items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToLanding}
              aria-label="Back to Home"
              className="flex items-center gap-2 text-left"
            >
              <MomiLogo size={30} />
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="font-display text-base font-bold text-[#f9eed4]">Shorts</span>
                <span className="text-white/35 hidden sm:inline">|</span>
                <span className="text-xs font-medium text-[#d2c1ab] hidden sm:inline">MomiCore</span>
              </div>
            </button>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenRecorder}
              aria-label="Record Short with real-time filters"
              className="mc-btn-raised h-9 px-2.5 rounded-full flex items-center gap-1 text-[11px] font-bold text-[#f4cf8e]"
            >
              <Camera className="w-3.5 h-3.5 text-[#eab97c]" />
              <span className="hidden min-[380px]:inline">Record</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSearchOpen(v => !v)}
              aria-label="Search Shorts"
              className="mc-btn-raised w-9 h-9 rounded-full flex items-center justify-center"
            >
              <Search className="w-4 h-4 text-[#eeb97a]" />
            </button>

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="Notifications"
                className="mc-btn-raised w-9 h-9 rounded-full flex items-center justify-center relative"
              >
                <Bell className="w-4 h-4 text-[#eeb97a]" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-emerald-600 border border-[#eeb97a]/70 text-white text-[9px] font-mono-tabular font-bold flex items-center justify-center leading-none">
                    {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}

            <AppSwitcherButton
              currentApp="core"
              unreadNotificationsCount={unreadNotificationsCount}
              onOpenNotifications={onOpenNotifications}
            />
          </div>
        </div>

        {/* Compact Feed Mode Switcher */}
        <div className="pointer-events-auto max-w-[430px] mx-auto mt-2 flex items-center justify-center gap-1.5">
          {(
            [
              { id: 'foryou', label: 'For You' },
              { id: 'following', label: 'Following' },
              { id: 'trending', label: 'Trending' },
            ] as const
          ).map(mode => {
            const active = feedMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  setFeedMode(mode.id);
                  setActiveIndex(0);
                }}
                className={`min-h-[26px] px-3 rounded-full text-[10.5px] font-bold transition ${
                  active
                    ? 'mc-btn-copper shadow-md'
                    : 'bg-black/45 border border-white/15 text-[#f4e4cb]/85 hover:bg-black/65'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        {isSearchOpen && (
          <div className="pointer-events-auto max-w-[430px] mx-auto mt-2 relative">
            <input
              type="search"
              value={searchFilter}
              onChange={e => setSearchFilter(e.target.value)}
              placeholder="Filter #hashtags or 9:16 Shorts..."
              className="w-full min-h-[36px] rounded-full bg-black/80 border border-[#d89756]/55 pl-4 pr-9 text-xs text-white placeholder:text-[#d2c1ab]/75 focus:outline-none focus:border-[#eeb97a]"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => setSearchFilter('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[#eeb97a]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Celebratory Checkmark + Floating Hearts Animation on Post Success */}
      {showUploadSuccessAnim && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
        >
          <div className="relative flex items-center justify-center">
            <span className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-heart-ring" />
            <div className="w-20 h-20 rounded-full bg-emerald-600/95 border-2 border-emerald-200/80 shadow-[0_0_40px_rgba(16,185,129,0.75)] flex items-center justify-center animate-heart-pop">
              <CheckCircle2 className="w-11 h-11 text-white" />
            </div>
            {[-42, -16, 18, 44].map((offsetX, i) => (
              <div
                key={i}
                style={{
                  left: `calc(50% + ${offsetX}px)`,
                  top: '50%',
                  animationDelay: `${i * 75}ms`,
                }}
                className="absolute animate-float-heart"
              >
                <Heart className="w-7 h-7 text-rose-500 fill-rose-500 drop-shadow-[0_4px_12px_rgba(244,63,94,0.7)]" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full text-xs font-semibold shadow-2xl border backdrop-blur-md flex items-center gap-2 max-w-[90vw] ${
            toastMsg.type === 'error'
              ? 'bg-rose-950/90 border-rose-400/50 text-rose-100'
              : 'bg-emerald-950/90 border-emerald-400/50 text-emerald-100'
          }`}
        >
          {toastMsg.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-300" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
          )}
          <span className="truncate">{toastMsg.text}</span>
        </div>
      )}

      {/* Desktop Wheel / Step Controls */}
      {shorts.length > 1 && (
        <div className="hidden md:flex fixed right-6 top-1/2 -translate-y-1/2 z-20 flex-col gap-2.5">
          <button
            type="button"
            disabled={activeIndex <= 0}
            onClick={() => scrollToSlide(activeIndex - 1)}
            aria-label="Previous short"
            className="w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 flex items-center justify-center text-white disabled:opacity-30 transition"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={activeIndex >= shorts.length - 1}
            onClick={() => scrollToSlide(activeIndex + 1)}
            aria-label="Next short"
            className="w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 flex items-center justify-center text-white disabled:opacity-30 transition"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Full-Screen Vertical 9:16 Feed (One at a Time, Never Mix Landscape) */}
      <div
        ref={feedContainerRef}
        className="h-[calc(100dvh-4rem)] w-full overflow-y-scroll snap-y snap-mandatory shorts-feed-snap no-scrollbar"
      >
        {loadingFeed ? (
          <div className="h-[calc(100dvh-4rem)] w-full flex flex-col items-center justify-center gap-3 text-[#f0cf7b]">
            <Loader2 className="w-8 h-8 animate-spin" />
            <span className="text-xs font-medium tracking-wide text-[#cbbba2]">Loading Shorts...</span>
          </div>
        ) : feedError ? (
          <div className="h-[calc(100dvh-4rem)] w-full flex flex-col items-center justify-center gap-4 px-6 text-center">
            <AlertCircle className="w-10 h-10 text-rose-400" />
            <p className="text-sm text-rose-200 max-w-md">{feedError}</p>
            <button
              type="button"
              onClick={() => {
                setLoadingFeed(true);
                void loadShortsFeed();
              }}
              className="min-h-[44px] px-6 py-2.5 rounded-full mc-btn-copper text-xs font-bold"
            >
              Retry Feed
            </button>
          </div>
        ) : visibleShorts.length === 0 ? (
          <div className="h-[calc(100dvh-4rem)] w-full flex flex-col items-center justify-center gap-4 px-6 text-center">
            <Film className="w-10 h-10 text-[#d89756]" />
            <p className="text-sm text-[#e5d8c2]">
              {searchFilter.trim()
                ? `No 9:16 Shorts matched "${searchFilter.trim()}".`
                : 'No 9:16 Shorts posted yet. Tap + Upload below to post a portrait short video!'}
            </p>
          </div>
        ) : (
          visibleShorts.map((item, idx) => {
            const isManuallyPaused = Boolean(pausedIds[item.id]);
            const animKey = likeAnimKeys[item.id] || 0;
            const slideBursts = heartBursts.filter(b => b.shortId === item.id);
            const mediaSrc = sanitizeMediaSrc(item.mediaUrl, '');
            const thumbSrc = sanitizeMediaSrc(
              item.thumbnailUrl || '/media/posters/poster_cinema_horizon.jpg',
              '/media/posters/poster_cinema_horizon.jpg'
            );
            const avatarSrc = sanitizeMediaSrc(item.author?.avatar, '');
            const isSaved = Boolean(savedIds[item.id]);
            const creatorId = item.author?.id || item.profileId;
            const isFollowing = Boolean(followedCreators[creatorId]);
            const handleLabel = item.author?.username || 'momicore.studio';

            return (
              <div
                key={item.id}
                ref={el => {
                  slideRefs.current[idx] = el;
                }}
                data-index={idx}
                className="h-[calc(100dvh-4rem)] w-full snap-start snap-always relative flex items-center justify-center bg-[#060408] will-change-transform"
              >
                <div
                  onClick={e => handleMediaTap(e, item)}
                  className="relative w-full max-w-[430px] h-full bg-black overflow-hidden md:border-x md:border-[#d89756]/30 cursor-pointer"
                >
                  {item.mediaType === 'video' ? (() => {
                    const appliedShortFilter = parseFilterFromMediaUrl(mediaSrc);
                    const appliedShortFx = parseEffectsFromMediaUrl(mediaSrc);
                    const effectiveShortSpeed = shortSpeedOverrides[item.id] ?? appliedShortFx.speed;
                    const shortFilterOverlays = appliedShortFilter
                      ? getFilterOverlayProps(
                          appliedShortFilter.preset,
                          appliedShortFilter.intensity
                        )
                      : {};
                    return (
                    <>
                      <video
                        ref={el => {
                          videoRefs.current[item.id] = el;
                          getVideoRefObj(item.id).current = el;
                        }}
                        src={idx === activeIndex ? mediaSrc : undefined}
                        poster={thumbSrc}
                        crossOrigin={appliedShortFx.chromaKey ? 'anonymous' : undefined}
                        playsInline
                        loop
                        muted={isMuted}
                        preload={idx === activeIndex ? 'auto' : 'none'}
                        onLoadedMetadata={e => {
                          const el = e.currentTarget;
                          el.playbackRate = effectiveShortSpeed;
                          if (el.videoWidth > 0 && el.videoHeight > 0) {
                            const isLandscape = el.videoWidth > el.videoHeight * 1.04;
                            setLandscapeShortIds(prev =>
                              prev[item.id] === isLandscape ? prev : { ...prev, [item.id]: isLandscape }
                            );
                          }
                          setBufferingShortIds(prev => ({ ...prev, [item.id]: false }));
                          setErrorShortIds(prev => ({ ...prev, [item.id]: false }));
                        }}
                        onPlay={e => {
                          if (e.currentTarget.playbackRate !== effectiveShortSpeed) {
                            e.currentTarget.playbackRate = effectiveShortSpeed;
                          }
                        }}
                        onWaiting={() => setBufferingShortIds(prev => ({ ...prev, [item.id]: true }))}
                        onCanPlay={() => setBufferingShortIds(prev => ({ ...prev, [item.id]: false }))}
                        onPlaying={() => setBufferingShortIds(prev => ({ ...prev, [item.id]: false }))}
                        onError={() => {
                          setBufferingShortIds(prev => ({ ...prev, [item.id]: false }));
                          setErrorShortIds(prev => ({ ...prev, [item.id]: true }));
                        }}
                        style={
                          appliedShortFilter
                            ? { filter: appliedShortFilter.cssFilter }
                            : undefined
                        }
                        className={`w-full h-full bg-black ${
                          landscapeShortIds[item.id] ? 'object-contain' : 'object-cover'
                        }`}
                      />
                      {appliedShortFx.chromaKey && (
                        <ChromaKeyCanvasOverlay
                          videoRef={getVideoRefObj(item.id)}
                          chromaKey={appliedShortFx.chromaKey}
                          filterPreset={appliedShortFilter?.preset}
                          filterIntensity={appliedShortFilter?.intensity ?? 100}
                          className={`absolute inset-0 pointer-events-none ${
                            landscapeShortIds[item.id] ? 'object-contain' : 'object-cover'
                          }`}
                        />
                      )}
                      {shortFilterOverlays.tintStyle && !appliedShortFx.chromaKey && (
                        <div
                          className="pointer-events-none absolute inset-0"
                          style={shortFilterOverlays.tintStyle}
                        />
                      )}
                      {shortFilterOverlays.vignetteStyle && (
                        <div
                          className="pointer-events-none absolute inset-0"
                          style={shortFilterOverlays.vignetteStyle}
                        />
                      )}
                      {bufferingShortIds[item.id] && !errorShortIds[item.id] && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                          <Loader2 className="w-9 h-9 text-[#eeb97a] animate-spin" />
                        </div>
                      )}
                      {errorShortIds[item.id] && (
                        <div
                          onClick={e => e.stopPropagation()}
                          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-6 text-center bg-black/80"
                        >
                          <AlertCircle className="w-8 h-8 text-[#eeb97a]" />
                          <p className="text-xs text-[#f9eed4]">
                            Could not play this video inline. Tap Retry or open it directly.
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setErrorShortIds(prev => ({ ...prev, [item.id]: false }));
                                setBufferingShortIds(prev => ({ ...prev, [item.id]: true }));
                                const el = videoRefs.current[item.id];
                                if (el) {
                                  el.load();
                                  el.play().catch(() => {});
                                }
                              }}
                              className="min-h-[36px] px-4 rounded-full mc-btn-copper text-xs font-bold"
                            >
                              Retry
                            </button>
                            {mediaSrc && (
                              <a
                                href={mediaSrc}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[36px] px-4 rounded-full mc-btn-raised text-[#f0cf7b] text-xs font-bold flex items-center"
                              >
                                Open Video
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                      {isManuallyPaused && !errorShortIds[item.id] && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 transition-opacity duration-150">
                          <div className="w-16 h-16 rounded-full bg-black/65 border border-white/25 backdrop-blur-md flex items-center justify-center">
                            <Play className="w-7 h-7 text-white fill-white ml-0.5" />
                          </div>
                        </div>
                      )}
                    </>
                    );
                  })() : (
                    <img
                      src={mediaSrc || thumbSrc}
                      alt={item.caption}
                      className="w-full h-full object-contain bg-black select-none"
                    />
                  )}

                  {/* Interactive Double-Tap-to-Like Animation Overlay + Floating Heart Particles */}
                  {slideBursts.map(burst => (
                    <div
                      key={burst.key}
                      aria-hidden="true"
                      style={{ left: burst.x, top: burst.y }}
                      className="pointer-events-none absolute z-30 w-0 h-0"
                    >
                      {/* Expanding Copper-Gold & Rose Pulse Ring */}
                      <span className="absolute w-24 h-24 rounded-full border-2 border-[#eeb97a]/85 shadow-[0_0_24px_rgba(244,63,94,0.5)] animate-dt-ring" />

                      {/* Main Center Heart Pop */}
                      <div
                        style={{ '--dt-rot': `${burst.tilt}deg` } as React.CSSProperties}
                        className="absolute animate-dt-hero"
                      >
                        <Heart className="w-24 h-24 text-rose-500 fill-rose-500 drop-shadow-[0_8px_28px_rgba(244,63,94,0.8)]" />
                      </div>

                      {/* Floating Heart Particle Burst */}
                      {burst.particles.map(pt => {
                        const toneClass =
                          pt.tone === 'copper'
                            ? 'text-[#eeb97a] fill-[#eeb97a] drop-shadow-[0_4px_12px_rgba(238,185,122,0.75)]'
                            : pt.tone === 'blush'
                            ? 'text-rose-300 fill-rose-300 drop-shadow-[0_4px_12px_rgba(253,164,175,0.7)]'
                            : 'text-rose-500 fill-rose-500 drop-shadow-[0_4px_14px_rgba(244,63,94,0.75)]';
                        return (
                          <div
                            key={pt.id}
                            style={
                              {
                                '--pt-x': `${pt.dx}px`,
                                '--pt-y': `${pt.dy}px`,
                                '--pt-rot': `${pt.rot}deg`,
                                animationDelay: `${pt.delay}ms`,
                              } as React.CSSProperties
                            }
                            className="absolute animate-dt-particle"
                          >
                            <Heart
                              style={{ width: pt.size, height: pt.size }}
                              className={toneClass}
                            />
                          </div>
                        );
                      })}
                    </div>
                  ))}

                  {/* Bottom Left Studio Overlay: DP + @handle + Verified + BADGE + Caption + Original audio */}
                  <div
                    onClick={e => e.stopPropagation()}
                    className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/95 via-black/55 to-transparent pt-28 pb-5 pl-4 pr-20 pointer-events-none"
                  >
                    <div className="pointer-events-auto flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => void openProfile(creatorId)}
                        className="min-h-[40px] flex items-center gap-2.5 text-left group w-fit max-w-full"
                      >
                        <StudioAvatar
                          src={avatarSrc}
                          name={item.author?.name || handleLabel}
                          className="w-10 h-10 rounded-full border-2 border-[#d89756] shadow-lg shrink-0 group-hover:scale-105 transition"
                          textClassName="text-xs"
                        />
                        <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-sm text-white truncate drop-shadow">
                            @{handleLabel}
                          </span>
                          <VerifiedBadge isVerified={Boolean(item.author?.isVerified)} mode="icon" />
                          <span className="px-2 py-0.5 rounded-full border border-[#d89756]/75 bg-[#2f0613]/85 text-[10px] font-bold tracking-wider uppercase text-[#eeb97a]">
                            BADGE
                          </span>
                        </div>
                      </button>

                      {item.caption && (
                        <p className="text-sm text-white/95 leading-snug line-clamp-2 drop-shadow">
                          {splitCaptionWithHashtags(item.caption).map((part, idx) =>
                            part.type === 'tag' ? (
                              <button
                                key={idx}
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  handleHashtagTap(part.value);
                                }}
                                className="text-[#f4cf8e] font-bold hover:underline inline p-0 m-0 bg-transparent border-0"
                              >
                                {part.value}
                              </button>
                            ) : (
                              <React.Fragment key={idx}>{part.value}</React.Fragment>
                            )
                          )}
                        </p>
                      )}

                      <p className="text-[11px] text-white/80 font-medium flex items-center gap-1.5 truncate">
                        <span>♪ Original audio · {handleLabel}</span>
                      </p>
                    </div>
                  </div>

                  {/* Right Thumb-Zone Rail (Mockup #1: Studio +, Like, Comment, Share, Save, Sound) */}
                  <div
                    onClick={e => e.stopPropagation()}
                    className="absolute right-2.5 bottom-5 z-20 flex flex-col items-center gap-3.5"
                  >
                    {/* Studio Avatar + Follow (+) */}
                    <div className="relative mb-1">
                      <button
                        type="button"
                        onClick={() => void openProfile(creatorId)}
                        aria-label="Open Studio profile"
                        className="w-11 h-11 rounded-full overflow-hidden shadow-lg block"
                      >
                        <StudioAvatar
                          src={avatarSrc}
                          name={item.author?.name || handleLabel}
                          className="w-11 h-11 rounded-full border-2 border-[#d89756]"
                          textClassName="text-xs"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFollowCreator(creatorId, item.author?.name || 'Studio')}
                        aria-label={isFollowing ? 'Unfollow Studio' : 'Follow Studio'}
                        className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full mc-btn-copper flex items-center justify-center text-[10px] font-bold"
                      >
                        {isFollowing ? <CheckCircle2 className="w-3 h-3" /> : <Plus className="w-3 h-3 stroke-[3]" />}
                      </button>
                    </div>

                    {/* Like */}
                    <button
                      type="button"
                      onClick={() => void handleToggleLike(item.id)}
                      aria-label={item.isLiked ? 'Unlike' : 'Like'}
                      className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform duration-100"
                    >
                      <span className="relative w-10 h-10 flex items-center justify-center">
                        {animKey > 0 && item.isLiked && (
                          <span
                            key={`ring_${animKey}`}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full border-2 border-rose-400 animate-heart-ring"
                          />
                        )}
                        <span
                          key={`btn_${animKey}`}
                          className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors duration-150 ${
                            item.isLiked
                              ? 'bg-rose-600/95 border-rose-300/70 text-white'
                              : 'bg-black/55 border-white/20 text-white'
                          } ${animKey > 0 && item.isLiked ? 'animate-heart-pop' : ''}`}
                        >
                          <Heart className={`w-5 h-5 ${item.isLiked ? 'fill-white' : ''}`} />
                        </span>
                      </span>
                      <span className="text-[11px] font-bold font-mono-tabular text-white drop-shadow">
                        {item.likesCount}
                      </span>
                    </button>

                    {/* Comment */}
                    <button
                      type="button"
                      onClick={() => handleOpenComments(item)}
                      aria-label="Comments"
                      className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform duration-100"
                    >
                      <span className="w-10 h-10 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center justify-center text-white">
                        <MessageCircle className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold text-white/95 drop-shadow">
                        Comment
                      </span>
                    </button>

                    {/* Share */}
                    <button
                      type="button"
                      onClick={() => void handleShareShort(item)}
                      aria-label="Share"
                      className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform duration-100"
                    >
                      <span className="w-10 h-10 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center justify-center text-white">
                        <Share2 className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold text-white/95 drop-shadow">
                        Share
                      </span>
                    </button>

                    {/* Save */}
                    <button
                      type="button"
                      onClick={() => handleToggleSaveShort(item.id)}
                      aria-label={isSaved ? 'Remove saved Short' : 'Save Short'}
                      className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform duration-100"
                    >
                      <span
                        className={`w-10 h-10 rounded-full border backdrop-blur-md flex items-center justify-center ${
                          isSaved
                            ? 'mc-btn-copper'
                            : 'bg-black/55 border-white/20 text-white'
                        }`}
                      >
                        <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-current' : ''}`} />
                      </span>
                      <span className="text-[11px] font-bold text-white/95 drop-shadow">
                        {isSaved ? 'Saved' : 'Save'}
                      </span>
                    </button>

                    {/* Slow-Mo Playback Speed Toggle */}
                    {item.mediaType === 'video' && (() => {
                      const baseSpeed = parseEffectsFromMediaUrl(mediaSrc).speed;
                      const activeSpeed = shortSpeedOverrides[item.id] ?? baseSpeed;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            const nextSpeed = cycleSlowMoSpeed(activeSpeed);
                            setShortSpeedOverrides(prev => ({ ...prev, [item.id]: nextSpeed }));
                            const vid = videoRefs.current[item.id];
                            if (vid) vid.playbackRate = nextSpeed;
                          }}
                          aria-label={`Playback speed ${formatSpeedLabel(activeSpeed)}. Tap to change`}
                          title="Cycle Slow-Mo Speed"
                          className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform duration-100"
                        >
                          <span
                            className={`w-9 h-9 rounded-full border backdrop-blur-md flex flex-col items-center justify-center leading-none ${
                              activeSpeed !== 1
                                ? 'mc-btn-copper border-[#f6d4a0]'
                                : 'bg-black/55 border-white/20 text-white'
                            }`}
                          >
                            <Gauge className="w-3 h-3 mb-0.5" />
                            <span className="text-[9px] font-mono font-bold tabular-nums">
                              {formatSpeedLabel(activeSpeed)}
                            </span>
                          </span>
                        </button>
                      );
                    })()}

                    {/* Mute / Sound */}
                    <button
                      type="button"
                      onClick={() => setIsMuted(prev => !prev)}
                      aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                      className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform duration-100"
                    >
                      <span className="w-9 h-9 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center justify-center text-white">
                        {isMuted ? <VolumeX className="w-4 h-4 text-[#eeb97a]" /> : <Volume2 className="w-4 h-4" />}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Comments Bottom Sheet for Shorts */}
      {commentItem && (
        <div
          onClick={() => setCommentItem(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[78dvh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b momi-border pb-3">
              <div>
                <h3 className="font-display text-sm font-bold momi-text">Comments</h3>
                <p className="text-[11px] momi-muted truncate">@{commentItem.author?.username}</p>
              </div>
              <button
                type="button"
                onClick={() => setCommentItem(null)}
                aria-label="Close comments"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5">
              {commentList.map(c => (
                <div key={c.id} className="momi-surface rounded-xl p-3 text-xs space-y-1">
                  <span className="font-bold momi-gold">@{c.author}</span>
                  <p className="momi-text">{c.text}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSubmitComment} className="flex items-center gap-2 pt-2 border-t momi-border">
              <input
                type="text"
                value={commentDraft}
                onChange={e => setCommentDraft(e.target.value)}
                placeholder="Add a comment..."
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

      {/* ONE UPLOAD MODAL (Multi-File Queue · Auto-detect · Titles Optional) */}
      {isUploadOpen && (() => {
        const queuedReadyCount = uploadQueue.filter(
          i => i.status === 'queued' && i.mediaType
        ).length;
        const doneQueueCount = uploadQueue.filter(i => i.status === 'done').length;
        const totalQueueCount = uploadQueue.length;
        const activeUploadingIndex = uploadQueue.findIndex(i => i.status === 'uploading');
        const singleQueueItem = uploadQueue.length === 1 ? uploadQueue[0] : null;
        const singleAutoDest = singleQueueItem?.mediaType
          ? detectUploadDestination(
              singleQueueItem.mediaType,
              singleQueueItem.orientation,
              singleQueueItem.durationSeconds
            )
          : null;

        return (
          <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4">
            <div className="relative w-full max-w-md max-h-[95dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#d99b52]/50 bg-[linear-gradient(155deg,#2a0813,#0a261e)] p-5 sm:p-6 shadow-2xl text-[#faf5ea]">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#f9eed4]">Upload to Studio</h2>
                  <p className="text-xs text-[#cbbba2]">
                    Pick 1 or multiple files — uploads one by one automatically
                  </p>
                </div>
                <button
                  type="button"
                  disabled={queueRunning || uploading}
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (queueRunning || uploading) return;
                    resetUploadForm();
                    setIsUploadOpen(false);
                  }}
                  aria-label="Close upload dialog"
                  className="w-10 h-10 rounded-xl bg-black/45 border border-white/15 flex items-center justify-center text-[#e5d8c2] hover:bg-white/10 disabled:opacity-40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {uploadDoneLabel ? (
                <div className="py-6 px-3 text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-600/95 border-2 border-emerald-200/80 flex items-center justify-center text-white shadow-xl">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-xl font-bold text-[#f9eed4]">Done</h3>
                    <p className="text-xs text-[#e5d8c2]">
                      Published <span className="font-bold text-[#f0cf7b]">{uploadDoneLabel}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetUploadForm();
                      setIsUploadOpen(false);
                    }}
                    className="w-full min-h-[48px] rounded-full mc-btn-copper text-sm font-bold"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <>
                  {uploadError && (
                    <div className="mb-4 p-3.5 rounded-2xl bg-rose-500/20 border border-rose-400/50 text-rose-200 text-xs font-medium flex items-start gap-2.5 shadow-lg">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                      <span className="leading-relaxed">{uploadError}</span>
                    </div>
                  )}

                  {queueSummaryLabel && (
                    <div className="mb-4 p-3 rounded-xl bg-amber-950/60 border border-[#d99b52]/50 text-[#f9eed4] text-xs font-medium">
                      {queueSummaryLabel}
                    </div>
                  )}

                  <form onSubmit={handleSubmitUpload} className="space-y-4">
                    {totalQueueCount === 0 ? (
                      <label className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black/70 border border-dashed border-[#d99b52]/55 shadow-xl flex flex-col items-center justify-center gap-2.5 p-6 text-center cursor-pointer hover:bg-white/[0.03] transition">
                        <input
                          type="file"
                          accept={MEDIA_FILE_ACCEPT}
                          multiple
                          onChange={handleFileChange}
                          className="hidden"
                        />
                        <div className="w-14 h-14 rounded-2xl bg-[#d99b52]/20 border border-[#d99b52]/50 flex items-center justify-center text-[#f0cf7b]">
                          <UploadCloud className="w-7 h-7" />
                        </div>
                        <p className="text-sm font-bold text-[#f9eed4]">
                          Tap to pick photo(s) or video(s)
                        </p>
                        <p className="text-[11px] text-[#cbbba2]">
                          All video formats supported · Max {MAX_VIDEO_SIZE_LABEL} · resumable chunks
                        </p>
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
                                ? 'h-[240px] max-w-full mx-auto'
                                : 'w-full max-h-[240px]'
                              : 'w-full aspect-video'
                          } rounded-2xl overflow-hidden bg-black/70 border border-[#d99b52]/40 shadow-xl flex items-center justify-center`}
                        >
                          {singleQueueItem.status === 'inspecting' ? (
                            <div className="flex flex-col items-center gap-2.5 text-[#f0cf7b] p-6 text-center">
                              <Loader2 className="w-8 h-8 animate-spin" />
                              <span className="text-xs font-semibold">Auto-detecting media...</span>
                            </div>
                          ) : singleQueueItem.previewUrl && singleQueueItem.mediaType ? (() => {
                            const previewFilterId = singleQueueItem.filterId || 'original';
                            const previewIntensity = singleQueueItem.filterIntensity ?? 100;
                            const previewPreset = getFilterById(previewFilterId);
                            const previewCss = isComparingUploadFilter
                              ? 'none'
                              : buildCssFilterString(previewPreset, previewIntensity);
                            const previewOverlays = isComparingUploadFilter
                              ? {}
                              : getFilterOverlayProps(previewPreset, previewIntensity);
                            return (
                              <>
                                {singleQueueItem.mediaType === 'video' ? (
                                  <>
                                    <video
                                      ref={uploadVideoRef}
                                      src={singleQueueItem.previewUrl}
                                      muted
                                      playsInline
                                      controls
                                      onLoadedMetadata={e => {
                                        e.currentTarget.playbackRate = singleQueueItem.playbackSpeed ?? 1;
                                      }}
                                      style={
                                        previewCss !== 'none' ? { filter: previewCss } : undefined
                                      }
                                      className="w-full h-full object-contain bg-black"
                                    />
                                    {singleQueueItem.chromaKey?.enabled && (
                                      <ChromaKeyCanvasOverlay
                                        videoRef={uploadVideoRef}
                                        chromaKey={singleQueueItem.chromaKey}
                                        filterPreset={isComparingUploadFilter ? undefined : previewPreset}
                                        filterIntensity={previewIntensity}
                                        eyedropperActive={isEffectsEyedropperActive}
                                        onPickColor={hex => {
                                          updateQueueItem(singleQueueItem.id, {
                                            chromaKey: {
                                              ...(singleQueueItem.chromaKey || DEFAULT_CHROMA_KEY),
                                              enabled: true,
                                              keyColor: hex,
                                            },
                                          });
                                          setIsEffectsEyedropperActive(false);
                                        }}
                                        className="absolute inset-0 object-contain"
                                      />
                                    )}
                                  </>
                                ) : (
                                  <img
                                    src={
                                      singleQueueItem.chromaKey?.enabled && uploadImageChromaPreviewUrl
                                        ? uploadImageChromaPreviewUrl
                                        : singleQueueItem.previewUrl
                                    }
                                    alt="Preview"
                                    style={
                                      previewCss !== 'none' ? { filter: previewCss } : undefined
                                    }
                                    className="w-full h-full object-contain bg-black"
                                  />
                                )}
                                {previewOverlays.tintStyle && !singleQueueItem.chromaKey?.enabled && (
                                  <div
                                    className="pointer-events-none absolute inset-0"
                                    style={previewOverlays.tintStyle}
                                  />
                                )}
                                {previewOverlays.vignetteStyle && (
                                  <div
                                    className="pointer-events-none absolute inset-0"
                                    style={previewOverlays.vignetteStyle}
                                  />
                                )}
                              </>
                            );
                          })() : (
                            <div className="p-4 text-center text-xs text-rose-200">
                              {singleQueueItem.error || 'Unable to preview file.'}
                            </div>
                          )}
                        </div>

                        {singleQueueItem.filterBadge && (
                          <div className="rounded-xl px-3.5 py-2 border border-emerald-400/40 bg-emerald-950/45 flex items-center justify-between text-xs font-semibold text-emerald-100">
                            <span className="flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#eab97c]" />
                              <span>Enhancement Applied</span>
                            </span>
                            <span className="font-bold text-[#f4cf8e]">
                              {singleQueueItem.filterBadge}
                            </span>
                          </div>
                        )}

                        {singleQueueItem.mediaType && !queueRunning && (
                          <UploadFilterPanel
                            mediaType={singleQueueItem.mediaType}
                            selectedFilterId={singleQueueItem.filterId || 'original'}
                            intensity={singleQueueItem.filterIntensity ?? 100}
                            isComparingOriginal={isComparingUploadFilter}
                            onSelectFilter={nextFilterId => {
                              const preset = getFilterById(nextFilterId);
                              updateQueueItem(singleQueueItem.id, {
                                filterId: nextFilterId,
                                filterIntensity:
                                  singleQueueItem.filterIntensity ?? 100,
                                filterBadge:
                                  nextFilterId !== 'original' ? preset.name : undefined,
                              });
                            }}
                            onChangeIntensity={nextVal =>
                              updateQueueItem(singleQueueItem.id, {
                                filterIntensity: nextVal,
                              })
                            }
                            onCompareStart={() => setIsComparingUploadFilter(true)}
                            onCompareEnd={() => setIsComparingUploadFilter(false)}
                            onOpenBeautyCam={
                              singleQueueItem.mediaType === 'image'
                                ? () => handleOpenBeautyCam(singleQueueItem)
                                : undefined
                            }
                          />
                        )}

                        {singleQueueItem.mediaType && !queueRunning && (
                          <VideoEffectsPanel
                            mediaType={singleQueueItem.mediaType}
                            durationSeconds={singleQueueItem.durationSeconds}
                            speed={singleQueueItem.playbackSpeed ?? 1}
                            chromaKey={singleQueueItem.chromaKey ?? DEFAULT_CHROMA_KEY}
                            eyedropperActive={isEffectsEyedropperActive}
                            baking={bakingUploadFx}
                            bakeProgress={bakeUploadProgress}
                            onChangeSpeed={nextSpeed => {
                              updateQueueItem(singleQueueItem.id, { playbackSpeed: nextSpeed });
                              if (uploadVideoRef.current) {
                                uploadVideoRef.current.playbackRate = nextSpeed;
                              }
                            }}
                            onChangeChromaKey={nextChroma =>
                              updateQueueItem(singleQueueItem.id, { chromaKey: nextChroma })
                            }
                            onToggleEyedropper={
                              singleQueueItem.mediaType === 'video'
                                ? () => setIsEffectsEyedropperActive(prev => !prev)
                                : undefined
                            }
                            onBakeVideo={
                              singleQueueItem.mediaType === 'video'
                                ? () => void handleBakeQueueEffects(singleQueueItem.id)
                                : undefined
                            }
                          />
                        )}

                        {singleAutoDest && (
                          <div className="rounded-xl px-3.5 py-2.5 border border-[#d99b52]/45 bg-black/35 flex items-center justify-between text-xs font-bold text-[#f9eed4]">
                            <span className="text-[#cbbba2] font-medium">Auto-detected:</span>
                            <span className="text-[#f0cf7b]">{singleAutoDest.label}</span>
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
                          <label className="block text-xs font-medium text-[#cbbba2] mb-1">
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
                            className="w-full min-h-[46px] rounded-xl bg-black/45 border border-[#d99b52]/40 px-4 text-sm text-white placeholder:text-[#a89b87] focus:outline-none focus:border-[#e5c158] shadow-inner disabled:opacity-60"
                          />
                        </div>

                        {singleQueueItem.status === 'uploading' && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-bold text-[#f0cf7b]">
                              <span className="truncate pr-2">
                                {singleQueueItem.statusNote || 'Uploading chunks...'}
                              </span>
                              <span className="font-mono shrink-0">
                                {singleQueueItem.progress}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-black/50 border border-[#d99b52]/35 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#8b1738] via-[#d99b52] to-[#10b981] transition-all duration-300"
                                style={{ width: `${singleQueueItem.progress}%` }}
                              />
                            </div>
                            {singleQueueItem.bytesTotal && singleQueueItem.bytesTotal > 0 && (
                              <div className="flex items-center justify-end text-[10px] text-[#cbbba2] font-mono">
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
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs px-1">
                          <span className="font-bold text-[#f0cf7b]">
                            Queue: {totalQueueCount} files
                          </span>
                          <span className="text-[#cbbba2] font-mono">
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
                      </div>
                    )}

                    {!queueRunning && (
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="block cursor-pointer w-full">
                          <input
                            type="file"
                            accept={MEDIA_FILE_ACCEPT}
                            multiple
                            onChange={handleFileChange}
                            className="hidden"
                          />
                          <div className="w-full min-h-[42px] rounded-xl mc-btn-raised px-2 py-2 flex items-center justify-center gap-1 text-[11px] font-bold text-[#f5ebd6]">
                            <UploadCloud className="w-3.5 h-3.5 text-[#d99b52] shrink-0" />
                            <span className="truncate">
                              {totalQueueCount > 0 ? 'More' : 'Files'}
                            </span>
                          </div>
                        </label>

                        <button
                          type="button"
                          onClick={handleOpenRecorder}
                          className="w-full min-h-[42px] rounded-xl mc-btn-raised px-2 py-2 flex items-center justify-center gap-1 text-[11px] font-bold text-[#f4cf8e]"
                        >
                          <Film className="w-3.5 h-3.5 text-[#eab97c] shrink-0" />
                          <span className="truncate">Record</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleOpenBeautyCam(
                              singleQueueItem?.mediaType === 'image' ? singleQueueItem : undefined
                            )
                          }
                          className="w-full min-h-[42px] rounded-xl mc-btn-copper px-2 py-2 flex items-center justify-center gap-1 text-[11px] font-bold"
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Beauty Cam</span>
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={queueRunning || inspectingFile || queuedReadyCount === 0}
                      className="w-full min-h-[52px] py-3.5 rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] hover:brightness-110 text-white font-extrabold text-sm tracking-wide flex items-center justify-center gap-2 shadow-xl disabled:opacity-40 transition"
                    >
                      {queueRunning ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>
                            Uploading{' '}
                            {activeUploadingIndex >= 0
                              ? `${activeUploadingIndex + 1} of ${totalQueueCount}`
                              : '...'}
                          </span>
                        </>
                      ) : queuedReadyCount > 1 ? (
                        <>
                          <UploadCloud className="w-5 h-5" />
                          <span>Upload All ({queuedReadyCount}) One by One</span>
                        </>
                      ) : (
                        <>
                          <UploadCloud className="w-5 h-5" />
                          <span>Upload</span>
                        </>
                      )}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* CREATOR STUDIO PROFILE OVERLAY */}
      {(activeProfile || profileLoading) && (
        <div className="fixed inset-x-0 top-0 bottom-16 z-30 bg-[#0b060a] text-[#faf5ea] overflow-y-auto">
          {profileLoading && !activeProfile ? (
            <div className="h-[calc(100dvh-4rem)] flex items-center justify-center gap-2 text-[#f0cf7b]">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-xs">Loading creator profile...</span>
            </div>
          ) : activeProfile ? (
            <div className="max-w-xl mx-auto min-h-[100dvh] pb-12">
              {/* Cover Image */}
              <div className="relative h-48 sm:h-56 w-full bg-[#1a0a12] overflow-hidden">
                <StudioCover
                  src={activeProfile.coverUrl}
                  alt={`${activeProfile.name} cover`}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0b060a] via-black/25 to-black/50" />

                <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setActiveProfile(null)}
                    className="min-h-[44px] px-3.5 py-2 rounded-full bg-black/65 border border-white/20 backdrop-blur-md text-xs font-semibold text-white flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-4 h-4 text-[#f0cf7b]" />
                    <span>Back to Shorts</span>
                  </button>

                  {canEditActiveProfile && (
                    <button
                      type="button"
                      onClick={openEditProfileModal}
                      className="min-h-[44px] px-4 py-2 rounded-full bg-gradient-to-r from-[#8b1738] to-[#c98b40] border border-[#f0cf7b]/60 text-xs font-bold text-white flex items-center gap-1.5 shadow-lg"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>
              </div>

              {/* DP + Name + Category + Bio */}
              <div className="px-4 sm:px-6 -mt-12 relative z-10 space-y-3">
                <div className="flex items-end justify-between gap-3">
                  <StudioAvatar
                    src={activeProfile.avatar}
                    name={activeProfile.name}
                    className="w-24 h-24 rounded-full border-4 border-[#0b060a] shadow-2xl"
                    textClassName="text-2xl"
                  />
                  <span className="mb-2 px-3 py-1 rounded-full bg-[#2a0813] border border-[#d99b52]/40 text-[11px] font-bold uppercase tracking-wider text-[#f0cf7b]">
                    {activeProfile.category || 'Creator'}
                  </span>
                </div>

                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-display text-2xl font-bold text-[#f9eed4]">{activeProfile.name}</h2>
                    <VerifiedBadge isVerified={activeProfile.isVerified} mode="icon" />
                  </div>
                  <p className="text-xs text-[#cbbba2]">@{activeProfile.username}</p>
                </div>

                {activeProfile.bio && (
                  <p className="text-sm text-[#e5d8c2] leading-relaxed">{activeProfile.bio}</p>
                )}

                {/* Posts Grid Switcher */}
                <div className="pt-2 border-t border-white/10 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setProfileTab('shorts')}
                    className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold transition ${
                      profileTab === 'shorts'
                        ? 'bg-[#d99b52] text-[#1d050c]'
                        : 'bg-white/5 text-[#cbbba2] hover:text-white'
                    }`}
                  >
                    Shorts ({profileShorts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProfileTab('long')}
                    className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold transition ${
                      profileTab === 'long'
                        ? 'bg-[#d99b52] text-[#1d050c]'
                        : 'bg-white/5 text-[#cbbba2] hover:text-white'
                    }`}
                  >
                    Long Videos ({profileLongVideos.length})
                  </button>
                </div>

                {/* Grid of Posts */}
                {profileTab === 'shorts' ? (
                  profileShorts.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#cbbba2] rounded-2xl border border-white/10 bg-white/[0.02]">
                      No Shorts posted yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {profileShorts.map(post => {
                        const tileImg = sanitizeMediaSrc(
                          post.mediaType === 'image' ? post.mediaUrl : post.thumbnailUrl,
                          '/media/posters/poster_cinema_horizon.jpg'
                        );
                        return (
                          <button
                            key={post.id}
                            type="button"
                            onClick={() => {
                              const feedIdx = shorts.findIndex(s => s.id === post.id);
                              setActiveProfile(null);
                              if (feedIdx >= 0) {
                                window.setTimeout(() => scrollToSlide(feedIdx), 60);
                              }
                            }}
                            className="relative aspect-[3/4] rounded-xl overflow-hidden bg-black border border-white/10 group"
                          >
                            {post.mediaType === 'video' ? (
                              <video
                                src={sanitizeMediaSrc(post.mediaUrl, '')}
                                poster={tileImg}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-full h-full object-cover group-hover:scale-105 transition"
                              />
                            ) : (
                              <img
                                src={tileImg}
                                alt={post.caption}
                                className="w-full h-full object-cover group-hover:scale-105 transition"
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                            <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between text-[10px] font-bold text-white">
                              <span className="flex items-center gap-1">
                                <Heart className="w-3 h-3 fill-white" />
                                {post.likesCount}
                              </span>
                              {post.mediaType === 'video' && (
                                <Play className="w-3 h-3 fill-white" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : profileLongVideos.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#cbbba2] rounded-2xl border border-white/10 bg-white/[0.02]">
                    No Long Videos (120s+) posted yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    {profileLongVideos.map(lv => (
                      <button
                        key={lv.id}
                        type="button"
                        onClick={() => setPlayingLongVideo(lv)}
                        className="text-left rounded-2xl overflow-hidden bg-white/[0.03] border border-white/10 hover:border-[#d99b52]/50 transition"
                      >
                        <div className="relative aspect-video bg-black">
                          {lv.thumbnailUrl ? (
                            <img
                              src={sanitizeMediaSrc(lv.thumbnailUrl, '')}
                              alt={lv.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <video
                              src={sanitizeMediaSrc(lv.videoUrl, '')}
                              preload="metadata"
                              muted
                              playsInline
                              className="w-full h-full object-contain bg-black"
                            />
                          )}
                          <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-black/80 text-[10px] font-mono text-[#f0cf7b]">
                            {formatDurationMMSS(lv.durationSeconds)}
                          </span>
                        </div>
                        <div className="p-2.5">
                          <p className="text-xs font-bold text-[#f9eed4] line-clamp-1">{lv.title}</p>
                          <p className="text-[11px] text-[#cbbba2] mt-0.5">{lv.category}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* LONG VIDEO INLINE PLAYER MODAL (for viewing 120s+ creator uploads on profile) */}
      {playingLongVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 sm:p-6">
          <div className="w-full max-w-2xl rounded-2xl bg-[#12070c] border border-[#d99b52]/40 overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-sm text-[#f9eed4] truncate">
                  {playingLongVideo.title}
                </h3>
                <p className="text-[11px] text-[#cbbba2]">
                  {playingLongVideo.category} · {formatDurationMMSS(playingLongVideo.durationSeconds)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const shareUrl = buildShareUrl('video', playingLongVideo.id);
                    const res = await shareExactLink({
                      title: playingLongVideo.title,
                      text: playingLongVideo.caption || playingLongVideo.title,
                      url: shareUrl,
                    });
                    if (res === 'copied') showToast('success', 'Video link copied!');
                    else if (res === 'failed') showToast('info', `Link: ${shareUrl}`);
                  }}
                  aria-label="Share video"
                  className="min-h-[36px] px-3 rounded-xl bg-black/45 border border-[#d99b52]/45 text-xs font-bold text-[#f0cf7b] flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPlayingLongVideo(null)}
                  aria-label="Close video player"
                  className="w-9 h-9 rounded-xl bg-black/40 border border-white/15 flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <AdaptiveVideoPlayer
              src={playingLongVideo.videoUrl}
              poster={playingLongVideo.thumbnailUrl}
              controls
              autoPlay
              playsInline
              maxHeightClass="max-h-[72dvh]"
            />
            {playingLongVideo.caption && (
              <p className="px-4 py-3 text-xs text-[#e5d8c2]">{playingLongVideo.caption}</p>
            )}
          </div>
        </div>
      )}

      {/* OWNER PROFILE EDIT MODAL (DP, Cover Image, Name, Category, Bio) */}
      {isEditProfileOpen && activeProfile && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4">
          <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#d99b52]/50 bg-[linear-gradient(155deg,#2a0813,#0a261e)] p-5 sm:p-6 shadow-2xl text-[#faf5ea]">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#f9eed4]">Edit Creator Profile</h3>
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(false)}
                aria-label="Close edit dialog"
                className="w-10 h-10 rounded-xl bg-black/40 border border-white/15 flex items-center justify-center text-[#e5d8c2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfileEdit} className="space-y-4">
              {/* Cover Image Picker */}
              <div>
                <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Cover Image</label>
                <label className="block relative h-28 rounded-2xl overflow-hidden border border-[#d99b52]/40 cursor-pointer group">
                  <StudioCover
                    src={editCoverPreview}
                    alt="Cover preview"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/45 flex items-center justify-center gap-1.5 text-xs font-bold text-white">
                    <Camera className="w-4 h-4 text-[#f0cf7b]" />
                    <span>Change Cover</span>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => void handleEditImageSelect(e, 'cover')}
                  />
                </label>
              </div>

              {/* DP Picker */}
              <div className="flex items-center gap-4">
                <label className="relative w-20 h-20 rounded-full overflow-hidden border-2 border-[#f0cf7b] cursor-pointer shrink-0">
                  <StudioAvatar
                    src={editAvatarPreview}
                    name={editName || activeProfile.name}
                    className="w-full h-full rounded-full"
                    textClassName="text-lg"
                  />
                  <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                    <Camera className="w-5 h-5 text-white" />
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => void handleEditImageSelect(e, 'avatar')}
                  />
                </label>
                <div className="text-xs text-[#cbbba2]">
                  <p className="font-semibold text-[#f9eed4]">Profile Photo (DP)</p>
                  <p>Tap photo to upload a new profile picture from your phone.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Name</label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-3 w-4 h-4 text-[#d99b52]" />
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#e5c158]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Category</label>
                <input
                  type="text"
                  required
                  value={editCategory}
                  onChange={e => setEditCategory(e.target.value)}
                  placeholder="e.g. Movies & Cinema"
                  className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#e5c158]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Bio</label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={e => setEditBio(e.target.value)}
                  placeholder="Tell viewers about your studio..."
                  className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#e5c158]"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
              >
                {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Save Profile</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* LIVE 9:16 SHORTS RECORDER WITH REAL-TIME VIDEO FILTER SELECTION DRAWER */}
      <ShortsRecorderModal
        isOpen={isRecorderOpen}
        onClose={() => setIsRecorderOpen(false)}
        onUseRecordedVideo={(file, filterName) => {
          void handleUseRecordedVideo(file, filterName);
        }}
      />

      {/* BEAUTY CAM FOR IMAGES (LIVE CAMERA & GALLERY PHOTO EDITOR) */}
      <BeautyCamModal
        isOpen={isBeautyCamOpen}
        initialFile={beautyInitialFile}
        onClose={() => {
          setIsBeautyCamOpen(false);
          setBeautyTargetQueueId(null);
          setBeautyInitialFile(null);
        }}
        onUsePhoto={(file, label) => {
          void handleUseBeautyPhoto(file, label);
        }}
        onPublishToStudio={handlePublishBeautyPhoto}
      />
    </div>
  );
};
