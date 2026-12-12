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
  CheckCircle2,
  AlertCircle,
  Loader2,
  ImagePlus,
  Video as VideoIcon,
  Globe,
  ChevronDown,
  ChevronUp,
  Film,
  Hash,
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
  const [showAuthorPicker, setShowAuthorPicker] = useState(false);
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
    setShowAuthorPicker(false);
    setErrorMsg('');
    setSuccessMsg('');
  }, [isOpen, initialTab, initialVideoUrl, initialTitle, initialContent]);

  if (!isOpen || !currentUser) return null;

  const currentAuthorName = selectedPersona ? selectedPersona.name : currentUser.name;
  const currentAuthorUsername = selectedPersona ? selectedPersona.username : currentUser.username;
  const currentAuthorAvatar = selectedPersona ? selectedPersona.avatar : currentUser.avatar;
  const currentAuthorId = selectedPersona ? `showcase_${selectedPersona.id}` : currentUser.id;
  const stockVideos = BUILTIN_ROYALTY_FREE_MEDIA.filter(m => m.mediaType === 'video');

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setWatermarkProcessing(true);
    try {
      const watermarked = await applyMomiCoreWatermarkToImageFile(file, 'media');
      setSelectedCover(watermarked);
      setSuccessMsg('Photo uploaded & stamped with MomiCore watermark.');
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
      setSuccessMsg('Video loaded with MomiCore watermark cover.');
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not process the selected video file.');
    } finally {
      setWatermarkProcessing(false);
      e.target.value = '';
    }
  };

  const handlePublishNote = async () => {
    if (!title.trim() || !content.trim()) {
      setErrorMsg('Please enter both a headline and message before posting.');
      return;
    }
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

      setSuccessMsg(`Posted as @${currentAuthorUsername}!`);
      setTitle('');
      setContent('');
      await onNoteCreated();
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 800);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not publish post.');
    } finally {
      setLoading(false);
    }
  };

  const handlePublishLongVideo = async () => {
    if (!title.trim() || !videoUrl.trim()) {
      setErrorMsg('Please enter a video title and select or upload a video.');
      return;
    }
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

      setSuccessMsg(`Video submitted as @${currentAuthorUsername}!`);
      setTitle('');
      setContent('');
      await onNoteCreated();
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not upload video.');
    } finally {
      setLoading(false);
    }
  };

  const canSubmit =
    tab === 'note'
      ? Boolean(title.trim() && content.trim())
      : tab === 'long_video'
        ? Boolean(title.trim() && videoUrl.trim())
        : false;

  const handlePrimaryAction = () => {
    if (tab === 'note') {
      handlePublishNote();
    } else if (tab === 'long_video') {
      handlePublishLongVideo();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md sm:p-4">
      <div className="relative w-full sm:max-w-xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] momi-modal rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden">
        {/* Top Composer Header: × | Title | Post */}
        <header className="px-4 py-3 border-b momi-border flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close composer"
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="font-display text-base font-bold momi-text truncate">
              {tab === 'note'
                ? 'Create post'
                : tab === 'long_video'
                  ? 'Upload video'
                  : 'Creator pipeline'}
            </h2>
          </div>

          {tab !== 'drafts' && (
            <button
              type="button"
              onClick={handlePrimaryAction}
              disabled={loading || watermarkProcessing || !canSubmit}
              className="min-h-[36px] px-4 py-1.5 momi-btn-primary text-xs font-bold rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{tab === 'note' ? 'Post' : 'Publish'}</span>
            </button>
          )}
        </header>

        {/* Scrollable Composer Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {/* Compact Author Bar with Collapsible Profile Switcher */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={currentAuthorAvatar}
                  alt={currentAuthorName}
                  className="w-10 h-10 rounded-full object-cover border momi-border shrink-0 bg-black"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold momi-text truncate">{currentAuthorName}</p>
                  <div className="flex items-center gap-1.5 text-[11px] momi-muted">
                    <Globe className="w-3 h-3 shrink-0" />
                    <span>Public · @{currentAuthorUsername}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAuthorPicker(prev => !prev)}
                className="min-h-[34px] px-3 py-1 momi-btn-secondary rounded-full text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>{selectedPersona ? 'Switch' : 'Profile'}</span>
                {showAuthorPicker ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {showAuthorPicker && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPersona(null);
                    setShowAuthorPicker(false);
                  }}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all shrink-0 ${
                    selectedPersona === null
                      ? 'bg-amber-500/20 border-amber-500/70 text-amber-300'
                      : 'momi-surface-elevated momi-border momi-muted hover:text-white'
                  }`}
                >
                  <img src={currentUser.avatar} alt={currentUser.name} className="w-5 h-5 rounded-full object-cover shrink-0" />
                  <span className="text-[11px] font-semibold">You (@{currentUser.username})</span>
                </button>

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
                        setShowAuthorPicker(false);
                      }}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all shrink-0 ${
                        isSelected
                          ? 'bg-amber-500/20 border-amber-500/70 text-amber-300'
                          : 'momi-surface-elevated momi-border momi-muted hover:text-white'
                      }`}
                    >
                      <img src={persona.avatar} alt={persona.name} className="w-5 h-5 rounded-full object-cover shrink-0" />
                      <span className="text-[11px] font-semibold truncate max-w-[110px]">{persona.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {tab === 'note' && (
            <div className="space-y-3.5">
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Add a bold headline..."
                className="w-full momi-input rounded-xl px-3.5 py-2.5 text-sm font-semibold"
              />

              <textarea
                rows={4}
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="Share a story, studio note, or aesthetic dispatch..."
                className="w-full momi-input rounded-xl p-3.5 text-sm resize-none leading-relaxed"
              />

              <div className="relative flex items-center">
                <Hash className="w-3.5 h-3.5 momi-muted absolute left-3" />
                <input
                  type="text"
                  value={tags}
                  onChange={e => setTags(e.target.value)}
                  placeholder="#Fashion #Aesthetic #MomiCore"
                  className="w-full momi-input rounded-xl pl-8 pr-3.5 py-2 text-xs"
                />
              </div>

              {/* Preview Cover */}
              <div className="relative aspect-video w-full rounded-xl overflow-hidden border momi-border bg-black">
                <img src={selectedCover} alt="Selected Cover" className="w-full h-full object-cover" />
                <MomiWatermarkOverlay variant="media" />
              </div>

              {/* Horizontal Quick-Pick Gallery Strip */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <label className="w-20 h-20 rounded-xl border border-dashed border-[var(--momi-gold)]/50 bg-white/[0.03] hover:bg-white/[0.06] flex flex-col items-center justify-center gap-1 cursor-pointer shrink-0 text-[10px] font-semibold momi-gold">
                  {watermarkProcessing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-5 h-5" />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePhotoUpload}
                  />
                </label>

                {COVER_PRESETS.map(preset => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setSelectedCover(preset.url)}
                    className={`w-20 h-20 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                      selectedCover === preset.url
                        ? 'border-[var(--momi-gold)] scale-[1.03]'
                        : 'momi-border opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'long_video' && (
            <div className="space-y-3.5">
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Video title..."
                className="w-full momi-input rounded-xl px-3.5 py-2.5 text-sm font-semibold"
              />

              <textarea
                rows={3}
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="Describe your video or add credits..."
                className="w-full momi-input rounded-xl p-3.5 text-sm resize-none"
              />

              {/* Horizontal Royalty-Free & Upload Video Strip */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold momi-muted block">
                  Upload a clip or pick a Green Screen / Intro / Outro
                </span>
                <div className="flex items-start gap-2.5 overflow-x-auto pb-1">
                  <label className="w-28 aspect-video rounded-xl border border-dashed border-[var(--momi-gold)]/50 bg-white/[0.03] hover:bg-white/[0.06] flex flex-col items-center justify-center gap-1 cursor-pointer shrink-0 text-[10px] font-semibold momi-gold">
                    {watermarkProcessing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <VideoIcon className="w-4 h-4" />
                    )}
                    <span>Upload Video</span>
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={handleVideoFileUpload}
                    />
                  </label>

                  {stockVideos.map(clip => {
                    const isPicked = videoUrl === clip.mediaUrl;
                    return (
                      <button
                        key={clip.id}
                        type="button"
                        onClick={() => {
                          setVideoUrl(clip.mediaUrl);
                          if (!title.trim()) setTitle(clip.title);
                          if (clip.thumbnailUrl) setSelectedCover(clip.thumbnailUrl);
                          setVideoDuration(Math.max(60, clip.durationSeconds));
                        }}
                        className={`w-28 shrink-0 text-left space-y-1 group`}
                      >
                        <div
                          className={`relative aspect-video rounded-xl overflow-hidden border-2 bg-black ${
                            isPicked ? 'border-[var(--momi-gold)]' : 'momi-border opacity-80 group-hover:opacity-100'
                          }`}
                        >
                          {clip.thumbnailUrl ? (
                            <img src={clip.thumbnailUrl} alt={clip.title} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Film className="w-4 h-4 momi-gold" />
                            </div>
                          )}
                        </div>
                        <p className="text-[10px] font-medium momi-text truncate">{clip.title}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="text"
                value={videoUrl}
                onChange={e => setVideoUrl(e.target.value)}
                placeholder="https://.../video.mp4"
                className="w-full momi-input rounded-xl px-3.5 py-2 text-xs font-mono"
              />

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs momi-muted font-mono-tabular whitespace-nowrap">
                  Duration: {Math.floor(videoDuration / 60)} min
                </span>
                <input
                  type="range"
                  min={60}
                  max={1800}
                  step={60}
                  value={videoDuration}
                  onChange={e => setVideoDuration(Number(e.target.value))}
                  className="flex-1 accent-[var(--momi-gold)]"
                />
              </div>
            </div>
          )}

          {tab === 'drafts' && (
            <div className="py-8 text-center space-y-2.5">
              <FileText className="w-11 h-11 momi-gold mx-auto opacity-80" />
              <h4 className="font-display font-bold text-sm momi-text">
                Automated Watermark &amp; Cloud Sync
              </h4>
              <p className="text-xs momi-muted max-w-xs mx-auto leading-relaxed">
                Every uploaded photo, channel art, profile DP, and video automatically carries the MomiCore watermark and syncs across your channel.
              </p>
            </div>
          )}
        </div>

        {/* Sleek Centered Bottom Mode Switcher (Post · Video · Pipeline) */}
        <footer className="px-4 py-2.5 border-t momi-border flex items-center justify-center gap-2 shrink-0 bg-black/30">
          <button
            type="button"
            onClick={() => setTab('note')}
            className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'note' ? 'momi-btn-primary' : 'momi-muted hover:momi-text'
            }`}
          >
            Post
          </button>
          <button
            type="button"
            onClick={() => setTab('long_video')}
            className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'long_video' ? 'momi-btn-primary' : 'momi-muted hover:momi-text'
            }`}
          >
            Video
          </button>
          <button
            type="button"
            onClick={() => setTab('drafts')}
            className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'drafts' ? 'momi-btn-primary' : 'momi-muted hover:momi-text'
            }`}
          >
            Pipeline
          </button>
        </footer>
      </div>
    </div>
  );
};
