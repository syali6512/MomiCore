import React from 'react';
import { Camera, ImagePlus, RotateCcw, Sparkles } from 'lucide-react';

interface VideoThumbnailPickerProps {
  orientation: 'landscape' | 'portrait' | null;
  autoPreviewUrl: string;
  customPreviewUrl: string;
  onSelectCustomFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCaptureCurrentFrame?: () => void;
  onResetToAuto: () => void;
}

export const VideoThumbnailPicker: React.FC<VideoThumbnailPickerProps> = ({
  orientation,
  autoPreviewUrl,
  customPreviewUrl,
  onSelectCustomFile,
  onCaptureCurrentFrame,
  onResetToAuto,
}) => {
  const hasCustom = Boolean(customPreviewUrl);
  const shownUrl = customPreviewUrl || autoPreviewUrl;
  const isPortrait = orientation === 'portrait';

  return (
    <div className="rounded-2xl border border-[#d89756]/40 bg-black/35 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold momi-text flex items-center gap-1.5">
          <ImagePlus className="w-3.5 h-3.5 momi-gold" />
          <span>Thumbnail</span>
        </span>
        <span
          className={`text-[10px] font-bold flex items-center gap-1 ${
            hasCustom ? 'text-emerald-300' : 'momi-gold'
          }`}
        >
          {!hasCustom && <Sparkles className="w-3 h-3" />}
          <span>{hasCustom ? 'Custom Thumbnail' : 'Auto Thumbnail'}</span>
        </span>
      </div>

      <div className="flex items-center gap-3">
        {/* Thumbnail Preview */}
        <div
          className={`${
            isPortrait ? 'w-14 h-24' : 'w-28 h-16'
          } rounded-xl overflow-hidden border border-[#d89756]/45 bg-black shrink-0 flex items-center justify-center`}
        >
          {shownUrl ? (
            <img
              src={shownUrl}
              alt={hasCustom ? 'Custom thumbnail preview' : 'Automatic thumbnail preview'}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-[9px] text-center momi-muted px-1 leading-tight">
              Auto frame on upload
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="cursor-pointer">
              <input
                type="file"
                accept="image/*"
                onChange={onSelectCustomFile}
                className="hidden"
              />
              <span className="inline-flex min-h-[34px] px-3 rounded-full mc-btn-raised text-[11px] font-bold momi-gold items-center gap-1.5 whitespace-nowrap">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{hasCustom ? 'Change Thumbnail' : 'Choose Thumbnail'}</span>
              </span>
            </label>

            {onCaptureCurrentFrame && (
              <button
                type="button"
                onClick={onCaptureCurrentFrame}
                className="min-h-[34px] px-2.5 rounded-full mc-btn-raised text-[11px] font-semibold momi-text flex items-center gap-1 whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 momi-gold" />
                <span>Use Frame</span>
              </button>
            )}

            {hasCustom && (
              <button
                type="button"
                onClick={onResetToAuto}
                className="min-h-[34px] px-2.5 rounded-full border border-white/20 bg-black/40 text-[11px] font-semibold momi-muted hover:text-white flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Auto</span>
              </button>
            )}
          </div>

          <p className="text-[10px] momi-muted leading-snug">
            {hasCustom
              ? 'Custom thumbnail selected.'
              : 'If not selected, automatic thumbnail is used.'}
          </p>
        </div>
      </div>
    </div>
  );
};
