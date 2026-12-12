import React, { useState, useEffect, useCallback } from 'react';
import { Channel, LongVideo, User, RoyaltyFreeMediaItem } from '../types';
import { supabaseService } from '../services/supabaseService';
import { isSupabaseConfigured } from '../lib/supabase';
import { BUILTIN_ROYALTY_FREE_MEDIA } from '../lib/royaltyFreeCatalog';
import { RoyaltyFreeLibraryView } from './RoyaltyFreeLibraryView';
import { VerifiedBadge } from './VerifiedBadge';
import { MomiWatermarkOverlay } from './WatermarkedMedia';
import { applyMomiCoreWatermarkToImageFile, extractWatermarkedVideoPoster } from '../utils/watermark';
import {
  Tv,
  Play,
  Plus,
  Users,
  CheckCircle2,
  Clock,
  Search,
  Video,
  X,
  AlertCircle,
  Loader2,
  Heart,
  ImagePlus,
  Camera,
  Pencil,
  Trash2,
  Video as VideoIcon,
  Music2,
} from 'lucide-react';

interface VideosChannelsViewProps {
  currentUser: User | null;
  onRequireAuth?: () => void;
  externalSearchQuery?: string;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const VideosChannelsView: React.FC<VideosChannelsViewProps> = ({
  currentUser,
  onRequireAuth,
  externalSearchQuery = '',
}) => {
  const [sectionTab, setSectionTab] = useState<'channels' | 'library'>('channels');
  const [libraryChannel, setLibraryChannel] = useState<'video' | 'audio'>('video');
  const [channels, setChannels] = useState<Channel[]>([]);
  const [videos, setVideos] = useState<LongVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeVideo, setActiveVideo] = useState<LongVideo | null>(null);

  // Create Channel modal
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [chName, setChName] = useState('');
  const [chHandle, setChHandle] = useState('');
  const [chDesc, setChDesc] = useState('');
  const [chAvatar, setChAvatar] = useState(currentUser?.avatar || '/assets/aistudio/momiroot_custom_logo.jpg');
  const [chBannerUrl, setChBannerUrl] = useState('/src/assets/images/momi_hero_aesthetic_1795994627860.jpg');
  const [submitting, setSubmitting] = useState(false);
  const [processingUpload, setProcessingUpload] = useState(false);

  // Edit Channel Art & DP modal
  const [editingChannel, setEditingChannel] = useState<Channel | null>(null);
  const [confirmDeleteVideoId, setConfirmDeleteVideoId] = useState<string | null>(null);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);
  const [confirmDeleteChannelId, setConfirmDeleteChannelId] = useState<string | null>(null);
  const [deletingChannel, setDeletingChannel] = useState(false);

  // Upload Long Video modal
  const [showUploadVideo, setShowUploadVideo] = useState(false);
  const [vidTitle, setVidTitle] = useState('');
  const [vidDesc, setVidDesc] = useState('');
  const [vidUrl, setVidUrl] = useState('/media/video/atelier_editorial_reel.mp4');
  const [vidThumb, setVidThumb] = useState('/media/thumbs/hero.jpg');
  const [vidChannelId, setVidChannelId] = useState('');
  const [vidDurationMins, setVidDurationMins] = useState(15);

  useEffect(() => {
    if (currentUser?.avatar) {
      setChAvatar(currentUser.avatar);
    }
  }, [currentUser?.avatar]);

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const [chList, vidList] = await Promise.all([
        supabaseService.getChannels(),
        supabaseService.getLongVideos(),
      ]);
      setChannels(chList);
      setVideos(vidList);
      if (!activeVideo && vidList.length > 0) {
        setActiveVideo(vidList.find(v => v.status === 'approved') || vidList[0]);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load channels and long videos from Supabase.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, currentUser?.id]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleImageWatermarkUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    variant: 'avatar' | 'banner' | 'media',
    onResult: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingUpload(true);
    setErrorMsg(null);
    try {
      const dataUrl = await applyMomiCoreWatermarkToImageFile(file, variant);
      onResult(dataUrl);
      showToast('Image processed with automated © MomiCore watermark.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to apply MomiCore watermark to image.');
    } finally {
      setProcessingUpload(false);
      e.target.value = '';
    }
  };

  const handleVideoFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingUpload(true);
    setErrorMsg(null);
    try {
      const { videoUrl, posterDataUrl, durationSeconds } = await extractWatermarkedVideoPoster(file);
      setVidUrl(videoUrl);
      setVidThumb(posterDataUrl);
      setVidDurationMins(Math.max(1, Math.min(30, Math.round(durationSeconds / 60))));
      showToast('Video uploaded with automated MomiCore watermark & thumbnail.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not process video file.');
    } finally {
      setProcessingUpload(false);
      e.target.value = '';
    }
  };

  const handleSubscribeToggle = async (e: React.MouseEvent, channelId: string) => {
    e.stopPropagation();
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    try {
      const res = await supabaseService.toggleChannelSubscription(channelId);
      setChannels(prev =>
        prev.map(c =>
          c.id === channelId
            ? { ...c, isSubscribed: res.isSubscribed, subscribersCount: res.subscribersCount }
            : c
        )
      );
      showToast(res.isSubscribed ? 'Subscribed to channel.' : 'Unsubscribed from channel.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update subscription.');
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    if (!chName.trim() || !chHandle.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await supabaseService.createChannel({
        ownerId: currentUser.id,
        name: chName,
        handle: chHandle,
        description: chDesc,
        avatar: chAvatar || currentUser.avatar,
        bannerUrl: chBannerUrl || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
      });
      setChannels(prev => [created, ...prev]);
      setSelectedChannelId(created.id);
      setShowCreateChannel(false);
      setChName('');
      setChHandle('');
      setChDesc('');
      showToast(`Channel "${created.name}" created with Channel Art & DP!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not create channel.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveChannelBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChannel) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const updated = await supabaseService.updateChannelBranding(editingChannel.id, {
        name: editingChannel.name,
        description: editingChannel.description,
        avatar: editingChannel.avatar,
        bannerUrl: editingChannel.bannerUrl,
      });
      setChannels(prev =>
        prev.map(c => (c.id === updated.id ? { ...updated, isSubscribed: c.isSubscribed } : c))
      );
      setEditingChannel(null);
      showToast(`Updated Channel Art & DP for "${updated.name}".`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update channel branding.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickChannelImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    channel: Channel,
    field: 'avatar' | 'bannerUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingUpload(true);
    setErrorMsg(null);
    try {
      const variant = field === 'avatar' ? 'avatar' : 'banner';
      const watermarked = await applyMomiCoreWatermarkToImageFile(file, variant);
      const updated = await supabaseService.updateChannelBranding(channel.id, {
        [field]: watermarked,
      });
      setChannels(prev =>
        prev.map(c => (c.id === updated.id ? { ...updated, isSubscribed: c.isSubscribed } : c))
      );
      showToast(
        field === 'avatar'
          ? `Channel Profile Image updated with © MomiCore watermark.`
          : `Channel Art cover updated with © MomiCore watermark.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update channel image.');
    } finally {
      setProcessingUpload(false);
      e.target.value = '';
    }
  };

  const handleDeleteChannel = async (channelId: string) => {
    setDeletingChannel(true);
    setErrorMsg(null);
    try {
      await supabaseService.deleteChannel(channelId);
      setChannels(prev => prev.filter(c => c.id !== channelId));
      if (selectedChannelId === channelId) {
        setSelectedChannelId('all');
      }
      setEditingChannel(null);
      setConfirmDeleteChannelId(null);
      showToast('Channel deleted.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete channel.');
    } finally {
      setDeletingChannel(false);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    setDeletingVideoId(videoId);
    setErrorMsg(null);
    try {
      await supabaseService.deleteLongVideo(videoId);
      setVideos(prev => {
        const remaining = prev.filter(v => v.id !== videoId);
        if (activeVideo?.id === videoId) {
          setActiveVideo(remaining[0] || null);
        }
        return remaining;
      });
      setConfirmDeleteVideoId(null);
      showToast('Video deleted permanently.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete video.');
    } finally {
      setDeletingVideoId(null);
    }
  };

  const handleUploadVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    if (!vidTitle.trim() || !vidUrl.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const targetCh = channels.find(c => c.id === vidChannelId);
      const created = await supabaseService.createLongVideo({
        userId: currentUser.id,
        channelId: targetCh?.id,
        channelName: targetCh?.name,
        author: {
          name: targetCh?.name || currentUser.name,
          username: targetCh?.handle || currentUser.username,
          avatar: targetCh?.avatar || currentUser.avatar,
        },
        title: vidTitle.trim(),
        description: vidDesc.trim() || 'Long-form creator video on MomiCore Channels.',
        videoUrl: vidUrl.trim(),
        thumbnailUrl: vidThumb || targetCh?.bannerUrl || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
        duration: vidDurationMins * 60,
      });
      setVideos(prev => [created, ...prev]);
      setActiveVideo(created);
      setShowUploadVideo(false);
      setVidTitle('');
      setVidDesc('');
      showToast('Long video uploaded with MomiCore watermark (queued for admin approval).');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to upload long video.');
    } finally {
      setSubmitting(false);
    }
  };

  const effectiveQuery = (externalSearchQuery || searchQuery).trim().toLowerCase();

  const filteredChannels = channels.filter(c => {
    if (!effectiveQuery) return true;
    return (
      c.name.toLowerCase().includes(effectiveQuery) ||
      c.handle.toLowerCase().includes(effectiveQuery) ||
      c.description.toLowerCase().includes(effectiveQuery)
    );
  });

  const filteredVideos = videos.filter(v => {
    const matchChannel = selectedChannelId === 'all' || v.channelId === selectedChannelId;
    if (!matchChannel) return false;
    if (!effectiveQuery) return true;
    return (
      v.title.toLowerCase().includes(effectiveQuery) ||
      v.description.toLowerCase().includes(effectiveQuery) ||
      (v.channelName || v.author.name).toLowerCase().includes(effectiveQuery)
    );
  });

  const activeChannel = channels.find(c => c.id === selectedChannelId) || null;
  const headerChannel =
    activeChannel ||
    (currentUser ? channels.find(c => c.ownerId === currentUser.id) : null) ||
    channels[0] ||
    null;
  const canEditHeaderChannel = Boolean(
    currentUser && headerChannel && (currentUser.isAdmin || headerChannel.ownerId === currentUser.id)
  );
  const headerChannelVideoCount = headerChannel
    ? videos.filter(v => v.channelId === headerChannel.id).length
    : 0;

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-5 pb-24 pt-2.5 sm:pt-4 space-y-4 overflow-x-clip">
      {/* Compact Single-Row Channel Mode Strip + Creator Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSectionTab('channels')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              sectionTab === 'channels' ? 'momi-btn-primary' : 'momi-btn-secondary'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            <span>Channels</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLibraryChannel('video');
              setSectionTab('library');
            }}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              sectionTab === 'library' && libraryChannel === 'video'
                ? 'momi-btn-primary'
                : 'momi-btn-secondary'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>No-Copyright Videos</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLibraryChannel('audio');
              setSectionTab('library');
            }}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              sectionTab === 'library' && libraryChannel === 'audio'
                ? 'momi-btn-primary'
                : 'momi-btn-secondary'
            }`}
          >
            <Music2 className="w-3.5 h-3.5" />
            <span>No-Copyright Audio</span>
          </button>
        </div>

        {sectionTab === 'channels' && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (currentUser ? setShowCreateChannel(true) : onRequireAuth?.())}
              className="min-h-[36px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 momi-gold" />
              <span>New Channel</span>
            </button>
            <button
              type="button"
              onClick={() => (currentUser ? setShowUploadVideo(true) : onRequireAuth?.())}
              className="min-h-[36px] px-3.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Upload</span>
            </button>
          </div>
        )}
      </div>

      {sectionTab === 'library' ? (
        <RoyaltyFreeLibraryView
          embedded
          initialChannel={libraryChannel}
          externalSearchQuery={externalSearchQuery}
          currentUser={currentUser}
          onRequireAuth={onRequireAuth}
          onUseMediaInCreate={(item: RoyaltyFreeMediaItem, resolvedUrl: string) => {
            if (!currentUser) {
              onRequireAuth?.();
              return;
            }
            if (item.mediaType === 'video') {
              setVidTitle(item.title);
              setVidUrl(resolvedUrl);
              setVidThumb(item.thumbnailUrl || '/media/thumbs/hero.jpg');
              setVidDurationMins(Math.max(1, Math.min(30, Math.round(item.durationSeconds / 60))));
              setVidDesc(`${item.license} · ${item.category}`);
            } else {
              setVidTitle(`${item.title} Showcase`);
              setVidDesc(`Background Track: ${item.title} (${item.license})`);
            }
            setShowUploadVideo(true);
          }}
        />
      ) : (
        <>
          {notice && (
            <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-16 momi-muted text-xs gap-2">
              <Loader2 className="w-5 h-5 animate-spin momi-gold" />
              <span>Loading channels &amp; videos...</span>
            </div>
          ) : (
            <>
              {/* Horizontal Circular Channel Strip (Subscriptions-Style Quick Switcher) */}
              <div className="flex items-start gap-3.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedChannelId('all')}
                  className="flex flex-col items-center gap-1.5 w-16 shrink-0 group"
                >
                  <div
                    className={`w-13 h-13 rounded-full flex items-center justify-center border-2 transition-all ${
                      selectedChannelId === 'all'
                        ? 'momi-btn-primary border-[var(--momi-gold)]'
                        : 'momi-surface-elevated momi-border group-hover:border-[var(--momi-gold)]'
                    }`}
                  >
                    <Tv className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[11px] truncate w-full text-center ${
                      selectedChannelId === 'all' ? 'momi-gold font-semibold' : 'momi-muted'
                    }`}
                  >
                    All
                  </span>
                </button>

                {filteredChannels.map(ch => {
                  const isSelected = selectedChannelId === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedChannelId(isSelected ? 'all' : ch.id)}
                      className="flex flex-col items-center gap-1.5 w-16 shrink-0 group"
                    >
                      <img
                        src={ch.avatar}
                        alt={ch.name}
                        className={`w-13 h-13 rounded-full object-cover border-2 transition-all bg-black ${
                          isSelected
                            ? 'border-[var(--momi-gold)] ring-2 ring-amber-400/30'
                            : 'momi-border group-hover:border-[var(--momi-gold)]'
                        }`}
                        referrerPolicy="no-referrer"
                      />
                      <span
                        className={`text-[11px] truncate w-full text-center ${
                          isSelected ? 'momi-gold font-semibold' : 'momi-muted'
                        }`}
                      >
                        {ch.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Channel Banner Header — shown cleanly when a specific channel is selected */}
              {activeChannel && (
                <section className="momi-hero rounded-2xl overflow-hidden border momi-border">
                  <div className="relative h-28 sm:h-40 w-full bg-black overflow-hidden">
                    <img
                      src={activeChannel.bannerUrl}
                      alt={`${activeChannel.name} Channel Art`}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <MomiWatermarkOverlay variant="banner" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />

                    {canEditHeaderChannel && (
                      <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
                        <label className="min-h-[32px] px-2.5 py-1 rounded-xl bg-black/75 hover:bg-black/90 border border-white/20 text-[11px] font-semibold text-white flex items-center gap-1.5 cursor-pointer">
                          {processingUpload ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                          ) : (
                            <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
                          )}
                          <span>Art</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={e => handleQuickChannelImageUpload(e, activeChannel, 'bannerUrl')}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setEditingChannel({ ...activeChannel })}
                          className="min-h-[32px] px-2.5 py-1 rounded-xl bg-black/75 hover:bg-black/90 border border-white/20 text-[11px] font-semibold text-white flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5 text-amber-400" />
                          <span>Edit</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="px-4 pb-4 -mt-9 relative z-20 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div className="flex items-end gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <img
                          src={activeChannel.avatar}
                          alt={activeChannel.name}
                          className="w-18 h-18 sm:w-20 sm:h-20 rounded-full object-cover ring-4 ring-[#09090d] border momi-border-strong bg-black"
                          referrerPolicy="no-referrer"
                        />
                        {canEditHeaderChannel && (
                          <label
                            title="Change Channel Profile Image"
                            className="absolute bottom-0 right-0 w-7 h-7 rounded-full momi-btn-primary flex items-center justify-center border-2 border-[#09090d] cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={e => handleQuickChannelImageUpload(e, activeChannel, 'avatar')}
                            />
                          </label>
                        )}
                      </div>

                      <div className="min-w-0 pb-0.5">
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-display text-base sm:text-lg font-bold momi-text truncate">
                            {activeChannel.name}
                          </h3>
                          <VerifiedBadge isVerified badgeTitle="Verified Channel" mode="icon" />
                        </div>
                        <p className="text-xs momi-muted font-mono-tabular truncate">
                          @{activeChannel.handle} · {activeChannel.subscribersCount.toLocaleString()} subs · {headerChannelVideoCount} videos
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={e => handleSubscribeToggle(e, activeChannel.id)}
                        className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold ${
                          activeChannel.isSubscribed ? 'momi-btn-secondary' : 'momi-btn-primary'
                        }`}
                      >
                        {activeChannel.isSubscribed ? 'Subscribed' : 'Subscribe'}
                      </button>

                      {canEditHeaderChannel && (
                        confirmDeleteChannelId === activeChannel.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingChannel}
                              onClick={() => handleDeleteChannel(activeChannel.id)}
                              className="min-h-[36px] px-3 py-1.5 rounded-full bg-red-600 text-white text-xs font-semibold"
                            >
                              {deletingChannel ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteChannelId(null)}
                              className="min-h-[36px] px-3 py-1.5 rounded-full momi-btn-secondary text-xs font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteChannelId(activeChannel.id)}
                            aria-label="Delete Channel"
                            className="min-h-[36px] w-9 rounded-full momi-btn-secondary text-red-400 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* INLINE LONG VIDEO PLAYER */}
              {activeVideo && (
                <section className="momi-card rounded-2xl overflow-hidden">
                  <div className="aspect-video bg-black relative overflow-hidden">
                    <video
                      key={activeVideo.id}
                      src={activeVideo.videoUrl}
                      poster={activeVideo.thumbnailUrl}
                      controls
                      playsInline
                      className="w-full h-full object-contain bg-black"
                    />
                    <MomiWatermarkOverlay variant="video" />
                  </div>
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-display text-sm sm:text-base font-bold momi-text line-clamp-2">
                        {activeVideo.title}
                      </h3>
                      <p className="text-xs momi-muted flex items-center gap-1.5 truncate">
                        <span>{activeVideo.channelName || activeVideo.author.name}</span>
                        <VerifiedBadge isVerified mode="icon" />
                        <span>·</span>
                        <span className="font-mono-tabular">{formatDuration(activeVideo.duration)}</span>
                        {activeVideo.status !== 'approved' && (
                          <>
                            <span>·</span>
                            <span className="text-amber-400 font-semibold">{activeVideo.status}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 momi-surface-elevated rounded-xl text-xs font-semibold momi-text font-mono-tabular">
                        <Heart className="w-3.5 h-3.5 text-[#e11d48]" />
                        <span>{activeVideo.likes}</span>
                      </span>
                      {currentUser && (currentUser.isAdmin || currentUser.id === activeVideo.userId) && (
                        confirmDeleteVideoId === activeVideo.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingVideoId === activeVideo.id}
                              onClick={() => handleDeleteVideo(activeVideo.id)}
                              className="min-h-[34px] px-3 py-1 rounded-xl bg-red-600 text-white text-xs font-semibold"
                            >
                              {deletingVideoId === activeVideo.id ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteVideoId(null)}
                              className="min-h-[34px] px-3 py-1 rounded-xl momi-btn-secondary text-xs font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteVideoId(activeVideo.id)}
                            aria-label="Delete Video"
                            className="min-h-[34px] px-3 py-1 rounded-xl momi-btn-secondary text-red-400 text-xs font-semibold flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* CLEAN 16:9 VIDEOS FEED */}
              {filteredVideos.length === 0 ? (
                <div className="momi-card rounded-2xl p-10 text-center space-y-2">
                  <Video className="w-8 h-8 momi-muted mx-auto opacity-60" />
                  <p className="text-sm font-semibold momi-text">No videos yet</p>
                  <p className="text-xs momi-muted">Upload a video or tap All above to browse every channel.</p>
                </div>
              ) : (
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredVideos.map(video => {
                    const isPlaying = activeVideo?.id === video.id;
                    return (
                      <article
                        key={video.id}
                        onClick={() => setActiveVideo(video)}
                        className="cursor-pointer group flex flex-col space-y-2.5"
                      >
                        <div
                          className={`relative aspect-video w-full rounded-2xl overflow-hidden bg-black border transition-colors ${
                            isPlaying ? 'border-[var(--momi-gold)]' : 'momi-border group-hover:border-[var(--momi-gold)]'
                          }`}
                        >
                          <img
                            src={video.thumbnailUrl}
                            alt={video.title}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                            referrerPolicy="no-referrer"
                          />
                          <MomiWatermarkOverlay variant="compact" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 bg-black/80 rounded text-[11px] font-semibold text-white font-mono-tabular z-20">
                            {formatDuration(video.duration)}
                          </span>

                          {currentUser && (currentUser.isAdmin || currentUser.id === video.userId) && (
                            <div
                              className="absolute top-2 right-2 z-20 flex items-center gap-1"
                              onClick={e => e.stopPropagation()}
                            >
                              {confirmDeleteVideoId === video.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={deletingVideoId === video.id}
                                    onClick={() => handleDeleteVideo(video.id)}
                                    className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold"
                                  >
                                    {deletingVideoId === video.id ? '...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteVideoId(null)}
                                    className="px-2 py-1 rounded-lg bg-black/80 text-white text-[10px] font-semibold"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVideoId(video.id)}
                                  title="Delete Video"
                                  className="w-8 h-8 rounded-lg bg-black/70 hover:bg-red-600/90 text-white flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-start gap-3 px-0.5">
                          <img
                            src={video.author.avatar}
                            alt={video.author.name}
                            className="w-9 h-9 rounded-full object-cover shrink-0 bg-black border momi-border mt-0.5"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <h4 className="font-semibold text-sm momi-text line-clamp-2 leading-snug">
                              {video.title}
                            </h4>
                            <p className="text-xs momi-muted flex items-center gap-1 truncate font-mono-tabular">
                              <span className="truncate font-sans">{video.channelName || video.author.name}</span>
                              <VerifiedBadge isVerified mode="icon" />
                              <span>·</span>
                              <span>{new Date(video.createdAt).toLocaleDateString()}</span>
                              {video.status !== 'approved' && (
                                <>
                                  <span>·</span>
                                  <span className="text-amber-400 font-sans font-semibold">{video.status}</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </section>
              )}
            </>
          )}
        </>
      )}

      {/* Create Channel Modal (with Channel Art & DP) */}
      {showCreateChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <button
              onClick={() => setShowCreateChannel(false)}
              className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display text-lg font-bold mb-1 momi-text">Establish a Channel</h3>
            <p className="text-xs momi-muted mb-4">
              Upload your Channel Art &amp; DP (automatically stamped with the MomiCore watermark).
            </p>

            <form onSubmit={handleCreateChannel} className="space-y-4">
              {/* Channel Art */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs momi-muted">Channel Art (Banner)</label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    {processingUpload ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                    <span>Upload Banner</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => handleImageWatermarkUpload(e, 'banner', setChBannerUrl)}
                    />
                  </label>
                </div>
                <div className="relative h-24 w-full rounded-xl overflow-hidden border momi-border mb-2 bg-black">
                  <img src={chBannerUrl} alt="Channel Art Preview" className="w-full h-full object-cover" />
                  <MomiWatermarkOverlay variant="compact" />
                </div>
                <input
                  type="text"
                  value={chBannerUrl}
                  onChange={e => setChBannerUrl(e.target.value)}
                  placeholder="Or paste Channel Art URL..."
                  className="w-full momi-input rounded-xl px-4 py-2 text-xs"
                />
              </div>

              {/* Channel DP */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs momi-muted">Channel DP (Display Picture)</label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    <span>Upload Channel DP</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => handleImageWatermarkUpload(e, 'avatar', setChAvatar)}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-3">
                  <img src={chAvatar} alt="Channel DP" className="w-12 h-12 rounded-xl object-cover border momi-border-strong shrink-0" />
                  <input
                    type="text"
                    value={chAvatar}
                    onChange={e => setChAvatar(e.target.value)}
                    placeholder="Channel DP image URL..."
                    className="flex-1 momi-input rounded-xl px-4 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs momi-muted mb-1">Channel Name</label>
                <input
                  type="text"
                  required
                  value={chName}
                  onChange={e => setChName(e.target.value)}
                  placeholder="e.g. MomiCore Cinema Studio"
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs momi-muted mb-1">Handle</label>
                <input
                  type="text"
                  required
                  value={chHandle}
                  onChange={e => setChHandle(e.target.value)}
                  placeholder="e.g. momi_cinema"
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs momi-muted mb-1">Description</label>
                <textarea
                  rows={3}
                  value={chDesc}
                  onChange={e => setChDesc(e.target.value)}
                  placeholder="Describe your channel programming..."
                  className="w-full momi-input rounded-xl p-3 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || processingUpload}
                className="w-full min-h-[44px] py-3 momi-btn-primary text-xs font-semibold rounded-xl disabled:opacity-50"
              >
                {submitting ? 'Creating Channel...' : 'Create Channel'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Channel Art & DP Modal */}
      {editingChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <button
              onClick={() => setEditingChannel(null)}
              className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display text-lg font-bold mb-1 momi-text">Edit Channel Art &amp; DP</h3>
            <p className="text-xs momi-muted mb-4">
              Changes save directly to Supabase with automated MomiCore watermarking.
            </p>

            <form onSubmit={handleSaveChannelBranding} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs momi-muted">Channel Art (Banner)</label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Upload Banner</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e =>
                        handleImageWatermarkUpload(e, 'banner', url =>
                          setEditingChannel(prev => (prev ? { ...prev, bannerUrl: url } : null))
                        )
                      }
                    />
                  </label>
                </div>
                <div className="relative h-24 w-full rounded-xl overflow-hidden border momi-border mb-2 bg-black">
                  <img src={editingChannel.bannerUrl} alt="Banner Preview" className="w-full h-full object-cover" />
                  <MomiWatermarkOverlay variant="compact" />
                </div>
                <input
                  type="text"
                  value={editingChannel.bannerUrl}
                  onChange={e => setEditingChannel({ ...editingChannel, bannerUrl: e.target.value })}
                  className="w-full momi-input rounded-xl px-4 py-2 text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs momi-muted">Channel DP</label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    <span>Upload DP</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e =>
                        handleImageWatermarkUpload(e, 'avatar', url =>
                          setEditingChannel(prev => (prev ? { ...prev, avatar: url } : null))
                        )
                      }
                    />
                  </label>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={editingChannel.avatar}
                    alt="Channel DP Preview"
                    className="w-12 h-12 rounded-xl object-cover border momi-border-strong shrink-0"
                  />
                  <input
                    type="text"
                    value={editingChannel.avatar}
                    onChange={e => setEditingChannel({ ...editingChannel, avatar: e.target.value })}
                    className="flex-1 momi-input rounded-xl px-4 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs momi-muted mb-1">Channel Name</label>
                <input
                  type="text"
                  required
                  value={editingChannel.name}
                  onChange={e => setEditingChannel({ ...editingChannel, name: e.target.value })}
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs momi-muted mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editingChannel.description}
                  onChange={e => setEditingChannel({ ...editingChannel, description: e.target.value })}
                  className="w-full momi-input rounded-xl p-3 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || processingUpload}
                className="w-full min-h-[44px] py-3 momi-btn-primary text-xs font-semibold rounded-xl disabled:opacity-50"
              >
                {submitting ? 'Saving Branding...' : 'Save Channel Art & DP'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Upload Long Video Modal */}
      {showUploadVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <button
              onClick={() => setShowUploadVideo(false)}
              className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display text-lg font-bold mb-1 momi-text">Upload Long Broadcast</h3>
            <p className="text-xs momi-muted mb-4">
              Every uploaded video &amp; thumbnail automatically receives the protected MomiCore watermark.
            </p>

            <form onSubmit={handleUploadVideo} className="space-y-4">
              <div>
                <label className="block text-xs momi-muted mb-1">Select Channel</label>
                <select
                  value={vidChannelId}
                  onChange={e => setVidChannelId(e.target.value)}
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                >
                  <option value="">Personal Creator Profile</option>
                  {channels.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} (@{c.handle})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs momi-muted mb-1">Video Title</label>
                <input
                  type="text"
                  required
                  value={vidTitle}
                  onChange={e => setVidTitle(e.target.value)}
                  placeholder="e.g. Cinematic Masterclass Episode 1"
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs momi-muted">Video File, Royalty-Free Clip, or URL</label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    {processingUpload ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <VideoIcon className="w-3.5 h-3.5" />}
                    <span>Upload Video File</span>
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={handleVideoFileSelect}
                    />
                  </label>
                </div>
                <select
                  value=""
                  onChange={e => {
                    const clip = BUILTIN_ROYALTY_FREE_MEDIA.find(m => m.id === e.target.value);
                    if (clip) {
                      setVidUrl(clip.mediaUrl);
                      if (!vidTitle.trim()) setVidTitle(clip.title);
                      if (clip.thumbnailUrl) setVidThumb(clip.thumbnailUrl);
                    }
                  }}
                  className="w-full momi-input rounded-xl px-3.5 py-2 text-xs"
                >
                  <option value="">Or choose a No-Copyright Stock Video clip...</option>
                  {BUILTIN_ROYALTY_FREE_MEDIA.filter(m => m.mediaType === 'video').map(clip => (
                    <option key={clip.id} value={clip.id}>
                      {clip.title} ({clip.category} · {clip.license})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={vidUrl}
                  onChange={e => setVidUrl(e.target.value)}
                  placeholder="https://.../video.mp4"
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs font-mono"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs momi-muted">Video Thumbnail (Auto Watermarked)</label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Upload Thumbnail Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => handleImageWatermarkUpload(e, 'media', setVidThumb)}
                    />
                  </label>
                </div>
                <div className="relative h-24 w-full rounded-xl overflow-hidden border momi-border bg-black">
                  <img src={vidThumb} alt="Video Thumbnail" className="w-full h-full object-cover" />
                  <MomiWatermarkOverlay variant="compact" />
                </div>
              </div>

              <div>
                <label className="block text-xs momi-muted mb-1">Description</label>
                <textarea
                  rows={2}
                  value={vidDesc}
                  onChange={e => setVidDesc(e.target.value)}
                  placeholder="Describe your video..."
                  className="w-full momi-input rounded-xl p-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs momi-muted mb-1 font-mono-tabular">Duration: {vidDurationMins} mins</label>
                <input
                  type="range"
                  min={1}
                  max={30}
                  value={vidDurationMins}
                  onChange={e => setVidDurationMins(Number(e.target.value))}
                  className="w-full accent-[var(--momi-gold)]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || processingUpload}
                className="w-full min-h-[44px] py-3 momi-btn-primary text-xs font-semibold rounded-xl disabled:opacity-50"
              >
                {submitting ? 'Uploading...' : 'Submit Video'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
