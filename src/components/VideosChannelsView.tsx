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
      showToast(res.isSubscribed ? 'Subscribed to channel!' : 'Unsubscribed from channel.');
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
      showToast(`Channel "${created.name}" created in Supabase!`);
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
        description: vidDesc.trim() || 'Long-form creator video on MoMi Channels.',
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
    <div className="w-full max-w-7xl mx-auto px-4 pb-24 pt-3 text-white space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-zinc-900 via-zinc-950 to-black border border-zinc-800 rounded-3xl p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#FF2442]/20 text-[#FF2442] text-xs font-semibold rounded-full mb-2">
            <Tv className="w-3.5 h-3.5" />
            <span>MoMi Channels & Long Videos</span>
          </div>
          <h2 className="text-xl md:text-2xl font-black tracking-tight">Watch Long Videos & Follow Channels</h2>
          <p className="text-xs text-zinc-400 mt-1">
            Stream up to 30+ minute creator videos and explore official & community channels in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => (currentUser ? setShowCreateChannel(true) : onRequireAuth?.())}
            className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 border border-zinc-700"
          >
            <Users className="w-4 h-4 text-amber-400" />
            <span>Create Channel</span>
          </button>

          <button
            onClick={() => (currentUser ? setShowUploadVideo(true) : onRequireAuth?.())}
            className="px-4 py-2.5 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-lg shadow-[#FF2442]/30"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Long Video</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 bg-emerald-500/20 border border-emerald-500/50 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-300 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-3" />
        <input
          type="text"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder="Search channels, creators, or long videos..."
          className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl pl-11 pr-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-400 text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF2442]" />
          <span>Loading Channels & Long Videos from Supabase...</span>
        </div>
      ) : (
        <>
          {/* CHANNELS PLACE (Top Section in the same screen) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm md:text-base font-bold">Channels Place ({filteredChannels.length})</h3>
              </div>
              {selectedChannelId !== 'all' && (
                <button
                  onClick={() => setSelectedChannelId('all')}
                  className="text-xs font-semibold text-[#FF2442] hover:underline"
                >
                  Show All Channels
                </button>
              )}
            </div>

            {filteredChannels.length === 0 ? (
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 text-center text-xs text-zinc-400">
                No channels found yet. Run the updated <code className="text-amber-300">supabase_schema.sql</code> or create the first channel above!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredChannels.map(ch => {
                  const isSelected = selectedChannelId === ch.id;
                  return (
                    <div
                      key={ch.id}
                      onClick={() => setSelectedChannelId(isSelected ? 'all' : ch.id)}
                      className={`p-4 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-[#FF2442]/10 border-[#FF2442] shadow-lg shadow-[#FF2442]/10'
                          : 'bg-zinc-900/80 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={ch.avatar}
                          alt={ch.name}
                          className="w-12 h-12 rounded-2xl object-cover border border-zinc-700 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-sm font-bold truncate">{ch.name}</h4>
                            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          </div>
                          <p className="text-[11px] text-zinc-400 truncate">
                            @{ch.handle} · {ch.subscribersCount.toLocaleString()} subscribers
                          </p>
                          <p className="text-[10px] text-zinc-500 line-clamp-1 mt-0.5">{ch.description}</p>
                        </div>
                      </div>

                      <button
                        onClick={e => handleSubscribeToggle(e, ch.id)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 transition-colors ${
                          ch.isSubscribed
                            ? 'bg-zinc-800 text-zinc-300 border border-zinc-700 hover:bg-zinc-700'
                            : 'bg-[#FF2442] text-white hover:bg-[#e01d3a]'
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
            <section className="bg-zinc-900/90 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl">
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
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 bg-[#FF2442]/20 text-[#FF2442] rounded-full text-[10px] font-bold">
                      {activeVideo.channelName || activeVideo.author.name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                      <Clock className="w-3 h-3" /> {formatDuration(activeVideo.duration)}
                    </span>
                    {activeVideo.status !== 'approved' && (
                      <span className="px-2 py-0.5 bg-amber-500/20 text-amber-400 rounded-full text-[10px] font-bold uppercase">
                        {activeVideo.status}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base md:text-lg font-black">{activeVideo.title}</h3>
                  <p className="text-xs text-zinc-400 max-w-3xl">{activeVideo.description}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="flex items-center gap-1.5 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs font-semibold text-zinc-300">
                    <Heart className="w-4 h-4 text-[#FF2442]" />
                    <span>{activeVideo.likes}</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* LONG VIDEOS LIST / FEED (Same Screen) */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#FF2442]" />
                <h3 className="text-sm md:text-base font-bold">
                  {activeChannel ? `${activeChannel.name} — Long Videos` : 'All Long Videos'} ({filteredVideos.length})
                </h3>
              </div>
            </div>

            {filteredVideos.length === 0 ? (
              <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-10 text-center space-y-3">
                <Video className="w-9 h-9 text-zinc-600 mx-auto" />
                <p className="text-sm font-bold">No long videos in this channel yet</p>
                <p className="text-xs text-zinc-400">Upload a long video or switch back to All Channels above.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredVideos.map(video => {
                  const isPlaying = activeVideo?.id === video.id;
                  return (
                    <div
                      key={video.id}
                      onClick={() => setActiveVideo(video)}
                      className={`bg-zinc-900/80 border rounded-2xl overflow-hidden cursor-pointer transition-all group flex flex-col ${
                        isPlaying ? 'border-[#FF2442] ring-1 ring-[#FF2442]/40' : 'border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <div className="relative h-48 bg-black overflow-hidden">
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-90 group-hover:opacity-100">
                          <div className="w-12 h-12 rounded-full bg-[#FF2442] text-white flex items-center justify-center shadow-lg">
                            <Play className="w-5 h-5 fill-white ml-0.5" />
                          </div>
                        </div>
                        <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 bg-black/80 rounded-md text-[10px] font-bold text-white">
                          {formatDuration(video.duration)}
                        </span>
                        {video.status !== 'approved' && (
                          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-amber-500/90 text-zinc-950 rounded-full text-[10px] font-bold uppercase">
                            {video.status}
                          </span>
                        )}
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <div>
                          <h4 className="font-bold text-sm line-clamp-2 mb-1.5">{video.title}</h4>
                          <p className="text-xs text-zinc-400 line-clamp-2 mb-3">{video.description}</p>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80">
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={video.author.avatar}
                              alt={video.author.name}
                              className="w-6 h-6 rounded-full object-cover shrink-0"
                            />
                            <span className="text-xs text-zinc-300 truncate">
                              {video.channelName || video.author.name}
                            </span>
                          </div>
                          <span className="text-[11px] text-zinc-500">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl">
            <button
              onClick={() => setShowCreateChannel(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-bold mb-1">Create Your Channel</h3>
            <p className="text-xs text-zinc-400 mb-4">Launch a public channel stored directly in Supabase.</p>

            <form onSubmit={handleCreateChannel} className="space-y-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Channel Name</label>
                <input
                  type="text"
                  required
                  value={chName}
                  onChange={e => setChName(e.target.value)}
                  placeholder="e.g. Ali Gaming Studio"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Handle</label>
                <input
                  type="text"
                  required
                  value={chHandle}
                  onChange={e => setChHandle(e.target.value)}
                  placeholder="e.g. ali_gaming"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={chDesc}
                  onChange={e => setChDesc(e.target.value)}
                  placeholder="What kind of long videos do you post?"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl disabled:opacity-50"
              >
                {submitting ? 'Creating Channel...' : 'Create Channel'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Upload Long Video Modal */}
      {showUploadVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="relative w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl">
            <button
              onClick={() => setShowUploadVideo(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-bold mb-1">Upload Long Video</h3>
            <p className="text-xs text-zinc-400 mb-4">Publish a long video (up to 30 mins) to your channel.</p>

            <form onSubmit={handleUploadVideo} className="space-y-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Select Channel</label>
                <select
                  value={vidChannelId}
                  onChange={e => setVidChannelId(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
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
                <label className="block text-xs text-zinc-400 mb-1">Video Title</label>
                <input
                  type="text"
                  required
                  value={vidTitle}
                  onChange={e => setVidTitle(e.target.value)}
                  placeholder="e.g. Complete Ludo Tournament Episode 1"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Video MP4 URL</label>
                <input
                  type="url"
                  required
                  value={vidUrl}
                  onChange={e => setVidUrl(e.target.value)}
                  placeholder="https://.../video.mp4"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={vidDesc}
                  onChange={e => setVidDesc(e.target.value)}
                  placeholder="Describe your video..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Duration: {vidDurationMins} mins</label>
                <input
                  type="range"
                  min={1}
                  max={30}
                  value={vidDurationMins}
                  onChange={e => setVidDurationMins(Number(e.target.value))}
                  className="w-full accent-[#FF2442]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl disabled:opacity-50"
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
