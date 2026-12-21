import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { getFilterOverlayProps, parseFilterFromMediaUrl } from './shorts/videoFilters';

export interface AdaptiveVideoPlayerProps {
  src: string;
  poster?: string;
  autoPlay?: boolean;
  controls?: boolean;
  loop?: boolean;
  muted?: boolean;
  playsInline?: boolean;
  maxHeightClass?: string;
  className?: string;
  initialAspectRatio?: number;
  onOrientationDetected?: (info: { width: number; height: number; isPortrait: boolean }) => void;
}

/**
 * Adaptive video player that:
 * - Automatically matches the video's real orientation (portrait, square, landscape, ultrawide)
 * - Shows a live loading/buffering spinner for large/long videos
 * - Recovers cleanly with Retry + direct Open link if a browser lacks a codec or stalls
 */
export const AdaptiveVideoPlayer: React.FC<AdaptiveVideoPlayerProps> = ({
  src,
  poster,
  autoPlay = false,
  controls = true,
  loop = false,
  muted = false,
  playsInline = true,
  maxHeightClass = 'max-h-[75dvh]',
  className = '',
  initialAspectRatio,
  onOrientationDetected,
}) => {
  const safeSrc = sanitizeMediaSrc(src, '');
  const safePoster = poster ? sanitizeMediaSrc(poster, '') : '';
  const appliedFilter = parseFilterFromMediaUrl(safeSrc);
  const filterOverlays = appliedFilter
    ? getFilterOverlayProps(appliedFilter.preset, appliedFilter.intensity)
    : {};
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [aspectRatio, setAspectRatio] = useState<number | null>(
    initialAspectRatio && Number.isFinite(initialAspectRatio) && initialAspectRatio > 0
      ? initialAspectRatio
      : null
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);
  const [retryCount, setRetryCount] = useState<number>(0);
  const [errorDetail, setErrorDetail] = useState<string>('');

  const resolvedSrc = (() => {
    if (!safeSrc) return '';
    if (retryCount === 0) return safeSrc;
    const sep = safeSrc.includes('?') ? '&' : '?';
    return `${safeSrc}${sep}retry=${retryCount}`;
  })();

  useEffect(() => {
    setHasError(false);
    setErrorDetail('');
    setIsLoading(true);
    setAspectRatio(
      initialAspectRatio && Number.isFinite(initialAspectRatio) && initialAspectRatio > 0
        ? initialAspectRatio
        : null
    );
  }, [safeSrc, initialAspectRatio]);

  const handleLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget;
    const vw = el.videoWidth || 0;
    const vh = el.videoHeight || 0;
    if (vw > 0 && vh > 0) {
      // Clamp extreme aspect ratios slightly while keeping true orientation faithful
      const ratio = Math.max(0.45, Math.min(2.6, vw / vh));
      setAspectRatio(ratio);
      onOrientationDetected?.({ width: vw, height: vh, isPortrait: vh > vw });
    }
    setIsLoading(false);
    setHasError(false);
  };

  const handleRetry = () => {
    setHasError(false);
    setErrorDetail('');
    setIsLoading(true);
    setRetryCount(c => c + 1);
    window.setTimeout(() => {
      const el = videoRef.current;
      if (el) {
        el.load();
        if (autoPlay) el.play().catch(() => {});
      }
    }, 30);
  };

  const isPortrait = aspectRatio !== null && aspectRatio < 0.92;

  return (
    <div
      className={`relative w-full bg-black flex items-center justify-center overflow-hidden ${maxHeightClass} ${className}`}
      style={
        aspectRatio !== null
          ? { aspectRatio: `${aspectRatio}` }
          : { minHeight: '220px' }
      }
    >
      {hasError ? (
        <div className="w-full min-h-[220px] px-5 py-8 flex flex-col items-center justify-center text-center gap-3 bg-[#10060a]">
          <AlertCircle className="w-8 h-8 text-[#eeb97a]" />
          <div className="space-y-1 max-w-xs">
            <p className="text-sm font-bold text-[#f9eed4]">Video could not play here</p>
            <p className="text-xs text-[#cbbba2] leading-relaxed">
              {errorDetail ||
                'This video is still buffering or uses a format/codec your browser cannot play inline.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleRetry}
              className="min-h-[38px] px-4 rounded-full mc-btn-copper text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
            {safeSrc && (
              <a
                href={safeSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-4 rounded-full mc-btn-raised momi-gold text-xs font-bold flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open / Download</span>
              </a>
            )}
          </div>
        </div>
      ) : (
        <>
          <video
            key={`${resolvedSrc}`}
            ref={videoRef}
            src={resolvedSrc}
            poster={safePoster || undefined}
            controls={controls}
            autoPlay={autoPlay}
            loop={loop}
            muted={muted}
            playsInline={playsInline}
            preload={autoPlay ? 'auto' : 'metadata'}
            onLoadStart={() => setIsLoading(true)}
            onLoadedMetadata={handleLoadedMetadata}
            onLoadedData={() => setIsLoading(false)}
            onCanPlay={() => setIsLoading(false)}
            onPlaying={() => setIsLoading(false)}
            onWaiting={() => setIsLoading(true)}
            onStalled={() => setIsLoading(true)}
            onError={e => {
              setIsLoading(false);
              setHasError(true);
              const mediaErr = e.currentTarget.error;
              if (mediaErr?.code === 4) {
                setErrorDetail(
                  'Your browser cannot decode this video format inline. You can open or download it directly.'
                );
              } else if (mediaErr?.code === 2) {
                setErrorDetail('Network interrupted while loading this video. Tap Retry to continue.');
              } else if (mediaErr?.code === 3) {
                setErrorDetail('Video decoding failed on this device. Tap Open / Download to view.');
              } else {
                setErrorDetail('Unable to load video stream right now. Tap Retry to try again.');
              }
            }}
            style={appliedFilter ? { filter: appliedFilter.cssFilter } : undefined}
            className={`w-full h-full object-contain bg-black ${
              isPortrait ? 'max-h-[75dvh]' : ''
            }`}
          />

          {filterOverlays.tintStyle && (
            <div
              className="pointer-events-none absolute inset-0"
              style={filterOverlays.tintStyle}
            />
          )}
          {filterOverlays.vignetteStyle && (
            <div
              className="pointer-events-none absolute inset-0"
              style={filterOverlays.vignetteStyle}
            />
          )}

          {isLoading && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 backdrop-blur-[1px]">
              <Loader2 className="w-8 h-8 text-[#eeb97a] animate-spin" />
              <span className="text-[11px] font-semibold text-[#f9eed4] tracking-wide">
                Loading video...
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
};
