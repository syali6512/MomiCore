import React from 'react';

interface WatermarkOverlayProps {
  variant?: 'media' | 'banner' | 'video' | 'compact';
  className?: string;
}

export const MomiWatermarkOverlay: React.FC<WatermarkOverlayProps> = ({
  variant = 'media',
  className = '',
}) => {
  const isCompact = variant === 'compact';
  const isVideo = variant === 'video';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute inset-0 overflow-hidden z-10 ${className}`}
    >
      {/* Centered diagonal translucent mark */}
      <div className="absolute inset-0 flex items-center justify-center">
        <span
          className={`-rotate-[24deg] font-extrabold tracking-[0.12em] uppercase text-white/25 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] whitespace-nowrap ${
            isCompact
              ? 'text-sm sm:text-base'
              : isVideo
              ? 'text-xl sm:text-3xl md:text-4xl'
              : 'text-lg sm:text-2xl'
          }`}
        >
          © MomiCore
        </span>
      </div>

      {/* Subtle corner brand badge (lifted above native video controls when variant="video") */}
      <span
        className={`absolute right-2.5 ${
          isVideo ? 'top-2.5' : 'bottom-2'
        } px-2 py-0.5 rounded-md bg-black/45 backdrop-blur-xs border border-white/15 font-display text-[9px] sm:text-[10px] font-bold tracking-[0.16em] text-amber-200/90 uppercase shadow-sm`}
      >
        MomiCore
      </span>
    </div>
  );
};
