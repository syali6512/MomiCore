import React, { useState, useEffect, useCallback, useRef } from 'react';
import { HomeSlide, User } from '../types';
import { ownerFetch } from '../lib/ownerAuth';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  UploadCloud,
  Loader2,
  Trash2,
  Pencil,
  Lock,
  Eye,
  Image as ImageIcon,
} from 'lucide-react';

interface AdminSlidesPageProps {
  currentUser: User | null;
  isOwner: boolean;
  onOpenAuth: () => void;
  onBackDashboard: () => void;
  onViewHome: () => void;
}

const SLIDE_NUMBERS = [1, 2, 3, 4, 5, 6] as const;

async function normalizeSlideImage(file: File): Promise<{ blob: Blob; mimeType: string }> {
  const safeDirectTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
  const isSmallDirect = safeDirectTypes.has(file.type.toLowerCase()) && file.size <= 3 * 1024 * 1024;
  if (isSmallDirect) {
    return {
      blob: file,
      mimeType: file.type.toLowerCase() === 'image/jpg' ? 'image/jpeg' : file.type.toLowerCase(),
    };
  }

  return new Promise(resolve => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1600;
        let targetW = img.naturalWidth || 1280;
        let targetH = img.naturalHeight || 720;
        if (targetW > maxDim || targetH > maxDim) {
          const ratio = Math.min(maxDim / targetW, maxDim / targetH);
          targetW = Math.max(1, Math.round(targetW * ratio));
          targetH = Math.max(1, Math.round(targetH * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({ blob: file, mimeType: safeDirectTypes.has(file.type) ? file.type : 'image/jpeg' });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        canvas.toBlob(
          outBlob => {
            URL.revokeObjectURL(objectUrl);
            if (outBlob) {
              resolve({ blob: outBlob, mimeType: 'image/jpeg' });
            } else {
              resolve({ blob: file, mimeType: safeDirectTypes.has(file.type) ? file.type : 'image/jpeg' });
            }
          },
          'image/jpeg',
          0.9
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve({ blob: file, mimeType: safeDirectTypes.has(file.type) ? file.type : 'image/jpeg' });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: file, mimeType: safeDirectTypes.has(file.type) ? file.type : 'image/jpeg' });
    };
    img.src = objectUrl;
  });
}

function broadcastSlidesSync() {
  try {
    window.dispatchEvent(new CustomEvent('momicore-slides-updated'));
    localStorage.setItem('momicore_slides_sync', String(Date.now()));
  } catch {
    // Ignore storage quota errors
  }
}

export const AdminSlidesPage: React.FC<AdminSlidesPageProps> = ({
  currentUser,
  isOwner,
  onOpenAuth,
  onBackDashboard,
  onViewHome,
}) => {
  const [slides, setSlides] = useState<HomeSlide[]>([]);
  const [loading, setLoading] = useState(true);

  const [slideNumber, setSlideNumber] = useState<number>(1);
  const [imageUrl, setImageUrl] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [smallText, setSmallText] = useState<string>('');

  const [uploadingImage, setUploadingImage] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [deletingNum, setDeletingNum] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadSlides = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await ownerFetch('/api/admin/slides');
      if (res.ok) {
        const data = await res.json();
        const list: HomeSlide[] = Array.isArray(data?.slides) ? data.slides : [];
        setSlides(list);
      }
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadSlides();
  }, [loadSlides]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback(null);
    setUploadingImage(true);
    try {
      const { blob, mimeType } = await normalizeSlideImage(file);
      const res = await ownerFetch('/api/admin/slides/upload', {
        method: 'POST',
        headers: { 'Content-Type': mimeType },
        body: blob,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.imageUrl) {
        throw new Error(data?.error || 'Could not upload slide image.');
      }
      setImageUrl(data.imageUrl);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to upload image.' });
    } finally {
      setUploadingImage(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!imageUrl.trim()) {
      setFeedback({ type: 'error', text: 'Please upload a slide image first.' });
      return;
    }
    if (!title.trim()) {
      setFeedback({ type: 'error', text: 'Please enter a slide title.' });
      return;
    }

    setPublishing(true);
    try {
      const res = await ownerFetch('/api/admin/slides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slideNumber,
          title: title.trim(),
          smallText: smallText.trim(),
          imageUrl: imageUrl.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not publish slide.');
      }
      const nextSlides: HomeSlide[] = Array.isArray(data?.slides) ? data.slides : slides;
      setSlides(nextSlides);
      broadcastSlidesSync();

      setFeedback({
        type: 'success',
        text: `Slide ${slideNumber} published and live on the Home slideshow.`,
      });

      // Advance smoothly to next empty slot if available, clear draft
      const usedSet = new Set(nextSlides.map(s => s.slideNumber));
      const nextEmpty = SLIDE_NUMBERS.find(n => !usedSet.has(n));
      if (nextEmpty) {
        setSlideNumber(nextEmpty);
      }
      setImageUrl('');
      setTitle('');
      setSmallText('');
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Publish failed.' });
    } finally {
      setPublishing(false);
    }
  };

  const handleEditSlide = (slide: HomeSlide) => {
    setSlideNumber(slide.slideNumber);
    setImageUrl(slide.imageUrl);
    setTitle(slide.title);
    setSmallText(slide.smallText || '');
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteSlide = async (num: number) => {
    setDeletingNum(num);
    setFeedback(null);
    try {
      const res = await ownerFetch(`/api/admin/slides/${num}`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not delete slide.');
      }
      const nextSlides: HomeSlide[] = Array.isArray(data?.slides) ? data.slides : [];
      setSlides(nextSlides);
      broadcastSlidesSync();
      setFeedback({ type: 'success', text: `Slide ${num} removed from Home slideshow.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Delete failed.' });
    } finally {
      setDeletingNum(null);
    }
  };

  // Owner-only lock screen when signed out or non-owner
  if (!currentUser || !isOwner) {
    return (
      <div className="min-h-[100dvh] w-full bg-[linear-gradient(155deg,#2b0612_0%,#111918_45%,#052b21_100%)] text-[#faf5ea] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-[#d99b52]/40 bg-[#18070d]/95 p-6 sm:p-8 text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-[#d99b52]/15 border border-[#d99b52]/40 flex items-center justify-center mx-auto text-[#f0cf7b]">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold text-[#f9eed4]">
              {!currentUser ? 'Owner Sign-In Required' : 'Access Restricted'}
            </h1>
            <p className="text-sm text-[#cbbba2]">
              {!currentUser
                ? 'Only the MomiCore owner can open /admin/slides.'
                : 'This page is restricted strictly to the site owner account.'}
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-1">
            {!currentUser && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] text-white font-bold text-sm shadow-lg"
              >
                Sign In as Owner
              </button>
            )}
            <button
              type="button"
              onClick={onViewHome}
              className="w-full min-h-[48px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[#f5ebd6] font-semibold text-sm transition"
            >
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const usedNumbers = new Set(slides.map(s => s.slideNumber));

  return (
    <div className="min-h-[100dvh] w-full bg-[linear-gradient(155deg,#2b0612_0%,#111918_45%,#052b21_100%)] text-[#faf5ea]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-[#1a060e]/90 border-b border-[#d99b52]/30">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackDashboard}
            className="min-h-[44px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-[#f5ebd6] flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-[#d99b52]" />
            <span>Dashboard</span>
          </button>

          <h1 className="font-display text-base sm:text-lg font-bold text-[#f7e7c4] truncate">
            Post Slides
          </h1>

          <button
            type="button"
            onClick={onViewHome}
            className="min-h-[44px] px-3 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Eye className="w-4 h-4" />
            <span>Home</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 pb-16 space-y-8">
        {feedback && (
          <div
            className={`p-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2.5 border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                : 'bg-rose-500/15 border-rose-400/45 text-rose-300'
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

        {/* Publish Slide Form */}
        <form
          onSubmit={handlePublish}
          className="rounded-3xl border border-[#d99b52]/35 bg-[#19080e]/85 p-5 sm:p-6 shadow-2xl space-y-5"
        >
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-[#f9eed4]">
              Publish Home Slide
            </h2>
            <p className="text-xs text-[#cbbba2]">
              Pick a slide number (1–6), upload your image, add text, and publish straight to the Home slideshow.
            </p>
          </div>

          {/* Slide Number 1..6 */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#dfd2bc]">
              Slide Number (1–6)
            </label>
            <div className="grid grid-cols-6 gap-2">
              {SLIDE_NUMBERS.map(num => {
                const isSelected = slideNumber === num;
                const hasSlide = usedNumbers.has(num);
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setSlideNumber(num)}
                    className={`min-h-[48px] rounded-xl font-mono-tabular text-sm font-bold border transition flex flex-col items-center justify-center ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#8b1738] to-[#c98b40] border-[#f0cf7b] text-white shadow-lg'
                        : hasSlide
                        ? 'bg-emerald-950/60 border-emerald-400/40 text-emerald-200 hover:border-emerald-300'
                        : 'bg-black/40 border-white/15 text-[#dcd0bc] hover:border-[#d99b52]/50'
                    }`}
                  >
                    <span>{num}</span>
                    {hasSlide && (
                      <span className="text-[9px] font-normal opacity-80 leading-none mt-0.5">Live</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Upload Slide Image */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#dfd2bc]">
              Slide Image
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImagePick}
              className="sr-only"
            />

            {imageUrl ? (
              <div className="space-y-2.5">
                <div className="relative rounded-2xl overflow-hidden border border-[#d99b52]/40 bg-black/50 aspect-[16/9]">
                  <img
                    src={sanitizeMediaSrc(imageUrl)}
                    alt="Slide preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-[#d99b52]/35 text-xs font-semibold text-[#f5ebd6] flex items-center justify-center gap-2 transition"
                >
                  {uploadingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-[#d99b52]" />
                  )}
                  <span>{uploadingImage ? 'Uploading Image...' : 'Change Slide Image'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[150px] rounded-2xl border-2 border-dashed border-[#d99b52]/45 bg-black/35 hover:bg-black/50 flex flex-col items-center justify-center gap-2.5 p-5 text-center transition"
              >
                {uploadingImage ? (
                  <>
                    <Loader2 className="w-7 h-7 animate-spin text-[#f0cf7b]" />
                    <span className="text-sm font-semibold text-[#f5ebd6]">Uploading image...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-7 h-7 text-[#f0cf7b]" />
                    <span className="text-sm font-semibold text-[#f9eed4]">Tap to upload slide image</span>
                    <span className="text-xs text-[#cbbba2]">JPG, PNG, WEBP, or mobile photo</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Title */}
          <div className="space-y-1.5">
            <label htmlFor="slide-title" className="block text-xs font-semibold text-[#dfd2bc]">
              Title
            </label>
            <input
              id="slide-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Enter slide title"
              className="w-full min-h-[48px] rounded-xl bg-black/45 border border-[#d99b52]/35 px-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
            />
          </div>

          {/* Small text */}
          <div className="space-y-1.5">
            <label htmlFor="slide-small-text" className="block text-xs font-semibold text-[#dfd2bc]">
              Small Text
            </label>
            <textarea
              id="slide-small-text"
              rows={3}
              maxLength={280}
              value={smallText}
              onChange={e => setSmallText(e.target.value)}
              placeholder="Short description shown under the title"
              className="w-full rounded-xl bg-black/45 border border-[#d99b52]/35 px-4 py-3 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158] resize-none"
            />
          </div>

          {/* Publish Button */}
          <button
            type="submit"
            disabled={publishing || uploadingImage}
            className="w-full min-h-[52px] rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] hover:brightness-110 text-white text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-xl disabled:opacity-50 transition"
          >
            {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
            <span>{usedNumbers.has(slideNumber) ? `Update & Publish Slide ${slideNumber}` : `Publish Slide ${slideNumber}`}</span>
          </button>
        </form>

        {/* Published Slides Overview */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#f9eed4]">
              Published Slides ({slides.length}/6)
            </h2>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-[#cbbba2]">Loading slides...</div>
          ) : slides.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-black/30 p-6 text-center text-xs sm:text-sm text-[#cbbba2]">
              No slides published yet. Upload an image and publish Slide 1 above.
            </div>
          ) : (
            <div className="space-y-3">
              {slides.map(slide => (
                <div
                  key={slide.id}
                  className="rounded-2xl border border-[#d99b52]/30 bg-[#19080e]/80 p-3.5 flex items-center gap-3.5"
                >
                  <div className="w-24 h-16 rounded-xl overflow-hidden bg-black/50 border border-white/10 shrink-0">
                    <img
                      src={sanitizeMediaSrc(slide.imageUrl)}
                      alt={slide.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-[11px] font-mono-tabular font-semibold text-[#f0cf7b]">
                      Slide {slide.slideNumber}
                    </p>
                    <h3 className="text-sm font-bold text-[#f9eed4] truncate">{slide.title}</h3>
                    {slide.smallText && (
                      <p className="text-xs text-[#cbbba2] line-clamp-1">{slide.smallText}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleEditSlide(slide)}
                      aria-label={`Edit slide ${slide.slideNumber}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 flex items-center justify-center text-[#f0cf7b]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingNum === slide.slideNumber}
                      onClick={() => void handleDeleteSlide(slide.slideNumber)}
                      aria-label={`Delete slide ${slide.slideNumber}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-400/30 flex items-center justify-center text-rose-200 disabled:opacity-50"
                    >
                      {deletingNum === slide.slideNumber ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
