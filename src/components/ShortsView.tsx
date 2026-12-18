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
import { inspectMediaUpload, DetectedOrientation } from '../utils/mediaInspect';
import { VerifiedBadge } from './VerifiedBadge';
import { MomiLogo } from './MomiLogo';
import { StudioAvatar, StudioCover } from './StudioMedia';
import {
  ArrowLeft,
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
  Video as VideoIcon,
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
  onClearInitialShortId?: () => void;
  onRequireAuth: () => void;
  onBackToLanding: () => void;
  onUpdateUser?: (user: User) => void;
  openUploadNonce?: number;
  openProfileNonce?: number;
  closeProfileNonce?: number;
  onProfileVisibilityChange?: (isOpen: boolean) => void;
}

const PRESET_CATEGORIES = [
  'Movies & Cinema',
  'Drama Series',
  'Fashion & Atelier',
  'Music & Audio',
  'Learning Courses',
  'Culinary Arts',
  'Tech & Engineering',
  'Architecture & Design',
  'Travel & Documentaries',
  'General',
];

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
  onClearInitialShortId,
  onRequireAuth,
  onBackToLanding,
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

  // Upload state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadFormatTab, setUploadFormatTab] = useState<'short' | 'landscape' | 'vibe'>('short');
  const [pendingUploadAfterLogin, setPendingUploadAfterLogin] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState('');
  const [detectedMediaType, setDetectedMediaType] = useState<'image' | 'video' | null>(null);
  const [detectedDuration, setDetectedDuration] = useState(0);
  const [detectedOrientation, setDetectedOrientation] = useState<DetectedOrientation | null>(null);
  const [detectedDims, setDetectedDims] = useState<{ w: number; h: number } | null>(null);
  const [thumbnailBlob, setThumbnailBlob] = useState<Blob | null>(null);
  const [inspectingFile, setInspectingFile] = useState(false);
  const [caption, setCaption] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [category, setCategory] = useState('Movies & Cinema');
  const [customCategory, setCustomCategory] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');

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
        .filter((row: any) => {
          const dur = Number(row.duration_seconds || 0);
          const cat = String(row.category || '').toLowerCase();
          return dur < 120 && !cat.startsWith('landscape') && !cat.startsWith('vibe');
        })
        .map((row: any) => {
          const uid = String(row.user_id || '');
          const prof = profileById.get(uid);
          const studio =
            studioByKey.get(uid) ||
            studioByKey.get(String(row.profile_id || '')) ||
            studioByKey.get(String(row.author_username || ''));
          const authorName = studio?.name || prof?.name || row.author_name || 'MomiCore Studio';
          const authorUsername =
            studio?.username || studio?.handle || prof?.username || row.author_username || 'studio';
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

  // Autoplay active video, pause others, sync mute state
  useEffect(() => {
    shorts.forEach((item, idx) => {
      if (item.mediaType !== 'video') return;
      const vid = videoRefs.current[item.id];
      if (!vid) return;
      vid.muted = isMuted;
      const isManuallyPaused = Boolean(pausedIds[item.id]);
      if (idx === activeIndex && !isManuallyPaused && !isUploadOpen && !activeProfile) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    });
  }, [activeIndex, shorts, isMuted, pausedIds, isUploadOpen, activeProfile]);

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
      if (isUploadOpen || activeProfile || isEditProfileOpen || playingLongVideo) return;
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
  }, [activeIndex, isUploadOpen, activeProfile, isEditProfileOpen, playingLongVideo, scrollToSlide]);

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

  const resetUploadForm = () => {
    if (filePreviewUrl && filePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(filePreviewUrl);
    }
    setSelectedFile(null);
    setFilePreviewUrl('');
    setDetectedMediaType(null);
    setDetectedDuration(0);
    setDetectedOrientation(null);
    setDetectedDims(null);
    setThumbnailBlob(null);
    setUploadFormatTab('short');
    setCaption('');
    setTitleInput('');
    setCustomCategory('');
    setUploadError('');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setInspectingFile(true);
    if (filePreviewUrl && filePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(filePreviewUrl);
    }
    try {
      const info = await inspectMediaUpload(file);
      setSelectedFile(info.normalizedFile || file);
      setDetectedMediaType(info.mediaType);
      setDetectedDuration(info.durationSeconds);
      setDetectedOrientation(info.orientation);
      setDetectedDims({ w: info.width, h: info.height });
      setThumbnailBlob(info.thumbnailBlob);
      setFilePreviewUrl(info.previewUrl);
      setUploadFormatTab(prev => {
        if (prev === 'vibe') return 'vibe';
        if (info.orientation === 'landscape' || info.durationSeconds >= 120) {
          return 'landscape';
        }
        return 'short';
      });
    } catch (err: any) {
      setSelectedFile(null);
      setDetectedMediaType(null);
      setDetectedDuration(0);
      setDetectedOrientation(null);
      setDetectedDims(null);
      setUploadError(err?.message || 'Unable to inspect selected file.');
    } finally {
      setInspectingFile(false);
      e.target.value = '';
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

    if (!selectedFile || !detectedMediaType) {
      setUploadError('Please select a photo or video from your phone.');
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

    const chosenCategory =
      category === '__custom__' ? customCategory.trim() || 'General' : category;

    setUploading(true);
    setUploadProgress(0);
    try {
      // 1. Upload media file to Supabase Storage bucket 'shorts'
      setUploadProgress(25);
      const fileExt = selectedFile.name.split('.').pop() || (detectedMediaType === 'video' ? 'mp4' : 'jpg');
      const fileName = `creator_${sessionUser.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${fileExt}`;
      const filePath = `uploads/${fileName}`;

      const { error: storageErr } = await supabase.storage.from('shorts').upload(filePath, selectedFile, {
        cacheControl: '3600',
        upsert: true,
        contentType: selectedFile.type || (detectedMediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
      });

      if (storageErr) {
        throw new Error(`Storage upload error: ${storageErr.message}`);
      }

      const { data: pubData } = supabase.storage.from('shorts').getPublicUrl(filePath);
      const publicUrl = pubData?.publicUrl || '';

      setUploadProgress(65);
      if (!publicUrl) {
        throw new Error('Could not retrieve public URL from Supabase Storage bucket "shorts".');
      }

      // 2. Upload thumbnail to Supabase Storage bucket 'shorts' if video
      let uploadedThumbUrl = detectedMediaType === 'image' ? publicUrl : '';
      if (detectedMediaType === 'video' && thumbnailBlob) {
        const thumbName = `thumb_${sessionUser.id}_${Date.now()}.jpg`;
        const thumbPath = `uploads/${thumbName}`;
        const { error: thumbErr } = await supabase.storage.from('shorts').upload(thumbPath, thumbnailBlob, {
          cacheControl: '3600',
          upsert: true,
          contentType: 'image/jpeg',
        });
        if (!thumbErr) {
          const { data: thumbPub } = supabase.storage.from('shorts').getPublicUrl(thumbPath);
          uploadedThumbUrl = thumbPub?.publicUrl || '';
        }
      }

      setUploadProgress(85);
      const nowIso = new Date().toISOString();
      const finalDuration = detectedMediaType === 'image' ? 0 : Math.max(1, detectedDuration);
      const aspectRatioLabel =
        detectedOrientation === 'landscape' || uploadFormatTab === 'landscape' ? '16:9' : '9:16';

      if (uploadFormatTab === 'vibe') {
        const twentyFourHoursMs = 24 * 60 * 60 * 1000;
        const expiresIso = new Date(Date.now() + twentyFourHoursMs).toISOString();
        let savedToVibes = false;

        let { data: vibeRow, error: vibeErr } = await supabase
          .from('vibes')
          .insert({
            user_id: sessionUser.id,
            author_name: currentUser.name,
            author_username: currentUser.username,
            media_type: detectedMediaType,
            media_url: publicUrl,
            thumbnail_url: uploadedThumbUrl || null,
            caption: caption.trim(),
            aspect_ratio: aspectRatioLabel,
            duration_seconds: finalDuration,
            created_at: nowIso,
            expires_at: expiresIso,
          })
          .select('id, created_at')
          .single();

        if (vibeErr && /column|schema cache/i.test(vibeErr.message || '')) {
          const retryVibe = await supabase
            .from('vibes')
            .insert({
              user_id: sessionUser.id,
              media_type: detectedMediaType,
              media_url: publicUrl,
              caption: caption.trim(),
              duration_seconds: finalDuration,
              created_at: nowIso,
              expires_at: expiresIso,
            })
            .select('id, created_at')
            .single();
          vibeRow = retryVibe.data;
          vibeErr = retryVibe.error;
        }

        if (!vibeErr && vibeRow) {
          savedToVibes = true;
        } else {
          let { data: fallbackPost, error: fallbackErr } = await supabase
            .from('posts')
            .insert({
              user_id: sessionUser.id,
              profile_id: sessionUser.id,
              author_name: currentUser.name,
              author_username: currentUser.username,
              author_cover: currentUser.bannerUrl || '',
              author_bio: currentUser.bio || 'MomiCore Creator',
              author_is_verified: Boolean(currentUser.isVerified),
              media_type: detectedMediaType,
              media_url: publicUrl,
              thumbnail_url: uploadedThumbUrl || (detectedMediaType === 'image' ? publicUrl : null),
              caption: caption.trim(),
              category: 'Vibe · 24h',
              duration_seconds: finalDuration,
              likes_count: 0,
              created_at: nowIso,
            })
            .select('id, created_at')
            .single();

          if (fallbackErr && /column|schema cache/i.test(fallbackErr.message || '')) {
            const retryFallback = await supabase
              .from('posts')
              .insert({
                user_id: sessionUser.id,
                media_type: detectedMediaType,
                media_url: publicUrl,
                thumbnail_url: uploadedThumbUrl || (detectedMediaType === 'image' ? publicUrl : null),
                caption: caption.trim(),
                category: 'Vibe · 24h',
                duration_seconds: finalDuration,
                likes_count: 0,
                created_at: nowIso,
              })
              .select('id, created_at')
              .single();
            fallbackPost = retryFallback.data;
            fallbackErr = retryFallback.error;
          }

          if (fallbackErr || !fallbackPost) {
            throw new Error(fallbackErr?.message || vibeErr?.message || 'Could not save Vibe.');
          }
          vibeRow = fallbackPost;
        }

        try {
          const existing = JSON.parse(window.localStorage.getItem('momicore_vibes_24h') || '[]');
          const entry = {
            id: `${savedToVibes ? 'db-vibe' : 'post-vibe'}-${String(vibeRow?.id || Date.now())}`,
            studioName: currentUser.name,
            username: currentUser.username,
            avatar: sanitizeMediaSrc(currentUser.avatar, ''),
            mediaType: detectedMediaType,
            mediaUrl: publicUrl,
            caption: caption.trim(),
            isVerified: Boolean(currentUser.isVerified),
            createdAtMs: Date.now(),
            likesCount: 0,
          };
          window.localStorage.setItem(
            'momicore_vibes_24h',
            JSON.stringify([entry, ...(Array.isArray(existing) ? existing : [])])
          );
        } catch {
          // Ignore storage restrictions
        }

        setUploadProgress(100);
        resetUploadForm();
        setIsUploadOpen(false);
        setShowUploadSuccessAnim(true);
        window.setTimeout(() => setShowUploadSuccessAnim(false), 1800);
        showToast('success', 'Posted 24h Vibe!');
        return;
      }

      const targetCategory =
        uploadFormatTab === 'landscape'
          ? `Landscape · ${chosenCategory}`
          : chosenCategory;

      // 3. INSERT directly into Supabase public.posts and wait for success BEFORE closing modal
      let { data: insertedPost, error: insertError } = await supabase
        .from('posts')
        .insert({
          user_id: sessionUser.id,
          profile_id: sessionUser.id,
          author_name: currentUser.name,
          author_username: currentUser.username,
          author_cover: currentUser.bannerUrl || '',
          author_bio: currentUser.bio || 'MomiCore Creator',
          author_is_verified: Boolean(currentUser.isVerified),
          media_type: detectedMediaType,
          media_url: publicUrl,
          thumbnail_url: uploadedThumbUrl || (detectedMediaType === 'image' ? publicUrl : null),
          caption: caption.trim(),
          category: targetCategory,
          duration_seconds: finalDuration,
          likes_count: 0,
          created_at: nowIso,
        })
        .select('id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at')
        .single();

      if (insertError && /column|schema cache/i.test(insertError.message || '')) {
        const retryRes = await supabase
          .from('posts')
          .insert({
            user_id: sessionUser.id,
            media_type: detectedMediaType,
            media_url: publicUrl,
            thumbnail_url: uploadedThumbUrl || (detectedMediaType === 'image' ? publicUrl : null),
            caption: caption.trim(),
            category: targetCategory,
            duration_seconds: finalDuration,
            likes_count: 0,
            created_at: nowIso,
          })
          .select('id, user_id, media_type, media_url, caption, category, duration_seconds, likes_count, created_at')
          .single();
        insertedPost = retryRes.data;
        insertError = retryRes.error;
      }

      if (insertError) {
        throw new Error(`Supabase insert failed: ${insertError.message}`);
      }
      if (!insertedPost) {
        throw new Error('Supabase did not confirm the saved post.');
      }

      setUploadProgress(100);

      let pioneerUnlockedNow = false;
      if (detectedMediaType === 'video') {
        const pioneerRes = await syncPioneerAutoVerification(sessionUser.id);
        pioneerUnlockedNow = pioneerRes.newlyUnlocked;
      }

      // 4. Re-fetch feed directly from Supabase (do NOT rely on local-only state)
      await loadShortsFeed();
      const publishedFormat = uploadFormatTab;
      resetUploadForm();
      setIsUploadOpen(false);
      setShowUploadSuccessAnim(true);
      window.setTimeout(() => setShowUploadSuccessAnim(false), 1800);

      if (pioneerUnlockedNow) {
        showToast('success', 'Verified + BADGE Unlocked! 5 videos live — Extra 25% active!');
      } else if (publishedFormat === 'landscape') {
        showToast('success', 'Posted Landscape (16:9) to Studio Feed!');
      } else {
        showToast('success', 'Posted to Shorts (9:16)!');
        setActiveIndex(0);
        window.setTimeout(() => scrollToSlide(0), 120);
      }
    } catch (err: any) {
      setUploadError(err?.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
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

        const resolvedProfile: ShortsProfile = {
          id: profileId,
          userId: profileId,
          username:
            studioRow?.username ||
            studioRow?.handle ||
            profRow?.username ||
            firstPost?.author_username ||
            (isSelf ? currentUser!.username : 'creator'),
          name:
            studioRow?.name ||
            profRow?.name ||
            firstPost?.author_name ||
            (isSelf ? currentUser!.name : 'MomiCore Creator'),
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
        setProfileShorts(
          postRows.map((row: any) => ({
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
          }))
        );
        setProfileLongVideos(
          (Array.isArray(longRes.data) ? longRes.data : []).map((lv: any) => ({
            id: String(lv.id),
            userId: String(lv.user_id || profileId),
            profileId,
            title: String(lv.title || 'MomiCore Video'),
            caption: String(lv.description || ''),
            category: 'Long Video',
            videoUrl: String(lv.video_url || ''),
            thumbnailUrl: String(lv.thumbnail_url || '/media/posters/poster_cinema_horizon.jpg'),
            durationSeconds: Number(lv.duration || 0),
            likesCount: Number(lv.likes || 0),
            createdAt: String(lv.created_at || new Date().toISOString()),
            author: resolvedProfile,
          }))
        );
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
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${item.author?.name || 'MomiCore'} Short`,
          text: item.caption || 'Watch on MomiCore Shorts',
          url: shareUrl,
        });
        return;
      } catch {
        // Cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('success', 'Short link copied!');
    } catch {
      showToast('info', 'Ready to share Short.');
    }
  };

  const handleOpenComments = async (item: ShortItem) => {
    setCommentItem(item);
    setCommentDraft('');
    const seed = [
      { id: 'sc-1', author: 'studio.travels', text: 'Vertical 9:16 composition looks cinematic!' },
      { id: 'sc-2', author: 'nova.studio', text: 'Clean colors and lighting.' },
    ];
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

  const visibleShorts = searchFilter.trim()
    ? shorts.filter(s => {
        const q = searchFilter.trim().toLowerCase();
        return (
          s.caption.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.author?.name?.toLowerCase().includes(q) ||
          s.author?.username?.toLowerCase().includes(q)
        );
      })
    : shorts;

  return (
    <div className="relative h-[calc(100dvh-4rem)] w-full bg-[#060408] text-white overflow-hidden select-none">
      {/* Top Bar Matching Page 3 (MC Logo + Shorts | MomiCore + Search & Create Video) */}
      <div className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-3 sm:px-6 pt-3 pb-6 bg-gradient-to-b from-[#2f0613]/85 via-black/40 to-transparent">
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
                <span className="text-white/35">|</span>
                <span className="text-xs font-medium text-[#d2c1ab]">MomiCore</span>
              </div>
            </button>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsSearchOpen(v => !v)}
              aria-label="Search Shorts"
              className="mc-btn-raised w-9 h-9 rounded-full flex items-center justify-center"
            >
              <Search className="w-4 h-4 text-[#eeb97a]" />
            </button>

            <button
              type="button"
              onClick={handleUploadButtonPress}
              aria-label="Create Short"
              className="mc-btn-copper h-9 px-2.5 rounded-full flex items-center gap-1 text-[11px] font-bold"
            >
              <VideoIcon className="w-4 h-4" />
              <Plus className="w-3 h-3 stroke-[2.6]" />
            </button>
          </div>
        </div>

        {isSearchOpen && (
          <div className="pointer-events-auto max-w-[430px] mx-auto mt-2">
            <input
              type="search"
              value={searchFilter}
              onChange={e => setSearchFilter(e.target.value)}
              placeholder="Filter vertical 9:16 Shorts..."
              className="w-full min-h-[36px] rounded-full bg-black/75 border border-[#d89756]/55 px-4 text-xs text-white placeholder:text-[#d2c1ab]/75 focus:outline-none focus:border-[#eeb97a]"
            />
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
                : 'No 9:16 Shorts posted yet. Be the first Studio to upload!'}
            </p>
            <button
              type="button"
              onClick={handleUploadButtonPress}
              className="min-h-[44px] px-6 py-2.5 rounded-full mc-btn-copper text-xs font-bold flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Upload Short</span>
            </button>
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
                  {item.mediaType === 'video' ? (
                    <>
                      <video
                        ref={el => {
                          videoRefs.current[item.id] = el;
                        }}
                        src={mediaSrc}
                        poster={thumbSrc}
                        playsInline
                        loop
                        muted={isMuted}
                        preload={Math.abs(idx - activeIndex) <= 1 ? 'auto' : 'metadata'}
                        className="w-full h-full object-cover"
                      />
                      {isManuallyPaused && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 transition-opacity duration-150">
                          <div className="w-16 h-16 rounded-full bg-black/65 border border-white/25 backdrop-blur-md flex items-center justify-center">
                            <Play className="w-7 h-7 text-white fill-white ml-0.5" />
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <img
                      src={mediaSrc || thumbSrc}
                      alt={item.caption}
                      className="w-full h-full object-cover select-none"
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
                          {item.caption}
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

      {/* ONE UPLOAD MODAL (Simple, adaptive mobile design: big preview on top, 1 file button, 1 caption box, big Post Short button at bottom) */}
      {isUploadOpen && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4">
          <div className="relative w-full max-w-md max-h-[95dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#d99b52]/50 bg-[linear-gradient(155deg,#2a0813,#0a261e)] p-5 sm:p-6 shadow-2xl text-[#faf5ea]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#f9eed4]">Create Post</h2>
                <p className="text-xs text-[#cbbba2]">Share a Short or Video</p>
              </div>
              <button
                type="button"
                onPointerDown={e => e.stopPropagation()}
                onClick={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  resetUploadForm();
                  setIsUploadOpen(false);
                }}
                aria-label="Close upload dialog"
                className="w-10 h-10 rounded-xl bg-black/45 border border-white/15 flex items-center justify-center text-[#e5d8c2] hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 mb-3">
              <button
                type="button"
                onClick={() => setUploadFormatTab('short')}
                className={`min-h-[36px] rounded-xl text-[11px] font-bold px-1.5 ${
                  uploadFormatTab === 'short' ? 'mc-btn-copper' : 'mc-btn-raised'
                }`}
              >
                Short (9:16)
              </button>
              <button
                type="button"
                onClick={() => setUploadFormatTab('landscape')}
                className={`min-h-[36px] rounded-xl text-[11px] font-bold px-1.5 ${
                  uploadFormatTab === 'landscape' ? 'mc-btn-copper' : 'mc-btn-raised'
                }`}
              >
                Landscape (16:9)
              </button>
              <button
                type="button"
                onClick={() => setUploadFormatTab('vibe')}
                className={`min-h-[36px] rounded-xl text-[11px] font-bold px-1.5 ${
                  uploadFormatTab === 'vibe' ? 'mc-btn-copper' : 'mc-btn-raised'
                }`}
              >
                Vibe (24h)
              </button>
            </div>

            {uploadError && (
              <div className="mb-4 p-3.5 rounded-2xl bg-rose-500/20 border border-rose-400/50 text-rose-200 text-xs font-medium flex items-start gap-2.5 shadow-lg">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span className="leading-relaxed">{uploadError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitUpload} className="space-y-4">
              {/* TOP: AUTO-ADJUSTING PREVIEW BOX */}
              <div
                style={
                  detectedDims
                    ? { aspectRatio: `${detectedDims.w} / ${detectedDims.h}` }
                    : undefined
                }
                className={`relative ${
                  detectedDims
                    ? detectedOrientation === 'portrait'
                      ? 'h-[280px] max-w-full mx-auto'
                      : 'w-full max-h-[280px]'
                    : uploadFormatTab === 'landscape'
                    ? 'w-full aspect-video'
                    : 'aspect-[9/16] max-h-[280px] mx-auto'
                } rounded-2xl overflow-hidden bg-black/70 border border-[#d99b52]/40 shadow-xl flex items-center justify-center`}
              >
                {inspectingFile ? (
                  <div className="flex flex-col items-center gap-2.5 text-[#f0cf7b] p-6 text-center">
                    <Loader2 className="w-8 h-8 animate-spin" />
                    <span className="text-xs font-semibold">Detecting photo/video & aspect...</span>
                  </div>
                ) : filePreviewUrl && detectedMediaType ? (
                  <>
                    {detectedMediaType === 'video' ? (
                      <video
                        src={filePreviewUrl}
                        muted
                        playsInline
                        controls
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      <img
                        src={filePreviewUrl}
                        alt="Preview"
                        className="w-full h-full object-contain bg-black"
                      />
                    )}
                    <label className="absolute bottom-3 right-3 cursor-pointer px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 border border-white/25 text-xs font-semibold text-white backdrop-blur-md shadow-lg flex items-center gap-1.5 transition">
                      <input
                        type="file"
                        accept="image/*,video/*"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                      <span>Change Media</span>
                    </label>
                  </>
                ) : (
                  <label className="absolute inset-0 cursor-pointer flex flex-col items-center justify-center gap-3 p-6 text-center hover:bg-white/[0.03] transition">
                    <input
                      type="file"
                      accept="image/*,video/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <div className="w-14 h-14 rounded-2xl bg-[#d99b52]/20 border border-[#d99b52]/50 flex items-center justify-center text-[#f0cf7b]">
                      <UploadCloud className="w-7 h-7" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-[#f9eed4]">Auto-Detect Preview</p>
                      <p className="text-xs text-[#cbbba2]">Tap below to pick photo or video</p>
                    </div>
                  </label>
                )}
              </div>

              {/* MIDDLE: CHOOSE PHOTO / VIDEO + DETECTED INFO + CAPTION */}
              <div className="space-y-3">
                <label className="block cursor-pointer w-full">
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="w-full min-h-[48px] rounded-xl bg-black/45 hover:bg-black/60 border border-[#d99b52]/40 px-4 py-3 flex items-center justify-center gap-2 text-xs font-bold text-[#f5ebd6] shadow transition">
                    <UploadCloud className="w-4 h-4 text-[#d99b52]" />
                    <span>{selectedFile ? 'Choose Different Photo / Video' : 'Choose Photo / Video'}</span>
                  </div>
                </label>

                {detectedMediaType && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between text-xs font-bold ${
                      uploadFormatTab === 'short'
                        ? 'bg-emerald-950/60 border-emerald-400/45 text-emerald-200'
                        : 'bg-amber-950/60 border-[#f0cf7b]/45 text-[#f9eed4]'
                    }`}
                  >
                    <span>
                      {detectedMediaType === 'video' ? 'Video' : 'Photo'} ·{' '}
                      {detectedOrientation === 'landscape' ? 'Landscape (16:9)' : 'Portrait (9:16)'}
                    </span>
                    <span className="text-[11px] font-mono opacity-85">
                      {detectedMediaType === 'image' ? '0s' : `${detectedDuration}s`} →{' '}
                      {uploadFormatTab === 'vibe' ? 'vibes' : 'posts'}
                    </span>
                  </div>
                )}

                <div>
                  <textarea
                    rows={2}
                    value={caption}
                    onChange={e => setCaption(e.target.value)}
                    placeholder="Optional caption — 1 tap to post..."
                    className="w-full rounded-xl bg-black/45 border border-[#d99b52]/40 px-4 py-3 text-sm text-white placeholder:text-[#a89b87] focus:outline-none focus:border-[#e5c158] resize-none shadow-inner"
                  />
                </div>
              </div>

              {/* BOTTOM: POST BUTTON */}
              <button
                type="submit"
                disabled={uploading || inspectingFile || !selectedFile}
                className="w-full min-h-[52px] py-3.5 rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] hover:brightness-110 text-white font-extrabold text-sm tracking-wide flex items-center justify-center gap-2 shadow-xl disabled:opacity-40 transition"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Uploading... {uploadProgress}%</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-5 h-5" />
                    <span>
                      {uploadFormatTab === 'vibe'
                        ? 'Post 24h Vibe'
                        : uploadFormatTab === 'landscape'
                        ? 'Post Landscape (16:9)'
                        : 'Post Short (9:16)'}
                    </span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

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
                          <img
                            src={sanitizeMediaSrc(lv.thumbnailUrl, '/media/posters/poster_cinema_horizon.jpg')}
                            alt={lv.title}
                            className="w-full h-full object-cover"
                          />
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
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-sm text-[#f9eed4] truncate">
                  {playingLongVideo.title}
                </h3>
                <p className="text-[11px] text-[#cbbba2]">
                  {playingLongVideo.category} · {formatDurationMMSS(playingLongVideo.durationSeconds)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlayingLongVideo(null)}
                aria-label="Close video player"
                className="w-10 h-10 rounded-xl bg-black/40 border border-white/15 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video
              src={sanitizeMediaSrc(playingLongVideo.videoUrl, '')}
              poster={sanitizeMediaSrc(playingLongVideo.thumbnailUrl, '')}
              controls
              autoPlay
              playsInline
              className="w-full max-h-[70dvh] bg-black"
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
    </div>
  );
};
