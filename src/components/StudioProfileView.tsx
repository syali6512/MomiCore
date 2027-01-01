import React, { useCallback, useEffect, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { supabaseService } from '../services/supabaseService';
import { MomiThemeMode, THEME_OPTIONS } from '../lib/theme';
import { FEATURES } from '../config/features';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import {
  fetchStudioFollows,
  toggleStudioFollowPersisted,
} from '../services/socialPersistence';
import { MomiLogo } from './MomiLogo';
import { AppSwitcherButton } from './AppSwitcherButton';
import { VerifiedBadge } from './VerifiedBadge';
import { StudioAvatar, StudioCover } from './StudioMedia';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { classifyPostRowKind } from '../utils/mediaInspect';
import { AdaptiveVideoPlayer } from './AdaptiveVideoPlayer';
import { buildShareUrl, shareExactLink } from '../utils/shareLink';
import { BeautyCamModal } from './shorts/BeautyCamModal';
import { publishStudioPhoto } from '../utils/publishStudioPhoto';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Film,
  Heart,
  ImagePlus,
  ListVideo,
  Loader2,
  LogIn,
  LogOut,
  MessageCircle,
  MonitorPlay,
  Music,
  Play,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  SunMoon,
  Users,
  X,
} from 'lucide-react';

interface StudioPostTile {
  id: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  thumbnailUrl?: string;
  caption: string;
  category: string;
  durationSeconds: number;
  likesCount: number;
}

interface StudioPlaylist {
  id: string;
  title: string;
  countLabel: string;
  coverUrl: string;
  subtitle: string;
  target: 'videos' | 'shorts';
}

interface StudioEventItem {
  id: string;
  title: string;
  dateLabel: string;
  detail: string;
}

export interface StudioTargetInfo {
  id: string;
  userId?: string;
  username: string;
  name?: string;
  avatar?: string;
  coverUrl?: string;
  bio?: string;
  isVerified?: boolean;
}

interface StudioProfileViewProps {
  currentUser: User | null;
  viewedStudio?: StudioTargetInfo | null;
  isOwner: boolean;
  themeMode: MomiThemeMode;
  onSelectTheme: (mode: MomiThemeMode) => void;
  onOpenAuth: () => void;
  onOpenShorts?: () => void;
  onOpenJanuary13?: () => void;
  onOpenOwnerDashboard: () => void;
  onOpenPrivateAnime?: () => void;
  onOpenMarket?: () => void;
  onOpenEbooks?: () => void;
  onOpenMusic?: () => void;
  onOpenLite?: () => void;
  onMessageStudio?: (peerUserId: string) => void;
  onOpenNotifications?: () => void;
  unreadNotificationsCount?: number;
  onBack?: () => void;
  onUpdateUser: (user: User) => void;
  onLogout: () => Promise<void> | void;
}

const CURATED_COVER_URL = '/media/posters/poster_cinema_horizon.jpg';

const CURATED_STUDIO_VIDEOS: StudioPostTile[] = [];

const CURATED_STUDIO_SHORTS: StudioPostTile[] = [];

const STUDIO_PLAYLISTS: StudioPlaylist[] = [
  {
    id: 'pl-pioneer',
    title: 'Pioneer Launch Series',
    countLabel: '5 Videos',
    coverUrl: '/media/posters/poster_cinema_horizon.jpg',
    subtitle: 'Official First 100 Pioneers Verification Collection',
    target: 'videos',
  },
  {
    id: 'pl-reels',
    title: 'Vertical 9:16 Highlights',
    countLabel: 'Shorts',
    coverUrl: '/media/posters/poster_fashion_atelier.jpg',
    subtitle: 'Studio Reels & Visual Dispatches',
    target: 'shorts',
  },
  {
    id: 'pl-sound',
    title: 'Nocturne Sessions',
    countLabel: 'Videos',
    coverUrl: '/media/posters/poster_music_nocturne.jpg',
    subtitle: 'Original Studio Audio & Live Cuts',
    target: 'videos',
  },
];

interface StudioAudienceMember {
  id: string;
  name: string;
  username: string;
  avatar: string;
  role: string;
  isVerified: boolean;
}

const DEFAULT_STUDIO_AUDIENCE: StudioAudienceMember[] = [];

const STUDIO_EVENTS: StudioEventItem[] = [
  {
    id: 'ev-launch',
    title: 'MoMi Global Launch',
    dateLabel: 'Jan 13, 2027',
    detail: 'First 100 Pioneers Verified Badge & Extra 25% Revenue tier activation.',
  },
  {
    id: 'ev-reel',
    title: 'Pioneer 5-Video Showcase',
    dateLabel: 'Ongoing',
    detail: 'Upload 5 Shorts (9:16) or long videos to earn Verified + Badge on your Studio.',
  },
  {
    id: 'ev-qna',
    title: 'Official Studio Live Cut',
    dateLabel: 'Weekly · Studio Stage',
    detail: 'Behind-the-scenes lighting, color, and filmmaker Q&A.',
  },
];

export const StudioProfileView: React.FC<StudioProfileViewProps> = ({
  currentUser,
  viewedStudio = null,
  isOwner,
  themeMode,
  onSelectTheme,
  onOpenAuth,
  onOpenShorts,
  onOpenJanuary13,
  onOpenOwnerDashboard,
  onOpenPrivateAnime,
  onOpenMarket,
  onOpenEbooks,
  onOpenMusic,
  onOpenLite,
  onMessageStudio,
  onOpenNotifications,
  unreadNotificationsCount = 0,
  onBack,
  onUpdateUser,
  onLogout,
}) => {
  const [tab, setTab] = useState<'videos' | 'shorts' | 'posts' | 'playlists'>('videos');
  const [posts, setPosts] = useState<StudioPostTile[]>([]);
  const [resolvedStudio, setResolvedStudio] = useState<StudioTargetInfo | null>(viewedStudio);
  const [ownStudioName, setOwnStudioName] = useState<string>('');
  const [ownStudioCover, setOwnStudioCover] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [isEventsOpen, setIsEventsOpen] = useState(false);
  const [isAudienceOpen, setIsAudienceOpen] = useState(false);
  const [isBeautyCamOpen, setIsBeautyCamOpen] = useState(false);
  const [playingVideo, setPlayingVideo] = useState<StudioPostTile | null>(null);
  const [studioLiked, setStudioLiked] = useState(false);
  const [followedMap, setFollowedMap] = useState<Record<string, boolean>>({});
  const [followCounts, setFollowCounts] = useState<Record<string, number>>({});
  const visitorIdRef = React.useRef(getOrCreateVisitorId());

  const [editName, setEditName] = useState(currentUser?.name || '');
  const [editBio, setEditBio] = useState(currentUser?.bio || '');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState(currentUser?.avatar || '');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState(currentUser?.bannerUrl || '');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isViewingExternalStudio = Boolean(
    viewedStudio &&
      (!currentUser ||
        (viewedStudio.id !== currentUser.id &&
          viewedStudio.userId !== currentUser.id &&
          viewedStudio.username.toLowerCase() !== currentUser.username.toLowerCase()))
  );
  const canEditStudio = Boolean(
    currentUser && (!isViewingExternalStudio || isOwner)
  );

  useEffect(() => {
    setResolvedStudio(viewedStudio);
  }, [viewedStudio]);

  useEffect(() => {
    setEditName(currentUser?.name || '');
    setEditBio(currentUser?.bio || '');
    setAvatarPreview(currentUser?.avatar || '');
    setCoverPreview(currentUser?.bannerUrl || '');
  }, [currentUser]);

  const loadFollowState = useCallback(async () => {
    const snap = await fetchStudioFollows(visitorIdRef.current);
    setFollowedMap(snap.followedMap);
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

  const loadStudioPosts = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setPosts([]);
      return;
    }
    setLoading(true);
    try {
      const targetUserId = viewedStudio
        ? viewedStudio.userId ||
          (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(viewedStudio.id)
            ? viewedStudio.id
            : undefined)
        : currentUser?.id;

      if (viewedStudio) {
        let fetchedProfile: any = null;
        let fetchedStudio: any = null;
        if (targetUserId) {
          const [profRes, stRes] = await Promise.all([
            supabase.from('profiles').select('*').eq('id', targetUserId).maybeSingle(),
            supabase.from('studios').select('*').eq('user_id', targetUserId).maybeSingle(),
          ]);
          fetchedProfile = profRes.data;
          fetchedStudio = !stRes.error ? stRes.data : null;
        } else if (viewedStudio.username) {
          const [profRes, stRes] = await Promise.all([
            supabase
              .from('profiles')
              .select('*')
              .eq('username', viewedStudio.username)
              .maybeSingle(),
            supabase
              .from('studios')
              .select('*')
              .eq('username', viewedStudio.username)
              .maybeSingle(),
          ]);
          fetchedProfile = profRes.data;
          fetchedStudio = !stRes.error ? stRes.data : null;
        }

        if (fetchedProfile || fetchedStudio) {
          setResolvedStudio({
            id: String(fetchedProfile?.id || viewedStudio.id),
            userId: fetchedProfile?.id ? String(fetchedProfile.id) : targetUserId,
            username: String(
              fetchedStudio?.username ||
                fetchedProfile?.username ||
                viewedStudio.username
            ),
            name: String(
              fetchedStudio?.name ||
                fetchedProfile?.name ||
                viewedStudio.name ||
                viewedStudio.username
            ),
            avatar: sanitizeMediaSrc(
              fetchedStudio?.avatar ||
                fetchedStudio?.avatar_url ||
                fetchedProfile?.avatar ||
                viewedStudio.avatar,
              ''
            ),
            coverUrl: sanitizeMediaSrc(
              fetchedStudio?.cover_url ||
                fetchedStudio?.banner_url ||
                fetchedProfile?.banner_url ||
                viewedStudio.coverUrl,
              ''
            ),
            bio: String(
              fetchedStudio?.bio || fetchedProfile?.bio || viewedStudio.bio || ''
            ),
            isVerified: Boolean(
              fetchedStudio?.is_verified ||
                fetchedProfile?.is_verified ||
                viewedStudio.isVerified
            ),
          });
        }
      }

      const resolvedUid = targetUserId;
      if (viewedStudio && !resolvedUid) {
        // External Studio without a Supabase userId (e.g. optional owner-created showcase profile) — query by author_username if any
        const { data } = await supabase
          .from('posts')
          .select('id, media_type, media_url, thumbnail_url, caption, category, duration_seconds, likes_count')
          .eq('author_username', viewedStudio.username)
          .order('created_at', { ascending: false })
          .limit(30);
        setPosts(
          Array.isArray(data)
            ? data.map((r: any) => ({
                id: String(r.id),
                mediaType: r.media_type === 'video' ? 'video' : 'image',
                mediaUrl: String(r.media_url || ''),
                thumbnailUrl: r.thumbnail_url ? String(r.thumbnail_url) : undefined,
                caption: String(r.caption || ''),
                category: String(r.category || 'General'),
                durationSeconds: Number(r.duration_seconds || 0),
                likesCount: Number(r.likes_count || 0),
              }))
            : []
        );
        return;
      }

      if (!viewedStudio && resolvedUid) {
        const ownStRes = await supabase
          .from('studios')
          .select('name, bio, avatar, cover_url')
          .eq('user_id', resolvedUid)
          .maybeSingle();
        if (!ownStRes.error && ownStRes.data) {
          if (ownStRes.data.name) setOwnStudioName(String(ownStRes.data.name));
          if (ownStRes.data.cover_url) setOwnStudioCover(String(ownStRes.data.cover_url));
        }
      }

      let query = supabase
        .from('posts')
        .select('id, media_type, media_url, thumbnail_url, caption, category, duration_seconds, likes_count')
        .order('created_at', { ascending: false })
        .limit(40);

      if (resolvedUid) {
        query = query.eq('user_id', resolvedUid);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        setPosts(
          data
            .filter(
              (r: any) =>
                classifyPostRowKind({
                  media_type: r.media_type,
                  category: r.category,
                  duration_seconds: r.duration_seconds,
                }) !== 'vibe'
            )
            .map((r: any) => ({
              id: String(r.id),
              mediaType: r.media_type === 'video' ? 'video' : 'image',
              mediaUrl: String(r.media_url || ''),
              thumbnailUrl: r.thumbnail_url ? String(r.thumbnail_url) : undefined,
              caption: String(r.caption || ''),
              category: String(r.category || 'General'),
              durationSeconds: Number(r.duration_seconds || 0),
              likesCount: Number(r.likes_count || 0),
            }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, [currentUser, viewedStudio]);

  useEffect(() => {
    void loadStudioPosts();
  }, [loadStudioPosts]);

  const showToast = (text: string) => {
    setToastMsg(text);
    window.setTimeout(() => setToastMsg(prev => (prev === text ? null : prev)), 3000);
  };

  const toggleFollowAudience = async (
    id: string,
    displayName: string,
    studioUserId?: string
  ) => {
    const res = await toggleStudioFollowPersisted(id, visitorIdRef.current, studioUserId);
    setFollowedMap(res.map);
    if (typeof res.audienceCount === 'number') {
      setFollowCounts(prev => ({ ...prev, [id]: res.audienceCount! }));
    }
    showToast(res.isFollowing ? `Following ${displayName}` : `Unfollowed ${displayName}`);
  };

  const uploadStudioImage = async (file: File, kind: 'avatar' | 'cover', ownerId: string): Promise<string> => {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const contentType = file.type || 'image/jpeg';

    if (isSupabaseConfigured) {
      try {
        const filePath = `uploads/${kind}_${ownerId}_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from('shorts').upload(filePath, file, {
          upsert: true,
          contentType,
        });
        if (!upErr) {
          const { data: pubData } = supabase.storage.from('shorts').getPublicUrl(filePath);
          if (pubData?.publicUrl) return pubData.publicUrl;
        }
      } catch {
        // Fall through to Express upload endpoint
      }
    }

    const { data: sessionData } = isSupabaseConfigured
      ? await supabase.auth.getSession()
      : { data: { session: null } };
    const token = sessionData?.session?.access_token;
    if (token) {
      const upRes = await fetch('/api/shorts/upload-media', {
        method: 'POST',
        headers: {
          'Content-Type': contentType,
          Authorization: `Bearer ${token}`,
        },
        body: file,
      });
      const upJson = await upRes.json().catch(() => null);
      if (upRes.ok && upJson?.mediaUrl) {
        return String(upJson.mediaUrl);
      }
      throw new Error(upJson?.error || `Could not upload ${kind} image.`);
    }

    throw new Error(`Could not upload ${kind} image. Please sign in again and try.`);
  };

  const handleOpenEdit = () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    const editingExternal = isViewingExternalStudio && resolvedStudio;
    setEditName(editingExternal ? resolvedStudio.name || resolvedStudio.username : currentUser.name);
    setEditBio(editingExternal ? resolvedStudio.bio || '' : currentUser.bio || '');
    setAvatarPreview(editingExternal ? resolvedStudio.avatar || '' : currentUser.avatar || '');
    setCoverPreview(
      editingExternal ? resolvedStudio.coverUrl || '' : currentUser.bannerUrl || ownStudioCover || ''
    );
    setEditError('');
    setAvatarFile(null);
    setCoverFile(null);
    setIsEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSaving(true);
    setEditError('');
    try {
      const editingExternal = Boolean(isViewingExternalStudio && resolvedStudio);
      const targetUserId = editingExternal
        ? resolvedStudio!.userId || resolvedStudio!.id
        : currentUser.id;
      let nextAvatar = editingExternal ? resolvedStudio!.avatar || '' : currentUser.avatar || '';
      let nextCover = editingExternal
        ? resolvedStudio!.coverUrl || ''
        : currentUser.bannerUrl || ownStudioCover || '';

      if (avatarFile) {
        nextAvatar = await uploadStudioImage(avatarFile, 'avatar', targetUserId);
      }

      if (coverFile) {
        nextCover = await uploadStudioImage(coverFile, 'cover', targetUserId);
      }

      const updated = await supabaseService.updateProfile(targetUserId, {
        name:
          editName.trim() ||
          (editingExternal
            ? resolvedStudio!.name || resolvedStudio!.username
            : currentUser.name),
        bio: editBio.trim(),
        avatar: nextAvatar,
        bannerUrl: nextCover,
      });

      if (avatarPreview.startsWith('blob:')) URL.revokeObjectURL(avatarPreview);
      if (coverPreview.startsWith('blob:')) URL.revokeObjectURL(coverPreview);

      if (editingExternal) {
        setResolvedStudio(prev =>
          prev
            ? {
                ...prev,
                name: updated.name,
                bio: updated.bio,
                avatar: updated.avatar,
                coverUrl: updated.bannerUrl || nextCover,
              }
            : prev
        );
      } else {
        setOwnStudioCover(updated.bannerUrl || nextCover);
        setOwnStudioName(updated.name);
        onUpdateUser(updated);
      }

      setIsEditing(false);
      setAvatarFile(null);
      setCoverFile(null);
      showToast('Studio Cover, DP & Profile saved!');
    } catch (err: any) {
      setEditError(err?.message || 'Could not save Studio changes.');
    } finally {
      setSaving(false);
    }
  };

  const userVideos = posts.filter(
    p =>
      classifyPostRowKind({
        media_type: p.mediaType,
        category: p.category,
        duration_seconds: p.durationSeconds,
      }) === 'long_video'
  );
  const userShorts = posts.filter(
    p =>
      classifyPostRowKind({
        media_type: p.mediaType,
        category: p.category,
        duration_seconds: p.durationSeconds,
      }) === 'short'
  );
  const communityPosts = posts.filter(
    p =>
      classifyPostRowKind({
        media_type: p.mediaType,
        category: p.category,
        duration_seconds: p.durationSeconds,
      }) === 'community'
  );

  const videosList = userVideos;
  const shortsList = userShorts;

  const videoUploadsCount = posts.filter(p => p.mediaType === 'video').length;
  const pioneerTarget = 5;
  const pioneerProgress = Math.min(pioneerTarget, videoUploadsCount);
  const hasEarnedVerifiedBadge = isViewingExternalStudio
    ? Boolean(resolvedStudio?.isVerified || pioneerProgress >= pioneerTarget)
    : currentUser
    ? pioneerProgress >= pioneerTarget || isOwner || Boolean(currentUser.isVerified)
    : false;

  const studioKey = isViewingExternalStudio && resolvedStudio
    ? resolvedStudio.id
    : currentUser?.id || 'momi_official';
  const studioUserIdForFollow = isViewingExternalStudio && resolvedStudio
    ? resolvedStudio.userId
    : currentUser?.id;
  const isFollowingStudio = Boolean(followedMap[studioKey]);
  const dbAudienceCount = followCounts[studioKey] || 0;
  const totalAudienceNumber = dbAudienceCount + (isFollowingStudio && dbAudienceCount === 0 ? 1 : 0);
  const audienceCountLabel =
    totalAudienceNumber >= 1000
      ? `${(totalAudienceNumber / 1000).toFixed(1).replace(/\.0$/, '')}K`
      : String(totalAudienceNumber);

  const totalLikesNumber =
    posts.reduce((acc, item) => acc + item.likesCount, 0) + (studioLiked ? 1 : 0);
  const totalLikesLabel =
    totalLikesNumber >= 1000
      ? `${(totalLikesNumber / 1000).toFixed(1).replace(/\.0$/, '')}K`
      : String(totalLikesNumber);

  const studioTitle = isViewingExternalStudio && resolvedStudio
    ? resolvedStudio.name || resolvedStudio.username
    : currentUser && !isOwner
    ? ownStudioName || currentUser.name
    : 'Momi_Official';
  const studioHandle = isViewingExternalStudio && resolvedStudio
    ? `@${resolvedStudio.username}`
    : currentUser && !isOwner
    ? `@${currentUser.username}`
    : '@Momi_Official';
  const studioBio = isViewingExternalStudio && resolvedStudio
    ? resolvedStudio.bio?.trim() || 'MoMi Creator Studio — Videos & Posts.'
    : currentUser?.bio?.trim() ||
      (currentUser
        ? 'MoMi Studio — Videos & Posts.'
        : 'Official MoMi Studio — Videos, Posts & Curated Playlists.');
  const coverSrc = isViewingExternalStudio && resolvedStudio
    ? sanitizeMediaSrc(resolvedStudio.coverUrl, '')
    : currentUser
    ? sanitizeMediaSrc(currentUser.bannerUrl || ownStudioCover, '')
    : CURATED_COVER_URL;
  const dpSrc = isViewingExternalStudio && resolvedStudio
    ? sanitizeMediaSrc(resolvedStudio.avatar, '')
    : currentUser
    ? sanitizeMediaSrc(
        currentUser.avatar && !currentUser.avatar.includes('momiroot_custom_logo')
          ? currentUser.avatar
          : '',
        ''
      )
    : '/media/posters/poster_fashion_atelier.jpg';

  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-24">
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#1b080d]/95 border border-[#d89756]/60 text-[#fbf4e8] text-xs font-semibold shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* Top Bar */}
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b px-3 sm:px-4 py-2.5">
        <div className="max-w-lg lg:max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isViewingExternalStudio && onBack ? (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="mc-btn-raised h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#1E1B18]" />
                <span>Back</span>
              </button>
            ) : (
              <MomiLogo size={32} />
            )}
            <span className="font-display text-base sm:text-lg font-bold momi-text truncate">
              {studioTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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

            {currentUser ? (
              <button
                type="button"
                onClick={() => void onLogout()}
                aria-label="Sign Out"
                className="mc-btn-raised h-9 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 text-[#BA1D2F]" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="h-9 px-3 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-lg lg:max-w-3xl mx-auto px-3 sm:px-4 pt-4 space-y-4">
        {/* Studio Card: Cover Behind DP + Momi_Official + Pioneer + Analytics / Edit Studio + Metrics */}
        <section className="momi-card rounded-3xl border border-[#E9DDD2] overflow-hidden">
          {/* Cover Banner Directly Behind DP (Empty gradient for new users until uploaded) */}
          <StudioCover src={coverSrc} alt={`${studioTitle} Cover`} className="h-32 sm:h-44 w-full">
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent" />
            {canEditStudio && !coverSrc && (
              <button
                type="button"
                onClick={handleOpenEdit}
                className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-[11px] font-bold flex items-center gap-1.5 transition"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#BA1D2F]" />
                <span>Add Cover</span>
              </button>
            )}
          </StudioCover>

          <div className="px-4 sm:px-5 pb-5 -mt-11 sm:-mt-12 relative z-10 space-y-3.5">
            {/* Circular DP Overlapping Cover + Analytics / Edit Studio / Follow Buttons */}
            <div className="flex items-end justify-between gap-2 flex-wrap">
              <div className="relative shrink-0">
                <StudioAvatar
                  src={dpSrc}
                  name={studioTitle}
                  alt={studioTitle}
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-4 border-white shadow-lg"
                  textClassName="text-2xl sm:text-3xl"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pb-1">
                <button
                  type="button"
                  onClick={() => setIsAnalyticsOpen(true)}
                  className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-[#BA1D2F]" />
                  <span>Analytics</span>
                </button>

                {canEditStudio && (
                  <button
                    type="button"
                    onClick={handleOpenEdit}
                    className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#BA1D2F]" />
                    <span>Edit Studio</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    const cleanHandle = studioHandle.replace(/^@+/, '').trim() || studioKey;
                    const shareUrl = buildShareUrl('studio', cleanHandle);
                    const result = await shareExactLink({
                      title: `${studioTitle} on MoMi`,
                      text: studioBio || `Visit @${cleanHandle} on MoMi`,
                      url: shareUrl,
                    });
                    if (result === 'copied') showToast('Studio link copied!');
                    else if (result === 'failed') showToast(`Link: ${shareUrl}`);
                  }}
                  aria-label="Share Studio"
                  className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#1E1B18]" />
                  <span>Share</span>
                </button>

                {FEATURES.MESSENGER_ENABLED && isViewingExternalStudio && onMessageStudio && studioUserIdForFollow && (
                  <button
                    type="button"
                    onClick={() => onMessageStudio(studioUserIdForFollow)}
                    className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#1E1B18]" />
                    <span>Message</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    void toggleFollowAudience(studioKey, studioTitle, studioUserIdForFollow)
                  }
                  className={`min-h-[38px] px-4 rounded-xl text-xs font-bold whitespace-nowrap transition active:translate-y-[2px] ${
                    isFollowingStudio
                      ? 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1]'
                      : 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                  }`}
                >
                  {isFollowingStudio ? 'Following' : 'Follow'}
                </button>
              </div>
            </div>

            {/* Handle + Verified + Badge (after 5 uploads) + Pioneer Title Row */}
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-2xl font-bold momi-text tracking-tight">
                  {studioTitle}
                </h1>
                <VerifiedBadge
                  isVerified={hasEarnedVerifiedBadge}
                  isAdmin={currentUser?.isAdmin}
                  mode="icon"
                />
                {hasEarnedVerifiedBadge ? (
                  <span className="font-label px-2.5 py-0.5 rounded-lg border border-[#D68907]/45 bg-[#F8B42E]/20 text-[10px] font-bold tracking-wider uppercase text-[#3A2200]">
                    Badge
                  </span>
                ) : (
                  <span className="font-label px-2.5 py-0.5 rounded-lg border border-[#E9DDD2] bg-[#F6F1EC] text-[10px] font-semibold momi-muted">
                    {pioneerProgress}/5 Uploads to Badge
                  </span>
                )}
                <span className="font-label text-[10px] font-bold tracking-[0.14em] uppercase text-[#BA1D2F]">
                  · Pioneer
                </span>
              </div>
              <p className="text-xs text-[#9E6200] font-mono-tabular font-semibold">{studioHandle}</p>
              <p className="text-sm momi-text opacity-90 mt-1 leading-relaxed">{studioBio}</p>
            </div>

            {/* 4-Column Metrics Strip */}
            <div className="grid grid-cols-4 border-y momi-border py-3 text-center divide-x divide-[#E9DDD2]">
              <button
                type="button"
                onClick={() => setIsAudienceOpen(true)}
                className="px-1 hover:opacity-80 transition"
              >
                <p className="text-base font-bold font-mono-tabular momi-text">{audienceCountLabel}</p>
                <p className="font-label text-[10px] uppercase tracking-wider momi-muted">Audience</p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStudioLiked(v => !v);
                  showToast(!studioLiked ? 'Liked Studio!' : 'Removed Studio Like');
                }}
                className="px-1 hover:opacity-85 transition"
              >
                <p className="text-sm font-bold font-mono-tabular momi-gold flex items-center justify-center gap-1">
                  <Heart className={`w-3.5 h-3.5 ${studioLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                  <span>{totalLikesLabel}</span>
                </p>
                <p className="text-[10px] momi-muted">Like</p>
              </button>

              <button
                type="button"
                onClick={() => setIsEventsOpen(true)}
                className="px-1 hover:opacity-85 transition"
              >
                <p className="text-sm font-bold font-mono-tabular momi-gold">
                  {STUDIO_EVENTS.length}
                </p>
                <p className="text-[10px] momi-muted">Events</p>
              </button>

              <div className="px-1">
                <p className="text-sm font-bold font-mono-tabular momi-gold">12.4K</p>
                <p className="text-[10px] momi-muted">Views</p>
              </div>
            </div>

            {/* Compact Momi (Default) / Dark / Light Theme Options */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] font-semibold momi-muted flex items-center gap-1.5">
                <SunMoon className="w-3.5 h-3.5 momi-gold" />
                <span>Theme</span>
              </span>
              <div className="flex items-center gap-1.5">
                {THEME_OPTIONS.map(opt => (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => onSelectTheme(opt.mode)}
                    className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                      themeMode === opt.mode ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOwner && (
                <button
                  type="button"
                  onClick={onOpenOwnerDashboard}
                  className="flex-1 min-w-[110px] min-h-[38px] rounded-xl mc-btn-copper text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Admin Control</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsBeautyCamOpen(true)}
                className="flex-1 min-w-[96px] min-h-[38px] rounded-xl mc-btn-raised momi-gold text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                <span>Beauty Cam</span>
              </button>
              {onOpenLite && (
                <button
                  type="button"
                  onClick={onOpenLite}
                  className="flex-1 min-w-[96px] min-h-[38px] rounded-xl mc-btn-raised momi-gold text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Lite App</span>
                </button>
              )}
              {onOpenMarket && (
                <button
                  type="button"
                  onClick={onOpenMarket}
                  className="flex-1 min-w-[96px] min-h-[38px] rounded-xl mc-btn-raised momi-gold text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Market</span>
                </button>
              )}
              {FEATURES.EBOOKS_ENABLED && onOpenEbooks && (
                <button
                  type="button"
                  onClick={onOpenEbooks}
                  className="flex-1 min-w-[96px] min-h-[38px] rounded-xl mc-btn-raised momi-gold text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Books</span>
                </button>
              )}
              {FEATURES.MUSIC_ENABLED && onOpenMusic && (
                <button
                  type="button"
                  onClick={onOpenMusic}
                  className="flex-1 min-w-[96px] min-h-[38px] rounded-xl mc-btn-raised momi-gold text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Music className="w-4 h-4" />
                  <span>Music</span>
                </button>
              )}
              {FEATURES.ANIME_ENABLED && onOpenPrivateAnime && (
                <button
                  type="button"
                  onClick={onOpenPrivateAnime}
                  className="flex-1 min-w-[96px] min-h-[38px] rounded-xl mc-btn-raised momi-gold text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Film className="w-4 h-4" />
                  <span>Anime</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Tab Content Switcher */}
        <div className={`grid ${FEATURES.SHORTS_ENABLED ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5`}>
          <button
            type="button"
            onClick={() => setTab('videos')}
            className={`min-h-[38px] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap px-1 ${
              tab === 'videos' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
            <span>Videos</span>
          </button>

          {FEATURES.SHORTS_ENABLED && (
            <button
              type="button"
              onClick={() => setTab('shorts')}
              className={`min-h-[38px] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap px-1 ${
                tab === 'shorts' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
              }`}
            >
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>Shorts</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTab('posts')}
            className={`min-h-[38px] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap px-1 ${
              tab === 'posts' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span>Posts</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('playlists')}
            className={`min-h-[38px] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap px-1 ${
              tab === 'playlists' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            <ListVideo className="w-3.5 h-3.5 shrink-0" />
            <span>Playlists</span>
          </button>
        </div>

        {/* Active Tab Grid */}
        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs momi-muted">
            <Loader2 className="w-5 h-5 animate-spin momi-gold" />
            <span>Loading Studio media...</span>
          </div>
        ) : tab === 'videos' ? (
          videosList.length === 0 ? (
            <div className="momi-card rounded-2xl p-8 text-center text-xs momi-muted">
              No Long Videos uploaded to this Studio yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {videosList.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlayingVideo(item)}
                  className="momi-card rounded-2xl overflow-hidden text-left group"
                >
                  <div className="relative aspect-video bg-black overflow-hidden">
                    {item.mediaType === 'video' && !item.thumbnailUrl ? (
                      <video
                        src={sanitizeMediaSrc(item.mediaUrl, '')}
                        preload="metadata"
                        muted
                        playsInline
                        className="w-full h-full object-contain bg-black group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <img
                        src={sanitizeMediaSrc(
                          item.mediaType === 'image' ? item.mediaUrl : item.thumbnailUrl,
                          CURATED_COVER_URL
                        )}
                        alt={item.caption || 'Studio video'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                    <span className="absolute bottom-2 left-2.5 w-7 h-7 rounded-full mc-btn-copper flex items-center justify-center">
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </span>
                    <span className="absolute bottom-2 right-2.5 text-[11px] font-mono-tabular font-bold text-white flex items-center gap-1">
                      <Heart className="w-3 h-3 fill-white" />
                      <span>{item.likesCount.toLocaleString()}</span>
                    </span>
                  </div>
                  <div className="p-3">
                    <p className="text-xs font-bold momi-text line-clamp-1">
                      {item.caption || 'Studio Long Video'}
                    </p>
                    <p className="text-[11px] momi-muted mt-0.5">{item.category}</p>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : tab === 'shorts' ? (
          shortsList.length === 0 ? (
            <div className="momi-card rounded-2xl p-8 text-center text-xs momi-muted">
              No Vertical (9:16) Shorts uploaded to this Studio yet.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
              {shortsList.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenShorts?.()}
                  className="relative aspect-[3/4] rounded-xl overflow-hidden bg-black border border-[#d89756]/35 group text-left"
                >
                  <img
                    src={sanitizeMediaSrc(
                      item.mediaType === 'image' ? item.mediaUrl : item.thumbnailUrl,
                      CURATED_COVER_URL
                    )}
                    alt={item.caption || 'Studio Short'}
                    className="w-full h-full object-cover group-hover:scale-105 transition"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                  <div className="absolute bottom-1.5 left-1.5 right-1.5 space-y-0.5">
                    <p className="text-[10px] font-bold text-white line-clamp-1">
                      {item.caption || '9:16 Short'}
                    </p>
                    <span className="text-[10px] font-mono-tabular font-bold text-[#eeb97a] flex items-center gap-1">
                      <Heart className="w-2.5 h-2.5 fill-current" />
                      <span>{item.likesCount.toLocaleString()}</span>
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : tab === 'posts' ? (
          communityPosts.length === 0 ? (
            <div className="momi-card rounded-2xl p-8 text-center text-xs momi-muted">
              No Community Posts uploaded to this Studio yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {communityPosts.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlayingVideo(item)}
                  className="momi-card rounded-2xl overflow-hidden text-left group"
                >
                  <div className="relative aspect-square bg-black overflow-hidden">
                    <img
                      src={sanitizeMediaSrc(item.mediaUrl, CURATED_COVER_URL)}
                      alt={item.caption || 'Community Post'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-2.5">
                    <p className="text-xs font-bold momi-text line-clamp-1">
                      {item.caption || 'Community Post'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STUDIO_PLAYLISTS.map(pl => (
              <button
                key={pl.id}
                type="button"
                onClick={() => (pl.target === 'shorts' && FEATURES.SHORTS_ENABLED && onOpenShorts ? onOpenShorts() : setTab('videos'))}
                className="momi-card rounded-2xl overflow-hidden text-left flex items-center gap-3 p-2.5 group"
              >
                <div className="relative w-24 h-16 rounded-xl overflow-hidden shrink-0 bg-black border border-[#d89756]/40">
                  <img
                    src={pl.coverUrl}
                    alt={pl.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition"
                  />
                  <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-bold text-[#eeb97a]">
                    {pl.countLabel}
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <h3 className="text-xs font-bold momi-text truncate">{pl.title}</h3>
                  <p className="text-[11px] momi-muted line-clamp-2 leading-snug">{pl.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Inline Video Player Modal */}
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
              <p className="text-xs sm:text-sm font-bold momi-gold truncate">
                {playingVideo.caption}
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const shareUrl = buildShareUrl(
                      playingVideo.mediaType === 'video' ? 'video' : 'post',
                      playingVideo.id
                    );
                    const result = await shareExactLink({
                      title: playingVideo.caption || `${studioTitle} on MoMi`,
                      text: playingVideo.caption || studioTitle,
                      url: shareUrl,
                    });
                    if (result === 'copied') showToast('Link copied!');
                    else if (result === 'failed') showToast(`Link: ${shareUrl}`);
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
                  className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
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
                src={sanitizeMediaSrc(playingVideo.mediaUrl, CURATED_COVER_URL)}
                alt={playingVideo.caption}
                className="w-full max-h-[75dvh] object-contain bg-black mx-auto"
              />
            )}
          </div>
        </div>
      )}

      {/* Analytics Modal */}
      {isAnalyticsOpen && (
        <div
          onClick={() => setIsAnalyticsOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-3xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b momi-border pb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 momi-gold" />
                <h2 className="font-display text-base font-bold momi-gold">Studio Analytics</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsAnalyticsOpen(false)}
                aria-label="Close analytics"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="momi-surface rounded-2xl p-3">
                <p className="text-base font-bold font-mono-tabular momi-gold">12.4K</p>
                <p className="text-[10px] momi-muted mt-0.5">Total Views</p>
              </div>
              <div className="momi-surface rounded-2xl p-3">
                <p className="text-base font-bold font-mono-tabular momi-gold">{audienceCountLabel}</p>
                <p className="text-[10px] momi-muted mt-0.5">Audience</p>
              </div>
              <div className="momi-surface rounded-2xl p-3">
                <p className="text-base font-bold font-mono-tabular momi-gold">+25%</p>
                <p className="text-[10px] momi-muted mt-0.5">Pioneer Bonus</p>
              </div>
            </div>

            <div className="momi-hero rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5 momi-gold">
                  <Award className="w-4 h-4" />
                  <span>First 100 Pioneers Goal</span>
                </span>
                <span className="font-mono-tabular momi-gold">
                  {pioneerProgress} / {pioneerTarget} Videos
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/45 border border-[#d89756]/35 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#c88644] to-[#eab97c]"
                  style={{ width: `${(pioneerProgress / pioneerTarget) * 100}%` }}
                />
              </div>
              <p className="text-xs momi-text opacity-90 leading-relaxed">
                5 uploads (Shorts 9:16 / long) grant <span className="mc-copper-glow">&ldquo;Verified&rdquo;</span>,{' '}
                <span className="mc-copper-glow">&ldquo;BADGE&rdquo;</span>, and{' '}
                <span className="mc-copper-glow">&ldquo;EXTRA 25%&rdquo;</span> on Revenue.
              </p>
            </div>

            {FEATURES.JAN13_ENABLED && onOpenJanuary13 && (
              <button
                type="button"
                onClick={() => {
                  setIsAnalyticsOpen(false);
                  onOpenJanuary13();
                }}
                className="w-full min-h-[42px] rounded-full mc-btn-copper text-xs font-bold"
              >
                View 13 January Pioneer Terms
              </button>
            )}
          </div>
        </div>
      )}

      {/* Studio Events Modal */}
      {isEventsOpen && (
        <div
          onClick={() => setIsEventsOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-3xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b momi-border pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 momi-gold" />
                <h2 className="font-display text-base font-bold momi-gold">Studio Events</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsEventsOpen(false)}
                aria-label="Close events"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {STUDIO_EVENTS.map(ev => (
                <div key={ev.id} className="momi-surface rounded-2xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold momi-text">{ev.title}</h3>
                    <span className="text-[11px] font-semibold momi-gold">{ev.dateLabel}</span>
                  </div>
                  <p className="text-xs momi-muted leading-relaxed">{ev.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Audience List Modal */}
      {isAudienceOpen && (
        <div
          onClick={() => setIsAudienceOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[82dvh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b momi-border pb-3">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 momi-gold" />
                <div>
                  <h2 className="font-display text-base font-bold momi-gold">Studio Audience</h2>
                  <p className="text-[11px] momi-muted">{audienceCountLabel} Audience</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAudienceOpen(false)}
                aria-label="Close audience list"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
              {DEFAULT_STUDIO_AUDIENCE.length === 0 ? (
                <div className="momi-surface rounded-2xl p-6 text-center text-xs momi-muted">
                  No Audience members to list yet.
                </div>
              ) : DEFAULT_STUDIO_AUDIENCE.map(member => {
                const isFollowing = Boolean(followedMap[member.id]);
                return (
                  <div
                    key={member.id}
                    className="momi-surface rounded-2xl p-3 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={member.avatar}
                        alt={member.name}
                        className="w-10 h-10 rounded-full object-cover border border-[#d89756]/75 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold momi-text truncate">{member.name}</span>
                          <VerifiedBadge isVerified={member.isVerified} mode="icon" />
                        </div>
                        <p className="text-[11px] momi-muted truncate">
                          @{member.username} · {member.role}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleFollowAudience(member.id, member.name)}
                      className={`min-h-[32px] px-3 rounded-full text-[11px] font-bold shrink-0 whitespace-nowrap ${
                        isFollowing ? 'mc-btn-raised momi-gold' : 'mc-btn-copper'
                      }`}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Edit Studio Modal (Cover + DP + Name + Bio) */}
      {isEditing && currentUser && (
        <div
          onClick={() => setIsEditing(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-3xl p-5 space-y-4 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold momi-gold">Edit Studio</h3>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                aria-label="Close edit"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/30 text-[#7B0D1B] text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#BA1D2F]" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              {/* Cover Image Upload (Empty until user uploads) */}
              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Studio Cover</label>
                <label className="relative block h-24 rounded-2xl overflow-hidden border border-[#d89756]/50 cursor-pointer">
                  <StudioCover src={coverPreview} alt="Cover preview" className="w-full h-full">
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center gap-1.5 text-xs font-bold text-white">
                      <ImagePlus className="w-4 h-4 text-[#eeb97a]" />
                      <span>{coverPreview ? 'Change Cover' : 'Add Cover'}</span>
                    </div>
                  </StudioCover>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      if (coverPreview.startsWith('blob:')) URL.revokeObjectURL(coverPreview);
                      setCoverFile(f);
                      setCoverPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
              </div>

              {/* DP Image Upload (Empty until user uploads) */}
              <div className="flex items-center gap-3">
                <label className="relative w-16 h-16 rounded-full overflow-hidden border-2 border-[#d89756] cursor-pointer shrink-0">
                  <StudioAvatar
                    src={avatarPreview}
                    name={editName || studioTitle}
                    alt="Studio avatar"
                    className="w-full h-full rounded-full"
                    textClassName="text-xl"
                  />
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                    <Camera className="w-4 h-4 text-white" />
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      if (avatarPreview.startsWith('blob:')) URL.revokeObjectURL(avatarPreview);
                      setAvatarFile(f);
                      setAvatarPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
                <span className="text-xs momi-muted">Tap photo to update Studio DP</span>
              </div>

              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Studio Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl momi-input px-3.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Bio</label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={e => setEditBio(e.target.value)}
                  className="w-full rounded-xl momi-input px-3.5 py-2.5 text-sm resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] rounded-full mc-btn-copper text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Save Studio</span>
              </button>
            </form>
          </div>
        </div>
      )}

      <BeautyCamModal
        isOpen={isBeautyCamOpen}
        onClose={() => setIsBeautyCamOpen(false)}
        onPublishToStudio={async (file, label) => {
          if (!currentUser) {
            setIsBeautyCamOpen(false);
            showToast('Sign in to publish photos to your Studio.');
            onOpenAuth();
            return false;
          }
          await publishStudioPhoto(file, currentUser, label);
          setTab('posts');
          await loadStudioPosts();
          showToast('Published to your Studio Posts!');
          window.setTimeout(() => setIsBeautyCamOpen(false), 750);
          return true;
        }}
      />
    </div>
  );
};
