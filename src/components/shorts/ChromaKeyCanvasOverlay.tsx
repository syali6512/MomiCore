import React, { useEffect, useRef, useState } from 'react';
import {
  ChromaKeyConfig,
  createChromaScratchBuffers,
  drawChromaKeyedVideoFrame,
  sampleVideoColorAtNormalizedPoint,
} from './videoEffects';
import { VideoFilterPreset } from './videoFilters';

interface ChromaKeyCanvasOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  chromaKey: ChromaKeyConfig;
  filterPreset?: VideoFilterPreset;
  filterIntensity?: number;
  mirrored?: boolean;
  /** Enables click-to-sample eyedropper directly on the video preview */
  eyedropperActive?: boolean;
  onPickColor?: (hex: string) => void;
  className?: string;
}

export const ChromaKeyCanvasOverlay: React.FC<ChromaKeyCanvasOverlayProps> = ({
  videoRef,
  chromaKey,
  filterPreset,
  filterIntensity = 100,
  mirrored = false,
  eyedropperActive = false,
  onPickColor,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const chromaRef = useRef(chromaKey);
  const filterPresetRef = useRef(filterPreset);
  const filterIntensityRef = useRef(filterIntensity);
  const mirroredRef = useRef(mirrored);
  const [corsBlocked, setCorsBlocked] = useState(false);

  chromaRef.current = chromaKey;
  filterPresetRef.current = filterPreset;
  filterIntensityRef.current = filterIntensity;
  mirroredRef.current = mirrored;

  // Preload custom replacement background image if selected
  useEffect(() => {
    const url =
      chromaKey.backgroundId === 'image' ? chromaKey.backgroundImageUrl || '' : '';
    if (!url) {
      bgImageRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      bgImageRef.current = img;
    };
    img.onerror = () => {
      bgImageRef.current = null;
    };
    img.src = url;
  }, [chromaKey.backgroundId, chromaKey.backgroundImageUrl]);

  useEffect(() => {
    if (!chromaKey.enabled) {
      setCorsBlocked(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const scratch = createChromaScratchBuffers(320, 568);
    if (!ctx || !scratch) return;

    let rafId = 0;
    let active = true;

    const render = () => {
      if (!active) return;
      rafId = window.requestAnimationFrame(render);
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

      const targetW = Math.min(720, video.videoWidth);
      const targetH = Math.round((targetW * video.videoHeight) / video.videoWidth);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ok = drawChromaKeyedVideoFrame(
        ctx,
        video,
        canvas.width,
        canvas.height,
        chromaRef.current,
        scratch,
        {
          filterPreset: filterPresetRef.current,
          filterIntensity: filterIntensityRef.current,
          mirrored: mirroredRef.current,
          bgImage: bgImageRef.current,
          processScale: 0.55,
        }
      );
      if (!ok) {
        setCorsBlocked(true);
        active = false;
        window.cancelAnimationFrame(rafId);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [chromaKey.enabled, videoRef]);

  if (!chromaKey.enabled || corsBlocked) return null;

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!eyedropperActive || !onPickColor || !videoRef.current || !canvasRef.current) return;
    e.stopPropagation();
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    const sampled = sampleVideoColorAtNormalizedPoint(
      videoRef.current,
      nx,
      ny,
      mirroredRef.current
    );
    if (sampled) onPickColor(sampled);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      className={`w-full h-full object-cover ${
        eyedropperActive ? 'cursor-crosshair' : 'pointer-events-none'
      } ${className}`}
    />
  );
};
