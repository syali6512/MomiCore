import React, { useState } from 'react';
import { User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { X, FileText, Upload, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

interface CreateNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onNoteCreated: () => Promise<void> | void;
}

const COVER_PRESETS = [
  { label: 'Studio Hero', url: '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg' },
  { label: 'Fashion Grid', url: '/src/assets/images/rednote_grid_fashion_1795994626965.jpg' },
  { label: 'Noir Bag', url: '/src/assets/images/market_product_bag_1795994626770.jpg' },
  { label: 'Ludo Arena', url: '/assets/aistudio/unnamed_e2efdf1d.png' },
];

export const CreateNoteModal: React.FC<CreateNoteModalProps> = ({ isOpen, onClose, currentUser, onNoteCreated }) => {
  const [tab, setTab] = useState<'note' | 'long_video' | 'drafts'>('note');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('#Momi #Aesthetic');
  const [selectedCover, setSelectedCover] = useState(COVER_PRESETS[0].url);
  const [videoUrl, setVideoUrl] = useState('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4');
  const [videoDuration, setVideoDuration] = useState(600);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen || !currentUser) return null;

  const handlePublishNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setErrorMsg('');
    setLoading(true);
    try {
      await supabaseService.createNote({
        userId: currentUser.id,
        author: {
          name: currentUser.name,
          username: currentUser.username,
          avatar: currentUser.avatar,
        },
        title: title.trim(),
        content: content.trim(),
        images: [selectedCover],
        tags: tags.split(' ').filter(t => t.startsWith('#')),
      });

      setSuccessMsg('Note published to Supabase!');
      setTitle('');
      setContent('');
      await onNoteCreated();
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not publish note.');
    } finally {
      setLoading(false);
    }
  };

  const handlePublishLongVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !videoUrl.trim()) return;
    setErrorMsg('');
    setLoading(true);
    try {
      await supabaseService.createLongVideo({
        userId: currentUser.id,
        author: {
          name: currentUser.name,
          username: currentUser.username,
          avatar: currentUser.avatar,
        },
        title: title.trim(),
        description: content.trim() || 'Long video upload on MoMi',
        videoUrl: videoUrl.trim(),
        thumbnailUrl: selectedCover,
        duration: videoDuration,
      });

      setSuccessMsg('Long video uploaded! Sent to Admin review queue (Pending).');
      setTitle('');
      setContent('');
      await onNoteCreated();
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 1100);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not upload long video.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl text-white">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700 transition-colors"
        >
          <X className="w-5 h-5 text-zinc-400" />
        </button>

        <div className="flex items-center gap-2 mb-6 border-b border-zinc-800 pb-3">
          <button
            onClick={() => setTab('note')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${tab === 'note' ? 'bg-[#FF2442] text-white shadow-lg shadow-[#FF2442]/30' : 'text-zinc-400 hover:text-white'}`}
          >
            Create Note
          </button>
          <button
            onClick={() => setTab('long_video')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${tab === 'long_video' ? 'bg-[#FF2442] text-white shadow-lg shadow-[#FF2442]/30' : 'text-zinc-400 hover:text-white'}`}
          >
            Long Video (Up to 30 Mins)
          </button>
          <button
            onClick={() => setTab('drafts')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${tab === 'drafts' ? 'bg-[#FF2442] text-white shadow-lg shadow-[#FF2442]/30' : 'text-zinc-400 hover:text-white'}`}
          >
            Info
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 bg-emerald-500/20 border border-emerald-500/50 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {tab === 'note' && (
          <form onSubmit={handlePublishNote} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Give your note an attractive title..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Content / Description</label>
              <textarea
                rows={4}
                required
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="Share your thoughts, tips or aesthetic review..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-sm text-white focus:outline-none focus:border-[#FF2442]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Tags</label>
              <input
                type="text"
                value={tags}
                onChange={e => setTags(e.target.value)}
                placeholder="#Fashion #Aesthetic #Momi"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-[#FF2442]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-2">Choose Cover Image</label>
              <div className="grid grid-cols-4 gap-2">
                {COVER_PRESETS.map(preset => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setSelectedCover(preset.url)}
                    className={`aspect-square rounded-xl overflow-hidden border-2 transition-all ${
                      selectedCover === preset.url ? 'border-[#FF2442] scale-[1.03]' : 'border-zinc-800 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold rounded-xl shadow-lg shadow-[#FF2442]/20 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Publish Note</span>
            </button>
          </form>
        )}

        {tab === 'long_video' && (
          <form onSubmit={handlePublishLongVideo} className="space-y-4">
            <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-2xl flex items-start gap-3">
              <Upload className="w-6 h-6 text-[#FF2442] shrink-0 mt-0.5" />
              <div className="text-xs text-zinc-300">
                <p className="font-bold text-white mb-1">Long Video Pipeline (Up to 30 Mins)</p>
                <p className="text-zinc-400">Long videos are saved to Supabase and queued for Admin review.</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Video Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Full Vlog 2026..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Video URL (MP4 / HTTPS)</label>
              <input
                type="url"
                required
                value={videoUrl}
                onChange={e => setVideoUrl(e.target.value)}
                placeholder="https://.../video.mp4"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Description</label>
              <textarea
                rows={3}
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="Describe your long video..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-sm text-white focus:outline-none focus:border-[#FF2442]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Duration: {Math.floor(videoDuration / 60)} Mins</label>
              <input
                type="range"
                min={60}
                max={1800}
                step={60}
                value={videoDuration}
                onChange={e => setVideoDuration(Number(e.target.value))}
                className="w-full accent-[#FF2442]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold rounded-xl shadow-lg shadow-[#FF2442]/20 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Upload for Admin Approval</span>
            </button>
          </form>
        )}

        {tab === 'drafts' && (
          <div className="space-y-4 py-4 text-center">
            <FileText className="w-12 h-12 text-zinc-600 mx-auto mb-2" />
            <h4 className="font-bold text-sm text-zinc-300">Direct Supabase Persistence</h4>
            <p className="text-xs text-zinc-500 max-w-xs mx-auto">All published notes and long videos are stored directly in your Supabase database with Row-Level Security.</p>
          </div>
        )}
      </div>
    </div>
  );
};
