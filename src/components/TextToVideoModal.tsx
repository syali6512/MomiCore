import React, { useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ownerFetch } from '../lib/ownerAuth';
import { uploadVideoResumable } from '../services/resumableUpload';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Download,
  Film,
  Loader2,
  Monitor,
  Smartphone,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';

interface TextToVideoModalProps {
  isOpen: boolean;
  currentUser: User | null;
  onClose: () => void;
  onPublished?: (shortId: string) => void;
}

const STYLE_CHIPS = [
  'Cinematic 4K film look',
  'Golden hour lighting',
  'Slow-motion camera drift',
  'Aerial drone shot',
  'Maroon & emerald moody glow',
];

const DURATION_OPTIONS = [8, 5, 10, 15] as const;

export const TextToVideoModal: React.FC<TextToVideoModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  onPublished,
}) => {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [durationSeconds, setDurationSeconds] = useState<number>(8);
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [caption, setCaption] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [videoMime, setVideoMime] = useState('video/mp4');
  const [generatedMeta, setGeneratedMeta] = useState<{
    durationSeconds: number;
    aspectRatio: '9:16' | '16:9';
    prompt: string;
  } | null>(null);

  const [isPublishing, setIsPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState(0);

  const timerRef = useRef<number | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  videoUrlRef.current = videoUrl;

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isGenerating) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    setElapsedSeconds(0);
    timerRef.current = window.setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isGenerating]);

  if (!isOpen) return null;

  const clearGeneratedVideo = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(null);
    setVideoBlob(null);
    setGeneratedMeta(null);
    setSuccessMsg('');
  };

  const handleAppendStyle = (chip: string) => {
    setPrompt(prev => {
      const trimmed = prev.trim();
      if (!trimmed) return chip;
      if (trimmed.toLowerCase().includes(chip.toLowerCase())) return trimmed;
      return `${trimmed}, ${chip}`;
    });
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanPrompt = prompt.trim();
    if (cleanPrompt.length < 3) {
      setErrorMsg('Please describe the video you want to create.');
      return;
    }

    setErrorMsg('');
    setSuccessMsg('');
    clearGeneratedVideo();
    setIsGenerating(true);

    try {
      const res = await ownerFetch('/api/ai/text-to-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: cleanPrompt,
          aspectRatio,
          durationSeconds,
          resolution,
        }),
      });

      if (!res.ok) {
        let message = `Video generation failed (HTTP ${res.status}).`;
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) message = data.error;
        } catch {
          // Keep default status message
        }
        setErrorMsg(message);
        return;
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        setErrorMsg('Empty video returned from the generator. Please try again.');
        return;
      }
      const mime = res.headers.get('Content-Type') || blob.type || 'video/mp4';
      const nextUrl = URL.createObjectURL(blob);
      setVideoBlob(blob);
      setVideoMime(mime);
      setVideoUrl(nextUrl);
      setGeneratedMeta({
        durationSeconds,
        aspectRatio,
        prompt: cleanPrompt,
      });
      if (!caption.trim()) {
        setCaption(cleanPrompt.slice(0, 140));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error while generating video.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!videoUrl || !videoBlob) return;
    const ext = videoMime.includes('webm') ? 'webm' : 'mp4';
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `momicore-ai-${Date.now()}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handlePublish = async () => {
    if (!videoBlob || !generatedMeta || !currentUser || !isSupabaseConfigured) {
      setErrorMsg('Sign in with Supabase to publish directly to MomiCore.');
      return;
    }

    setErrorMsg('');
    setSuccessMsg('');
    setIsPublishing(true);
    setPublishProgress(0);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      const sessionUser = sessionData?.session?.user;
      if (!accessToken || !sessionUser) {
        throw new Error('Your owner session expired. Please sign in again.');
      }

      const ext = videoMime.includes('webm') ? 'webm' : 'mp4';
      const file = new File([videoBlob], `momicore_t2v_${Date.now()}.${ext}`, {
        type: videoMime,
      });

      const uploaded = await uploadVideoResumable({
        bucketName: 'shorts',
        userId: sessionUser.id,
        file,
        contentType: videoMime,
        accessToken,
        objectPathPrefix: 'uploads/ai_video',
        onProgress: info => setPublishProgress(info.percent),
      });

      const isShort = generatedMeta.aspectRatio === '9:16' || generatedMeta.durationSeconds <= 60;
      const category = isShort ? 'short' : 'video';
      const nowIso = new Date().toISOString();
      const finalCaption = (caption.trim() || generatedMeta.prompt).slice(0, 300);

      let { data: inserted, error: insertError } = await supabase
        .from('posts')
        .insert({
          user_id: sessionUser.id,
          profile_id: sessionUser.id,
          author_name: currentUser.name,
          author_username: currentUser.username,
          author_cover: currentUser.bannerUrl || '',
          author_bio: currentUser.bio || 'MomiCore Studio Creator',
          author_is_verified: Boolean(currentUser.isVerified),
          media_type: 'video',
          media_url: uploaded.publicUrl,
          thumbnail_url: null,
          caption: finalCaption,
          category,
          duration_seconds: generatedMeta.durationSeconds,
          likes_count: 0,
          created_at: nowIso,
        })
        .select('id')
        .single();

      if (insertError && /column|schema cache/i.test(insertError.message || '')) {
        const retry = await supabase
          .from('posts')
          .insert({
            user_id: sessionUser.id,
            media_type: 'video',
            media_url: uploaded.publicUrl,
            thumbnail_url: null,
            caption: finalCaption,
            category,
            duration_seconds: generatedMeta.durationSeconds,
            likes_count: 0,
            created_at: nowIso,
          })
          .select('id')
          .single();
        inserted = retry.data;
        insertError = retry.error;
      }

      if (insertError || !inserted) {
        throw new Error(insertError?.message || 'Could not save published video.');
      }

      setSuccessMsg('Published to MomiCore Shorts!');
      onPublished?.(String(inserted.id));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to publish generated video.');
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-lg momi-modal rounded-2xl border border-[#d89756]/65 overflow-hidden max-h-[92dvh] flex flex-col shadow-2xl">
        {/* Compact Maroon + Copper Header */}
        <div className="px-3.5 py-2.5 bg-[linear-gradient(180deg,#4a091b_0%,#2b0611_100%)] border-b border-[#d89756]/40 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#073326] border border-[#d89756]/65 flex items-center justify-center shrink-0">
              <Clapperboard className="w-4 h-4 momi-gold" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold momi-gold leading-tight truncate">
                Text to Video
              </h2>
              <p className="text-[10px] text-emerald-300/90 leading-none">
                Owner Only · {durationSeconds}s {aspectRatio}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Text to Video"
            className="mc-btn-raised w-8 h-8 rounded-full flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4 momi-gold" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 overflow-y-auto space-y-3 bg-[linear-gradient(180deg,rgba(48,7,18,0.4)_0%,rgba(5,36,27,0.8)_100%)]">
          <form onSubmit={e => void handleGenerate(e)} className="space-y-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider momi-gold block">
                Describe Your Scene
              </label>
              <textarea
                rows={3}
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                disabled={isGenerating}
                maxLength={1000}
                placeholder="Example: A slow cinematic shot of golden rain falling over an emerald courtyard at dusk, soft warm lanterns glowing..."
                className="w-full rounded-xl p-2.5 text-xs momi-input border border-[#d89756]/45 resize-none leading-relaxed"
              />
              <div className="flex flex-wrap gap-1">
                {STYLE_CHIPS.map(chip => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => handleAppendStyle(chip)}
                    className="px-2 py-0.5 rounded-full text-[9.5px] font-semibold bg-[#063326]/90 border border-[#d89756]/40 text-[#f3dfbf] hover:border-[#eeb97a] transition"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Compact Controls Row: Ratio, Duration, Quality */}
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <span className="text-[9.5px] font-bold uppercase tracking-wider momi-muted block">
                  Format
                </span>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setAspectRatio('9:16')}
                    className={`min-h-[30px] rounded-lg text-[10px] font-bold flex items-center justify-center gap-0.5 ${
                      aspectRatio === '9:16' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                    }`}
                  >
                    <Smartphone className="w-3 h-3" />
                    <span>9:16</span>
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setAspectRatio('16:9')}
                    className={`min-h-[30px] rounded-lg text-[10px] font-bold flex items-center justify-center gap-0.5 ${
                      aspectRatio === '16:9' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                    }`}
                  >
                    <Monitor className="w-3 h-3" />
                    <span>16:9</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[9.5px] font-bold uppercase tracking-wider momi-muted block">
                  Duration
                </span>
                <div className="grid grid-cols-4 gap-0.5">
                  {DURATION_OPTIONS.map(sec => (
                    <button
                      key={sec}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setDurationSeconds(sec)}
                      className={`min-h-[30px] rounded-lg text-[9.5px] font-bold font-mono-tabular ${
                        durationSeconds === sec ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[9.5px] font-bold uppercase tracking-wider momi-muted block">
                  Quality
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(['720p', '1080p'] as const).map(res => (
                    <button
                      key={res}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setResolution(res)}
                      className={`min-h-[30px] rounded-lg text-[9.5px] font-bold font-mono-tabular ${
                        resolution === res ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                      }`}
                    >
                      {res}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isGenerating || prompt.trim().length < 3}
              className="w-full mc-btn-copper min-h-[36px] rounded-full text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-55"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating {durationSeconds}s video... ({elapsedSeconds}s)</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate {durationSeconds}s Video</span>
                </>
              )}
            </button>
          </form>

          {isGenerating && (
            <div className="rounded-xl p-2.5 bg-[#062d22]/85 border border-emerald-400/35 text-[11px] text-emerald-200 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-emerald-300" />
              <span>
                Rendering real video frames with Omni Flash. This usually takes 30–90 seconds —
                keep this window open.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl p-2.5 bg-[#3d0817]/95 border border-rose-400/50 text-[11px] text-rose-100 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <span className="leading-snug">{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl p-2.5 bg-[#063829]/95 border border-emerald-400/50 text-[11px] text-emerald-100 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Generated Video Preview & Actions */}
          {videoUrl && generatedMeta && (
            <div className="space-y-2.5 pt-1 border-t border-[#d89756]/30">
              <div className="rounded-xl overflow-hidden bg-black border border-[#d89756]/55 flex items-center justify-center max-h-[360px]">
                <video
                  src={videoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className={
                    generatedMeta.aspectRatio === '9:16'
                      ? 'max-h-[350px] w-auto object-contain'
                      : 'w-full max-h-[260px] object-contain'
                  }
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider momi-muted block">
                  Caption (for MomiCore Shorts)
                </label>
                <input
                  type="text"
                  value={caption}
                  onChange={e => setCaption(e.target.value)}
                  maxLength={300}
                  placeholder="Write a caption..."
                  className="w-full h-[34px] rounded-full px-3 text-xs momi-input border border-[#d89756]/40"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={isPublishing}
                  className="flex-1 mc-btn-raised min-h-[34px] px-3 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 momi-gold" />
                  <span>Download</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handlePublish()}
                  disabled={isPublishing}
                  className="flex-1 mc-btn-copper min-h-[34px] px-3 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-55"
                >
                  {isPublishing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Posting {publishProgress}%</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>Post to Shorts</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {!videoUrl && !isGenerating && (
            <div className="flex items-center justify-center gap-1.5 text-[10px] momi-muted pt-0.5">
              <Film className="w-3 h-3 momi-gold" />
              <span>Generated clips can be downloaded or posted straight to Shorts.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
