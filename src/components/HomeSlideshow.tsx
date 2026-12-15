import React, { useState, useEffect, useCallback, useRef } from 'react';
import { HomeSlide } from '../types';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';

export const HomeSlideshow: React.FC = () => {
  const [slides, setSlides] = useState<HomeSlide[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [interactionNonce, setInteractionNonce] = useState(0);

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);
  const pointerStartXRef = useRef<number | null>(null);

  const loadSlides = useCallback(async () => {
    try {
      const res = await fetch('/api/slides');
      if (!res.ok) return;
      const data = await res.json();
      const list: HomeSlide[] = Array.isArray(data?.slides) ? data.slides : [];
      setSlides(list);
      setActiveIndex(prev => (list.length === 0 ? 0 : Math.min(prev, list.length - 1)));
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    void loadSlides();
    const onSync = () => {
      void loadSlides();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'momicore_slides_sync') {
        void loadSlides();
      }
    };
    window.addEventListener('momicore-slides-updated', onSync);
    window.addEventListener('momicore-landing-data-updated', onSync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('momicore-slides-updated', onSync);
      window.removeEventListener('momicore-landing-data-updated', onSync);
      window.removeEventListener('storage', onStorage);
    };
  }, [loadSlides]);

  // Auto-move every 4 seconds when 2+ slides exist and not actively dragging
  useEffect(() => {
    if (slides.length <= 1 || isDragging) return;
    const timer = window.setInterval(() => {
      setActiveIndex(prev => (prev + 1) % slides.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [slides.length, isDragging, interactionNonce]);

  const goToIndex = (nextIdx: number) => {
    if (slides.length === 0) return;
    const normalized = ((nextIdx % slides.length) + slides.length) % slides.length;
    setActiveIndex(normalized);
    setInteractionNonce(n => n + 1);
  };

  // Touch swipe handlers (mobile)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (slides.length <= 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    isHorizontalSwipeRef.current = null;
    setIsDragging(true);
    setDragOffsetPx(0);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartXRef.current;
    const dy = touch.clientY - touchStartYRef.current;

    if (isHorizontalSwipeRef.current === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      isHorizontalSwipeRef.current = Math.abs(dx) >= Math.abs(dy);
    }

    if (isHorizontalSwipeRef.current) {
      setDragOffsetPx(dx);
    }
  };

  const handleTouchEnd = () => {
    if (touchStartXRef.current === null) return;
    const threshold = 42;
    if (isHorizontalSwipeRef.current && Math.abs(dragOffsetPx) >= threshold) {
      if (dragOffsetPx < 0) {
        goToIndex(activeIndex + 1);
      } else {
        goToIndex(activeIndex - 1);
      }
    }
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    isHorizontalSwipeRef.current = null;
    setIsDragging(false);
    setDragOffsetPx(0);
  };

  // Pointer drag support for desktop mouse swipe
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || slides.length <= 1) return;
    pointerStartXRef.current = e.clientX;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || pointerStartXRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    pointerStartXRef.current = null;
    if (Math.abs(dx) >= 45) {
      if (dx < 0) goToIndex(activeIndex + 1);
      else goToIndex(activeIndex - 1);
    }
  };

  if (slides.length === 0) {
    return null;
  }

  const safeActiveIdx = Math.min(activeIndex, slides.length - 1);

  return (
    <section aria-label="Featured Slideshow" className="space-y-3">
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        className="relative rounded-3xl overflow-hidden border border-[#d99b52]/40 bg-[#12060b] shadow-2xl select-none touch-pan-y"
      >
        <div
          className={`flex ${isDragging ? '' : 'transition-transform duration-300 ease-out'}`}
          style={{
            transform: `translate3d(calc(-${safeActiveIdx * 100}% + ${dragOffsetPx}px), 0, 0)`,
          }}
        >
          {slides.map(slide => {
            const safeSrc = sanitizeMediaSrc(slide.imageUrl);
            const hasFailed = !safeSrc || failedImages[slide.id];
            return (
              <div key={slide.id} className="w-full shrink-0 relative aspect-[16/10] sm:aspect-[16/7] bg-[#16070d]">
                {!hasFailed ? (
                  <img
                    src={safeSrc}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onError={() => setFailedImages(prev => ({ ...prev, [slide.id]: true }))}
                    className="w-full h-full object-cover block"
                  />
                ) : (
                  <div className="w-full h-full bg-[linear-gradient(135deg,#3b0a1a,#0b3227)] flex items-center justify-center">
                    <ImageIcon className="w-10 h-10 text-[#d99b52]/60" />
                  </div>
                )}

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent"
                />

                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8 flex flex-col justify-end gap-1.5">
                  <span className="text-[11px] font-mono-tabular font-semibold tracking-wider text-[#f0cf7b]">
                    Slide {slide.slideNumber} of {slides.length}
                  </span>
                  <h2 className="font-display text-xl sm:text-3xl font-bold text-[#faf5ea] leading-tight max-w-2xl">
                    {slide.title}
                  </h2>
                  {slide.smallText && (
                    <p className="text-xs sm:text-sm text-[#e3d7c3] max-w-2xl leading-relaxed line-clamp-2">
                      {slide.smallText}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Previous / Next Buttons */}
        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => goToIndex(safeActiveIdx - 1)}
              aria-label="Previous slide"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/55 hover:bg-black/75 border border-white/20 text-white items-center justify-center transition"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => goToIndex(safeActiveIdx + 1)}
              aria-label="Next slide"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/55 hover:bg-black/75 border border-white/20 text-white items-center justify-center transition"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Interactive Dots Navigation */}
      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-1" role="tablist" aria-label="Slide navigation">
          {slides.map((slide, idx) => {
            const active = idx === safeActiveIdx;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Go to slide ${idx + 1}`}
                onClick={() => goToIndex(idx)}
                className="min-h-[44px] min-w-[32px] px-1.5 flex items-center justify-center focus-visible:outline-none"
              >
                <span
                  className={`block h-2 rounded-full transition-all duration-200 ${
                    active ? 'w-7 bg-[#f0cf7b]' : 'w-2 bg-white/30 hover:bg-white/55'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
