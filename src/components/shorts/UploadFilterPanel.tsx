import React, { useMemo, useState } from 'react';
import {
  VIDEO_FILTER_CATEGORIES,
  VIDEO_FILTER_PRESETS,
  VideoFilterCategory,
  getFilterById,
} from './videoFilters';
import { Check, Eye, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';

interface UploadFilterPanelProps {
  mediaType: 'video' | 'image';
  selectedFilterId: string;
  intensity: number;
  isComparingOriginal: boolean;
  onSelectFilter: (filterId: string) => void;
  onChangeIntensity: (intensity: number) => void;
  onCompareStart: () => void;
  onCompareEnd: () => void;
  onOpenBeautyCam?: () => void;
}

export const UploadFilterPanel: React.FC<UploadFilterPanelProps> = ({
  mediaType,
  selectedFilterId,
  intensity,
  isComparingOriginal,
  onSelectFilter,
  onChangeIntensity,
  onCompareStart,
  onCompareEnd,
  onOpenBeautyCam,
}) => {
  const [category, setCategory] = useState<VideoFilterCategory>('all');
  const activePreset = getFilterById(selectedFilterId);
  const isModified = selectedFilterId !== 'original';

  const visiblePresets = useMemo(() => {
    if (category === 'all') return VIDEO_FILTER_PRESETS;
    return VIDEO_FILTER_PRESETS.filter(p => p.id === 'original' || p.category === category);
  }, [category]);

  return (
    <div className="rounded-2xl border border-[#d89756]/45 bg-[linear-gradient(160deg,rgba(62,9,24,0.68)_0%,rgba(6,38,29,0.78)_100%)] p-2.5 space-y-2 shadow-lg">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 momi-gold shrink-0" />
          <span className="text-[11px] font-bold text-[#f7e7c4] truncate">
            Color Grading
          </span>
          {isModified && (
            <span className="text-[10px] font-semibold text-emerald-300 truncate">
              · {isComparingOriginal ? 'Original' : activePreset.name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {mediaType === 'image' && onOpenBeautyCam && (
            <button
              type="button"
              onClick={onOpenBeautyCam}
              className="mc-btn-copper min-h-[26px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              <span>Beauty Cam</span>
            </button>
          )}

          {isModified && (
            <>
              <button
                type="button"
                onPointerDown={onCompareStart}
                onPointerUp={onCompareEnd}
                onPointerLeave={onCompareEnd}
                onPointerCancel={onCompareEnd}
                aria-label="Hold to compare original"
                className={`min-h-[26px] px-2 rounded-full text-[10px] font-bold flex items-center gap-1 select-none touch-none ${
                  isComparingOriginal ? 'mc-btn-copper' : 'mc-btn-raised momi-gold'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Hold</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectFilter('original')}
                aria-label="Reset filter"
                className="mc-btn-raised w-6 h-6 rounded-full flex items-center justify-center"
              >
                <RotateCcw className="w-3 h-3 momi-gold" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {VIDEO_FILTER_CATEGORIES.map(cat => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`min-h-[24px] px-2.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${
              category === cat.id ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Preset Swatch Strip */}
      <div className="flex items-start gap-2 overflow-x-auto no-scrollbar pt-0.5 pb-0.5">
        {visiblePresets.map(preset => {
          const active = selectedFilterId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                onSelectFilter(preset.id);
                if (preset.id !== 'original' && intensity === 0) onChangeIntensity(100);
              }}
              aria-pressed={active}
              className="flex flex-col items-center gap-1 shrink-0 w-[54px] focus:outline-none"
            >
              <span
                className={`relative w-12 h-11 rounded-xl border flex items-center justify-center transition ${
                  active
                    ? 'border-[#f6d4a0] ring-2 ring-[#eab97c] scale-105 shadow-[0_0_12px_rgba(234,185,124,0.45)]'
                    : 'border-[#d89756]/35 hover:border-[#d89756]/80'
                }`}
                style={{ background: preset.swatchGradient }}
              >
                {active ? (
                  <Check className="w-4 h-4 text-[#f9eed4] drop-shadow" />
                ) : (
                  <span className="text-[9px] font-bold text-white/95 drop-shadow">
                    {preset.shortLabel}
                  </span>
                )}
              </span>
              <span
                className={`text-[9px] font-semibold leading-tight text-center truncate w-full ${
                  active ? 'text-[#f4cf8e]' : 'momi-muted'
                }`}
              >
                {preset.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* Intensity Slider */}
      {isModified && (
        <div className="space-y-0.5 pt-0.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="flex items-center gap-1 font-semibold text-[#e7d7be]">
              <SlidersHorizontal className="w-3 h-3 momi-gold" />
              <span>Intensity</span>
            </span>
            <span className="font-mono-tabular font-bold text-[#f4cf8e]">{intensity}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={intensity}
            onChange={e => onChangeIntensity(Number(e.target.value))}
            aria-label="Color grading intensity"
            className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-white/20 accent-[#d89756]"
          />
        </div>
      )}
    </div>
  );
};
