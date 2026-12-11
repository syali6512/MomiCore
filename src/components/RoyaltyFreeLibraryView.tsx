import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { RoyaltyFreeMediaItem, RoyaltyFreePlaylist, User } from '../types';
import { supabaseService, canManageRoyaltyFreeLibrary } from '../services/supabaseService';
import { resolveRoyaltyFreeAudioUrl } from '../lib/royaltyFreeCatalog';
import {
  loadPlaylists,
  savePlaylists,
  loadChannelQueue,
  saveChannelQueue,
} from '../lib/royaltyFreePlaylists';
import { VerifiedBadge } from './VerifiedBadge';
import { MomiWatermarkOverlay } from './WatermarkedMedia';
import {
  Music2,
  Video,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Download,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Repeat,
  Volume2,
  X,
  Film,
  Sparkles,
  Copy,
  Check,
  Upload,
  ShieldCheck,
  ListPlus,
  ListMusic,
  FolderPlus,
  ArrowUp,
  ArrowDown,
  Pencil,
  ChevronDown,
  ChevronUp,
  GripVertical,
} from 'lucide-react';

interface RoyaltyFreeLibraryViewProps {
  currentUser: User | null;
  onRequireAuth?: () => void;
  onUseMediaInCreate?: (item: RoyaltyFreeMediaItem, resolvedUrl: string) => void;
  embedded?: boolean;
  initialChannel?: 'video' | 'audio';
}

const CHANNEL_META = {
  video: {
    id: 'video' as const,
    name: 'MomiCore No-Copyright Video Channel',
    shortName: 'No-Copyright Videos',
    handle: 'momicore_videos_cc0',
    bannerUrl: '/media/thumbs/hero.jpg',
    avatar: '/assets/aistudio/momiroot_custom_logo.jpg',
    tagline: 'CC0 Stock B-Roll, Motion Reels & Editorial Backdrops',
    description:
      'Official zero-copyright video channel curated by the Platform Owner. Stream HD clips, build video playlists, queue continuous playback, or download MP4s.',
  },
  audio: {
    id: 'audio' as const,
    name: 'MomiCore No-Copyright Audio Channel',
    shortName: 'No-Copyright Audio',
    handle: 'momicore_audio_cc0',
    bannerUrl: '/media/thumbs/bag.jpg',
    avatar: '/assets/aistudio/momiroot_custom_logo.jpg',
    tagline: 'CC0 Studio Beats, Lo-Fi Loops & Cinematic Scores',
    description:
      'Official zero-copyright audio channel curated by the Platform Owner. Queue studio tracks, curate soundtracks into playlists, download MP3s, or score your reels.',
  },
};

function formatSec(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const RoyaltyFreeLibraryView: React.FC<RoyaltyFreeLibraryViewProps> = ({
  currentUser,
  onRequireAuth,
  onUseMediaInCreate,
  embedded = false,
  initialChannel = 'video',
}) => {
  const canManageLibrary = canManageRoyaltyFreeLibrary(currentUser);
  const storageUserId = currentUser?.id || 'guest';

  const [items, setItems] = useState<RoyaltyFreeMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeChannel, setActiveChannel] = useState<'video' | 'audio'>(initialChannel);
  const [channelSection, setChannelSection] = useState<'feed' | 'queue' | 'playlists'>('feed');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Playlists & Channel Queues
  const [playlists, setPlaylists] = useState<RoyaltyFreePlaylist[]>(() => loadPlaylists(storageUserId));
  const [videoQueueIds, setVideoQueueIds] = useState<string[]>(() =>
    loadChannelQueue(storageUserId, 'video')
  );
  const [audioQueueIds, setAudioQueueIds] = useState<string[]>(() =>
    loadChannelQueue(storageUserId, 'audio')
  );

  // Sync user-scoped playlists & queues when signed-in account changes
  useEffect(() => {
    setPlaylists(loadPlaylists(storageUserId));
    setVideoQueueIds(loadChannelQueue(storageUserId, 'video'));
    setAudioQueueIds(loadChannelQueue(storageUserId, 'audio'));
  }, [storageUserId]);

  useEffect(() => {
    savePlaylists(storageUserId, playlists);
  }, [storageUserId, playlists]);

  useEffect(() => {
    saveChannelQueue(storageUserId, 'video', videoQueueIds);
  }, [storageUserId, videoQueueIds]);

  useEffect(() => {
    saveChannelQueue(storageUserId, 'audio', audioQueueIds);
  }, [storageUserId, audioQueueIds]);

  useEffect(() => {
    setActiveChannel(initialChannel);
    setCategoryFilter('All');
  }, [initialChannel]);

  // Active video theater
  const [activeVideo, setActiveVideo] = useState<RoyaltyFreeMediaItem | null>(null);
  const [autoAdvanceVideo, setAutoAdvanceVideo] = useState(true);
  const videoTheaterRef = useRef<HTMLElement | null>(null);
  const videoPlayerRef = useRef<HTMLVideoElement | null>(null);

  // Active audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeAudio, setActiveAudio] = useState<RoyaltyFreeMediaItem | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioRepeatMode, setAudioRepeatMode] = useState<'queue' | 'track' | 'off'>('queue');
  const [isAudioShuffled, setIsAudioShuffled] = useState(false);
  const [volume, setVolume] = useState(0.85);

  // Playlist & Queue Drawer management UI state
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'queue' | 'playlist'>('queue');
  const [drawerMediaType, setDrawerMediaType] = useState<'video' | 'audio'>('audio');
  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [newPlaylistType, setNewPlaylistType] = useState<'video' | 'audio'>('video');
  const [seedFromCurrentQueue, setSeedFromCurrentQueue] = useState(false);
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [editPlaylistName, setEditPlaylistName] = useState('');
  const [editPlaylistDesc, setEditPlaylistDesc] = useState('');
  const [confirmDeletePlaylistId, setConfirmDeletePlaylistId] = useState<string | null>(null);
  const [playlistPickerItem, setPlaylistPickerItem] = useState<RoyaltyFreeMediaItem | null>(null);
  const [quickPlaylistName, setQuickPlaylistName] = useState('');

  // Drag-and-drop state (Desktop HTML5 + Mobile Touch)
  const [dragSource, setDragSource] = useState<
    | { scopeKey: string; kind: 'queue'; mediaType: 'video' | 'audio'; index: number; itemId: string }
    | { scopeKey: string; kind: 'playlist'; playlistId: string; index: number; itemId: string }
    | null
  >(null);
  const [dragOverTarget, setDragOverTarget] = useState<{
    scopeKey: string;
    index: number;
    position: 'above' | 'below';
  } | null>(null);

  // Downloading / copying state
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Delete state (owner only)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Owner-only Add modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newType, setNewType] = useState<'video' | 'audio'>('video');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Editorial & Luxury');
  const [newLicense, setNewLicense] = useState('CC0 · Zero Copyright Claims');
  const [newMood, setNewMood] = useState('');
  const [newBpm, setNewBpm] = useState('');
  const [newDuration, setNewDuration] = useState(30);
  const [newUrl, setNewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [processingFile, setProcessingFile] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3500);
  }, []);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const list = await supabaseService.getRoyaltyFreeMedia();
      setItems(list);
    } catch (err: any) {
      showToast('error', err?.message || 'Could not load No-Copyright channels.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = audioRepeatMode === 'track';
      audioRef.current.volume = volume;
    }
  }, [audioRepeatMode, volume]);

  useEffect(() => {
    if (!activeVideo) return;
    const rafId = requestAnimationFrame(() => {
      videoTheaterRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const vidEl = videoPlayerRef.current;
      if (vidEl) {
        vidEl.currentTime = 0;
        vidEl.play().catch(() => {
          vidEl.muted = true;
          vidEl.play().catch(() => {});
        });
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [activeVideo]);

  const itemById = useMemo(() => {
    const map = new Map<string, RoyaltyFreeMediaItem>();
    for (const it of items) map.set(it.id, it);
    return map;
  }, [items]);

  const allVideos = useMemo(() => items.filter(i => i.mediaType === 'video'), [items]);
  const allAudios = useMemo(() => items.filter(i => i.mediaType === 'audio'), [items]);

  const videoQueueItems = useMemo(
    () =>
      videoQueueIds
        .map(id => itemById.get(id))
        .filter((it): it is RoyaltyFreeMediaItem => Boolean(it && it.mediaType === 'video')),
    [videoQueueIds, itemById]
  );

  const audioQueueItems = useMemo(
    () =>
      audioQueueIds
        .map(id => itemById.get(id))
        .filter((it): it is RoyaltyFreeMediaItem => Boolean(it && it.mediaType === 'audio')),
    [audioQueueIds, itemById]
  );

  const startAudioPlaybackSync = useCallback(
    (item: RoyaltyFreeMediaItem) => {
      const audioEl = audioRef.current;
      if (!audioEl) return;

      setActiveAudio(item);
      setAudioCurrentTime(0);
      setAudioDuration(item.durationSeconds);

      if (!item.synthPreset && !item.mediaUrl.startsWith('synth:')) {
        setIsAudioLoading(true);
        audioEl.pause();
        audioEl.src = item.mediaUrl;
        audioEl.currentTime = 0;
        audioEl.loop = audioRepeatMode === 'track';
        audioEl.volume = volume;
        audioEl
          .play()
          .then(() => {
            setIsAudioPlaying(true);
            setIsAudioLoading(false);
          })
          .catch(err => {
            setIsAudioPlaying(false);
            setIsAudioLoading(false);
            if (err?.name !== 'AbortError') {
              showToast('error', 'Audio file failed to play. Try tapping Play or Download.');
            }
          });
        return;
      }

      setIsAudioLoading(true);
      resolveRoyaltyFreeAudioUrl(item)
        .then(url => {
          audioEl.src = url;
          audioEl.loop = audioRepeatMode === 'track';
          audioEl.volume = volume;
          return audioEl.play();
        })
        .then(() => setIsAudioPlaying(true))
        .catch(err => {
          if (err?.name !== 'AbortError') {
            showToast('error', 'Could not play audio track.');
          }
        })
        .finally(() => setIsAudioLoading(false));
    },
    [audioRepeatMode, volume, showToast]
  );

  const handleSelectChannel = (channel: 'video' | 'audio') => {
    setActiveChannel(channel);
    setCategoryFilter('All');
    setSearchQuery('');
  };

  const handleOpenAddModal = (preferredType?: 'video' | 'audio') => {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    if (!canManageLibrary) {
      showToast('error', 'Only the Platform Owner can add videos or audio to these channels.');
      return;
    }
    const targetType = preferredType || activeChannel;
    setNewType(targetType);
    setNewCategory(targetType === 'video' ? 'Editorial & Luxury' : 'Lo-Fi & Chill');
    setShowAddModal(true);
  };

  const handleSelectVideo = (item: RoyaltyFreeMediaItem) => {
    setActiveVideo(item);
    setVideoQueueIds(prev => (prev.includes(item.id) ? prev : [item.id, ...prev]));
    const vidEl = videoPlayerRef.current;
    if (vidEl && activeVideo?.id === item.id) {
      vidEl.currentTime = 0;
      vidEl.play().catch(() => {
        vidEl.muted = true;
        vidEl.play().catch(() => {});
      });
    }
  };

  const handleTogglePlayAudio = (item: RoyaltyFreeMediaItem) => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (activeAudio?.id === item.id) {
      if (!audioEl.paused) {
        audioEl.pause();
        setIsAudioPlaying(false);
      } else {
        audioEl
          .play()
          .then(() => setIsAudioPlaying(true))
          .catch(err => {
            if (err?.name !== 'AbortError') {
              showToast('error', 'Tap Play again to start audio playback.');
            }
          });
      }
      return;
    }

    setAudioQueueIds(prev => (prev.includes(item.id) ? prev : [item.id, ...prev]));
    startAudioPlaybackSync(item);
  };

  const handleNextVideo = useCallback(
    (fromAutoEnd = false) => {
      const pool = videoQueueItems.length > 0 ? videoQueueItems : allVideos;
      if (pool.length === 0) return;
      const curIdx = activeVideo ? pool.findIndex(v => v.id === activeVideo.id) : -1;
      const nextIdx = curIdx + 1;
      if (nextIdx >= pool.length) {
        if (fromAutoEnd && pool.length === 1) return;
        setActiveVideo(pool[0]);
      } else {
        setActiveVideo(pool[nextIdx]);
      }
    },
    [videoQueueItems, allVideos, activeVideo]
  );

  const handlePrevVideo = useCallback(() => {
    const pool = videoQueueItems.length > 0 ? videoQueueItems : allVideos;
    if (pool.length === 0) return;
    const curIdx = activeVideo ? pool.findIndex(v => v.id === activeVideo.id) : 0;
    const prevIdx = (curIdx - 1 + pool.length) % pool.length;
    setActiveVideo(pool[prevIdx]);
  }, [videoQueueItems, allVideos, activeVideo]);

  const handleNextAudio = useCallback(
    (fromAutoEnd = false) => {
      const pool = audioQueueItems.length > 0 ? audioQueueItems : allAudios;
      if (pool.length === 0) return;

      const curIdx = activeAudio ? pool.findIndex(a => a.id === activeAudio.id) : -1;
      let nextIdx = curIdx + 1;

      if (isAudioShuffled && pool.length > 1) {
        const candidates = pool.map((_, idx) => idx).filter(idx => idx !== curIdx);
        nextIdx = candidates[Math.floor(Math.random() * candidates.length)];
      } else if (nextIdx >= pool.length) {
        if (fromAutoEnd && audioRepeatMode === 'off') {
          setIsAudioPlaying(false);
          return;
        }
        nextIdx = 0;
      }

      startAudioPlaybackSync(pool[nextIdx]);
    },
    [audioQueueItems, allAudios, activeAudio, isAudioShuffled, audioRepeatMode, startAudioPlaybackSync]
  );

  const handlePrevAudio = useCallback(() => {
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      return;
    }
    const pool = audioQueueItems.length > 0 ? audioQueueItems : allAudios;
    if (pool.length === 0) return;
    const curIdx = activeAudio ? pool.findIndex(a => a.id === activeAudio.id) : 0;
    const prevIdx = (curIdx - 1 + pool.length) % pool.length;
    startAudioPlaybackSync(pool[prevIdx]);
  }, [audioQueueItems, allAudios, activeAudio, startAudioPlaybackSync]);

  // Queue Manipulation Helpers
  const handleAddToQueue = (item: RoyaltyFreeMediaItem) => {
    if (item.mediaType === 'video') {
      if (!activeVideo && videoQueueIds.length === 0) {
        setVideoQueueIds([item.id]);
        setActiveVideo(item);
        showToast('success', `Playing & queued "${item.title}".`);
        return;
      }
      setVideoQueueIds(prev => (prev.includes(item.id) ? prev : [...prev, item.id]));
      showToast('success', `Added "${item.title}" to Video Queue.`);
    } else {
      if (!activeAudio && audioQueueIds.length === 0) {
        setAudioQueueIds([item.id]);
        startAudioPlaybackSync(item);
        showToast('success', `Playing & queued "${item.title}".`);
        return;
      }
      setAudioQueueIds(prev => (prev.includes(item.id) ? prev : [...prev, item.id]));
      showToast('success', `Added "${item.title}" to Audio Queue.`);
    }
  };

  const handlePlayNextInQueue = (item: RoyaltyFreeMediaItem) => {
    if (item.mediaType === 'video') {
      if (!activeVideo) {
        setVideoQueueIds([item.id]);
        setActiveVideo(item);
        return;
      }
      setVideoQueueIds(prev => {
        const cleaned = prev.filter(id => id !== item.id);
        const curIdx = cleaned.indexOf(activeVideo.id);
        const insertAt = curIdx >= 0 ? curIdx + 1 : 0;
        const copy = [...cleaned];
        copy.splice(insertAt, 0, item.id);
        return copy;
      });
      showToast('success', `"${item.title}" set to play next.`);
    } else {
      if (!activeAudio) {
        setAudioQueueIds([item.id]);
        startAudioPlaybackSync(item);
        return;
      }
      setAudioQueueIds(prev => {
        const cleaned = prev.filter(id => id !== item.id);
        const curIdx = cleaned.indexOf(activeAudio.id);
        const insertAt = curIdx >= 0 ? curIdx + 1 : 0;
        const copy = [...cleaned];
        copy.splice(insertAt, 0, item.id);
        return copy;
      });
      showToast('success', `"${item.title}" set to play next.`);
    }
  };

  const applyArrayReorder = (ids: string[], fromIndex: number, targetIndex: number, position: 'above' | 'below'): string[] => {
    if (fromIndex < 0 || fromIndex >= ids.length) return ids;
    let insertAt = position === 'below' ? targetIndex + 1 : targetIndex;
    if (fromIndex < insertAt) {
      insertAt -= 1;
    }
    insertAt = Math.max(0, Math.min(ids.length - 1, insertAt));
    if (insertAt === fromIndex) return ids;
    const copy = [...ids];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(insertAt, 0, moved);
    return copy;
  };

  const handleReorderQueue = (type: 'video' | 'audio', fromIndex: number, targetIndex: number, position: 'above' | 'below') => {
    if (type === 'video') {
      setVideoQueueIds(prev => applyArrayReorder(prev, fromIndex, targetIndex, position));
    } else {
      setAudioQueueIds(prev => applyArrayReorder(prev, fromIndex, targetIndex, position));
    }
  };

  const handleReorderPlaylist = (
    playlistId: string,
    fromIndex: number,
    targetIndex: number,
    position: 'above' | 'below'
  ) => {
    setPlaylists(prev =>
      prev.map(p =>
        p.id === playlistId
          ? {
              ...p,
              itemIds: applyArrayReorder(p.itemIds, fromIndex, targetIndex, position),
              updatedAt: new Date().toISOString(),
            }
          : p
      )
    );
  };

  const handleDragStartItem = (
    e: React.DragEvent,
    source:
      | { scopeKey: string; kind: 'queue'; mediaType: 'video' | 'audio'; index: number; itemId: string }
      | { scopeKey: string; kind: 'playlist'; playlistId: string; index: number; itemId: string }
  ) => {
    setDragSource(source);
    setDragOverTarget({ scopeKey: source.scopeKey, index: source.index, position: 'above' });
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', source.itemId);
  };

  const handleDragOverRow = (e: React.DragEvent<HTMLDivElement>, scopeKey: string, targetIndex: number) => {
    if (!dragSource || dragSource.scopeKey !== scopeKey) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const position: 'above' | 'below' = e.clientY - rect.top > rect.height / 2 ? 'below' : 'above';
    setDragOverTarget(prev =>
      prev && prev.scopeKey === scopeKey && prev.index === targetIndex && prev.position === position
        ? prev
        : { scopeKey, index: targetIndex, position }
    );
  };

  const handleDropRow = (e: React.DragEvent<HTMLDivElement>, scopeKey: string, targetIndex: number) => {
    if (!dragSource || dragSource.scopeKey !== scopeKey) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const fallbackPos: 'above' | 'below' = e.clientY - rect.top > rect.height / 2 ? 'below' : 'above';
    const position =
      dragOverTarget && dragOverTarget.scopeKey === scopeKey && dragOverTarget.index === targetIndex
        ? dragOverTarget.position
        : fallbackPos;

    if (dragSource.kind === 'queue') {
      handleReorderQueue(dragSource.mediaType, dragSource.index, targetIndex, position);
    } else {
      handleReorderPlaylist(dragSource.playlistId, dragSource.index, targetIndex, position);
    }
    setDragSource(null);
    setDragOverTarget(null);
  };

  const handleDragEndItem = () => {
    setDragSource(null);
    setDragOverTarget(null);
  };

  const handleTouchHandleStart = (
    source:
      | { scopeKey: string; kind: 'queue'; mediaType: 'video' | 'audio'; index: number; itemId: string }
      | { scopeKey: string; kind: 'playlist'; playlistId: string; index: number; itemId: string }
  ) => {
    setDragSource(source);
    setDragOverTarget({ scopeKey: source.scopeKey, index: source.index, position: 'above' });
  };

  const handleTouchHandleMove = (e: React.TouchEvent, scopeKey: string) => {
    if (!dragSource || dragSource.scopeKey !== scopeKey) return;
    const touch = e.touches[0];
    if (!touch) return;
    const hit = document.elementFromPoint(touch.clientX, touch.clientY);
    const row = hit?.closest('[data-dnd-row="true"]') as HTMLElement | null;
    if (!row || row.dataset.dndScope !== scopeKey) return;
    const idx = Number(row.dataset.dndIndex);
    if (!Number.isFinite(idx)) return;
    const rect = row.getBoundingClientRect();
    const position: 'above' | 'below' = touch.clientY - rect.top > rect.height / 2 ? 'below' : 'above';
    setDragOverTarget(prev =>
      prev && prev.scopeKey === scopeKey && prev.index === idx && prev.position === position
        ? prev
        : { scopeKey, index: idx, position }
    );
  };

  const handleTouchHandleEnd = (scopeKey: string) => {
    if (dragSource && dragSource.scopeKey === scopeKey && dragOverTarget && dragOverTarget.scopeKey === scopeKey) {
      if (dragSource.kind === 'queue') {
        handleReorderQueue(dragSource.mediaType, dragSource.index, dragOverTarget.index, dragOverTarget.position);
      } else {
        handleReorderPlaylist(
          dragSource.playlistId,
          dragSource.index,
          dragOverTarget.index,
          dragOverTarget.position
        );
      }
    }
    setDragSource(null);
    setDragOverTarget(null);
  };

  const handleMoveQueueItem = (type: 'video' | 'audio', index: number, delta: -1 | 1) => {
    const updater = (prev: string[]) => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    };
    if (type === 'video') setVideoQueueIds(updater);
    else setAudioQueueIds(updater);
  };

  const handleRemoveFromQueue = (type: 'video' | 'audio', itemId: string) => {
    if (type === 'video') {
      setVideoQueueIds(prev => prev.filter(id => id !== itemId));
    } else {
      setAudioQueueIds(prev => prev.filter(id => id !== itemId));
    }
  };

  const handleShuffleQueue = (type: 'video' | 'audio') => {
    const shuffleIds = (ids: string[], activeId?: string) => {
      const rest = ids.filter(id => id !== activeId);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      return activeId && ids.includes(activeId) ? [activeId, ...rest] : rest;
    };
    if (type === 'video') {
      setVideoQueueIds(prev => shuffleIds(prev, activeVideo?.id));
    } else {
      setAudioQueueIds(prev => shuffleIds(prev, activeAudio?.id));
    }
    showToast('success', 'Queue order shuffled.');
  };

  const handleClearQueue = (type: 'video' | 'audio') => {
    if (type === 'video') setVideoQueueIds([]);
    else setAudioQueueIds([]);
    showToast('success', `${type === 'video' ? 'Video' : 'Audio'} queue cleared.`);
  };

  const handlePlayAllFiltered = (list: RoyaltyFreeMediaItem[]) => {
    if (list.length === 0) return;
    const ids = list.map(i => i.id);
    if (activeChannel === 'video') {
      setVideoQueueIds(ids);
      setActiveVideo(list[0]);
      showToast('success', `Queued all ${list.length} videos. Now playing "${list[0].title}".`);
    } else {
      setAudioQueueIds(ids);
      startAudioPlaybackSync(list[0]);
      showToast('success', `Queued all ${list.length} tracks. Now playing "${list[0].title}".`);
    }
  };

  const handleQueueAllFiltered = (list: RoyaltyFreeMediaItem[]) => {
    if (list.length === 0) return;
    const ids = list.map(i => i.id);
    if (activeChannel === 'video') {
      setVideoQueueIds(prev => Array.from(new Set([...prev, ...ids])));
      if (!activeVideo) setActiveVideo(list[0]);
      showToast('success', `Added ${list.length} videos to Video Queue.`);
    } else {
      setAudioQueueIds(prev => Array.from(new Set([...prev, ...ids])));
      if (!activeAudio) startAudioPlaybackSync(list[0]);
      showToast('success', `Added ${list.length} tracks to Audio Queue.`);
    }
  };

  // Playlist CRUD Helpers
  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    const initialIds = seedFromCurrentQueue
      ? newPlaylistType === 'video'
        ? videoQueueIds
        : audioQueueIds
      : [];

    const created: RoyaltyFreePlaylist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      description: newPlaylistDesc.trim() || undefined,
      mediaType: newPlaylistType,
      itemIds: initialIds,
      createdAt: now,
      updatedAt: now,
    };

    setPlaylists(prev => [created, ...prev]);
    setExpandedPlaylistId(created.id);
    setActiveChannel(created.mediaType);
    setChannelSection('playlists');
    setShowCreatePlaylistModal(false);
    setNewPlaylistName('');
    setNewPlaylistDesc('');
    setSeedFromCurrentQueue(false);
    showToast('success', `Created playlist "${created.name}".`);
  };

  const handleSavePlaylistEdit = (playlistId: string) => {
    const cleanName = editPlaylistName.trim();
    if (!cleanName) return;
    setPlaylists(prev =>
      prev.map(p =>
        p.id === playlistId
          ? {
              ...p,
              name: cleanName,
              description: editPlaylistDesc.trim() || undefined,
              updatedAt: new Date().toISOString(),
            }
          : p
      )
    );
    setEditingPlaylistId(null);
    showToast('success', 'Playlist updated.');
  };

  const handleDeletePlaylist = (playlistId: string) => {
    setPlaylists(prev => prev.filter(p => p.id !== playlistId));
    if (expandedPlaylistId === playlistId) setExpandedPlaylistId(null);
    setConfirmDeletePlaylistId(null);
    showToast('success', 'Playlist deleted.');
  };

  const handleToggleItemInPlaylist = (playlistId: string, item: RoyaltyFreeMediaItem) => {
    let added = false;
    setPlaylists(prev =>
      prev.map(p => {
        if (p.id !== playlistId) return p;
        const exists = p.itemIds.includes(item.id);
        added = !exists;
        return {
          ...p,
          itemIds: exists ? p.itemIds.filter(id => id !== item.id) : [...p.itemIds, item.id],
          updatedAt: new Date().toISOString(),
        };
      })
    );
    showToast('success', added ? `Added "${item.title}" to playlist.` : `Removed "${item.title}" from playlist.`);
  };

  const handleCreatePlaylistAndAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlistPickerItem) return;
    const clean = quickPlaylistName.trim();
    if (!clean) return;
    const now = new Date().toISOString();
    const created: RoyaltyFreePlaylist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      mediaType: playlistPickerItem.mediaType,
      itemIds: [playlistPickerItem.id],
      createdAt: now,
      updatedAt: now,
    };
    setPlaylists(prev => [created, ...prev]);
    setQuickPlaylistName('');
    showToast('success', `Created "${created.name}" and added "${playlistPickerItem.title}".`);
  };

  const handleMovePlaylistItem = (playlistId: string, idx: number, delta: -1 | 1) => {
    setPlaylists(prev =>
      prev.map(p => {
        if (p.id !== playlistId) return p;
        const target = idx + delta;
        if (target < 0 || target >= p.itemIds.length) return p;
        const copy = [...p.itemIds];
        const [moved] = copy.splice(idx, 1);
        copy.splice(target, 0, moved);
        return { ...p, itemIds: copy, updatedAt: new Date().toISOString() };
      })
    );
  };

  const handleRemovePlaylistItem = (playlistId: string, itemId: string) => {
    setPlaylists(prev =>
      prev.map(p =>
        p.id === playlistId
          ? { ...p, itemIds: p.itemIds.filter(id => id !== itemId), updatedAt: new Date().toISOString() }
          : p
      )
    );
  };

  const handlePlayPlaylist = (playlist: RoyaltyFreePlaylist, startAtItemId?: string) => {
    const resolved = playlist.itemIds
      .map(id => itemById.get(id))
      .filter((it): it is RoyaltyFreeMediaItem => Boolean(it));
    if (resolved.length === 0) {
      showToast('error', 'This playlist is empty. Add items from the channel feed first.');
      return;
    }

    const startItem = (startAtItemId ? resolved.find(i => i.id === startAtItemId) : resolved[0]) || resolved[0];
    setActivePlaylistId(playlist.id);
    setExpandedPlaylistId(playlist.id);
    setActiveChannel(playlist.mediaType);
    setDrawerMediaType(playlist.mediaType);

    if (playlist.mediaType === 'video') {
      setVideoQueueIds(resolved.map(i => i.id));
      setActiveVideo(startItem);
      showToast('success', `Playing playlist "${playlist.name}".`);
    } else {
      setAudioQueueIds(resolved.map(i => i.id));
      startAudioPlaybackSync(startItem);
      showToast('success', `Playing playlist "${playlist.name}".`);
    }
  };

  const handleQueuePlaylist = (playlist: RoyaltyFreePlaylist) => {
    const resolved = playlist.itemIds
      .map(id => itemById.get(id))
      .filter((it): it is RoyaltyFreeMediaItem => Boolean(it));
    if (resolved.length === 0) {
      showToast('error', 'This playlist is empty.');
      return;
    }
    const ids = resolved.map(i => i.id);
    if (playlist.mediaType === 'video') {
      setVideoQueueIds(prev => Array.from(new Set([...prev, ...ids])));
      if (!activeVideo) setActiveVideo(resolved[0]);
    } else {
      setAudioQueueIds(prev => Array.from(new Set([...prev, ...ids])));
      if (!activeAudio) startAudioPlaybackSync(resolved[0]);
    }
    showToast('success', `Added ${resolved.length} items from "${playlist.name}" to queue.`);
  };

  const handleDownloadMedia = async (item: RoyaltyFreeMediaItem) => {
    setDownloadingId(item.id);
    try {
      const url =
        item.mediaType === 'audio' ? await resolveRoyaltyFreeAudioUrl(item) : item.mediaUrl;
      const safeName = item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const ext = item.mediaType === 'audio' ? (item.synthPreset ? 'wav' : 'mp3') : 'mp4';

      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${safeName || 'momicore-media'}.${ext}`;
      if (!url.startsWith('blob:') && !url.startsWith('data:')) {
        anchor.rel = 'noopener noreferrer';
      }
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      showToast('success', `Prepared "${item.title}" for download.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Could not download media file.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleUseInCreate = async (item: RoyaltyFreeMediaItem) => {
    try {
      const url =
        item.mediaType === 'audio' ? await resolveRoyaltyFreeAudioUrl(item) : item.mediaUrl;
      if (onUseMediaInCreate) {
        onUseMediaInCreate(item, url);
      } else {
        await navigator.clipboard.writeText(url);
        setCopiedId(item.id);
        setTimeout(() => setCopiedId(null), 2000);
        showToast('success', 'Media URL copied to clipboard.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Could not prepare media.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canManageLibrary) return;
    setProcessingFile(true);
    const objectUrl = URL.createObjectURL(file);
    const probe = document.createElement(newType === 'video' ? 'video' : 'audio');
    probe.preload = 'metadata';
    probe.src = objectUrl;
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setNewDuration(Math.max(1, Math.round(probe.duration)));
      }
      setNewUrl(objectUrl);
      if (!newTitle.trim()) {
        setNewTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      setProcessingFile(false);
    };
    probe.onerror = () => {
      setNewUrl(objectUrl);
      setProcessingFile(false);
    };
    e.target.value = '';
  };

  const handleAddMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    if (!canManageLibrary) {
      showToast('error', 'Only the Platform Owner can publish to the No-Copyright Channels.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await supabaseService.addRoyaltyFreeMedia({
        userId: currentUser.id,
        mediaType: newType,
        title: newTitle,
        category: newCategory,
        creatorName: currentUser.name || 'MomiCore Studio',
        license: newLicense,
        durationSeconds: newDuration,
        mediaUrl: newUrl,
        thumbnailUrl: newType === 'video' ? '/media/thumbs/hero.jpg' : undefined,
        bpm: newType === 'audio' && newBpm ? Number(newBpm) : undefined,
        mood: newMood,
      });
      setItems(prev => [created, ...prev]);
      setActiveChannel(created.mediaType);
      setChannelSection('feed');
      setCategoryFilter('All');
      setShowAddModal(false);
      setNewTitle('');
      setNewMood('');
      setNewBpm('');
      setNewUrl('');
      showToast(
        'success',
        `Published "${created.title}" to the ${
          created.mediaType === 'video' ? 'No-Copyright Video Channel' : 'No-Copyright Audio Channel'
        }.`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Could not add item to channel.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!canManageLibrary) {
      showToast('error', 'Only the Platform Owner can delete items from the No-Copyright Channels.');
      return;
    }
    setDeletingId(itemId);
    try {
      await supabaseService.deleteRoyaltyFreeMedia(itemId);
      setItems(prev => prev.filter(i => i.id !== itemId));
      setVideoQueueIds(prev => prev.filter(id => id !== itemId));
      setAudioQueueIds(prev => prev.filter(id => id !== itemId));
      if (activeVideo?.id === itemId) setActiveVideo(null);
      if (activeAudio?.id === itemId && audioRef.current) {
        audioRef.current.pause();
        setIsAudioPlaying(false);
        setActiveAudio(null);
      }
      setConfirmDeleteId(null);
      showToast('success', 'Removed item from channel.');
    } catch (err: any) {
      showToast('error', err?.message || 'Could not delete item.');
    } finally {
      setDeletingId(null);
    }
  };

  const channelItems = activeChannel === 'video' ? allVideos : allAudios;
  const activeQueueItems = activeChannel === 'video' ? videoQueueItems : audioQueueItems;
  const channelPlaylists = useMemo(
    () => playlists.filter(p => p.mediaType === activeChannel),
    [playlists, activeChannel]
  );
  const activePlaylist = useMemo(
    () => playlists.find(p => p.id === activePlaylistId) || channelPlaylists[0] || playlists[0] || null,
    [playlists, activePlaylistId, channelPlaylists]
  );

  const categories = ['All', ...Array.from(new Set(channelItems.map(i => i.category)))];

  const filteredItems = channelItems.filter(item => {
    if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.creatorName.toLowerCase().includes(q) ||
      (item.mood || '').toLowerCase().includes(q)
    );
  });

  const currentMeta = CHANNEL_META[activeChannel];

  return (
    <div
      className={
        embedded
          ? 'space-y-6'
          : 'w-full max-w-7xl mx-auto px-3 sm:px-4 pb-28 pt-3 sm:pt-4 space-y-6 overflow-x-clip'
      }
    >
      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => {
          setIsAudioPlaying(true);
          setIsAudioLoading(false);
        }}
        onPause={() => setIsAudioPlaying(false)}
        onLoadedMetadata={() => {
          if (audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
            setAudioDuration(audioRef.current.duration);
          }
          setIsAudioLoading(false);
        }}
        onTimeUpdate={() => {
          if (audioRef.current) {
            setAudioCurrentTime(audioRef.current.currentTime);
            if (Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
              setAudioDuration(audioRef.current.duration);
            }
          }
        }}
        onEnded={() => {
          if (audioRepeatMode === 'track') return;
          handleNextAudio(true);
        }}
        onError={() => {
          setIsAudioPlaying(false);
          setIsAudioLoading(false);
          if (activeAudio) {
            showToast('error', `Could not load "${activeAudio.title}".`);
          }
        }}
        className="hidden"
      />

      {/* Two Official No-Copyright Channels Switcher (Video Channel + Audio Channel) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(['video', 'audio'] as const).map(channelKey => {
          const meta = CHANNEL_META[channelKey];
          const isSelected = activeChannel === channelKey;
          const count = channelKey === 'video' ? allVideos.length : allAudios.length;
          const qCount = channelKey === 'video' ? videoQueueItems.length : audioQueueItems.length;
          const IconComp = channelKey === 'video' ? Video : Music2;

          return (
            <button
              key={meta.id}
              type="button"
              onClick={() => handleSelectChannel(channelKey)}
              className={`text-left rounded-2xl overflow-hidden transition-all border ${
                isSelected
                  ? 'momi-hero border-[var(--momi-gold)] shadow-2xl ring-1 ring-amber-400/40'
                  : 'momi-card hover:border-[var(--momi-gold)] opacity-90 hover:opacity-100'
              }`}
            >
              <div className="relative h-24 w-full bg-black overflow-hidden">
                <img
                  src={meta.bannerUrl}
                  alt={meta.name}
                  className="w-full h-full object-cover opacity-80"
                  referrerPolicy="no-referrer"
                />
                <MomiWatermarkOverlay variant="compact" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
                <div className="absolute top-2.5 right-3 z-20 flex items-center gap-1.5 text-[11px] font-semibold text-white bg-black/75 px-2.5 py-1 rounded-lg border border-white/15 font-mono-tabular">
                  <IconComp className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {count} {channelKey === 'video' ? 'Videos' : 'Tracks'}
                    {qCount > 0 ? ` · ${qCount} Queued` : ''}
                  </span>
                </div>
              </div>

              <div className="p-4 -mt-8 relative z-10 flex items-end justify-between gap-3">
                <div className="flex items-end gap-3 min-w-0">
                  <img
                    src={meta.avatar}
                    alt={meta.name}
                    className="w-14 h-14 rounded-full object-cover ring-4 ring-[#09090d] border momi-border-strong shrink-0 bg-black shadow-lg"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0 pt-2">
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-display text-sm sm:text-base font-bold momi-text truncate">
                        {meta.shortName} Channel
                      </h3>
                      <VerifiedBadge isVerified badgeTitle="Official CC0 Channel" mode="icon" />
                    </div>
                    <p className="text-[11px] momi-muted truncate">
                      @{meta.handle} · {meta.tagline}
                    </p>
                  </div>
                </div>

                <span
                  className={`min-h-[34px] px-3 py-1.5 rounded-xl text-[11px] font-semibold shrink-0 flex items-center whitespace-nowrap ${
                    isSelected ? 'momi-btn-primary' : 'momi-btn-secondary'
                  }`}
                >
                  {isSelected ? 'Viewing' : 'Open Channel'}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Active Channel Profile Header (Facebook & YouTube Style) */}
      <section className="momi-hero rounded-2xl overflow-hidden border momi-border-strong shadow-2xl">
        <div className="relative h-36 sm:h-48 w-full bg-black overflow-hidden">
          <img
            src={currentMeta.bannerUrl}
            alt={currentMeta.name}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
          <MomiWatermarkOverlay variant="banner" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent" />
        </div>

        <div className="px-4 sm:px-6 pb-5 pt-0 -mt-11 sm:-mt-14 relative z-20">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-center sm:items-end gap-4 min-w-0 text-center sm:text-left">
              <img
                src={currentMeta.avatar}
                alt={currentMeta.name}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover ring-4 ring-[#09090d] border-2 momi-border-strong shadow-2xl bg-black shrink-0"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0 sm:pb-1 space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-1.5">
                  <h2 className="font-display text-lg sm:text-2xl font-bold momi-text truncate">
                    {currentMeta.name}
                  </h2>
                  <VerifiedBadge isVerified badgeTitle="Official No-Copyright Channel" mode="icon" />
                </div>
                <p className="text-xs momi-gold font-mono-tabular">
                  @{currentMeta.handle} · CC0 Zero Copyright Claims · {channelItems.length}{' '}
                  {activeChannel === 'video' ? 'Videos' : 'Audio Tracks'} · {channelPlaylists.length} Playlists
                </p>
                <p className="text-xs momi-muted max-w-2xl leading-relaxed">
                  {currentMeta.description}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-end gap-2 shrink-0 sm:pb-1">
              <button
                type="button"
                onClick={() => handlePlayAllFiltered(filteredItems)}
                disabled={filteredItems.length === 0}
                className="min-h-[42px] px-4 py-2 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5 momi-gold" />
                <span>Play All</span>
              </button>

              <button
                type="button"
                onClick={() => handleQueueAllFiltered(filteredItems)}
                disabled={filteredItems.length === 0}
                className="min-h-[42px] px-4 py-2 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
              >
                <ListPlus className="w-3.5 h-3.5 momi-gold" />
                <span>Queue All</span>
              </button>

              {canManageLibrary ? (
                <button
                  type="button"
                  onClick={() => handleOpenAddModal(activeChannel)}
                  className="min-h-[42px] px-4 py-2 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap shadow-lg"
                >
                  <Plus className="w-4 h-4" />
                  <span>{activeChannel === 'video' ? 'Add Video' : 'Add Audio'}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] momi-muted px-2">
                  <ShieldCheck className="w-4 h-4 momi-gold shrink-0" />
                  <span>Owner Curated</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl flex items-center gap-2 text-xs font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
              : 'bg-red-500/15 border-red-500/40 text-red-400'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Active Video Preview Theater (Video Channel) */}
      {activeVideo && activeChannel === 'video' && (
        <section ref={videoTheaterRef} className="momi-hero rounded-2xl overflow-hidden border momi-border-strong">
          <div className="relative bg-black aspect-video max-h-[58dvh] w-full">
            <video
              ref={videoPlayerRef}
              key={activeVideo.id}
              src={activeVideo.mediaUrl}
              poster={activeVideo.thumbnailUrl}
              controls
              autoPlay
              playsInline
              preload="auto"
              onEnded={() => {
                if (autoAdvanceVideo) {
                  handleNextVideo(true);
                }
              }}
              onError={() => showToast('error', `Unable to play "${activeVideo.title}". Try Download MP4.`)}
              className="w-full h-full object-contain"
            />
            <button
              type="button"
              onClick={() => setActiveVideo(null)}
              aria-label="Close video preview"
              className="absolute top-3 right-3 w-9 h-9 rounded-xl bg-black/75 hover:bg-black text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h3 className="font-display text-base sm:text-lg font-bold momi-text truncate">
                {activeVideo.title}
              </h3>
              <p className="text-xs momi-muted font-mono-tabular">
                {activeVideo.license} · {activeVideo.category} · {formatSec(activeVideo.durationSeconds)} · {activeVideo.creatorName}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePrevVideo}
                aria-label="Previous video"
                className="min-h-[40px] min-w-[40px] px-2.5 momi-btn-secondary rounded-xl flex items-center justify-center"
              >
                <SkipBack className="w-4 h-4 momi-gold" />
              </button>
              <button
                type="button"
                onClick={() => handleNextVideo(false)}
                aria-label="Next video"
                className="min-h-[40px] min-w-[40px] px-2.5 momi-btn-secondary rounded-xl flex items-center justify-center"
              >
                <SkipForward className="w-4 h-4 momi-gold" />
              </button>
              <button
                type="button"
                onClick={() => setAutoAdvanceVideo(v => !v)}
                className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap ${
                  autoAdvanceVideo ? 'momi-btn-primary' : 'momi-btn-secondary'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Auto-Next</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerMediaType('video');
                  setDrawerTab('queue');
                  setShowQueueDrawer(true);
                }}
                className="min-h-[40px] px-3 py-2 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap font-mono-tabular"
              >
                <ListMusic className="w-3.5 h-3.5 momi-gold" />
                <span>Queue Drawer ({videoQueueItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setPlaylistPickerItem(activeVideo)}
                className="min-h-[40px] px-3 py-2 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5 momi-gold" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadMedia(activeVideo)}
                disabled={downloadingId === activeVideo.id}
                className="min-h-[40px] px-3.5 py-2 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
              >
                {downloadingId === activeVideo.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 momi-gold" />
                )}
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => handleUseInCreate(activeVideo)}
                className="min-h-[40px] px-3.5 py-2 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Use in Video</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Docked Studio Audio Player Bar (persists while browsing either channel) */}
      {activeAudio && (
        <section className="momi-hero rounded-2xl p-4 sm:p-5 border border-amber-500/40 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handlePrevAudio}
                  aria-label="Previous track"
                  className="w-10 h-10 rounded-full momi-btn-secondary flex items-center justify-center"
                >
                  <SkipBack className="w-4 h-4 momi-gold" />
                </button>
                <button
                  type="button"
                  onClick={() => handleTogglePlayAudio(activeAudio)}
                  className="w-11 h-11 rounded-full momi-btn-primary flex items-center justify-center shadow-lg"
                  aria-label={isAudioPlaying ? 'Pause track' : 'Play track'}
                >
                  {isAudioLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : isAudioPlaying ? (
                    <Pause className="w-5 h-5" />
                  ) : (
                    <Play className="w-5 h-5 ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleNextAudio(false)}
                  aria-label="Next track"
                  className="w-10 h-10 rounded-full momi-btn-secondary flex items-center justify-center"
                >
                  <SkipForward className="w-4 h-4 momi-gold" />
                </button>
              </div>

              <div className="min-w-0">
                <p className="text-sm font-bold momi-text truncate">{activeAudio.title}</p>
                <p className="text-xs momi-muted font-mono-tabular truncate">
                  {activeAudio.license} · {activeAudio.category}
                  {activeAudio.bpm ? ` · ${activeAudio.bpm} BPM` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsAudioShuffled(s => !s)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                  isAudioShuffled ? 'momi-btn-primary' : 'momi-btn-secondary'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Shuffle</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setAudioRepeatMode(m => (m === 'queue' ? 'track' : m === 'track' ? 'off' : 'queue'))
                }
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                  audioRepeatMode !== 'off' ? 'momi-btn-primary' : 'momi-btn-secondary'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>
                  {audioRepeatMode === 'queue'
                    ? 'Repeat Queue'
                    : audioRepeatMode === 'track'
                      ? 'Repeat Track'
                      : 'Repeat Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerMediaType('audio');
                  setDrawerTab('queue');
                  setShowQueueDrawer(true);
                }}
                className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap font-mono-tabular"
              >
                <ListMusic className="w-3.5 h-3.5 momi-gold" />
                <span>Queue Drawer ({audioQueueItems.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setPlaylistPickerItem(activeAudio)}
                className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5 momi-gold" />
                <span>Save</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadMedia(activeAudio)}
                className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 momi-gold" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] font-mono-tabular momi-muted w-10 text-right">
              {formatSec(audioCurrentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, audioDuration || activeAudio.durationSeconds || 16)}
              step={0.1}
              value={Math.min(audioCurrentTime, Math.max(1, audioDuration || activeAudio.durationSeconds || 16))}
              onChange={e => {
                const next = Number(e.target.value);
                setAudioCurrentTime(next);
                if (audioRef.current) {
                  audioRef.current.currentTime = next;
                }
              }}
              className="flex-1 accent-[var(--momi-gold)] cursor-pointer"
            />
            <span className="text-[11px] font-mono-tabular momi-muted w-10">
              {formatSec(audioDuration || activeAudio.durationSeconds)}
            </span>
            <div className="hidden sm:flex items-center gap-1.5 w-24">
              <Volume2 className="w-3.5 h-3.5 momi-gold shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={e => setVolume(Number(e.target.value))}
                className="w-full accent-[var(--momi-gold)] cursor-pointer"
                aria-label="Volume"
              />
            </div>
          </div>
        </section>
      )}

      {/* Channel Sub-Navigation: Channel Feed | Up Next Queue | Playlists */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 momi-surface-elevated rounded-xl border momi-border self-start">
          <button
            type="button"
            onClick={() => setChannelSection('feed')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              channelSection === 'feed' ? 'momi-btn-primary' : 'momi-muted hover:momi-text'
            }`}
          >
            {activeChannel === 'video' ? <Video className="w-3.5 h-3.5" /> : <Music2 className="w-3.5 h-3.5" />}
            <span>
              {activeChannel === 'video' ? `All Videos (${allVideos.length})` : `All Tracks (${allAudios.length})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setChannelSection('queue')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors font-mono-tabular ${
              channelSection === 'queue' ? 'momi-btn-primary' : 'momi-muted hover:momi-text'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>Up Next Queue ({activeQueueItems.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setChannelSection('playlists')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors font-mono-tabular ${
              channelSection === 'playlists' ? 'momi-btn-primary' : 'momi-muted hover:momi-text'
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Playlists ({channelPlaylists.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setDrawerMediaType(activeChannel);
              setDrawerTab(channelSection === 'playlists' ? 'playlist' : 'queue');
              setShowQueueDrawer(true);
            }}
            className="min-h-[40px] px-3.5 py-2 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap font-mono-tabular"
          >
            <ListMusic className="w-3.5 h-3.5 momi-gold" />
            <span>Queue Drawer ({activeQueueItems.length})</span>
          </button>

          {channelSection === 'playlists' && (
            <button
              type="button"
              onClick={() => {
                setNewPlaylistType(activeChannel);
                setSeedFromCurrentQueue(false);
                setShowCreatePlaylistModal(true);
              }}
              className="min-h-[40px] px-4 py-2 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Create {activeChannel === 'video' ? 'Video' : 'Audio'} Playlist</span>
            </button>
          )}
        </div>
      </div>

      {/* SECTION 1: CHANNEL FEED */}
      {channelSection === 'feed' && (
        <>
          {/* Search & Category Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {categories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    categoryFilter === cat ? 'momi-btn-primary' : 'momi-btn-secondary'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 momi-muted absolute left-3.5 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={
                  activeChannel === 'video' ? 'Search video clips...' : 'Search audio tracks or BPM...'
                }
                className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-xs"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16 momi-muted text-xs gap-2">
              <Loader2 className="w-5 h-5 animate-spin momi-gold" />
              <span>Loading {currentMeta.shortName} Channel...</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="momi-card rounded-2xl p-10 text-center space-y-2">
              <Film className="w-9 h-9 momi-gold mx-auto opacity-80" />
              <h3 className="font-display text-base font-bold momi-text">
                No Matching {activeChannel === 'video' ? 'Video Clips' : 'Audio Tracks'}
              </h3>
              <p className="text-xs momi-muted">
                Try clearing your search or category filter{canManageLibrary ? ', or publish a new item above.' : '.'}
              </p>
            </div>
          ) : activeChannel === 'video' ? (
            <section className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredItems.map(item => {
                  const canDelete = Boolean(canManageLibrary && !item.isBuiltin);
                  const isConfirming = confirmDeleteId === item.id;
                  const isDeleting = deletingId === item.id;
                  const isQueued = videoQueueIds.includes(item.id);
                  const isPlayingNow = activeVideo?.id === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`momi-card rounded-2xl overflow-hidden flex flex-col justify-between transition-all ${
                        isPlayingNow ? 'border-[var(--momi-gold)]' : 'hover:border-[var(--momi-gold)]'
                      }`}
                    >
                      <div>
                        <div
                          onClick={() => handleSelectVideo(item)}
                          className="relative aspect-video bg-gradient-to-br from-zinc-900 via-zinc-950 to-black overflow-hidden cursor-pointer group"
                        >
                          {item.thumbnailUrl ? (
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Film className="w-10 h-10 momi-gold opacity-60" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-12 h-12 rounded-full momi-btn-primary flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform">
                              <Play className="w-5 h-5 fill-white ml-0.5" />
                            </div>
                          </div>
                          <span className="absolute bottom-2.5 right-2.5 text-[11px] font-mono-tabular font-semibold text-white bg-black/75 px-2 py-0.5 rounded-md">
                            {formatSec(item.durationSeconds)}
                          </span>
                        </div>

                        <div className="p-4 space-y-1.5">
                          <h4 className="font-semibold text-sm momi-text line-clamp-1">{item.title}</h4>
                          <p className="text-[11px] momi-muted truncate">
                            {item.category} · {item.license}
                            {item.mood ? ` · ${item.mood}` : ''}
                          </p>
                          <p className="text-[11px] momi-gold truncate">
                            {item.creatorName}
                            {isPlayingNow ? ' · Playing Now' : isQueued ? ' · In Queue' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-2 border-t momi-border flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAddToQueue(item)}
                            title={isQueued ? 'Already in Queue' : 'Add to Up Next Queue'}
                            className={`min-h-[38px] px-2.5 py-1.5 text-xs font-semibold rounded-xl flex items-center gap-1 whitespace-nowrap ${
                              isQueued ? 'momi-btn-primary' : 'momi-btn-secondary'
                            }`}
                          >
                            <ListPlus className="w-3.5 h-3.5" />
                            <span>{isQueued ? 'Queued' : 'Queue'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPlaylistPickerItem(item)}
                            title="Add to Playlist"
                            className="min-h-[38px] px-2.5 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1 whitespace-nowrap"
                          >
                            <FolderPlus className="w-3.5 h-3.5 momi-gold" />
                            <span>Playlist</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadMedia(item)}
                            disabled={downloadingId === item.id}
                            title="Download MP4"
                            className="min-h-[38px] min-w-[38px] px-2.5 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center justify-center"
                          >
                            {downloadingId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5 momi-gold" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleUseInCreate(item)}
                            className="min-h-[38px] px-2.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1 whitespace-nowrap"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>{onUseMediaInCreate ? 'Use' : 'Copy'}</span>
                          </button>
                        </div>

                        {canDelete && (
                          isConfirming ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteItem(item.id)}
                                className="min-h-[36px] px-2.5 py-1 bg-red-600 text-white text-[11px] font-semibold rounded-lg"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] px-2.5 py-1 momi-btn-secondary text-[11px] font-semibold rounded-lg"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              title="Remove from channel"
                              className="min-h-[38px] min-w-[38px] rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            <section className="space-y-3">
              <div className="momi-card rounded-2xl divide-y momi-border overflow-hidden">
                {filteredItems.map(track => {
                  const isCurrent = activeAudio?.id === track.id;
                  const isPlayingThis = isCurrent && isAudioPlaying;
                  const isQueued = audioQueueIds.includes(track.id);
                  const canDelete = Boolean(canManageLibrary && !track.isBuiltin);
                  const isConfirming = confirmDeleteId === track.id;
                  const isDeleting = deletingId === track.id;

                  return (
                    <div
                      key={track.id}
                      className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                        isCurrent ? 'bg-amber-500/10' : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => handleTogglePlayAudio(track)}
                          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
                            isPlayingThis ? 'momi-btn-primary' : 'momi-btn-secondary'
                          }`}
                          aria-label={isPlayingThis ? `Pause ${track.title}` : `Play ${track.title}`}
                        >
                          {isCurrent && isAudioLoading ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : isPlayingThis ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4 ml-0.5 momi-gold" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <h4 className="font-semibold text-sm momi-text truncate">{track.title}</h4>
                          <p className="text-xs momi-muted font-mono-tabular truncate">
                            {track.category} · {formatSec(track.durationSeconds)}
                            {track.bpm ? ` · ${track.bpm} BPM` : ''}
                            {track.mood ? ` · ${track.mood}` : ''}
                          </p>
                          <p className="text-[11px] momi-gold truncate">
                            {track.license} · {track.creatorName}
                            {isPlayingThis ? ' · Playing' : isQueued ? ' · Queued' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAddToQueue(track)}
                          className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap ${
                            isQueued ? 'momi-btn-primary' : 'momi-btn-secondary'
                          }`}
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                          <span>{isQueued ? 'Queued' : 'Queue'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPlaylistPickerItem(track)}
                          className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <FolderPlus className="w-3.5 h-3.5 momi-gold" />
                          <span>Playlist</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadMedia(track)}
                          disabled={downloadingId === track.id}
                          className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                        >
                          {downloadingId === track.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5 momi-gold" />
                          )}
                          <span>Download</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleUseInCreate(track)}
                          className="min-h-[38px] px-3 py-1.5 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                        >
                          {copiedId === track.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{onUseMediaInCreate ? 'Use Track' : copiedId === track.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        {canDelete && (
                          isConfirming ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteItem(track.id)}
                                className="min-h-[36px] px-2.5 py-1 bg-red-600 text-white text-[11px] font-semibold rounded-lg"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] px-2.5 py-1 momi-btn-secondary text-[11px] font-semibold rounded-lg"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(track.id)}
                              title="Remove track"
                              className="min-h-[38px] min-w-[38px] rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* SECTION 2: UP NEXT QUEUE MANAGER */}
      {channelSection === 'queue' && (
        <section className="space-y-4">
          <div className="momi-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="font-display text-base font-bold momi-text flex items-center gap-2">
                <ListMusic className="w-4 h-4 momi-gold" />
                <span>
                  {activeChannel === 'video' ? 'Video Channel Queue' : 'Audio Channel Queue'} ({activeQueueItems.length})
                </span>
              </h3>
              <p className="text-xs momi-muted font-mono-tabular">
                Total runtime:{' '}
                {formatSec(activeQueueItems.reduce((sum, item) => sum + item.durationSeconds, 0))} · Reorder, play next, or save as a playlist.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeQueueItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleShuffleQueue(activeChannel)}
                  className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5 momi-gold" />
                  <span>Shuffle</span>
                </button>
              )}
              {activeQueueItems.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPlaylistType(activeChannel);
                      setSeedFromCurrentQueue(true);
                      setNewPlaylistName(
                        activeChannel === 'video' ? 'My Queued Video Mix' : 'My Queued Audio Mix'
                      );
                      setShowCreatePlaylistModal(true);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>Save as Playlist</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleClearQueue(activeChannel)}
                    className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-red-400 text-xs font-semibold rounded-xl whitespace-nowrap"
                  >
                    Clear Queue
                  </button>
                </>
              )}
            </div>
          </div>

          {activeQueueItems.length === 0 ? (
            <div className="momi-card rounded-2xl p-10 text-center space-y-3">
              <ListMusic className="w-9 h-9 momi-gold mx-auto opacity-80" />
              <h4 className="font-display text-base font-bold momi-text">
                Your {activeChannel === 'video' ? 'Video' : 'Audio'} Queue is Empty
              </h4>
              <p className="text-xs momi-muted max-w-md mx-auto">
                Tap Queue on any {activeChannel === 'video' ? 'video clip' : 'audio track'} or hit Play All in the channel header to build an Up Next queue.
              </p>
              <button
                type="button"
                onClick={() => setChannelSection('feed')}
                className="min-h-[40px] px-4 py-2 momi-btn-primary text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
              >
                <span>Browse {activeChannel === 'video' ? 'Videos' : 'Audio Tracks'}</span>
              </button>
            </div>
          ) : (
            <div className="momi-card rounded-2xl divide-y momi-border overflow-hidden">
              {activeQueueItems.map((item, idx) => {
                const scopeKey = `queue_${activeChannel}`;
                const isNowPlaying =
                  activeChannel === 'video' ? activeVideo?.id === item.id : activeAudio?.id === item.id;
                const isDragging = dragSource?.scopeKey === scopeKey && dragSource.index === idx;
                const dropPos =
                  dragOverTarget?.scopeKey === scopeKey && dragOverTarget.index === idx
                    ? dragOverTarget.position
                    : null;

                return (
                  <div
                    key={item.id}
                    draggable
                    data-dnd-row="true"
                    data-dnd-scope={scopeKey}
                    data-dnd-index={idx}
                    onDragStart={e =>
                      handleDragStartItem(e, {
                        scopeKey,
                        kind: 'queue',
                        mediaType: activeChannel,
                        index: idx,
                        itemId: item.id,
                      })
                    }
                    onDragOver={e => handleDragOverRow(e, scopeKey, idx)}
                    onDrop={e => handleDropRow(e, scopeKey, idx)}
                    onDragEnd={handleDragEndItem}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors select-none ${
                      isNowPlaying ? 'bg-amber-500/10' : ''
                    } ${isDragging ? 'opacity-45' : ''} ${
                      dropPos === 'above'
                        ? 'border-t-2 border-t-amber-400'
                        : dropPos === 'below'
                          ? 'border-b-2 border-b-amber-400'
                          : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onTouchStart={() =>
                          handleTouchHandleStart({
                            scopeKey,
                            kind: 'queue',
                            mediaType: activeChannel,
                            index: idx,
                            itemId: item.id,
                          })
                        }
                        onTouchMove={e => handleTouchHandleMove(e, scopeKey)}
                        onTouchEnd={() => handleTouchHandleEnd(scopeKey)}
                        aria-label={`Drag to reorder ${item.title}`}
                        title="Drag to reorder"
                        className="w-8 h-9 rounded-lg flex items-center justify-center momi-muted hover:momi-gold cursor-grab active:cursor-grabbing touch-none shrink-0"
                      >
                        <GripVertical className="w-4 h-4" />
                      </button>

                      <span className="text-xs font-mono-tabular momi-muted w-6 text-right shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          activeChannel === 'video'
                            ? handleSelectVideo(item)
                            : handleTogglePlayAudio(item)
                        }
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                          isNowPlaying ? 'momi-btn-primary' : 'momi-btn-secondary'
                        }`}
                        aria-label={`Play ${item.title}`}
                      >
                        {isNowPlaying && (activeChannel === 'video' || isAudioPlaying) ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4 ml-0.5 momi-gold" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <h4 className="font-semibold text-sm momi-text truncate">{item.title}</h4>
                        <p className="text-xs momi-muted font-mono-tabular truncate">
                          {item.category} · {formatSec(item.durationSeconds)}
                          {item.bpm ? ` · ${item.bpm} BPM` : ''}
                          {isNowPlaying ? ' · Playing Now' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveQueueItem(activeChannel, idx, -1)}
                        aria-label="Move up"
                        className="min-h-[36px] min-w-[36px] rounded-xl momi-btn-secondary flex items-center justify-center disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeQueueItems.length - 1}
                        onClick={() => handleMoveQueueItem(activeChannel, idx, 1)}
                        aria-label="Move down"
                        className="min-h-[36px] min-w-[36px] rounded-xl momi-btn-secondary flex items-center justify-center disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlaylistPickerItem(item)}
                        aria-label="Save to playlist"
                        className="min-h-[36px] min-w-[36px] rounded-xl momi-btn-secondary flex items-center justify-center"
                      >
                        <FolderPlus className="w-3.5 h-3.5 momi-gold" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFromQueue(activeChannel, item.id)}
                        aria-label="Remove from queue"
                        className="min-h-[36px] min-w-[36px] rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: PLAYLISTS MANAGER */}
      {channelSection === 'playlists' && (
        <section className="space-y-4">
          {channelPlaylists.length === 0 ? (
            <div className="momi-card rounded-2xl p-10 text-center space-y-3">
              <FolderPlus className="w-9 h-9 momi-gold mx-auto opacity-80" />
              <h4 className="font-display text-base font-bold momi-text">
                No {activeChannel === 'video' ? 'Video' : 'Audio'} Playlists Yet
              </h4>
              <p className="text-xs momi-muted max-w-md mx-auto">
                Organize your favorite royalty-free {activeChannel === 'video' ? 'video clips' : 'audio tracks'} into custom playlists for instant continuous playback.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewPlaylistType(activeChannel);
                  setSeedFromCurrentQueue(false);
                  setShowCreatePlaylistModal(true);
                }}
                className="min-h-[40px] px-4 py-2 momi-btn-primary text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Playlist</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {channelPlaylists.map(playlist => {
                const resolvedItems = playlist.itemIds
                  .map(id => itemById.get(id))
                  .filter((it): it is RoyaltyFreeMediaItem => Boolean(it));
                const totalDuration = resolvedItems.reduce((sum, it) => sum + it.durationSeconds, 0);
                const isExpanded = expandedPlaylistId === playlist.id;
                const isEditing = editingPlaylistId === playlist.id;
                const isConfirmDelete = confirmDeletePlaylistId === playlist.id;

                return (
                  <div key={playlist.id} className="momi-card rounded-2xl overflow-hidden">
                    <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {isEditing ? (
                        <div className="flex-1 space-y-2">
                          <input
                            type="text"
                            value={editPlaylistName}
                            onChange={e => setEditPlaylistName(e.target.value)}
                            placeholder="Playlist title"
                            className="w-full momi-input rounded-xl px-3.5 py-2 text-xs font-semibold"
                          />
                          <input
                            type="text"
                            value={editPlaylistDesc}
                            onChange={e => setEditPlaylistDesc(e.target.value)}
                            placeholder="Optional description"
                            className="w-full momi-input rounded-xl px-3.5 py-2 text-xs"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSavePlaylistEdit(playlist.id)}
                              className="min-h-[36px] px-3.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-xl"
                            >
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPlaylistId(null)}
                              className="min-h-[36px] px-3.5 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="min-w-0 space-y-1 flex-1">
                          <h4 className="font-display text-base font-bold momi-text truncate">
                            {playlist.name}
                          </h4>
                          <p className="text-xs momi-muted font-mono-tabular">
                            {playlist.mediaType === 'video' ? 'Video Playlist' : 'Audio Playlist'} ·{' '}
                            {resolvedItems.length} {resolvedItems.length === 1 ? 'item' : 'items'} ·{' '}
                            {formatSec(totalDuration)}
                          </p>
                          {playlist.description && (
                            <p className="text-xs momi-muted line-clamp-1">{playlist.description}</p>
                          )}
                        </div>
                      )}

                      {!isEditing && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePlayPlaylist(playlist)}
                            disabled={resolvedItems.length === 0}
                            className="min-h-[38px] px-3.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Play All</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleQueuePlaylist(playlist)}
                            disabled={resolvedItems.length === 0}
                            className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
                          >
                            <ListPlus className="w-3.5 h-3.5 momi-gold" />
                            <span>Queue</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPlaylistId(isExpanded ? null : playlist.id)
                            }
                            className="min-h-[38px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1 whitespace-nowrap"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                            <span>{isExpanded ? 'Hide Items' : 'Manage'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingPlaylistId(playlist.id);
                              setEditPlaylistName(playlist.name);
                              setEditPlaylistDesc(playlist.description || '');
                            }}
                            aria-label="Rename playlist"
                            className="min-h-[38px] min-w-[38px] rounded-xl momi-btn-secondary flex items-center justify-center"
                          >
                            <Pencil className="w-3.5 h-3.5 momi-gold" />
                          </button>

                          {isConfirmDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeletePlaylist(playlist.id)}
                                className="min-h-[36px] px-2.5 py-1 bg-red-600 text-white text-[11px] font-semibold rounded-lg"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePlaylistId(null)}
                                className="min-h-[36px] px-2.5 py-1 momi-btn-secondary text-[11px] font-semibold rounded-lg"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePlaylistId(playlist.id)}
                              aria-label="Delete playlist"
                              className="min-h-[38px] min-w-[38px] rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="border-t momi-border divide-y momi-border bg-black/20">
                        {resolvedItems.length === 0 ? (
                          <div className="p-5 text-center text-xs momi-muted">
                            No items in this playlist yet. Use the Playlist button on any{' '}
                            {playlist.mediaType === 'video' ? 'video card' : 'audio track'} to add items.
                          </div>
                        ) : (
                          resolvedItems.map((item, idx) => {
                            const scopeKey = `playlist_${playlist.id}`;
                            const isDragging = dragSource?.scopeKey === scopeKey && dragSource.index === idx;
                            const dropPos =
                              dragOverTarget?.scopeKey === scopeKey && dragOverTarget.index === idx
                                ? dragOverTarget.position
                                : null;

                            return (
                              <div
                                key={item.id}
                                draggable
                                data-dnd-row="true"
                                data-dnd-scope={scopeKey}
                                data-dnd-index={idx}
                                onDragStart={e =>
                                  handleDragStartItem(e, {
                                    scopeKey,
                                    kind: 'playlist',
                                    playlistId: playlist.id,
                                    index: idx,
                                    itemId: item.id,
                                  })
                                }
                                onDragOver={e => handleDragOverRow(e, scopeKey, idx)}
                                onDrop={e => handleDropRow(e, scopeKey, idx)}
                                onDragEnd={handleDragEndItem}
                                className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors select-none ${
                                  isDragging ? 'opacity-45' : ''
                                } ${
                                  dropPos === 'above'
                                    ? 'border-t-2 border-t-amber-400'
                                    : dropPos === 'below'
                                      ? 'border-b-2 border-b-amber-400'
                                      : ''
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onTouchStart={() =>
                                      handleTouchHandleStart({
                                        scopeKey,
                                        kind: 'playlist',
                                        playlistId: playlist.id,
                                        index: idx,
                                        itemId: item.id,
                                      })
                                    }
                                    onTouchMove={e => handleTouchHandleMove(e, scopeKey)}
                                    onTouchEnd={() => handleTouchHandleEnd(scopeKey)}
                                    aria-label={`Drag to reorder ${item.title}`}
                                    title="Drag to reorder"
                                    className="w-8 h-8 rounded-lg flex items-center justify-center momi-muted hover:momi-gold cursor-grab active:cursor-grabbing touch-none shrink-0"
                                  >
                                    <GripVertical className="w-4 h-4" />
                                  </button>

                                  <span className="text-xs font-mono-tabular momi-muted w-6 text-right shrink-0">
                                    {String(idx + 1).padStart(2, '0')}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handlePlayPlaylist(playlist, item.id)}
                                    className="w-9 h-9 rounded-full momi-btn-secondary flex items-center justify-center shrink-0"
                                    aria-label={`Play ${item.title}`}
                                  >
                                    <Play className="w-3.5 h-3.5 ml-0.5 momi-gold" />
                                  </button>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold momi-text truncate">
                                      {item.title}
                                    </p>
                                    <p className="text-[11px] momi-muted font-mono-tabular truncate">
                                      {item.category} · {formatSec(item.durationSeconds)}
                                      {item.bpm ? ` · ${item.bpm} BPM` : ''}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handlePlayNextInQueue(item)}
                                    className="min-h-[34px] px-2.5 py-1 momi-btn-secondary text-[11px] font-semibold rounded-lg whitespace-nowrap"
                                  >
                                    Play Next
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMovePlaylistItem(playlist.id, idx, -1)}
                                    aria-label="Move item up"
                                    className="min-h-[34px] min-w-[34px] rounded-lg momi-btn-secondary flex items-center justify-center disabled:opacity-30"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === resolvedItems.length - 1}
                                    onClick={() => handleMovePlaylistItem(playlist.id, idx, 1)}
                                    aria-label="Move item down"
                                    className="min-h-[34px] min-w-[34px] rounded-lg momi-btn-secondary flex items-center justify-center disabled:opacity-30"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePlaylistItem(playlist.id, item.id)}
                                    aria-label="Remove item from playlist"
                                    className="min-h-[34px] min-w-[34px] rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Save Item to Playlist Picker Modal */}
      {playlistPickerItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-md max-h-[88dvh] overflow-y-auto momi-modal rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold momi-text">Save to Playlist</h3>
                <p className="text-xs momi-muted truncate">{playlistPickerItem.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setPlaylistPickerItem(null)}
                className="w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center shrink-0"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {playlists
                .filter(p => p.mediaType === playlistPickerItem.mediaType)
                .map(pl => {
                  const isMember = pl.itemIds.includes(playlistPickerItem.id);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => handleToggleItemInPlaylist(pl.id, playlistPickerItem)}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                        isMember
                          ? 'bg-amber-500/15 border-amber-500/50 momi-text'
                          : 'momi-surface-elevated momi-border hover:border-[var(--momi-gold)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{pl.name}</p>
                        <p className="text-[11px] momi-muted font-mono-tabular">
                          {pl.itemIds.length} items
                        </p>
                      </div>
                      {isMember ? (
                        <Check className="w-4 h-4 momi-gold shrink-0" />
                      ) : (
                        <Plus className="w-4 h-4 momi-muted shrink-0" />
                      )}
                    </button>
                  );
                })}
            </div>

            <form onSubmit={handleCreatePlaylistAndAddItem} className="pt-2 border-t momi-border space-y-2">
              <label className="block text-xs momi-muted">Or create a new playlist</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={quickPlaylistName}
                  onChange={e => setQuickPlaylistName(e.target.value)}
                  placeholder="New playlist name..."
                  className="flex-1 momi-input rounded-xl px-3.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={!quickPlaylistName.trim()}
                  className="min-h-[38px] px-4 py-2 momi-btn-primary text-xs font-semibold rounded-xl disabled:opacity-40 whitespace-nowrap"
                >
                  Create &amp; Add
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create New Playlist Modal */}
      {showCreatePlaylistModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-md momi-modal rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold momi-text">
                Create {newPlaylistType === 'video' ? 'Video' : 'Audio'} Playlist
              </h3>
              <button
                type="button"
                onClick={() => setShowCreatePlaylistModal(false)}
                className="w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePlaylist} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 momi-surface-elevated rounded-xl border momi-border">
                <button
                  type="button"
                  onClick={() => setNewPlaylistType('video')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    newPlaylistType === 'video' ? 'momi-btn-primary' : 'momi-muted'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Video Playlist</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewPlaylistType('audio')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    newPlaylistType === 'audio' ? 'momi-btn-primary' : 'momi-muted'
                  }`}
                >
                  <Music2 className="w-3.5 h-3.5" />
                  <span>Audio Playlist</span>
                </button>
              </div>

              <div>
                <label className="block text-xs momi-muted mb-1">Playlist Name</label>
                <input
                  type="text"
                  required
                  value={newPlaylistName}
                  onChange={e => setNewPlaylistName(e.target.value)}
                  placeholder={
                    newPlaylistType === 'video' ? 'e.g. Product Launch Reels' : 'e.g. Morning Vlog Beats'
                  }
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs momi-muted mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  value={newPlaylistDesc}
                  onChange={e => setNewPlaylistDesc(e.target.value)}
                  placeholder="Describe this collection..."
                  className="w-full momi-input rounded-xl p-3 text-xs"
                />
              </div>

              {(newPlaylistType === 'video' ? videoQueueIds.length : audioQueueIds.length) > 0 && (
                <label className="flex items-center gap-2 text-xs momi-text cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={seedFromCurrentQueue}
                    onChange={e => setSeedFromCurrentQueue(e.target.checked)}
                    className="accent-[var(--momi-gold)] w-4 h-4"
                  />
                  <span>
                    Include current {newPlaylistType === 'video' ? 'Video' : 'Audio'} Queue (
                    {newPlaylistType === 'video' ? videoQueueIds.length : audioQueueIds.length} items)
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePlaylistModal(false)}
                  className="min-h-[40px] px-4 py-2 momi-btn-secondary text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 momi-btn-primary text-xs font-semibold rounded-xl"
                >
                  Create Playlist
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner-Only Add Media Modal */}
      {showAddModal && canManageLibrary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <h3 className="font-display text-base font-bold momi-text">
                  Publish to {newType === 'video' ? 'No-Copyright Video Channel' : 'No-Copyright Audio Channel'}
                </h3>
                <p className="text-[11px] momi-gold">Owner Only · Publishes directly to the channel</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddMedia} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 momi-surface-elevated rounded-xl border momi-border">
                <button
                  type="button"
                  onClick={() => {
                    setNewType('video');
                    setNewCategory('Editorial & Luxury');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    newType === 'video' ? 'momi-btn-primary' : 'momi-muted'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Video Channel</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewType('audio');
                    setNewCategory('Lo-Fi & Chill');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    newType === 'audio' ? 'momi-btn-primary' : 'momi-muted'
                  }`}
                >
                  <Music2 className="w-3.5 h-3.5" />
                  <span>Audio Channel</span>
                </button>
              </div>

              <div>
                <label className="block text-xs momi-muted mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  placeholder={newType === 'audio' ? 'e.g. Velvet Studio Beat' : 'e.g. City Night Timelapse'}
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs momi-muted">
                    {newType === 'audio' ? 'Audio File (.mp3 / .wav) or Direct URL' : 'Video File (.mp4 / .webm) or Direct URL'}
                  </label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    {processingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>Choose File</span>
                    <input
                      type="file"
                      accept={newType === 'audio' ? 'audio/*' : 'video/*'}
                      className="hidden"
                      onChange={handleFileUpload}
                    />
                  </label>
                </div>
                <input
                  type="text"
                  required
                  value={newUrl}
                  onChange={e => setNewUrl(e.target.value)}
                  placeholder={newType === 'audio' ? 'https://.../track.mp3' : 'https://.../clip.mp4'}
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs momi-muted mb-1">Category</label>
                  <input
                    type="text"
                    required
                    value={newCategory}
                    onChange={e => setNewCategory(e.target.value)}
                    className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs momi-muted mb-1">License</label>
                  <select
                    value={newLicense}
                    onChange={e => setNewLicense(e.target.value)}
                    className="w-full momi-input rounded-xl px-3 py-2.5 text-xs"
                  >
                    <option value="CC0 · Zero Copyright Claims">CC0 · Zero Copyright Claims</option>
                    <option value="CC-BY · Free Commercial Use">CC-BY · Free Commercial Use</option>
                    <option value="Royalty-Free MomiCore">Royalty-Free MomiCore</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs momi-muted mb-1">Duration (sec)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newDuration}
                    onChange={e => setNewDuration(Number(e.target.value))}
                    className="w-full momi-input rounded-xl px-3 py-2.5 text-xs font-mono-tabular"
                  />
                </div>
                {newType === 'audio' && (
                  <div>
                    <label className="block text-xs momi-muted mb-1">BPM</label>
                    <input
                      type="number"
                      min={40}
                      max={220}
                      value={newBpm}
                      onChange={e => setNewBpm(e.target.value)}
                      placeholder="90"
                      className="w-full momi-input rounded-xl px-3 py-2.5 text-xs font-mono-tabular"
                    />
                  </div>
                )}
                <div className={newType === 'audio' ? '' : 'col-span-2'}>
                  <label className="block text-xs momi-muted mb-1">Mood / Style</label>
                  <input
                    type="text"
                    value={newMood}
                    onChange={e => setNewMood(e.target.value)}
                    placeholder="Chill, Cinematic..."
                    className="w-full momi-input rounded-xl px-3 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="min-h-[40px] px-4 py-2 momi-btn-secondary text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || processingFile}
                  className="min-h-[40px] px-5 py-2 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Publish to Channel</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Slide-Over Queue & Active Playlist Drawer (Drag-and-Drop Reorderable) */}
      {showQueueDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
          onClick={() => setShowQueueDrawer(false)}
        >
          <aside
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md h-full bg-[#0b0b10] border-l momi-border-strong shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Drawer Header */}
            <div className="p-4 sm:p-5 border-b momi-border flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold momi-text flex items-center gap-2">
                  <ListMusic className="w-4 h-4 momi-gold shrink-0" />
                  <span className="truncate">Queue &amp; Active Playlist</span>
                </h3>
                <p className="text-[11px] momi-muted truncate">
                  Drag tracks by the grip handle or use arrows to reorder
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQueueDrawer(false)}
                aria-label="Close queue drawer"
                className="w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Mode Switcher */}
            <div className="px-4 pt-3 pb-2 border-b momi-border space-y-2.5">
              <div className="grid grid-cols-2 gap-1 p-1 momi-surface-elevated rounded-xl border momi-border">
                <button
                  type="button"
                  onClick={() => setDrawerTab('queue')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    drawerTab === 'queue' ? 'momi-btn-primary' : 'momi-muted hover:momi-text'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5" />
                  <span>Up Next Queue</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('playlist')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    drawerTab === 'playlist' ? 'momi-btn-primary' : 'momi-muted hover:momi-text'
                  }`}
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>Active Playlist</span>
                </button>
              </div>

              {drawerTab === 'queue' ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 p-1 momi-surface-elevated rounded-lg border momi-border">
                    <button
                      type="button"
                      onClick={() => setDrawerMediaType('audio')}
                      className={`min-h-[32px] px-2.5 rounded-md text-[11px] font-semibold font-mono-tabular ${
                        drawerMediaType === 'audio' ? 'momi-btn-primary' : 'momi-muted'
                      }`}
                    >
                      Audio ({audioQueueItems.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerMediaType('video')}
                      className={`min-h-[32px] px-2.5 rounded-md text-[11px] font-semibold font-mono-tabular ${
                        drawerMediaType === 'video' ? 'momi-btn-primary' : 'momi-muted'
                      }`}
                    >
                      Video ({videoQueueItems.length})
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(drawerMediaType === 'video' ? videoQueueItems : audioQueueItems).length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleShuffleQueue(drawerMediaType)}
                        className="min-h-[32px] px-2.5 momi-btn-secondary text-[11px] font-semibold rounded-lg flex items-center gap-1"
                      >
                        <Shuffle className="w-3 h-3 momi-gold" />
                        <span>Shuffle</span>
                      </button>
                    )}
                    {(drawerMediaType === 'video' ? videoQueueItems : audioQueueItems).length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleClearQueue(drawerMediaType)}
                        className="min-h-[32px] px-2.5 momi-btn-secondary text-red-400 text-[11px] font-semibold rounded-lg"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    value={activePlaylist?.id || ''}
                    onChange={e => setActivePlaylistId(e.target.value)}
                    className="flex-1 momi-input rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    {playlists.map(pl => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name} ({pl.mediaType === 'video' ? 'Video' : 'Audio'} · {pl.itemIds.length})
                      </option>
                    ))}
                  </select>
                  {activePlaylist && (
                    <button
                      type="button"
                      onClick={() => handlePlayPlaylist(activePlaylist)}
                      className="min-h-[36px] px-3 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1 shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Play</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Drawer Scrollable Drag-and-Drop List */}
            <div className="flex-1 overflow-y-auto divide-y momi-border">
              {drawerTab === 'queue' ? (
                (() => {
                  const list = drawerMediaType === 'video' ? videoQueueItems : audioQueueItems;
                  const scopeKey = `drawer_queue_${drawerMediaType}`;
                  if (list.length === 0) {
                    return (
                      <div className="p-8 text-center space-y-2">
                        <ListMusic className="w-8 h-8 momi-gold mx-auto opacity-75" />
                        <p className="text-sm font-semibold momi-text">
                          No {drawerMediaType === 'video' ? 'Videos' : 'Tracks'} Queued
                        </p>
                        <p className="text-xs momi-muted">
                          Tap Queue on any channel item to add it here for continuous playback.
                        </p>
                      </div>
                    );
                  }
                  return list.map((item, idx) => {
                    const isPlayingNow =
                      drawerMediaType === 'video' ? activeVideo?.id === item.id : activeAudio?.id === item.id;
                    const isDragging = dragSource?.scopeKey === scopeKey && dragSource.index === idx;
                    const dropPos =
                      dragOverTarget?.scopeKey === scopeKey && dragOverTarget.index === idx
                        ? dragOverTarget.position
                        : null;

                    return (
                      <div
                        key={item.id}
                        draggable
                        data-dnd-row="true"
                        data-dnd-scope={scopeKey}
                        data-dnd-index={idx}
                        onDragStart={e =>
                          handleDragStartItem(e, {
                            scopeKey,
                            kind: 'queue',
                            mediaType: drawerMediaType,
                            index: idx,
                            itemId: item.id,
                          })
                        }
                        onDragOver={e => handleDragOverRow(e, scopeKey, idx)}
                        onDrop={e => handleDropRow(e, scopeKey, idx)}
                        onDragEnd={handleDragEndItem}
                        className={`px-3.5 py-3 flex items-center justify-between gap-2 select-none transition-colors ${
                          isPlayingNow ? 'bg-amber-500/10' : 'hover:bg-white/[0.02]'
                        } ${isDragging ? 'opacity-45' : ''} ${
                          dropPos === 'above'
                            ? 'border-t-2 border-t-amber-400'
                            : dropPos === 'below'
                              ? 'border-b-2 border-b-amber-400'
                              : ''
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <button
                            type="button"
                            onTouchStart={() =>
                              handleTouchHandleStart({
                                scopeKey,
                                kind: 'queue',
                                mediaType: drawerMediaType,
                                index: idx,
                                itemId: item.id,
                              })
                            }
                            onTouchMove={e => handleTouchHandleMove(e, scopeKey)}
                            onTouchEnd={() => handleTouchHandleEnd(scopeKey)}
                            aria-label={`Drag ${item.title}`}
                            className="w-7 h-8 rounded-lg flex items-center justify-center momi-muted hover:momi-gold cursor-grab active:cursor-grabbing touch-none shrink-0"
                          >
                            <GripVertical className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setActiveChannel(drawerMediaType);
                              if (drawerMediaType === 'video') handleSelectVideo(item);
                              else handleTogglePlayAudio(item);
                            }}
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                              isPlayingNow ? 'momi-btn-primary' : 'momi-btn-secondary'
                            }`}
                            aria-label={`Play ${item.title}`}
                          >
                            {isPlayingNow && (drawerMediaType === 'video' || isAudioPlaying) ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5 ml-0.5 momi-gold" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold momi-text truncate">{item.title}</p>
                            <p className="text-[11px] momi-muted font-mono-tabular truncate">
                              {String(idx + 1).padStart(2, '0')} · {formatSec(item.durationSeconds)}
                              {item.bpm ? ` · ${item.bpm} BPM` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveQueueItem(drawerMediaType, idx, -1)}
                            aria-label="Move up"
                            className="w-7 h-7 rounded-lg momi-btn-secondary flex items-center justify-center disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === list.length - 1}
                            onClick={() => handleMoveQueueItem(drawerMediaType, idx, 1)}
                            aria-label="Move down"
                            className="w-7 h-7 rounded-lg momi-btn-secondary flex items-center justify-center disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveFromQueue(drawerMediaType, item.id)}
                            aria-label="Remove from queue"
                            className="w-7 h-7 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  });
                })()
              ) : activePlaylist ? (
                (() => {
                  const plItems = activePlaylist.itemIds
                    .map(id => itemById.get(id))
                    .filter((it): it is RoyaltyFreeMediaItem => Boolean(it));
                  const scopeKey = `drawer_playlist_${activePlaylist.id}`;
                  if (plItems.length === 0) {
                    return (
                      <div className="p-8 text-center space-y-2">
                        <FolderPlus className="w-8 h-8 momi-gold mx-auto opacity-75" />
                        <p className="text-sm font-semibold momi-text">Active Playlist is Empty</p>
                        <p className="text-xs momi-muted">
                          Tap Playlist on any video or audio track to add items to "{activePlaylist.name}".
                        </p>
                      </div>
                    );
                  }
                  return plItems.map((item, idx) => {
                    const isPlayingNow =
                      activePlaylist.mediaType === 'video'
                        ? activeVideo?.id === item.id
                        : activeAudio?.id === item.id;
                    const isDragging = dragSource?.scopeKey === scopeKey && dragSource.index === idx;
                    const dropPos =
                      dragOverTarget?.scopeKey === scopeKey && dragOverTarget.index === idx
                        ? dragOverTarget.position
                        : null;

                    return (
                      <div
                        key={item.id}
                        draggable
                        data-dnd-row="true"
                        data-dnd-scope={scopeKey}
                        data-dnd-index={idx}
                        onDragStart={e =>
                          handleDragStartItem(e, {
                            scopeKey,
                            kind: 'playlist',
                            playlistId: activePlaylist.id,
                            index: idx,
                            itemId: item.id,
                          })
                        }
                        onDragOver={e => handleDragOverRow(e, scopeKey, idx)}
                        onDrop={e => handleDropRow(e, scopeKey, idx)}
                        onDragEnd={handleDragEndItem}
                        className={`px-3.5 py-3 flex items-center justify-between gap-2 select-none transition-colors ${
                          isPlayingNow ? 'bg-amber-500/10' : 'hover:bg-white/[0.02]'
                        } ${isDragging ? 'opacity-45' : ''} ${
                          dropPos === 'above'
                            ? 'border-t-2 border-t-amber-400'
                            : dropPos === 'below'
                              ? 'border-b-2 border-b-amber-400'
                              : ''
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <button
                            type="button"
                            onTouchStart={() =>
                              handleTouchHandleStart({
                                scopeKey,
                                kind: 'playlist',
                                playlistId: activePlaylist.id,
                                index: idx,
                                itemId: item.id,
                              })
                            }
                            onTouchMove={e => handleTouchHandleMove(e, scopeKey)}
                            onTouchEnd={() => handleTouchHandleEnd(scopeKey)}
                            aria-label={`Drag ${item.title}`}
                            className="w-7 h-8 rounded-lg flex items-center justify-center momi-muted hover:momi-gold cursor-grab active:cursor-grabbing touch-none shrink-0"
                          >
                            <GripVertical className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handlePlayPlaylist(activePlaylist, item.id)}
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                              isPlayingNow ? 'momi-btn-primary' : 'momi-btn-secondary'
                            }`}
                            aria-label={`Play ${item.title}`}
                          >
                            <Play className="w-3.5 h-3.5 ml-0.5 momi-gold" />
                          </button>

                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold momi-text truncate">{item.title}</p>
                            <p className="text-[11px] momi-muted font-mono-tabular truncate">
                              {String(idx + 1).padStart(2, '0')} · {formatSec(item.durationSeconds)}
                              {item.bpm ? ` · ${item.bpm} BPM` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMovePlaylistItem(activePlaylist.id, idx, -1)}
                            aria-label="Move item up"
                            className="w-7 h-7 rounded-lg momi-btn-secondary flex items-center justify-center disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === plItems.length - 1}
                            onClick={() => handleMovePlaylistItem(activePlaylist.id, idx, 1)}
                            aria-label="Move item down"
                            className="w-7 h-7 rounded-lg momi-btn-secondary flex items-center justify-center disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemovePlaylistItem(activePlaylist.id, item.id)}
                            aria-label="Remove item"
                            className="w-7 h-7 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  });
                })()
              ) : (
                <div className="p-8 text-center text-xs momi-muted">
                  Create a playlist first to manage tracks here.
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
