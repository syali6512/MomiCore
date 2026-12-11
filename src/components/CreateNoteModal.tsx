import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { SHOWCASE_PROFILES, ShowcasePersona } from '../data/showcaseProfiles';
import { BUILTIN_ROYALTY_FREE_MEDIA } from '../lib/royaltyFreeCatalog';
import { applyMomiCoreWatermarkToImageFile, extractWatermarkedVideoPoster } from '../utils/watermark';
import { MomiWatermarkOverlay } from './WatermarkedMedia';
import {
  X,
  FileText,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  ImagePlus,
  Video as VideoIcon,
} from 'lucide-react';

interface CreateNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onNoteCreated: () => Promise<void> | void;
  initialTab?: 'note' | 'long_video' | 'drafts';
  initialVideoUrl?: string;
  initialTitle?: string;
  initialContent?: string;
}

const COVER_PRESETS = [
  { label: 'Studio Hero', url: '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg' },
  { label: 'Fashion Grid', url: '/src/assets/images/momiroot_grid_fashion_1795994626965.jpg' },
  { label: 'Noir Bag', url: '/src/assets/images/market_product_bag_1795994626770.jpg' },
  { label: 'Studio Showcase', url: '/assets/aistudio/unnamed_e2efdf1d.png' },
];

export const CreateNoteModal: React.FC<CreateNoteModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onNoteCreated,
  initialTab,
  initialVideoUrl,
  initialTitle,
  initialContent,
}) => {
  const [tab, setTab] = useState<'note' | 'long_video' | 'drafts'>(initialTab || 'note');
  const [selectedPersona, setSelectedPersona] = useState<ShowcasePersona | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('#MomiCore #Aesthetic');
  const [selectedCover, setSelectedCover] = useState(COVER_PRESETS[0].url);
  const [videoUrl, setVideoUrl] = useState('/media/video/atelier_editorial_reel.mp4');
  const [videoDuration, setVideoDuration] = useState(600);
  const [watermarkProcessing, setWatermarkProcessing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab || 'note');
    setVideoUrl(initialVideoUrl || '/media/video/atelier_editorial_reel.mp4');
    setTitle(initialTitle || '');
    setContent(initialContent || '');
    setSelectedPersona(null);
    setErrorMsg('');
    setSuccessMsg('');
  }, [isOpen, initialTab, initialVideoUrl, initialTitle, initialContent]);

  if (!isOpen || !currentUser) return null;

  const currentAuthorName = selectedPersona ? selectedPersona.name : currentUser.name;
  const currentAuthorUsername = selectedPersona ? selectedPersona.username : currentUser.username;
  const currentAuthorAvatar = selectedPersona ? selectedPersona.avatar : currentUser.avatar;
  const currentAuthorId = selectedPersona ? `showcase_${selectedPersona.id}` : currentUser.id;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setWatermarkProcessing(true);
    try {
      const watermarked = await applyMomiCoreWatermarkToImageFile(file, 'media');
      setSelectedCover(watermarked);
      setSuccessMsg('Photo uploaded & automatically stamped with © MomiCore watermark.');
      setTimeout(() => setSuccessMsg(''), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to apply MomiCore watermark to photo.');
    } finally {
      setWatermarkProcessing(false);
      e.target.value = '';
    }
  };

  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setWatermarkProcessing(true);
    try {
      const { videoUrl: processedUrl, posterDataUrl, durationSeconds } = await extractWatermarkedVideoPoster(file);
      setVideoUrl(processedUrl);
      setSelectedCover(posterDataUrl);
      setVideoDuration(durationSeconds);
      setSuccessMsg('Video loaded with automated MomiCore watermark overlay & watermarked cover frame.');
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not process the selected video file.');
    } finally {
      setWatermarkProcessing(false);
      e.target.value = '';
    }
  };

  const handlePublishNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setErrorMsg('');
    setLoading(true);
    try {
      await supabaseService.createNote({
        userId: currentAuthorId,
        author: {
          name: currentAuthorName,
          username: currentAuthorUsername,
          avatar: currentAuthorAvatar,
        },
        title: title.trim(),
        content: content.trim(),
        images: [selectedCover],
        tags: tags.split(' ').filter(t => t.startsWith('#')),
      });

      setSuccessMsg(`Note published as @${currentAuthorUsername} with MomiCore watermark!`);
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
        userId: currentAuthorId,
        author: {
          name: currentAuthorName,
          username: currentAuthorUsername,
          avatar: currentAuthorAvatar,
        },
        title: title.trim(),
        description: content.trim() || 'Long video upload on MomiCore',
        videoUrl: videoUrl.trim(),
        thumbnailUrl: selectedCover,
        duration: videoDuration,
      });

      setSuccessMsg(`Long video published as @${currentAuthorUsername} with MomiCore watermark!`);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
      <div className="relative w-full max-w-xl max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-4 sm:p-6">
        <button
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Creator Identity / Masquerade Selector */}
        <div className="mb-4 pr-10">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase font-bold tracking-[0.16em] momi-gold flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Posting As ({SHOWCASE_PROFILES.length + 1} Creator Profiles)</span>
            </span>
            {selectedPersona && (
              <button
                type="button"
                onClick={() => {
                  setSelectedPersona(null);
                  setTitle('');
                  setContent('');
                  setTags('#MomiCore #Aesthetic');
                }}
                className="text-[10px] momi-gold hover:underline font-semibold"
              >
                Reset to Yourself
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1.5 max-w-full">
            {/* Myself */}
            <button
              type="button"
              onClick={() => setSelectedPersona(null)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all shrink-0 ${
                selectedPersona === null
                  ? 'bg-amber-500/20 border-amber-500/70 text-amber-300 ring-1 ring-amber-400/50'
                  : 'momi-surface-elevated momi-border momi-muted hover:text-white'
              }`}
            >
              <img src={currentUser.avatar} alt={currentUser.name} className="w-6 h-6 rounded-full object-cover shrink-0" />
              <div className="text-left leading-none">
                <p className="text-[11px] font-bold">You (@{currentUser.username})</p>
              </div>
            </button>

            {/* Showcase Profiles */}
            {SHOWCASE_PROFILES.map(persona => {
              const isSelected = selectedPersona?.id === persona.id;
              return (
                <button
                  key={persona.id}
                  type="button"
                  onClick={() => {
                    setSelectedPersona(persona);
                    setTitle(persona.sampleTitle);
                    setContent(persona.sampleContent);
                    setSelectedCover(persona.defaultCover);
                    setTags(persona.defaultTags.join(' '));
                    if (persona.sampleVideoUrl) {
                      setVideoUrl(persona.sampleVideoUrl);
                    }
                  }}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all shrink-0 ${
                    isSelected
                      ? 'bg-amber-500/20 border-amber-500/70 text-amber-300 ring-1 ring-amber-400/50'
                      : 'momi-surface-elevated momi-border momi-muted hover:text-white'
                  }`}
                >
                  <img src={persona.avatar} alt={persona.name} className="w-6 h-6 rounded-full object-cover shrink-0" />
                  <div className="text-left leading-none">
                    <p className="text-[11px] font-bold truncate max-w-[110px]">{persona.name}</p>
                    <p className="text-[9px] opacity-75 truncate max-w-[110px]">@{persona.username}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 mb-6 border-b momi-border pb-3 pr-10 overflow-x-auto">
          <button
            onClick={() => setTab('note')}
            className={`min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'note' ? 'momi-btn-primary' : 'momi-muted hover:opacity-90'
            }`}
          >
            Compose Note
          </button>
          <button
            onClick={() => setTab('long_video')}
            className={`min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'long_video' ? 'momi-btn-primary' : 'momi-muted hover:opacity-90'
            }`}
          >
            Long Video (30 Mins)
          </button>
          <button
            onClick={() => setTab('drafts')}
            className={`min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'drafts' ? 'momi-btn-primary' : 'momi-muted hover:opacity-90'
            }`}
          >
            Watermark &amp; Pipeline
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {tab === 'note' && (
          <form onSubmit={handlePublishNote} className="space-y-4">
            <div>
              <label className="block text-xs font-medium momi-muted mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Compose a headline for your dispatch..."
                className="w-full momi-input rounded-xl px-4 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium momi-muted mb-1">Content</label>
              <textarea
                rows={4}
                required
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="Share insights, aesthetics, or studio notes..."
                className="w-full momi-input rounded-xl p-4 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium momi-muted mb-1">Tags</label>
              <input
                type="text"
                value={tags}
                onChange={e => setTags(e.target.value)}
                placeholder="#Fashion #Aesthetic #MomiCore"
                className="w-full momi-input rounded-xl px-4 py-2 text-sm"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium momi-muted">
                  Cover Photo <span className="momi-gold">(Auto MomiCore Watermark)</span>
                </label>
                <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1.5">
                  {watermarkProcessing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>Upload Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePhotoUpload}
                  />
                </label>
              </div>

              <div className="relative h-36 w-full rounded-xl overflow-hidden border momi-border bg-black">
                <img src={selectedCover} alt="Selected Cover" className="w-full h-full object-cover" />
                <MomiWatermarkOverlay variant="media" />
              </div>

              <div className="grid grid-cols-4 gap-2">
                {COVER_PRESETS.map(preset => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setSelectedCover(preset.url)}
                    className={`aspect-square rounded-xl overflow-hidden border-2 transition-all ${
                      selectedCover === preset.url ? 'border-[var(--momi-gold)] scale-[1.03]' : 'momi-border opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || watermarkProcessing}
              className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold rounded-xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 text-xs tracking-wide"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Publish Note</span>
            </button>
          </form>
        )}

        {tab === 'long_video' && (
          <form onSubmit={handlePublishLongVideo} className="space-y-4">
            <div className="p-4 momi-surface-elevated rounded-xl flex items-start gap-3">
              <Upload className="w-5 h-5 momi-gold shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold momi-text mb-1">Cinema Broadcast Pipeline (Auto Watermarked)</p>
                <p className="momi-muted">
                  All uploaded videos &amp; thumbnails automatically carry the protected MomiCore watermark.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium momi-muted mb-1">Video Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Full Broadcast Episode 2026..."
                className="w-full momi-input rounded-xl px-4 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium momi-muted">Video File, Royalty-Free Clip, or URL</label>
                <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1.5">
                  {watermarkProcessing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <VideoIcon className="w-3.5 h-3.5" />
                  )}
                  <span>Upload Video File</span>
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={handleVideoFileUpload}
                  />
                </label>
              </div>
              <select
                value=""
                onChange={e => {
                  const clip = BUILTIN_ROYALTY_FREE_MEDIA.find(m => m.id === e.target.value);
                  if (clip) {
                    setVideoUrl(clip.mediaUrl);
                    if (!title.trim()) setTitle(clip.title);
                    if (clip.thumbnailUrl) setSelectedCover(clip.thumbnailUrl);
                  }
                }}
                className="w-full momi-input rounded-xl px-3.5 py-2 text-xs"
              >
                <option value="">Or pick a No-Copyright Stock Video clip...</option>
                {BUILTIN_ROYALTY_FREE_MEDIA.filter(m => m.mediaType === 'video').map(clip => (
                  <option key={clip.id} value={clip.id}>
                    {clip.title} ({clip.category})
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={videoUrl}
                onChange={e => setVideoUrl(e.target.value)}
                placeholder="https://.../video.mp4"
                className="w-full momi-input rounded-xl px-4 py-2.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium momi-muted mb-1">Description</label>
              <textarea
                rows={3}
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="Describe your broadcast..."
                className="w-full momi-input rounded-xl p-4 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium momi-muted mb-1 font-mono-tabular">
                Duration: {Math.floor(videoDuration / 60)} Mins
              </label>
              <input
                type="range"
                min={60}
                max={1800}
                step={60}
                value={videoDuration}
                onChange={e => setVideoDuration(Number(e.target.value))}
                className="w-full accent-[var(--momi-gold)]"
              />
            </div>

            <button
              type="submit"
              disabled={loading || watermarkProcessing}
              className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold rounded-xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 text-xs tracking-wide"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Upload for Approval</span>
            </button>
          </form>
        )}

        {tab === 'drafts' && (
          <div className="space-y-4 py-6 text-center">
            <FileText className="w-12 h-12 momi-gold mx-auto mb-2 opacity-75" />
            <h4 className="font-display font-bold text-sm momi-text">Automated MomiCore Watermark &amp; Persistence</h4>
            <p className="text-xs momi-muted max-w-xs mx-auto leading-relaxed">
              Every uploaded photo, channel art, DP, and video is automatically protected with the MomiCore watermark and stored in Supabase.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
