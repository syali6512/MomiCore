import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Images, X } from 'lucide-react';

interface PhotoStackProps {
  images: string[];
  altPrefix?: string;
  compact?: boolean;
  onOpenIndex: (index: number) => void;
}

/**
 * Tactile layered polaroid photo stack for multi-image Messenger messages.
 * Single image displays cleanly; 2+ images fan slightly like stacked prints with an optional +N badge.
 */
export const PhotoStack: React.FC<PhotoStackProps> = ({
  images,
  altPrefix = 'Shared photo',
  compact = false,
  onOpenIndex,
}) => {
  if (!images.length) return null;

  if (images.length === 1) {
    return (
      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          onOpenIndex(0);
        }}
        className={`block overflow-hidden rounded-2xl border border-white/20 bg-black/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F8B42E] ${
          compact ? 'max-w-[210px]' : 'max-w-[250px]'
        }`}
      >
        <img
          src={images[0]}
          alt={altPrefix}
          referrerPolicy="no-referrer"
          className={`w-full object-cover ${compact ? 'max-h-40' : 'max-h-60'}`}
        />
      </button>
    );
  }

  const visible = images.slice(0, 3);
  const extraCount = Math.max(0, images.length - 3);
  const widthClass = compact ? 'w-[186px] h-[142px]' : 'w-[228px] h-[176px]';

  // Fanned card transforms for the layered stack feel
  const stackOffsets = [
    'z-30 translate-x-0 translate-y-0 rotate-0',
    'z-20 translate-x-2.5 -translate-y-1.5 rotate-[3.5deg] opacity-95',
    'z-10 translate-x-5 -translate-y-3 rotate-[7deg] opacity-85',
  ];

  return (
    <div
      className={`space-y-1.5 ${compact ? 'pr-4 pt-2' : 'pr-6 pt-3'}`}
      onClick={e => e.stopPropagation()}
    >
      <div className={`relative ${widthClass}`}>
        {visible
          .slice()
          .reverse()
          .map((src, revIdx) => {
            const actualIdx = visible.length - 1 - revIdx;
            const offset = stackOffsets[actualIdx] || stackOffsets[2];
            return (
              <button
                key={`${src}-${actualIdx}`}
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onOpenIndex(actualIdx);
                }}
                aria-label={`Open photo ${actualIdx + 1} of ${images.length}`}
                className={`absolute inset-0 overflow-hidden rounded-2xl border-2 border-[#FFFDFB] bg-[#1E1B18] shadow-[0_8px_20px_-6px_rgba(30,27,24,0.45)] transition-transform duration-200 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F8B42E] ${offset}`}
              >
                <img
                  src={src}
                  alt={`${altPrefix} ${actualIdx + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {actualIdx === 0 && extraCount > 0 && (
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-[#1E1B18]/80 backdrop-blur-sm text-white font-mono-tabular text-[11px] font-bold">
                    +{extraCount}
                  </span>
                )}
              </button>
            );
          })}
      </div>

      {/* Interactive thumbnail strip for instant jump to any photo in the stack */}
      <div className="flex items-center gap-1.5 pt-0.5">
        <span className="inline-flex items-center gap-1 font-mono-tabular text-[10px] font-semibold opacity-90">
          <Images className="w-3 h-3" />
          <span>{images.length} photos</span>
        </span>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {images.slice(0, 5).map((src, idx) => (
            <button
              key={`thumb-${idx}`}
              type="button"
              onClick={e => {
                e.stopPropagation();
                onOpenIndex(idx);
              }}
              aria-label={`View photo ${idx + 1}`}
              className="w-6 h-6 rounded-md overflow-hidden border border-white/50 shrink-0 hover:scale-110 transition-transform"
            >
              <img
                src={src}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface PhotoLightboxModalProps {
  images: string[];
  initialIndex: number;
  onClose: () => void;
}

export const PhotoLightboxModal: React.FC<PhotoLightboxModalProps> = ({
  images,
  initialIndex,
  onClose,
}) => {
  const [index, setIndex] = useState(
    Math.max(0, Math.min(images.length - 1, initialIndex))
  );

  useEffect(() => {
    setIndex(Math.max(0, Math.min(images.length - 1, initialIndex)));
  }, [initialIndex, images.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && images.length > 1) {
        setIndex(i => (i + 1) % images.length);
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        setIndex(i => (i - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [images.length, onClose]);

  if (!images.length) return null;
  const currentSrc = images[index];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo viewer ${index + 1} of ${images.length}`}
      className="fixed inset-0 z-[90] bg-[#1E1B18]/92 backdrop-blur-md flex flex-col items-center justify-between p-4 sm:p-6"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="w-full max-w-4xl flex items-center justify-between gap-3"
        onClick={e => e.stopPropagation()}
      >
        <span className="font-mono-tabular text-xs font-semibold text-[#F6F1EC]">
          {index + 1} / {images.length}
        </span>
        <div className="flex items-center gap-2">
          <a
            href={currentSrc}
            download={`momichat-photo-${index + 1}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Photo */}
      <div
        className="relative flex-1 w-full max-w-4xl flex items-center justify-center my-4 min-h-0"
        onClick={e => e.stopPropagation()}
      >
        {images.length > 1 && (
          <button
            type="button"
            onClick={() => setIndex(i => (i - 1 + images.length) % images.length)}
            aria-label="Previous photo"
            className="absolute left-1 sm:left-3 z-10 w-11 h-11 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] shadow-[0_4px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={currentSrc}
          alt={`Photo ${index + 1} of ${images.length}`}
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl border border-white/15"
        />

        {images.length > 1 && (
          <button
            type="button"
            onClick={() => setIndex(i => (i + 1) % images.length)}
            aria-label="Next photo"
            className="absolute right-1 sm:right-3 z-10 w-11 h-11 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] shadow-[0_4px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Thumbnail Strip */}
      {images.length > 1 && (
        <div
          className="flex items-center gap-2 overflow-x-auto max-w-full pb-safe"
          onClick={e => e.stopPropagation()}
        >
          {images.map((src, i) => (
            <button
              key={`lb-thumb-${i}`}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Select photo ${i + 1}`}
              className={`w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition ${
                i === index
                  ? 'border-[#F8B42E] scale-105'
                  : 'border-white/25 opacity-65 hover:opacity-100'
              }`}
            >
              <img
                src={src}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
