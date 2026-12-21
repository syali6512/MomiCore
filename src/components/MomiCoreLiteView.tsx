import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MomiLogo } from './MomiLogo';
import { AppSwitcherButton } from './AppSwitcherButton';
import { VerifiedBadge } from './VerifiedBadge';
import { StudioAvatar, StudioCover } from './StudioMedia';
import { AdaptiveVideoPlayer } from './AdaptiveVideoPlayer';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { resolveCreatorIdentity } from '../utils/creatorIdentity';
import { buildShareUrl, shareExactLink } from '../utils/shareLink';
import { uploadVideoResumable } from '../services/resumableUpload';
import {
  classifyPostRowKind,
  detectUploadDestination,
  formatBytes,
  inferVideoContentType,
  inspectMediaUpload,
  MAX_VIDEO_SIZE_LABEL,
  MEDIA_FILE_ACCEPT,
} from '../utils/mediaInspect';
import {
  AlertCircle,
  Download,
  ExternalLink,
  Film,
  Heart,
  Image as ImageIcon,
  Loader2,
  LogIn,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Share2,
  UploadCloud,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

export type LiteTab = 'shorts' | 'images' | 'studio';

interface LiteMediaItem {
  id: string;
  userId: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  thumbnailUrl: string;
  caption: string;
  category: string;
  durationSeconds: number;
  likesCount: number;
  isLiked: boolean;
  createdAt: string;
  studioName: string;
  username: string;
  avatar: string;
  isVerified: boolean;
  kind: 'short' | 'community' | 'long_video';
}

interface MomiCoreLiteViewProps {
  currentUser: User | null;
  initialTab: LiteTab;
  onTabChange: (tab: LiteTab) => void;
  onRequireAuth: () => void;
  onOpenFullApp: () => void;
  onLogout: () => Promise<void> | void;
}

export const MomiCoreLiteView: React.FC<MomiCoreLiteViewProps> = ({
  currentUser,
  initialTab,
  onTabChange,
  onRequireAuth,
  onOpenFullApp,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<LiteTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [items, setItems] = useState<LiteMediaItem[]>([]);
  const [muted, setMuted] = useState(true);
  const [pausedIds, setPausedIds] = useState<Record<string, boolean>>({});
  const [landscapeIds, setLandscapeIds] = useState<Record<string, boolean>>({});
  const [bufferingIds, setBufferingIds] = useState<Record<string, boolean>>({});
  const [errorIds, setErrorIds] = useState<Record<string, boolean>>({});
  const [activeShortIndex, setActiveShortIndex] = useState(0);
  const [lightboxItem, setLightboxItem] = useState<LiteMediaItem | null>(null);
  const [studioSubTab, setStudioSubTab] = useState<'shorts' | 'images' | 'videos'>('shorts');
  const [toast, setToast] = useState<string | null>(null);

  // Quick upload modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadNote, setUploadNote] = useState('');
  const [uploadError, setUploadError] = useState('');

  const shortsFeedRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const visitorIdRef = useRef(getOrCreateVisitorId());

  const { isInstalled, isInstallable, isIOS, isInAppBrowser, install } = usePWAInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(prev => (prev === msg ? null : prev)), 2400);
  }, []);

  const handleInstallClick = useCallback(async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        showToast('Momi Lite installed!');
        return;
      }
      if (outcome === 'dismissed') return;
    }
    setShowInstallGuide(true);
  }, [isInstallable, install, showToast]);

  const switchTab = useCallback(
    (tab: LiteTab) => {
      setActiveTab(tab);
      onTabChange(tab);
    },
    [onTabChange]
  );

  const loadFeed = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const [postsRes, studiosRes, profilesRes, likesRes] = await Promise.all([
        supabase.from('posts').select('*').order('created_at', { ascending: false }).limit(120),
        supabase.from('studios').select('*').limit(100),
        supabase.from('profiles').select('id, username, name, avatar, is_verified'),
        supabase.from('post_likes').select('post_id').eq('visitor_key', visitorIdRef.current),
      ]);

      if (postsRes.error) {
        setErrorMsg(postsRes.error.message || 'Could not load feed.');
        setItems([]);
        return;
      }

      const studioByKey = new Map<string, any>();
      for (const st of studiosRes.data || []) {
        for (const k of [st?.user_id, st?.owner_id, st?.profile_id, st?.id, st?.username, st?.handle]) {
          if (k) studioByKey.set(String(k), st);
        }
      }

      const profileById = new Map<string, any>();
      for (const p of profilesRes.data || []) {
        if (p?.id) profileById.set(String(p.id), p);
      }

      const likedSet = new Set<string>(
        !likesRes.error && Array.isArray(likesRes.data)
          ? likesRes.data.map((r: any) => String(r.post_id))
          : []
      );

      const mapped: LiteMediaItem[] = [];
      for (const row of postsRes.data || []) {
        const kind = classifyPostRowKind({
          media_type: row.media_type,
          category: row.category,
          duration_seconds: row.duration_seconds,
        });
        if (kind === 'vibe') continue;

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

        mapped.push({
          id: String(row.id),
          userId: uid,
          mediaType: row.media_type === 'video' ? 'video' : 'image',
          mediaUrl: String(row.media_url || ''),
          thumbnailUrl: String(
            row.thumbnail_url || (row.media_type === 'image' ? row.media_url : '')
          ),
          caption: String(row.caption || ''),
          category: String(row.category || ''),
          durationSeconds: Number(row.duration_seconds || 0),
          likesCount: Number(row.likes_count || 0),
          isLiked: likedSet.has(String(row.id)),
          createdAt: String(row.created_at || ''),
          studioName: identity.studioName,
          username: identity.username,
          avatar: sanitizeMediaSrc(
            studio?.avatar || studio?.avatar_url || studio?.dp_url || prof?.avatar,
            ''
          ),
          isVerified: Boolean(studio?.is_verified || prof?.is_verified || row.author_is_verified),
          kind,
        });
      }

      setItems(mapped);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load MomiCore Lite feed.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const shortsList = items.filter(i => i.kind === 'short');
  const imagesList = items.filter(i => i.mediaType === 'image');
  const myItems = currentUser ? items.filter(i => i.userId === currentUser.id) : [];
  const myShorts = myItems.filter(i => i.kind === 'short');
  const myImages = myItems.filter(i => i.mediaType === 'image');
  const myVideos = myItems.filter(i => i.kind === 'long_video');

  // Track active Short slide
  useEffect(() => {
    if (activeTab !== 'shorts') return;
    const root = shortsFeedRef.current;
    if (!root || shortsList.length === 0) return;

    const observer = new IntersectionObserver(
      entries => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && entry.intersectionRatio >= bestRatio) {
            const idx = Number(entry.target.getAttribute('data-index'));
            if (Number.isFinite(idx) && idx >= 0 && idx < shortsList.length) {
              bestIdx = idx;
              bestRatio = entry.intersectionRatio;
            }
          }
        }
        if (bestIdx >= 0) setActiveShortIndex(bestIdx);
      },
      { root, threshold: [0.5, 0.8] }
    );

    shortsList.forEach((_, idx) => {
      const el = slideRefs.current[idx];
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [activeTab, shortsList.length]);

  // Autoplay only active Short
  useEffect(() => {
    shortsList.forEach((item, idx) => {
      if (item.mediaType !== 'video') return;
      const vid = videoRefs.current[item.id];
      if (!vid) return;
      vid.muted = muted;
      const shouldPlay =
        activeTab === 'shorts' &&
        idx === activeShortIndex &&
        !pausedIds[item.id] &&
        !isUploadOpen &&
        !lightboxItem;
      if (shouldPlay) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    });
  }, [activeTab, activeShortIndex, shortsList, muted, pausedIds, isUploadOpen, lightboxItem]);

  const handleToggleLike = async (item: LiteMediaItem) => {
    const nextLiked = !item.isLiked;
    const nextCount = Math.max(0, item.likesCount + (nextLiked ? 1 : -1));
    setItems(prev =>
      prev.map(x => (x.id === item.id ? { ...x, isLiked: nextLiked, likesCount: nextCount } : x))
    );
    if (lightboxItem?.id === item.id) {
      setLightboxItem({ ...item, isLiked: nextLiked, likesCount: nextCount });
    }
    try {
      await supabase.rpc('toggle_post_like', {
        p_post_id: item.id,
        p_visitor_key: visitorIdRef.current,
      });
    } catch {
      // Ignore silent RPC failure
    }
  };

  const handleShare = async (item: LiteMediaItem) => {
    const kind = item.kind === 'short' ? 'short' : item.kind === 'long_video' ? 'video' : 'post';
    const url = buildShareUrl(kind, item.id);
    const result = await shareExactLink({
      title: item.studioName,
      text: item.caption || `Watch on MomiCore Lite — @${item.username}`,
      url,
    });
    if (result === 'copied') showToast('Link copied!');
    else if (result === 'failed') showToast(url);
  };

  const handleOpenUpload = () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setUploadError('');
    setUploadFile(null);
    setUploadCaption('');
    setUploadPct(0);
    setUploadNote('');
    setIsUploadOpen(true);
  };

  const handleSubmitUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !currentUser) return;
    setUploading(true);
    setUploadError('');
    setUploadPct(4);
    setUploadNote('Preparing file...');

    try {
      const { data: sessionRes } = await supabase.auth.getSession();
      const sessionUser = sessionRes?.session?.user;
      const accessToken = sessionRes?.session?.access_token;
      if (!sessionUser || !accessToken) {
        throw new Error('Your session expired. Please sign in again.');
      }

      const info = await inspectMediaUpload(uploadFile);
      const fileToUpload = info.normalizedFile || uploadFile;
      let publicUrl = '';

      if (info.mediaType === 'video') {
        setUploadNote('Uploading video chunks...');
        const uploaded = await uploadVideoResumable({
          bucketName: 'shorts',
          userId: sessionUser.id,
          file: fileToUpload,
          contentType: inferVideoContentType(fileToUpload),
          accessToken,
          objectPathPrefix: 'uploads/lite',
          onProgress: p => {
            if (p.percent >= 0) setUploadPct(Math.min(92, Math.max(4, p.percent)));
            if (p.offlinePaused) setUploadNote('Offline — will resume from same spot...');
            else if (p.retrying) setUploadNote('Reconnecting — resuming chunk...');
            else if (p.resumed) setUploadNote('Resumed uploading...');
          },
        });
        publicUrl = uploaded.publicUrl;
      } else {
        setUploadNote('Uploading image...');
        setUploadPct(45);
        const ext = (fileToUpload.name.split('.').pop() || 'jpg').toLowerCase();
        const path = `uploads/lite_${sessionUser.id}_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('shorts')
          .upload(path, fileToUpload, {
            cacheControl: '3600',
            upsert: true,
            contentType: fileToUpload.type || 'image/jpeg',
          });
        if (upErr) throw new Error(upErr.message);
        publicUrl = supabase.storage.from('shorts').getPublicUrl(path).data.publicUrl;
      }

      let thumbUrl = info.mediaType === 'image' ? publicUrl : '';
      if (info.mediaType === 'video' && info.thumbnailBlob) {
        const thumbPath = `uploads/lite_thumb_${sessionUser.id}_${Date.now()}.jpg`;
        const { error: thumbErr } = await supabase.storage
          .from('shorts')
          .upload(thumbPath, info.thumbnailBlob, {
            cacheControl: '3600',
            upsert: true,
            contentType: 'image/jpeg',
          });
        if (!thumbErr) {
          thumbUrl = supabase.storage.from('shorts').getPublicUrl(thumbPath).data.publicUrl || '';
        }
      }

      setUploadPct(95);
      setUploadNote('Saving to your Studio...');
      const dest = detectUploadDestination(info.mediaType, info.orientation, info.durationSeconds);

      const { error: insertErr } = await supabase.from('posts').insert({
        user_id: sessionUser.id,
        profile_id: sessionUser.id,
        author_name: currentUser.name,
        author_username: currentUser.username,
        author_is_verified: Boolean(currentUser.isVerified),
        media_type: info.mediaType,
        media_url: publicUrl,
        thumbnail_url: thumbUrl,
        caption: uploadCaption.trim(),
        category: dest.category,
        duration_seconds: info.mediaType === 'image' ? 0 : Math.max(0, info.durationSeconds),
        likes_count: 0,
        created_at: new Date().toISOString(),
      });
      if (insertErr) throw new Error(insertErr.message);

      setUploadPct(100);
      setIsUploadOpen(false);
      showToast(`Posted to ${dest.label}!`);
      await loadFeed();
      if (info.mediaType === 'image') switchTab('images');
      else if (dest.destination === 'shorts') switchTab('shorts');
      else switchTab('studio');
    } catch (err: any) {
      setUploadError(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col momi-shell text-[#f9eed4]">
      {/* Compact Lite Header */}
      <header className="sticky top-0 z-30 h-12 px-3 flex items-center justify-between bg-[#14050a]/95 backdrop-blur-md border-b border-[#d89756]/25">
        <button
          type="button"
          onClick={() => switchTab('shorts')}
          className="flex items-center gap-2"
        >
          <img
            src="/lite-pwa-192x192.png"
            alt="Momi Lite"
            className="w-7 h-7 rounded-lg object-cover border border-[#d89756]/50 shadow"
          />
          <span className="font-display text-sm font-bold text-[#f9eed4] tracking-wide">
            Momi <span className="text-[#eeb97a]">Lite</span>
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          {!isInstalled && (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              aria-label="Install Momi Lite"
              className="min-h-[30px] px-2.5 rounded-full bg-[#0a3c2e]/90 border border-[#34d399]/50 text-[#a7f3d0] text-[10px] font-bold flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span>Install</span>
            </button>
          )}
          {activeTab === 'shorts' && (
            <button
              type="button"
              onClick={() => setMuted(m => !m)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-[#f9eed4]"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenUpload}
            className="min-h-[32px] px-3 rounded-full mc-btn-copper text-[11px] font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Upload</span>
          </button>
          <AppSwitcherButton
            currentApp="lite"
            compact
            onOpenCore={onOpenFullApp}
          />
          <button
            type="button"
            onClick={onOpenFullApp}
            aria-label="Open full MomiCore app"
            title="Open Full App"
            className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-[#eeb97a]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content — Strictly 3 Screens */}
      <main className="flex-1 pb-16">
        {loading ? (
          <div className="h-[calc(100dvh-7rem)] flex flex-col items-center justify-center gap-2.5 text-[#eeb97a]">
            <Loader2 className="w-7 h-7 animate-spin" />
            <span className="text-xs text-[#cbbba2]">Loading MomiCore Lite...</span>
          </div>
        ) : errorMsg ? (
          <div className="h-[calc(100dvh-7rem)] flex flex-col items-center justify-center gap-3 px-6 text-center">
            <AlertCircle className="w-8 h-8 text-rose-400" />
            <p className="text-xs text-rose-200">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadFeed()}
              className="min-h-[38px] px-5 rounded-full mc-btn-copper text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : activeTab === 'shorts' ? (
          <div
            ref={shortsFeedRef}
            className="h-[calc(100dvh-7rem)] w-full overflow-y-scroll snap-y snap-mandatory no-scrollbar bg-[#060408]"
          >
            {shortsList.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
                <Film className="w-9 h-9 text-[#d89756]" />
                <p className="text-xs text-[#cbbba2]">No Shorts yet. Tap Upload to post the first one!</p>
              </div>
            ) : (
              shortsList.map((item, idx) => {
                const isLandscape = Boolean(landscapeIds[item.id]);
                const safeUrl = sanitizeMediaSrc(item.mediaUrl, '');
                const safePoster = sanitizeMediaSrc(item.thumbnailUrl, '');
                return (
                  <div
                    key={item.id}
                    ref={el => {
                      slideRefs.current[idx] = el;
                    }}
                    data-index={idx}
                    onClick={() =>
                      setPausedIds(prev => ({ ...prev, [item.id]: !prev[item.id] }))
                    }
                    className="relative h-[calc(100dvh-7rem)] w-full snap-start snap-always flex items-center justify-center bg-black cursor-pointer"
                  >
                    <div className="relative w-full max-w-[440px] h-full overflow-hidden bg-black">
                      {item.mediaType === 'video' ? (
                        <>
                          <video
                            ref={el => {
                              videoRefs.current[item.id] = el;
                            }}
                            src={safeUrl}
                            poster={safePoster || undefined}
                            playsInline
                            loop
                            muted={muted}
                            preload={Math.abs(idx - activeShortIndex) <= 1 ? 'auto' : 'metadata'}
                            onLoadedMetadata={e => {
                              const el = e.currentTarget;
                              if (el.videoWidth > 0 && el.videoHeight > 0) {
                                const wide = el.videoWidth > el.videoHeight * 1.04;
                                setLandscapeIds(prev =>
                                  prev[item.id] === wide ? prev : { ...prev, [item.id]: wide }
                                );
                              }
                              setBufferingIds(prev => ({ ...prev, [item.id]: false }));
                              setErrorIds(prev => ({ ...prev, [item.id]: false }));
                            }}
                            onWaiting={() => setBufferingIds(prev => ({ ...prev, [item.id]: true }))}
                            onCanPlay={() => setBufferingIds(prev => ({ ...prev, [item.id]: false }))}
                            onPlaying={() => setBufferingIds(prev => ({ ...prev, [item.id]: false }))}
                            onError={() => {
                              setBufferingIds(prev => ({ ...prev, [item.id]: false }));
                              setErrorIds(prev => ({ ...prev, [item.id]: true }));
                            }}
                            className={`w-full h-full bg-black ${
                              isLandscape ? 'object-contain' : 'object-cover'
                            }`}
                          />
                          {bufferingIds[item.id] && !errorIds[item.id] && (
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                              <Loader2 className="w-8 h-8 text-[#eeb97a] animate-spin" />
                            </div>
                          )}
                          {errorIds[item.id] && (
                            <div
                              onClick={e => e.stopPropagation()}
                              className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-5 text-center bg-black/85"
                            >
                              <AlertCircle className="w-7 h-7 text-[#eeb97a]" />
                              <p className="text-xs text-[#f9eed4]">
                                Video could not play inline. Tap Retry or open directly.
                              </p>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setErrorIds(prev => ({ ...prev, [item.id]: false }));
                                    const el = videoRefs.current[item.id];
                                    if (el) {
                                      el.load();
                                      el.play().catch(() => {});
                                    }
                                  }}
                                  className="min-h-[34px] px-4 rounded-full mc-btn-copper text-xs font-bold"
                                >
                                  Retry
                                </button>
                                {safeUrl && (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="min-h-[34px] px-4 rounded-full mc-btn-raised text-[#eeb97a] text-xs font-bold flex items-center"
                                  >
                                    Open
                                  </a>
                                )}
                              </div>
                            </div>
                          )}
                          {pausedIds[item.id] && !errorIds[item.id] && (
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                              <div className="w-14 h-14 rounded-full bg-black/65 border border-white/25 flex items-center justify-center">
                                <Play className="w-6 h-6 text-white fill-white ml-0.5" />
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <img
                          src={safeUrl || safePoster}
                          alt={item.caption}
                          className="w-full h-full object-contain bg-black"
                        />
                      )}

                      {/* Bottom overlay info */}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                      <div className="absolute left-3 right-16 bottom-4 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <StudioAvatar
                            src={item.avatar}
                            name={item.studioName}
                            className="w-8 h-8 rounded-full border border-[#d89756]/70"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white flex items-center gap-1 truncate">
                              <span>{item.studioName}</span>
                              {item.isVerified && <VerifiedBadge />}
                            </p>
                            <p className="text-[11px] text-[#eeb97a] truncate">@{item.username}</p>
                          </div>
                        </div>
                        {item.caption && (
                          <p className="text-xs text-white/95 line-clamp-2">{item.caption}</p>
                        )}
                      </div>

                      {/* Right quick actions */}
                      <div
                        onClick={e => e.stopPropagation()}
                        className="absolute right-2.5 bottom-5 flex flex-col items-center gap-4"
                      >
                        <button
                          type="button"
                          onClick={() => void handleToggleLike(item)}
                          className="flex flex-col items-center gap-1"
                        >
                          <div className="w-10 h-10 rounded-full bg-black/55 border border-white/15 flex items-center justify-center">
                            <Heart
                              className={`w-5 h-5 ${
                                item.isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'
                              }`}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-white">
                            {item.likesCount}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShare(item)}
                          className="flex flex-col items-center gap-1"
                        >
                          <div className="w-10 h-10 rounded-full bg-black/55 border border-white/15 flex items-center justify-center">
                            <Share2 className="w-5 h-5 text-white" />
                          </div>
                          <span className="text-[10px] font-bold text-white">Share</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : activeTab === 'images' ? (
          <div className="max-w-3xl mx-auto px-3 py-4 space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="font-display text-lg font-bold momi-gold">Images</h1>
              <span className="text-[11px] momi-muted">{imagesList.length} photos</span>
            </div>
            {imagesList.length === 0 ? (
              <div className="momi-card rounded-2xl p-8 text-center text-xs momi-muted space-y-2">
                <ImageIcon className="w-8 h-8 mx-auto text-[#d89756]" />
                <p>No images posted yet. Tap Upload to share one!</p>
              </div>
            ) : (
              <div className="columns-2 sm:columns-3 gap-2.5 space-y-2.5">
                {imagesList.map(img => (
                  <div
                    key={img.id}
                    className="break-inside-avoid momi-card rounded-2xl overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxItem(img)}
                      className="block w-full bg-black"
                    >
                      <img
                        src={sanitizeMediaSrc(img.mediaUrl, '')}
                        alt={img.caption || img.studioName}
                        loading="lazy"
                        className="w-full h-auto object-contain bg-black"
                      />
                    </button>
                    <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold momi-gold truncate">
                        @{img.username}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleLike(img)}
                          aria-label="Like image"
                          className="flex items-center gap-0.5 text-[11px] momi-text"
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              img.isLiked ? 'text-rose-500 fill-rose-500' : ''
                            }`}
                          />
                          <span>{img.likesCount}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShare(img)}
                          aria-label="Share image"
                          className="momi-muted hover:momi-gold"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Studio Screen (Profile Studio) */
          <div className="max-w-2xl mx-auto px-3 py-4 space-y-4">
            <section className="momi-card rounded-3xl overflow-hidden">
              <div className="relative h-28 bg-black">
                <StudioCover
                  src={currentUser?.bannerUrl || ''}
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
              </div>
              <div className="px-4 pb-4 -mt-9 relative space-y-3">
                <div className="flex items-end justify-between gap-3">
                  <StudioAvatar
                    src={currentUser?.avatar || ''}
                    name={currentUser?.name || 'Guest'}
                    className="w-16 h-16 rounded-2xl border-2 border-[#d89756] bg-black"
                  />
                  {currentUser ? (
                    <button
                      type="button"
                      onClick={() => void onLogout()}
                      className="min-h-[34px] px-3 rounded-full mc-btn-raised text-[11px] font-bold momi-muted flex items-center gap-1"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onRequireAuth}
                      className="min-h-[36px] px-4 rounded-full mc-btn-copper text-xs font-bold flex items-center gap-1.5"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In</span>
                    </button>
                  )}
                </div>

                <div>
                  <h1 className="font-display text-lg font-bold momi-text flex items-center gap-1.5">
                    <span>{currentUser ? currentUser.name : 'Guest Explorer'}</span>
                    {currentUser?.isVerified && <VerifiedBadge />}
                  </h1>
                  <p className="text-xs momi-gold">
                    {currentUser ? `@${currentUser.username}` : 'Browse Lite freely · Sign in to upload'}
                  </p>
                  {currentUser?.bio && (
                    <p className="text-xs momi-muted mt-1 leading-relaxed">{currentUser.bio}</p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="rounded-xl bg-black/30 border border-white/10 py-2">
                    <p className="text-sm font-bold momi-gold">{myShorts.length}</p>
                    <p className="text-[10px] momi-muted">Shorts</p>
                  </div>
                  <div className="rounded-xl bg-black/30 border border-white/10 py-2">
                    <p className="text-sm font-bold momi-gold">{myImages.length}</p>
                    <p className="text-[10px] momi-muted">Images</p>
                  </div>
                  <div className="rounded-xl bg-black/30 border border-white/10 py-2">
                    <p className="text-sm font-bold momi-gold">{myVideos.length}</p>
                    <p className="text-[10px] momi-muted">Videos</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {!isInstalled && (
                    <button
                      type="button"
                      onClick={() => void handleInstallClick()}
                      className="flex-1 min-w-[130px] min-h-[38px] rounded-xl mc-btn-copper text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Install Momi Lite</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenFullApp}
                    className="flex-1 min-w-[130px] min-h-[38px] rounded-xl mc-btn-raised momi-gold text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Full App</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Personal Studio Media Tabs */}
            {currentUser && (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['shorts', 'images', 'videos'] as const).map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setStudioSubTab(t)}
                      className={`min-h-[36px] rounded-xl text-xs font-bold capitalize ${
                        studioSubTab === t ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {(() => {
                  const list =
                    studioSubTab === 'shorts'
                      ? myShorts
                      : studioSubTab === 'images'
                      ? myImages
                      : myVideos;
                  if (list.length === 0) {
                    return (
                      <div className="momi-card rounded-2xl p-6 text-center text-xs momi-muted">
                        No {studioSubTab} uploaded yet.
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {list.map(post => (
                        <button
                          key={post.id}
                          type="button"
                          onClick={() => setLightboxItem(post)}
                          className="relative aspect-[4/5] rounded-2xl overflow-hidden bg-black border border-[#d89756]/30"
                        >
                          {post.mediaType === 'video' && !post.thumbnailUrl ? (
                            <video
                              src={sanitizeMediaSrc(post.mediaUrl, '')}
                              preload="metadata"
                              muted
                              playsInline
                              className="w-full h-full object-contain bg-black"
                            />
                          ) : (
                            <img
                              src={sanitizeMediaSrc(
                                post.mediaType === 'image' ? post.mediaUrl : post.thumbnailUrl,
                                ''
                              )}
                              alt={post.caption || post.studioName}
                              className="w-full h-full object-contain bg-black"
                            />
                          )}
                          {post.mediaType === 'video' && (
                            <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/70 flex items-center justify-center">
                              <Play className="w-3 h-3 text-white fill-white ml-0.5" />
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        )}
      </main>

      {/* Strictly 3-Screen Bottom Navigation Bar */}
      <nav
        aria-label="MomiCore Lite Navigation"
        className="fixed bottom-0 inset-x-0 z-40 h-16 px-4 bg-[#14050a]/95 backdrop-blur-md border-t border-[#d89756]/30 grid grid-cols-3 items-center"
      >
        <button
          type="button"
          onClick={() => switchTab('shorts')}
          className={`flex flex-col items-center justify-center gap-0.5 h-full ${
            activeTab === 'shorts' ? 'text-[#eeb97a]' : 'text-[#cbbba2]'
          }`}
        >
          <Film className="w-5 h-5" />
          <span className="text-[11px] font-bold">Shorts</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('images')}
          className={`flex flex-col items-center justify-center gap-0.5 h-full ${
            activeTab === 'images' ? 'text-[#eeb97a]' : 'text-[#cbbba2]'
          }`}
        >
          <ImageIcon className="w-5 h-5" />
          <span className="text-[11px] font-bold">Images</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('studio')}
          className={`flex flex-col items-center justify-center gap-0.5 h-full ${
            activeTab === 'studio' ? 'text-[#eeb97a]' : 'text-[#cbbba2]'
          }`}
        >
          <UserIcon className="w-5 h-5" />
          <span className="text-[11px] font-bold">Studio</span>
        </button>
      </nav>

      {/* Adaptive Lightbox Viewer for Images & Videos */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-3"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl overflow-hidden momi-modal border border-[#d89756]/45"
          >
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-xs font-bold momi-text truncate">{lightboxItem.studioName}</p>
                <p className="text-[11px] momi-gold truncate">@{lightboxItem.username}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleToggleLike(lightboxItem)}
                  className="min-h-[32px] px-2.5 rounded-full momi-btn-secondary text-[11px] font-bold flex items-center gap-1"
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      lightboxItem.isLiked ? 'text-rose-500 fill-rose-500' : ''
                    }`}
                  />
                  <span>{lightboxItem.likesCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare(lightboxItem)}
                  className="min-h-[32px] px-2.5 rounded-full momi-btn-secondary text-[11px] font-bold flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5 momi-gold" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {lightboxItem.mediaType === 'video' ? (
              <AdaptiveVideoPlayer
                src={lightboxItem.mediaUrl}
                poster={lightboxItem.thumbnailUrl || undefined}
                autoPlay
                controls
                playsInline
                maxHeightClass="max-h-[76dvh]"
              />
            ) : (
              <img
                src={sanitizeMediaSrc(lightboxItem.mediaUrl, '')}
                alt={lightboxItem.caption}
                className="w-full max-h-[76dvh] object-contain bg-black mx-auto"
              />
            )}

            {lightboxItem.caption && (
              <p className="px-4 py-2.5 text-xs momi-text border-t border-white/10">
                {lightboxItem.caption}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Quick Upload Modal */}
      {isUploadOpen && (
        <div
          onClick={() => !uploading && setIsUploadOpen(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onClick={e => e.stopPropagation()}
            onSubmit={e => void handleSubmitUpload(e)}
            className="w-full max-w-md momi-modal rounded-t-3xl sm:rounded-3xl border border-[#d89756]/45 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold momi-gold">Upload to MomiCore Lite</h2>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setIsUploadOpen(false)}
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {uploadError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200">
                {uploadError}
              </div>
            )}

            <label className="block rounded-2xl border border-dashed border-[#d89756]/55 bg-black/45 p-5 text-center cursor-pointer hover:bg-black/60 transition">
              <input
                type="file"
                accept={MEDIA_FILE_ACCEPT}
                disabled={uploading}
                onChange={e => setUploadFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <UploadCloud className="w-8 h-8 mx-auto text-[#eeb97a] mb-2" />
              <p className="text-xs font-bold momi-text truncate">
                {uploadFile ? uploadFile.name : 'Tap to choose photo or any video'}
              </p>
              <p className="text-[11px] momi-muted mt-1">
                {uploadFile
                  ? formatBytes(uploadFile.size)
                  : `All video formats · Max ${MAX_VIDEO_SIZE_LABEL} · resumable chunks`}
              </p>
            </label>

            <input
              type="text"
              value={uploadCaption}
              onChange={e => setUploadCaption(e.target.value)}
              disabled={uploading}
              placeholder="Caption (optional)"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/40 border border-[#d89756]/35 text-xs text-[#f9eed4] placeholder:text-[#cbbba2]/70 focus:outline-none focus:border-[#eeb97a]"
            />

            {uploading && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] momi-muted">
                  <span>{uploadNote || 'Uploading...'}</span>
                  <span className="font-mono-tabular momi-gold">{uploadPct}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#d89756] to-[#f0cf7b] transition-all duration-200"
                    style={{ width: `${uploadPct}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={!uploadFile || uploading}
              className="w-full min-h-[44px] rounded-full mc-btn-copper text-xs font-bold disabled:opacity-50"
            >
              {uploading ? `Uploading ${uploadPct}%...` : 'Post Now'}
            </button>
          </form>
        </div>
      )}

      {/* Install Momi Lite Guide Sheet (fallback for iOS / browsers without instant native prompt) */}
      {showInstallGuide && (
        <div
          onClick={() => setShowInstallGuide(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-t-3xl sm:rounded-3xl border border-[#d89756]/50 p-5 space-y-4 text-center"
          >
            <div className="flex justify-end -mb-3">
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                aria-label="Close install guide"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src="/lite-pwa-192x192.png"
              alt="Momi Lite Icon"
              className="w-16 h-16 mx-auto rounded-2xl border border-[#d89756]/60 shadow-xl object-cover"
            />
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold momi-gold">Install Momi Lite</h2>
              <p className="text-xs momi-muted leading-relaxed">
                Installs as its own separate app right beside MomiCore with Shorts, Images &amp; Studio.
              </p>
            </div>

            {isInAppBrowser ? (
              <div className="p-3 rounded-xl bg-black/40 border border-[#d89756]/35 text-xs text-[#f9eed4] text-left space-y-1">
                <p className="font-bold momi-gold">Open in your browser first:</p>
                <p className="momi-muted leading-relaxed">
                  Tap the menu (⋮) and choose <strong className="text-white">Open in Chrome / Safari</strong>, then install Momi Lite from there.
                </p>
              </div>
            ) : isIOS ? (
              <div className="p-3 rounded-xl bg-black/40 border border-[#d89756]/35 text-xs text-[#f9eed4] text-left space-y-1.5">
                <p>1. Tap the <strong className="text-[#eeb97a]">Share</strong> button in Safari.</p>
                <p>2. Scroll down and tap <strong className="text-[#eeb97a]">Add to Home Screen</strong>.</p>
                <p>3. Tap <strong className="text-[#eeb97a]">Add</strong> — Momi Lite appears with its own icon.</p>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-black/40 border border-[#d89756]/35 text-xs text-[#f9eed4] text-left space-y-1.5">
                <p>1. Open this page in <strong className="text-[#eeb97a]">Chrome</strong> or <strong className="text-[#eeb97a]">Edge</strong>.</p>
                <p>2. Tap the browser menu (<strong className="text-[#eeb97a]">⋮</strong>) → <strong className="text-[#eeb97a]">Install app</strong> or <strong className="text-[#eeb97a]">Add to Home screen</strong>.</p>
                <p>3. It installs separately even if MomiCore is already installed.</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="w-full min-h-[42px] rounded-full mc-btn-copper text-xs font-bold"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full bg-[#2a0813] border border-[#d89756]/60 text-xs font-semibold text-[#f9eed4] shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
};
