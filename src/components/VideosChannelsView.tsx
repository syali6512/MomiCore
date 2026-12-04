import React, { useState, useEffect, useCallback } from 'react';
import { Channel, LongVideo, User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { isSupabaseConfigured } from '../lib/supabase';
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
  Sparkles,
  Heart,
} from 'lucide-react';

interface VideosChannelsViewProps {
  currentUser: User | null;
  onRequireAuth?: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const VideosChannelsView: React.FC<VideosChannelsViewProps> = ({ currentUser, onRequireAuth }) => {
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
  const [submitting, setSubmitting] = useState(false);

  // Upload Long Video modal
  const [showUploadVideo, setShowUploadVideo] = useState(false);
  const [vidTitle, setVidTitle] = useState('');
  const [vidDesc, setVidDesc] = useState('');
  const [vidUrl, setVidUrl] = useState('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4');
  const [vidChannelId, setVidChannelId] = useState('');
  const [vidDurationMins, setVidDurationMins] = useState(15);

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
        avatar: currentUser.avatar,
        bannerUrl: '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
      });
      setChannels(prev => [created, ...prev]);
      setSelectedChannelId(created.id);
      setShowCreateChannel(false);
      setChName('');
      setChHandle('');
      setChDesc('');
      showToast(`Channel "${created.name}" created in Supabase.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not create channel.');
    } finally {
      setSubmitting(false);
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
        description: vidDesc.trim() || 'Long-form creator video on Momi Root Channels.',
        videoUrl: vidUrl.trim(),
        thumbnailUrl: targetCh?.bannerUrl || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
        duration: vidDurationMins * 60,
      });
      setVideos(prev => [created, ...prev]);
      setActiveVideo(created);
      setShowUploadVideo(false);
      setVidTitle('');
      setVidDesc('');
      showToast('Long video uploaded to Supabase (queued for admin approval).');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to upload long video.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredChannels = channels.filter(c => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.handle.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q)
    );
  });

  const filteredVideos = videos.filter(v => {
    const matchChannel = selectedChannelId === 'all' || v.channelId === selectedChannelId;
    if (!matchChannel) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      v.title.toLowerCase().includes(q) ||
      v.description.toLowerCase().includes(q) ||
      (v.channelName || v.author.name).toLowerCase().includes(q)
    );
  });

  const activeChannel = channels.find(c => c.id === selectedChannelId) || null;

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 pb-24 pt-3 sm:pt-4 space-y-5 sm:space-y-6 overflow-x-clip">
      {/* Header Banner */}
      <div className="momi-hero rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold flex items-center gap-2 mb-1.5">
            <Tv className="w-3.5 h-3.5" />
            <span>Momi Root Cinema · Channels Network</span>
          </p>
          <h2 className="font-display text-xl md:text-2xl font-bold tracking-wide momi-text">
            Long-Form Screening &amp; Channels
          </h2>
          <p className="text-xs momi-muted mt-1">
            Stream 30-minute studio broadcasts and subscribe to flagship channels in one screen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => (currentUser ? setShowCreateChannel(true) : onRequireAuth?.())}
            className="min-h-[42px] px-4 py-2.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
          >
            <Users className="w-4 h-4 momi-gold" />
            <span>Create Channel</span>
          </button>

          <button
            onClick={() => (currentUser ? setShowUploadVideo(true) : onRequireAuth?.())}
            className="min-h-[42px] px-4 py-2.5 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Long Video</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 momi-muted absolute left-4 top-3" />
        <input
          type="text"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder="Search channels, broadcasts, or creators..."
          className="w-full momi-input rounded-xl pl-11 pr-4 py-2.5 text-xs"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 momi-muted text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin momi-gold" />
          <span>Loading Channels &amp; Broadcasts from Supabase...</span>
        </div>
      ) : (
        <>
          {/* CHANNELS PLACE */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 momi-gold" />
                <h3 className="font-display text-base font-bold tracking-wide momi-text">
                  Channels Directory ({filteredChannels.length})
                </h3>
              </div>
              {selectedChannelId !== 'all' && (
                <button
                  onClick={() => setSelectedChannelId('all')}
                  className="text-xs font-semibold momi-gold hover:underline whitespace-nowrap"
                >
                  Show All Channels
                </button>
              )}
            </div>

            {filteredChannels.length === 0 ? (
              <div className="momi-card rounded-2xl p-6 text-center text-xs momi-muted">
                No channels found yet. Run the updated <code className="momi-gold font-mono">supabase_schema.sql</code> or create the first channel above.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredChannels.map(ch => {
                  const isSelected = selectedChannelId === ch.id;
                  return (
                    <div
                      key={ch.id}
                      onClick={() => setSelectedChannelId(isSelected ? 'all' : ch.id)}
                      className={`p-4 rounded-2xl cursor-pointer transition-all flex items-center justify-between gap-3 ${
                        isSelected ? 'momi-hero' : 'momi-card hover:border-[var(--momi-gold)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={ch.avatar}
                          alt={ch.name}
                          className="w-12 h-12 rounded-xl object-cover border momi-border-strong shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-sm font-semibold momi-text truncate">{ch.name}</h4>
                            <Sparkles className="w-3.5 h-3.5 momi-gold shrink-0" />
                          </div>
                          <p className="text-[11px] momi-muted truncate font-mono-tabular">
                            @{ch.handle} · {ch.subscribersCount.toLocaleString()} subs
                          </p>
                          <p className="text-[10px] momi-muted line-clamp-1 mt-0.5">{ch.description}</p>
                        </div>
                      </div>

                      <button
                        onClick={e => handleSubscribeToggle(e, ch.id)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-semibold shrink-0 transition-colors whitespace-nowrap ${
                          ch.isSubscribed ? 'momi-btn-secondary' : 'momi-btn-primary'
                        }`}
                      >
                        {ch.isSubscribed ? 'Subscribed' : 'Subscribe'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* INLINE LONG VIDEO THEATER PLAYER */}
          {activeVideo && (
            <section className="momi-card rounded-2xl overflow-hidden">
              <div className="aspect-video bg-black relative">
                <video
                  key={activeVideo.id}
                  src={activeVideo.videoUrl}
                  poster={activeVideo.thumbnailUrl}
                  controls
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              </div>
              <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="uppercase tracking-[0.16em] momi-gold font-semibold">
                      {activeVideo.channelName || activeVideo.author.name}
                    </span>
                    <span className="momi-muted">·</span>
                    <span className="inline-flex items-center gap-1 momi-muted font-mono-tabular">
                      <Clock className="w-3 h-3" /> {formatDuration(activeVideo.duration)}
                    </span>
                    {activeVideo.status !== 'approved' && (
                      <>
                        <span className="momi-muted">·</span>
                        <span className="text-amber-400 uppercase font-semibold tracking-wider text-[10px]">
                          {activeVideo.status}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="font-display text-base md:text-lg font-bold momi-text">{activeVideo.title}</h3>
                  <p className="text-xs momi-muted max-w-3xl leading-relaxed">{activeVideo.description}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="flex items-center gap-1.5 px-3.5 py-2 momi-surface-elevated rounded-xl text-xs font-semibold momi-text font-mono-tabular">
                    <Heart className="w-4 h-4 text-[#e11d48]" />
                    <span>{activeVideo.likes}</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* LONG VIDEOS LIST */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 momi-gold" />
              <h3 className="font-display text-base font-bold tracking-wide momi-text">
                {activeChannel ? `${activeChannel.name} — Broadcasts` : 'All Long Videos'} ({filteredVideos.length})
              </h3>
            </div>

            {filteredVideos.length === 0 ? (
              <div className="momi-card rounded-2xl p-10 text-center space-y-3">
                <Video className="w-9 h-9 momi-muted mx-auto opacity-60" />
                <p className="text-sm font-semibold momi-text">No long videos in this channel yet</p>
                <p className="text-xs momi-muted">Upload a long video or switch back to All Channels above.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredVideos.map(video => {
                  const isPlaying = activeVideo?.id === video.id;
                  return (
                    <div
                      key={video.id}
                      onClick={() => setActiveVideo(video)}
                      className={`momi-card rounded-2xl overflow-hidden cursor-pointer transition-all group flex flex-col ${
                        isPlaying ? 'border-[var(--momi-gold)]' : 'hover:border-[var(--momi-gold)]'
                      }`}
                    >
                      <div className="relative h-48 bg-black overflow-hidden">
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-center justify-center">
                          <div className="w-12 h-12 rounded-full momi-btn-primary flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform">
                            <Play className="w-5 h-5 fill-white ml-0.5" />
                          </div>
                        </div>
                        <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 bg-black/80 rounded text-[10px] font-semibold text-white font-mono-tabular">
                          {formatDuration(video.duration)}
                        </span>
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <div>
                          {video.status !== 'approved' && (
                            <p className="text-[10px] uppercase tracking-[0.16em] momi-gold font-semibold mb-1">
                              {video.status}
                            </p>
                          )}
                          <h4 className="font-semibold text-sm line-clamp-2 mb-1.5 momi-text">{video.title}</h4>
                          <p className="text-xs momi-muted line-clamp-2 mb-3">{video.description}</p>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t momi-border">
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={video.author.avatar}
                              alt={video.author.name}
                              className="w-6 h-6 rounded-full object-cover shrink-0"
                            />
                            <span className="text-xs momi-text truncate">
                              {video.channelName || video.author.name}
                            </span>
                          </div>
                          <span className="text-[11px] momi-muted font-mono-tabular">
                            {new Date(video.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Create Channel Modal */}
      {showCreateChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <button
              onClick={() => setShowCreateChannel(false)}
              className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display text-lg font-bold mb-1 momi-text">Establish a Channel</h3>
            <p className="text-xs momi-muted mb-4">Launch a public creator channel stored directly in Supabase.</p>

            <form onSubmit={handleCreateChannel} className="space-y-4">
              <div>
                <label className="block text-xs momi-muted mb-1">Channel Name</label>
                <input
                  type="text"
                  required
                  value={chName}
                  onChange={e => setChName(e.target.value)}
                  placeholder="e.g. Ali Gaming Studio"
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
                  placeholder="e.g. ali_gaming"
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
                disabled={submitting}
                className="w-full min-h-[44px] py-3 momi-btn-primary text-xs font-semibold rounded-xl disabled:opacity-50"
              >
                {submitting ? 'Creating Channel...' : 'Create Channel'}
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
            <p className="text-xs momi-muted mb-4">Publish a long-form video (up to 30 minutes) to your channel.</p>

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
                  placeholder="e.g. Complete Ludo Championship Episode 1"
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs momi-muted mb-1">Video MP4 URL</label>
                <input
                  type="url"
                  required
                  value={vidUrl}
                  onChange={e => setVidUrl(e.target.value)}
                  placeholder="https://.../video.mp4"
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs font-mono"
                />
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
                disabled={submitting}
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
