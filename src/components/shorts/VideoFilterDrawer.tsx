import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  VIDEO_FILTER_CATEGORIES,
  VIDEO_FILTER_PRESETS,
  VideoFilterCategory,
  VideoFilterPreset,
  drawFilteredFrame,
} from './videoFilters';
import { Check, Eye, RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react';

interface FilterPreviewTileProps {
  preset: VideoFilterPreset;
  isSelected: boolean;
  sourceVideoRef: React.RefObject<HTMLVideoElement | null>;
  hasLiveFrame: boolean;
  mirrored: boolean;
  onSelect: (preset: VideoFilterPreset) => void;
}

const FilterPreviewTile: React.FC<FilterPreviewTileProps> = ({
  preset,
  isSelected,
  sourceVideoRef,
  hasLiveFrame,
  mirrored,
  onSelect,
}) => {
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!hasLiveFrame) return;
    let rafId = 0;
    let lastDraw = 0;

    const renderThumb = (now: number) => {
      rafId = window.requestAnimationFrame(renderThumb);
      // ~12fps per mini preview keeps the main 60fps recorder preview buttery smooth
      if (now - lastDraw < 85) return;
      const video = sourceVideoRef.current;
      const canvas = thumbCanvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      drawFilteredFrame(ctx, video, canvas.width, canvas.height, preset, 100, mirrored, false);
      lastDraw = now;
    };

    rafId = window.requestAnimationFrame(renderThumb);
    return () => window.cancelAnimationFrame(rafId);
  }, [hasLiveFrame, preset, sourceVideoRef, mirrored]);

  return (
    <button
      type="button"
      onClick={() => onSelect(preset)}
      aria-pressed={isSelected}
      aria-label={`Apply ${preset.name} filter`}
      className="group flex flex-col items-center gap-1.5 shrink-0 w-[68px] focus:outline-none"
    >
      <div
        className={`relative w-[64px] h-[80px] rounded-2xl overflow-hidden transition-all duration-150 ${
          isSelected
            ? 'ring-2 ring-[#eab97c] shadow-[0_0_16px_rgba(234,185,124,0.45)] scale-[1.04]'
            : 'ring-1 ring-white/20 hover:ring-[#d89756]/70 group-active:scale-95'
        }`}
        style={{ background: preset.swatchGradient }}
      >
        {hasLiveFrame ? (
          <canvas
            ref={thumbCanvasRef}
            width={96}
            height={120}
            className="w-full h-full object-cover block"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <span className="text-[10px] font-bold tracking-wide text-white/90 drop-shadow">
              {preset.shortLabel}
            </span>
          </div>
        )}

        {isSelected && (
          <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-gradient-to-b from-[#eab97c] to-[#9e5d24] text-[#1b080d] flex items-center justify-center shadow">
            <Check className="w-2.5 h-2.5 stroke-[3]" />
          </span>
        )}
      </div>
      <span
        className={`text-[10px] font-semibold leading-tight text-center truncate w-full transition-colors ${
          isSelected ? 'text-[#f4cf8e]' : 'text-[#d2c1ab] group-hover:text-white'
        }`}
      >
        {preset.name}
      </span>
    </button>
  );
};

interface VideoFilterDrawerProps {
  isOpen: boolean;
  selectedFilterId: string;
  intensity: number;
  hasLiveFrame: boolean;
  mirrored: boolean;
  isComparingOriginal: boolean;
  sourceVideoRef: React.RefObject<HTMLVideoElement | null>;
  onSelectFilter: (filterId: string) => void;
  onChangeIntensity: (intensity: number) => void;
  onCompareStart: () => void;
  onCompareEnd: () => void;
  onReset: () => void;
  onClose: () => void;
}

export const VideoFilterDrawer: React.FC<VideoFilterDrawerProps> = ({
  isOpen,
  selectedFilterId,
  intensity,
  hasLiveFrame,
  mirrored,
  isComparingOriginal,
  sourceVideoRef,
  onSelectFilter,
  onChangeIntensity,
  onCompareStart,
  onCompareEnd,
  onReset,
  onClose,
}) => {
  const [activeCategory, setActiveCategory] = useState<VideoFilterCategory>('all');
  const stripRef = useRef<HTMLDivElement | null>(null);

  const visiblePresets = useMemo(() => {
    if (activeCategory === 'all') return VIDEO_FILTER_PRESETS;
    return VIDEO_FILTER_PRESETS.filter(p => p.id === 'original' || p.category === activeCategory);
  }, [activeCategory]);

  const activePreset = useMemo(
    () => VIDEO_FILTER_PRESETS.find(p => p.id === selectedFilterId) || VIDEO_FILTER_PRESETS[0],
    [selectedFilterId]
  );

  // Keyboard arrow stepping for fast desktop browsing
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const idx = visiblePresets.findIndex(p => p.id === selectedFilterId);
      const safeIdx = idx < 0 ? 0 : idx;
      const nextIdx =
        e.key === 'ArrowRight'
          ? (safeIdx + 1) % visiblePresets.length
          : (safeIdx - 1 + visiblePresets.length) % visiblePresets.length;
      onSelectFilter(visiblePresets[nextIdx].id);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, visiblePresets, selectedFilterId, onSelectFilter, onClose]);

  if (!isOpen) return null;

  const isModified = selectedFilterId !== 'original';

  return (
    <div
      role="dialog"
      aria-label="Video Filters"
      onClick={e => e.stopPropagation()}
      className="relative z-30 w-full rounded-t-3xl border-t border-[#d89756]/55 bg-[linear-gradient(175deg,rgba(46,8,20,0.96)_0%,rgba(6,31,24,0.98)_100%)] backdrop-blur-xl shadow-[0_-18px_48px_rgba(0,0,0,0.75)] px-4 pt-2.5 pb-5 text-[#fbf4e8] animate-[slideUpDrawer_180ms_cubic-bezier(0.16,1,0.3,1)]"
    >
      {/* Drag Handle */}
      <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-2.5" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-full bg-[#4b091a] border border-[#d89756]/60 flex items-center justify-center text-[#eab97c] shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0 leading-tight">
            <h3 className="font-display text-sm font-bold text-[#f9eed4] truncate">
              Filters
            </h3>
            <p className="text-[10px] text-[#d2c1ab] truncate">
              {isComparingOriginal ? 'Showing Original' : activePreset.name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isModified && (
            <>
              <button
                type="button"
                onPointerDown={onCompareStart}
                onPointerUp={onCompareEnd}
                onPointerLeave={onCompareEnd}
                onPointerCancel={onCompareEnd}
                aria-label="Hold to compare original"
                className={`h-8 px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1 border transition select-none touch-none ${
                  isComparingOriginal
                    ? 'bg-[#eab97c] text-[#1b080d] border-[#f6d4a0]'
                    : 'bg-black/40 text-[#e5d8c2] border-[#d89756]/40 hover:border-[#eab97c]/75'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Hold</span>
              </button>

              <button
                type="button"
                onClick={onReset}
                aria-label="Reset filter"
                className="h-8 w-8 rounded-full bg-black/40 border border-[#d89756]/40 text-[#d2c1ab] hover:text-white flex items-center justify-center transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close filter drawer"
            className="h-8 px-3 rounded-full mc-btn-copper text-[11px] font-bold flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>Done</span>
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2.5">
        {VIDEO_FILTER_CATEGORIES.map(cat => {
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`min-h-[30px] px-3 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition ${
                isActive ? 'mc-btn-copper' : 'mc-btn-raised text-[#d2c1ab]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Real-Time Intensity Slider */}
      {isModified && (
        <div className="mb-3 px-1">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1.5 font-semibold text-[#e5d8c2]">
              <SlidersHorizontal className="w-3 h-3 text-[#eab97c]" />
              <span>Intensity</span>
            </span>
            <span className="font-mono-tabular font-bold text-[#f4cf8e]">
              {intensity}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={intensity}
            onChange={e => onChangeIntensity(Number(e.target.value))}
            aria-label="Filter intensity"
            className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-white/20 accent-[#d89756]"
          />
        </div>
      )}

      {/* Horizontal Real-Time Live Filter Preview Strip */}
      <div
        ref={stripRef}
        className="flex items-start gap-2.5 overflow-x-auto no-scrollbar pt-1 pb-1"
      >
        {visiblePresets.map(preset => (
          <FilterPreviewTile
            key={preset.id}
            preset={preset}
            isSelected={selectedFilterId === preset.id}
            sourceVideoRef={sourceVideoRef}
            hasLiveFrame={hasLiveFrame}
            mirrored={mirrored}
            onSelect={p => {
              onSelectFilter(p.id);
              if (p.id !== 'original' && intensity === 0) {
                onChangeIntensity(100);
              }
            }}
          />
        ))}
      </div>
    </div>
  );
};
