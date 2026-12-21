import { VideoFilterPreset, buildCssFilterString, getFilterById } from './videoFilters';

export interface BeautyAdjustments {
  smooth: number; // 0..100 skin softening blend
  brighten: number; // 0..100 exposure lift
  glow: number; // 0..100 soft radiance bloom
  warmth: number; // -50..50 cool to warm golden skin tone
  rosy: number; // 0..100 subtle rosy tint
  clarity: number; // -50..50 soft to crisp contrast
}

export const DEFAULT_BEAUTY_ADJUSTMENTS: BeautyAdjustments = {
  smooth: 32,
  brighten: 14,
  glow: 20,
  warmth: 8,
  rosy: 12,
  clarity: 6,
};

export const ZERO_BEAUTY_ADJUSTMENTS: BeautyAdjustments = {
  smooth: 0,
  brighten: 0,
  glow: 0,
  warmth: 0,
  rosy: 0,
  clarity: 0,
};

export interface BeautyPreset {
  id: string;
  name: string;
  swatch: string;
  values: BeautyAdjustments;
}

export const BEAUTY_PRESETS: BeautyPreset[] = [
  {
    id: 'none',
    name: 'Original',
    swatch: 'linear-gradient(135deg,#3d363a,#232024)',
    values: ZERO_BEAUTY_ADJUSTMENTS,
  },
  {
    id: 'natural',
    name: 'Natural',
    swatch: 'linear-gradient(135deg,#f5d6c3,#d6a283)',
    values: DEFAULT_BEAUTY_ADJUSTMENTS,
  },
  {
    id: 'soft-glam',
    name: 'Soft Glam',
    swatch: 'linear-gradient(135deg,#f7c8cf,#d89756)',
    values: {
      smooth: 56,
      brighten: 22,
      glow: 36,
      warmth: 12,
      rosy: 28,
      clarity: 12,
    },
  },
  {
    id: 'golden-skin',
    name: 'Golden',
    swatch: 'linear-gradient(135deg,#f4c77b,#b86c2d)',
    values: {
      smooth: 42,
      brighten: 16,
      glow: 30,
      warmth: 32,
      rosy: 10,
      clarity: 10,
    },
  },
  {
    id: 'porcelain',
    name: 'Porcelain',
    swatch: 'linear-gradient(135deg,#f8eef0,#d8b8c4)',
    values: {
      smooth: 64,
      brighten: 34,
      glow: 26,
      warmth: -8,
      rosy: 18,
      clarity: -6,
    },
  },
  {
    id: 'clean-glow',
    name: 'Clean Glow',
    swatch: 'linear-gradient(135deg,#d9f3e7,#10b981)',
    values: {
      smooth: 38,
      brighten: 28,
      glow: 44,
      warmth: 4,
      rosy: 6,
      clarity: 18,
    },
  },
];

function combineBeautyAndFilterCss(
  filter: VideoFilterPreset,
  filterIntensity: number,
  beauty: BeautyAdjustments
): string {
  const base = buildCssFilterString(filter, filterIntensity);
  const parts: string[] = base !== 'none' ? [base] : [];

  const brightFactor = 1 + (beauty.brighten / 100) * 0.24;
  const contrastFactor = 1 + (beauty.clarity / 100) * 0.34;
  const warmthSepia = beauty.warmth > 0 ? (beauty.warmth / 50) * 0.2 : 0;
  const warmthHue = beauty.warmth > 0 ? -(beauty.warmth / 50) * 6 : -(beauty.warmth / 50) * 10;
  const saturateFactor = 1 + (beauty.rosy / 100) * 0.14;

  if (Math.abs(brightFactor - 1) > 0.005) parts.push(`brightness(${brightFactor.toFixed(3)})`);
  if (Math.abs(contrastFactor - 1) > 0.005) parts.push(`contrast(${contrastFactor.toFixed(3)})`);
  if (Math.abs(saturateFactor - 1) > 0.005) parts.push(`saturate(${saturateFactor.toFixed(3)})`);
  if (warmthSepia > 0.005) parts.push(`sepia(${warmthSepia.toFixed(3)})`);
  if (Math.abs(warmthHue) > 0.2) parts.push(`hue-rotate(${warmthHue.toFixed(1)}deg)`);

  return parts.length > 0 ? parts.join(' ') : 'none';
}

export type ImageDrawSource = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;

function getSourceDims(source: ImageDrawSource): { w: number; h: number } {
  if (source instanceof HTMLVideoElement) {
    return { w: source.videoWidth, h: source.videoHeight };
  }
  if (source instanceof HTMLImageElement) {
    return { w: source.naturalWidth || source.width, h: source.naturalHeight || source.height };
  }
  return { w: source.width, h: source.height };
}

/**
 * Draws a live camera frame or still photo onto a canvas with natural Beauty enhancements
 * (skin smoothing, soft glow bloom, brighten, warmth, rosy tint) plus cinematic color grading.
 */
export function drawBeautyFilteredImage(
  ctx: CanvasRenderingContext2D,
  source: ImageDrawSource,
  destW: number,
  destH: number,
  filter: VideoFilterPreset,
  filterIntensity: number,
  beauty: BeautyAdjustments,
  options: {
    mirrored?: boolean;
    coverFit?: boolean;
    bypass?: boolean;
  } = {}
): void {
  const { w: swRaw, h: shRaw } = getSourceDims(source);
  if (!swRaw || !shRaw || !destW || !destH) return;

  const { mirrored = false, coverFit = true, bypass = false } = options;

  let sx = 0;
  let sy = 0;
  let sw = swRaw;
  let sh = shRaw;

  if (coverFit) {
    const srcAspect = swRaw / shRaw;
    const destAspect = destW / destH;
    if (srcAspect > destAspect) {
      sw = shRaw * destAspect;
      sx = (swRaw - sw) / 2;
    } else if (srcAspect < destAspect) {
      sh = swRaw / destAspect;
      sy = (shRaw - sh) / 2;
    }
  }

  const drawSource = (filterCss: string, alpha = 1, composite: GlobalCompositeOperation = 'source-over') => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = composite;
    ctx.filter = filterCss;
    if (mirrored) {
      ctx.translate(destW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, destW, destH);
    ctx.restore();
  };

  ctx.clearRect(0, 0, destW, destH);

  if (bypass) {
    drawSource('none', 1, 'source-over');
    return;
  }

  const combinedCss = combineBeautyAndFilterCss(filter, filterIntensity, beauty);
  drawSource(combinedCss, 1, 'source-over');

  // 1. Skin smoothing soft blur blend (keeps sharp facial edges underneath)
  if (beauty.smooth > 1) {
    const blurPx = Math.max(1.2, (Math.min(destW, destH) / 420) * (beauty.smooth / 100) * 6.5);
    const smoothAlpha = Math.min(0.46, (beauty.smooth / 100) * 0.44);
    const smoothFilter =
      combinedCss === 'none'
        ? `blur(${blurPx.toFixed(1)}px)`
        : `${combinedCss} blur(${blurPx.toFixed(1)}px)`;
    drawSource(smoothFilter, smoothAlpha, 'source-over');
  }

  // 2. Highlight Glow / Soft Beauty Bloom
  if (beauty.glow > 1) {
    const glowBlur = Math.max(2.5, (Math.min(destW, destH) / 360) * (beauty.glow / 100) * 14);
    const glowAlpha = Math.min(0.28, (beauty.glow / 100) * 0.24);
    drawSource(`brightness(1.18) saturate(1.08) blur(${glowBlur.toFixed(1)}px)`, glowAlpha, 'screen');
  }

  ctx.filter = 'none';

  // 3. Subtle rosy cheek radiance glaze
  if (beauty.rosy > 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = Math.min(0.28, (beauty.rosy / 100) * 0.25);
    ctx.fillStyle = 'rgba(255, 162, 178, 1)';
    ctx.fillRect(0, 0, destW, destH);
    ctx.restore();
  }

  // 4. Subtle cool tint when warmth is negative
  if (beauty.warmth < -2) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = Math.min(0.2, (Math.abs(beauty.warmth) / 50) * 0.18);
    ctx.fillStyle = 'rgba(148, 198, 255, 1)';
    ctx.fillRect(0, 0, destW, destH);
    ctx.restore();
  }

  // 5. Cinematic filter tint glaze
  const t = Math.max(0, Math.min(1, filterIntensity / 100));
  if (filter.tint && t > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = filter.tint.blendMode;
    ctx.globalAlpha = filter.tint.opacity * t;
    ctx.fillStyle = filter.tint.color;
    ctx.fillRect(0, 0, destW, destH);
    ctx.restore();
  }

  // 6. Cinema vignette
  if (filter.vignetteOpacity && t > 0.01) {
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

export async function renderBeautySourceToFile(
  source: ImageDrawSource,
  options: {
    filterId: string;
    filterIntensity: number;
    beauty: BeautyAdjustments;
    mirrored?: boolean;
    maxDimension?: number;
    coverAspect?: number;
    fileNamePrefix?: string;
  }
): Promise<File> {
  const { w: rawW, h: rawH } = getSourceDims(source);
  if (!rawW || !rawH) throw new Error('Image is not ready yet.');

  const maxDim = options.maxDimension || 1600;
  let targetW = rawW;
  let targetH = rawH;

  if (options.coverAspect) {
    targetW = Math.min(maxDim, rawW);
    targetH = Math.round(targetW / options.coverAspect);
    if (targetH > maxDim) {
      targetH = maxDim;
      targetW = Math.round(targetH * options.coverAspect);
    }
  } else if (Math.max(targetW, targetH) > maxDim) {
    const scale = maxDim / Math.max(targetW, targetH);
    targetW = Math.round(targetW * scale);
    targetH = Math.round(targetH * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable on this device.');

  const filter = getFilterById(options.filterId);
  drawBeautyFilteredImage(
    ctx,
    source,
    canvas.width,
    canvas.height,
    filter,
    options.filterIntensity,
    options.beauty,
    {
      mirrored: Boolean(options.mirrored),
      coverFit: Boolean(options.coverAspect),
      bypass: false,
    }
  );

  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(b => resolve(b), 'image/jpeg', 0.92)
  );
  if (!blob) throw new Error('Could not export processed photo.');

  const prefix = options.fileNamePrefix || 'momicore_beauty';
  return new File([blob], `${prefix}_${Date.now()}.jpg`, { type: 'image/jpeg' });
}

export async function bakeFilterIntoImageFile(
  file: File,
  filterId: string,
  filterIntensity: number,
  beauty: BeautyAdjustments = ZERO_BEAUTY_ADJUSTMENTS
): Promise<File> {
  if (
    filterId === 'original' &&
    beauty.smooth === 0 &&
    beauty.brighten === 0 &&
    beauty.glow === 0 &&
    beauty.warmth === 0 &&
    beauty.rosy === 0 &&
    beauty.clarity === 0
  ) {
    return file;
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image for filtering.'));
      el.src = url;
    });
    return await renderBeautySourceToFile(img, {
      filterId,
      filterIntensity,
      beauty,
      maxDimension: 1800,
      fileNamePrefix: 'momicore_graded',
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
