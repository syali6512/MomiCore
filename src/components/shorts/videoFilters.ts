import type React from 'react';

export type VideoFilterCategory = 'all' | 'cinema' | 'mood' | 'mono' | 'color';

export interface VideoFilterPreset {
  id: string;
  name: string;
  category: Exclude<VideoFilterCategory, 'all'>;
  shortLabel: string;
  swatchGradient: string;
  /** CSS filter parameters at 100% intensity */
  params: {
    brightness?: number; // neutral 1
    contrast?: number; // neutral 1
    saturate?: number; // neutral 1
    sepia?: number; // neutral 0
    grayscale?: number; // neutral 0
    hueRotate?: number; // neutral 0 (deg)
  };
  /** Optional subtle color glaze composited over the frame at 100% intensity */
  tint?: {
    color: string;
    blendMode: GlobalCompositeOperation;
    opacity: number;
  };
  /** Optional cinema vignette around frame edges at 100% intensity */
  vignetteOpacity?: number;
}

export const VIDEO_FILTER_CATEGORIES: Array<{ id: VideoFilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'cinema', label: 'Cinema' },
  { id: 'mood', label: 'Mood' },
  { id: 'mono', label: 'B&W' },
  { id: 'color', label: 'Color' },
];

export const VIDEO_FILTER_PRESETS: VideoFilterPreset[] = [
  {
    id: 'original',
    name: 'Original',
    shortLabel: 'None',
    category: 'cinema',
    swatchGradient: 'linear-gradient(135deg, #3c3438 0%, #242124 100%)',
    params: {},
  },
  {
    id: 'momi-royal',
    name: 'Momi Royal',
    shortLabel: 'Royal',
    category: 'cinema',
    swatchGradient: 'linear-gradient(135deg, #6d102a 0%, #c88644 55%, #0a4938 100%)',
    params: {
      brightness: 1.03,
      contrast: 1.16,
      saturate: 1.14,
      sepia: 0.14,
    },
    tint: {
      color: 'rgba(138, 22, 54, 0.24)',
      blendMode: 'soft-light',
      opacity: 0.72,
    },
    vignetteOpacity: 0.34,
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour',
    shortLabel: 'Gold',
    category: 'mood',
    swatchGradient: 'linear-gradient(135deg, #f3be72 0%, #c96f2d 60%, #4b1d14 100%)',
    params: {
      brightness: 1.08,
      contrast: 1.08,
      saturate: 1.24,
      sepia: 0.26,
      hueRotate: -6,
    },
    tint: {
      color: 'rgba(238, 168, 86, 0.22)',
      blendMode: 'overlay',
      opacity: 0.65,
    },
    vignetteOpacity: 0.18,
  },
  {
    id: 'emerald-noir',
    name: 'Emerald Noir',
    shortLabel: 'Emerald',
    category: 'mood',
    swatchGradient: 'linear-gradient(135deg, #0d5c46 0%, #062b22 65%, #192626 100%)',
    params: {
      brightness: 0.96,
      contrast: 1.22,
      saturate: 0.88,
      hueRotate: 12,
    },
    tint: {
      color: 'rgba(8, 118, 84, 0.3)',
      blendMode: 'soft-light',
      opacity: 0.8,
    },
    vignetteOpacity: 0.38,
  },
  {
    id: 'velvet-cinema',
    name: 'Velvet Cinema',
    shortLabel: 'Velvet',
    category: 'cinema',
    swatchGradient: 'linear-gradient(135deg, #4b091a 0%, #24101a 50%, #0f161f 100%)',
    params: {
      brightness: 0.97,
      contrast: 1.24,
      saturate: 0.92,
      sepia: 0.1,
    },
    vignetteOpacity: 0.42,
  },
  {
    id: 'copper-fade',
    name: 'Copper Fade',
    shortLabel: 'Copper',
    category: 'mood',
    swatchGradient: 'linear-gradient(135deg, #d89756 0%, #7d4c2c 60%, #2b1a14 100%)',
    params: {
      brightness: 1.07,
      contrast: 0.93,
      saturate: 0.82,
      sepia: 0.36,
    },
    vignetteOpacity: 0.22,
  },
  {
    id: 'vivid-pop',
    name: 'Vivid Pop',
    shortLabel: 'Vivid',
    category: 'color',
    swatchGradient: 'linear-gradient(135deg, #ff5e7d 0%, #f5b642 50%, #10b981 100%)',
    params: {
      brightness: 1.05,
      contrast: 1.15,
      saturate: 1.48,
    },
  },
  {
    id: 'neon-pulse',
    name: 'Neon Pulse',
    shortLabel: 'Neon',
    category: 'color',
    swatchGradient: 'linear-gradient(135deg, #f43f5e 0%, #8b5cf6 52%, #06b6d4 100%)',
    params: {
      brightness: 1.04,
      contrast: 1.2,
      saturate: 1.45,
      hueRotate: -24,
    },
    tint: {
      color: 'rgba(139, 92, 246, 0.18)',
      blendMode: 'screen',
      opacity: 0.6,
    },
  },
  {
    id: 'midnight-cool',
    name: 'Midnight',
    shortLabel: 'Night',
    category: 'mood',
    swatchGradient: 'linear-gradient(135deg, #3b82f6 0%, #1e293b 55%, #090d16 100%)',
    params: {
      brightness: 0.92,
      contrast: 1.18,
      saturate: 0.86,
      hueRotate: 18,
    },
    tint: {
      color: 'rgba(30, 64, 175, 0.24)',
      blendMode: 'multiply',
      opacity: 0.72,
    },
    vignetteOpacity: 0.36,
  },
  {
    id: 'super-8',
    name: 'Super 8',
    shortLabel: 'Film',
    category: 'cinema',
    swatchGradient: 'linear-gradient(135deg, #d6b68a 0%, #9b7048 55%, #3c291b 100%)',
    params: {
      brightness: 1.04,
      contrast: 1.06,
      saturate: 0.76,
      sepia: 0.44,
    },
    vignetteOpacity: 0.44,
  },
  {
    id: 'silver-mono',
    name: 'Silver Mono',
    shortLabel: 'Mono',
    category: 'mono',
    swatchGradient: 'linear-gradient(135deg, #f3f4f6 0%, #6b7280 52%, #111827 100%)',
    params: {
      brightness: 1.02,
      contrast: 1.24,
      grayscale: 1,
    },
    vignetteOpacity: 0.28,
  },
  {
    id: 'soft-noir',
    name: 'Soft Noir',
    shortLabel: 'Noir',
    category: 'mono',
    swatchGradient: 'linear-gradient(135deg, #9ca3af 0%, #374151 50%, #030712 100%)',
    params: {
      brightness: 0.94,
      contrast: 1.4,
      grayscale: 1,
    },
    vignetteOpacity: 0.48,
  },
];

export function getFilterById(id: string): VideoFilterPreset {
  return VIDEO_FILTER_PRESETS.find(f => f.id === id) || VIDEO_FILTER_PRESETS[0];
}

function lerp(neutral: number, target: number | undefined, t: number): number {
  if (target === undefined) return neutral;
  return neutral + (target - neutral) * t;
}

/**
 * Returns a CSS / CanvasRenderingContext2D `filter` string scaled smoothly by intensity (0..100).
 */
export function buildCssFilterString(filter: VideoFilterPreset, intensity: number): string {
  const t = Math.max(0, Math.min(1, intensity / 100));
  if (filter.id === 'original' || t <= 0.001) return 'none';

  const parts: string[] = [];
  const brightness = lerp(1, filter.params.brightness, t);
  const contrast = lerp(1, filter.params.contrast, t);
  const saturate = lerp(1, filter.params.saturate, t);
  const sepia = lerp(0, filter.params.sepia, t);
  const grayscale = lerp(0, filter.params.grayscale, t);
  const hueRotate = lerp(0, filter.params.hueRotate, t);

  if (Math.abs(brightness - 1) > 0.005) parts.push(`brightness(${brightness.toFixed(3)})`);
  if (Math.abs(contrast - 1) > 0.005) parts.push(`contrast(${contrast.toFixed(3)})`);
  if (Math.abs(saturate - 1) > 0.005) parts.push(`saturate(${saturate.toFixed(3)})`);
  if (sepia > 0.005) parts.push(`sepia(${sepia.toFixed(3)})`);
  if (grayscale > 0.005) parts.push(`grayscale(${grayscale.toFixed(3)})`);
  if (Math.abs(hueRotate) > 0.2) parts.push(`hue-rotate(${hueRotate.toFixed(1)}deg)`);

  return parts.length > 0 ? parts.join(' ') : 'none';
}

/**
 * Draws a video frame with cover-fit cropping, mirroring, real-time CSS filter,
 * optional color glaze, and cinema vignette so live preview matches recorded output 1:1.
 */
export function drawFilteredFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  destW: number,
  destH: number,
  filter: VideoFilterPreset,
  intensity: number,
  mirrored: boolean,
  bypassFilter = false
): void {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || !destW || !destH) return;

  const srcAspect = vw / vh;
  const destAspect = destW / destH;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (srcAspect > destAspect) {
    sw = vh * destAspect;
    sx = (vw - sw) / 2;
  } else if (srcAspect < destAspect) {
    sh = vw / destAspect;
    sy = (vh - sh) / 2;
  }

  const effectiveIntensity = bypassFilter ? 0 : Math.max(0, Math.min(100, intensity));
  const t = effectiveIntensity / 100;

  ctx.save();
  ctx.filter = bypassFilter ? 'none' : buildCssFilterString(filter, effectiveIntensity);

  if (mirrored) {
    ctx.translate(destW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, destW, destH);
  ctx.restore();

  // Reset filter before compositing glaze & vignette
  ctx.filter = 'none';

  if (!bypassFilter && filter.tint && t > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = filter.tint.blendMode;
    ctx.globalAlpha = filter.tint.opacity * t;
    ctx.fillStyle = filter.tint.color;
    ctx.fillRect(0, 0, destW, destH);
    ctx.restore();
  }

  if (!bypassFilter && filter.vignetteOpacity && t > 0.01) {
    const outerRadius = Math.hypot(destW, destH) * 0.56;
    const grad = ctx.createRadialGradient(
      destW / 2,
      destH / 2,
      Math.min(destW, destH) * 0.28,
      destW / 2,
      destH / 2,
      outerRadius
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${(filter.vignetteOpacity * t).toFixed(3)})`);
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, destW, destH);
    ctx.restore();
  }
}

export function pickSupportedRecorderMimeType(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'webm' };
  }
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
  ];
  for (const cand of candidates) {
    if (MediaRecorder.isTypeSupported(cand.mimeType)) {
      return cand;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export interface AppliedVideoFilter {
  preset: VideoFilterPreset;
  intensity: number;
  cssFilter: string;
}

const FILTER_HASH_RE = /mc_filter=([a-z0-9-]+)(?:&i=(\d{1,3}))?/i;

/**
 * Encodes a chosen cinematic filter preset and intensity into a URL hash fragment.
 * HTTP servers ignore URL hash fragments so Supabase Storage serves the video unchanged,
 * while MomiCore players read it back to apply the exact color grade live.
 */
export function appendFilterToMediaUrl(
  url: string,
  filterId?: string,
  intensity = 100
): string {
  const cleanUrl = (url || '').split('#')[0];
  if (!cleanUrl || !filterId || filterId === 'original') return cleanUrl;
  const clamped = Math.max(0, Math.min(100, Math.round(intensity)));
  if (clamped <= 0) return cleanUrl;
  return `${cleanUrl}#mc_filter=${encodeURIComponent(filterId)}&i=${clamped}`;
}

export function parseFilterFromMediaUrl(url?: string | null): AppliedVideoFilter | null {
  if (!url || typeof url !== 'string') return null;
  const hashIdx = url.indexOf('#');
  if (hashIdx < 0) return null;
  const match = FILTER_HASH_RE.exec(url.slice(hashIdx + 1));
  if (!match) return null;
  const preset = VIDEO_FILTER_PRESETS.find(p => p.id === match[1]);
  if (!preset || preset.id === 'original') return null;
  const intensity = match[2] ? Math.max(0, Math.min(100, Number(match[2]))) : 100;
  if (intensity <= 0) return null;
  return {
    preset,
    intensity,
    cssFilter: buildCssFilterString(preset, intensity),
  };
}

export function getFilterOverlayProps(
  preset: VideoFilterPreset,
  intensity: number
): {
  tintStyle?: React.CSSProperties;
  vignetteStyle?: React.CSSProperties;
} {
  const t = Math.max(0, Math.min(1, intensity / 100));
  if (preset.id === 'original' || t <= 0.01) return {};
  return {
    tintStyle: preset.tint
      ? {
          backgroundColor: preset.tint.color,
          mixBlendMode: preset.tint.blendMode as React.CSSProperties['mixBlendMode'],
          opacity: preset.tint.opacity * t,
        }
      : undefined,
    vignetteStyle: preset.vignetteOpacity
      ? {
          background: `radial-gradient(circle at center, transparent 44%, rgba(0,0,0,${(
            preset.vignetteOpacity * t
          ).toFixed(3)}) 100%)`,
        }
      : undefined,
  };
}

