import {
  VideoFilterPreset,
  drawFilteredFrame,
  getFilterById,
  pickSupportedRecorderMimeType,
} from './videoFilters';

export type SlowMoSpeed = 1 | 0.75 | 0.5 | 0.25;

export interface SlowMoPreset {
  speed: SlowMoSpeed;
  label: string;
  shortLabel: string;
  hint: string;
}

export const SLOW_MO_PRESETS: SlowMoPreset[] = [
  { speed: 1, label: 'Normal', shortLabel: '1x', hint: 'Original speed' },
  { speed: 0.75, label: 'Smooth', shortLabel: '0.75x', hint: 'Subtle cinematic drift' },
  { speed: 0.5, label: 'Slow-Mo', shortLabel: '0.5x', hint: 'Classic half-speed' },
  { speed: 0.25, label: 'Ultra Slow', shortLabel: '0.25x', hint: 'Dramatic quarter-speed' },
];

export type ChromaBgId =
  | 'royal'
  | 'emerald'
  | 'midnight'
  | 'sunset'
  | 'dark'
  | 'solid'
  | 'image';

export interface ChromaBackgroundPreset {
  id: ChromaBgId;
  label: string;
  css: string;
  stops?: [string, string, string];
}

export const CHROMA_BACKGROUND_PRESETS: ChromaBackgroundPreset[] = [
  {
    id: 'royal',
    label: 'Momi Royal',
    css: 'linear-gradient(150deg, #470819 0%, #1d0914 52%, #063326 100%)',
    stops: ['#470819', '#1d0914', '#063326'],
  },
  {
    id: 'emerald',
    label: 'Emerald',
    css: 'linear-gradient(160deg, #064e3b 0%, #052e23 55%, #0a1412 100%)',
    stops: ['#064e3b', '#052e23', '#0a1412'],
  },
  {
    id: 'midnight',
    label: 'Midnight',
    css: 'linear-gradient(160deg, #1e1b4b 0%, #0f172a 55%, #020617 100%)',
    stops: ['#1e1b4b', '#0f172a', '#020617'],
  },
  {
    id: 'sunset',
    label: 'Sunset',
    css: 'linear-gradient(160deg, #9a3412 0%, #701a37 52%, #1e0b16 100%)',
    stops: ['#9a3412', '#701a37', '#1e0b16'],
  },
  {
    id: 'dark',
    label: 'Dark Stage',
    css: 'linear-gradient(180deg, #18181b 0%, #09090b 65%, #000000 100%)',
    stops: ['#18181b', '#09090b', '#000000'],
  },
];

export const CHROMA_KEY_COLOR_PRESETS: Array<{ hex: string; label: string }> = [
  { hex: '#00ff00', label: 'Green' },
  { hex: '#00c853', label: 'Soft Green' },
  { hex: '#0055ff', label: 'Blue' },
  { hex: '#0a0a0a', label: 'Black' },
];

export interface ChromaKeyConfig {
  enabled: boolean;
  keyColor: string;
  /** 0.08 – 0.70 (higher removes wider color range) */
  similarity: number;
  /** 0.02 – 0.35 (soft feathering around subject edges) */
  smoothness: number;
  /** 0 – 1 (removes green/blue halo spill on edges) */
  spillSuppression: number;
  backgroundId: ChromaBgId;
  backgroundColor: string;
  backgroundImageUrl?: string;
}

export const DEFAULT_CHROMA_KEY: ChromaKeyConfig = {
  enabled: false,
  keyColor: '#00ff00',
  similarity: 0.34,
  smoothness: 0.12,
  spillSuppression: 0.45,
  backgroundId: 'royal',
  backgroundColor: '#063326',
};

export interface VideoEffectsState {
  speed: SlowMoSpeed;
  chromaKey: ChromaKeyConfig;
}

export const DEFAULT_VIDEO_EFFECTS: VideoEffectsState = {
  speed: 1,
  chromaKey: DEFAULT_CHROMA_KEY,
};

export function normalizeSlowMoSpeed(val: unknown): SlowMoSpeed {
  const num = Number(val);
  if (num === 0.25 || num === 0.5 || num === 0.75 || num === 1) return num;
  return 1;
}

export function formatSpeedLabel(speed: SlowMoSpeed): string {
  if (speed === 1) return '1x';
  return `${speed}x`;
}

export function cycleSlowMoSpeed(current: SlowMoSpeed): SlowMoSpeed {
  if (current === 1) return 0.5;
  if (current === 0.5) return 0.25;
  return 1;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '').replace(/[^0-9a-f]/gi, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map(ch => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 255, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Converts RGB (0..255) to normalized YCbCr chroma coordinates (Cb, Cr in ~0..1)
 * which separates lighting brightness from hue for accurate green/blue-screen keying.
 */
export function rgbToYCbCr(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const y = 0.299 * rn + 0.587 * gn + 0.114 * bn;
  const cb = 0.5 - 0.168736 * rn - 0.331264 * gn + 0.5 * bn;
  const cr = 0.5 + 0.5 * rn - 0.418688 * gn - 0.081312 * bn;
  return [y, cb, cr];
}

/**
 * Computes matte alpha (0 = fully keyed out, 1 = fully opaque) for a single pixel.
 * Exported for unit testing and reuse.
 */
export function computeChromaAlpha(
  r: number,
  g: number,
  b: number,
  keyR: number,
  keyG: number,
  keyB: number,
  similarity: number,
  smoothness: number
): number {
  const [y, cb, cr] = rgbToYCbCr(r, g, b);
  const [ky, kcb, kcr] = rgbToYCbCr(keyR, keyG, keyB);

  // Dark / black key relies mostly on luminance; green/blue keys emphasize chroma plane
  const isNearBlack = ky < 0.14;
  const dCb = cb - kcb;
  const dCr = cr - kcr;
  const dY = y - ky;
  const dist = isNearBlack
    ? Math.sqrt(dY * dY * 1.1 + dCb * dCb * 0.45 + dCr * dCr * 0.45)
    : Math.sqrt(dCb * dCb + dCr * dCr + dY * dY * 0.08);

  const sim = Math.max(0.02, Math.min(0.85, similarity));
  const soft = Math.max(0.01, Math.min(0.4, smoothness));
  if (dist <= sim) return 0;
  if (dist >= sim + soft) return 1;
  const t = (dist - sim) / soft;
  // Smoothstep for natural edges
  return t * t * (3 - 2 * t);
}

/**
 * Applies real-time YCbCr chroma keying + edge despill directly to an ImageData buffer in-place.
 */
export function applyChromaKeyToImageData(
  imageData: ImageData,
  config: ChromaKeyConfig
): void {
  if (!config.enabled) return;
  const data = imageData.data;
  const [keyR, keyG, keyB] = hexToRgb(config.keyColor);
  const [ky, kcb, kcr] = rgbToYCbCr(keyR, keyG, keyB);
  const isNearBlack = ky < 0.14;
  const isGreenDominant = keyG >= keyR && keyG >= keyB && !isNearBlack;
  const isBlueDominant = keyB > keyR && keyB > keyG && !isNearBlack;

  const sim = Math.max(0.02, Math.min(0.85, config.similarity));
  const soft = Math.max(0.01, Math.min(0.4, config.smoothness));
  const simPlusSoft = sim + soft;
  const spill = Math.max(0, Math.min(1, config.spillSuppression));

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const y = 0.299 * rn + 0.587 * gn + 0.114 * bn;
    const cb = 0.5 - 0.168736 * rn - 0.331264 * gn + 0.5 * bn;
    const cr = 0.5 + 0.5 * rn - 0.418688 * gn - 0.081312 * bn;

    const dCb = cb - kcb;
    const dCr = cr - kcr;
    const dY = y - ky;
    const dist = isNearBlack
      ? Math.sqrt(dY * dY * 1.1 + dCb * dCb * 0.45 + dCr * dCr * 0.45)
      : Math.sqrt(dCb * dCb + dCr * dCr + dY * dY * 0.08);

    if (dist <= sim) {
      data[i + 3] = 0;
      continue;
    }

    if (dist < simPlusSoft) {
      const t = (dist - sim) / soft;
      const smooth = t * t * (3 - 2 * t);
      data[i + 3] = Math.round(data[i + 3] * smooth);
    }

    // Despill suppresses colored green/blue screen bounce on hair/shoulders
    if (spill > 0.01) {
      const edgeWeight = dist < simPlusSoft + 0.12 ? 1 : 0.45;
      const strength = spill * edgeWeight;
      if (isGreenDominant) {
        const limit = (r + b) * 0.5 + 8;
        if (g > limit) {
          data[i + 1] = Math.round(g - (g - limit) * strength);
        }
      } else if (isBlueDominant) {
        const limit = (r + g) * 0.5 + 8;
        if (b > limit) {
          data[i + 2] = Math.round(b - (b - limit) * strength);
        }
      }
    }
  }
}

export function drawChromaBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: ChromaKeyConfig,
  bgImage?: HTMLImageElement | null
): void {
  if (config.backgroundId === 'image' && bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    const srcAspect = bgImage.naturalWidth / bgImage.naturalHeight;
    const destAspect = w / h;
    let sx = 0;
    let sy = 0;
    let sw = bgImage.naturalWidth;
    let sh = bgImage.naturalHeight;
    if (srcAspect > destAspect) {
      sw = bgImage.naturalHeight * destAspect;
      sx = (bgImage.naturalWidth - sw) / 2;
    } else if (srcAspect < destAspect) {
      sh = bgImage.naturalWidth / destAspect;
      sy = (bgImage.naturalHeight - sh) / 2;
    }
    ctx.drawImage(bgImage, sx, sy, sw, sh, 0, 0, w, h);
    return;
  }

  if (config.backgroundId === 'solid') {
    ctx.fillStyle = config.backgroundColor || '#063326';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  const preset =
    CHROMA_BACKGROUND_PRESETS.find(p => p.id === config.backgroundId) ||
    CHROMA_BACKGROUND_PRESETS[0];
  const stops = preset.stops || ['#470819', '#1d0914', '#063326'];
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, stops[0]);
  grad.addColorStop(0.52, stops[1]);
  grad.addColorStop(1, stops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

/**
 * Reusable buffer helper to draw a keyed video or image frame onto a destination canvas
 * over the configured replacement background.
 */
export interface ChromaScratchBuffers {
  workCanvas: HTMLCanvasElement;
  workCtx: CanvasRenderingContext2D;
}

export function createChromaScratchBuffers(width = 360, height = 640): ChromaScratchBuffers | null {
  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) return null;
  return { workCanvas, workCtx };
}

export function drawChromaKeyedVideoFrame(
  destCtx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  destW: number,
  destH: number,
  chroma: ChromaKeyConfig,
  scratch: ChromaScratchBuffers,
  opts?: {
    filterPreset?: VideoFilterPreset;
    filterIntensity?: number;
    mirrored?: boolean;
    bypassFilter?: boolean;
    bgImage?: HTMLImageElement | null;
    /** Lower values (e.g. 0.5) trade slight edge softness for silky-smooth mobile 60fps */
    processScale?: number;
  }
): boolean {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || !destW || !destH) return false;

  const filterPreset = opts?.filterPreset || getFilterById('original');
  const filterIntensity = opts?.filterIntensity ?? 100;
  const mirrored = Boolean(opts?.mirrored);
  const bypass = Boolean(opts?.bypassFilter);

  if (!chroma.enabled) {
    drawFilteredFrame(
      destCtx,
      video,
      destW,
      destH,
      filterPreset,
      filterIntensity,
      mirrored,
      bypass
    );
    return true;
  }

  const scale = Math.max(0.25, Math.min(1, opts?.processScale ?? 0.6));
  const workW = Math.max(120, Math.round(destW * scale));
  const workH = Math.max(120, Math.round(destH * scale));

  if (scratch.workCanvas.width !== workW || scratch.workCanvas.height !== workH) {
    scratch.workCanvas.width = workW;
    scratch.workCanvas.height = workH;
  }

  // Draw source frame into work canvas (cover-fit + filter + mirror)
  scratch.workCtx.clearRect(0, 0, workW, workH);
  drawFilteredFrame(
    scratch.workCtx,
    video,
    workW,
    workH,
    filterPreset,
    filterIntensity,
    mirrored,
    bypass
  );

  try {
    const imgData = scratch.workCtx.getImageData(0, 0, workW, workH);
    applyChromaKeyToImageData(imgData, chroma);
    scratch.workCtx.putImageData(imgData, 0, 0);
  } catch {
    // CORS-tainted remote video — signal caller to fall back cleanly
    return false;
  }

  // Composite replacement background + keyed foreground onto visible/recorded canvas
  destCtx.save();
  destCtx.clearRect(0, 0, destW, destH);
  drawChromaBackground(destCtx, destW, destH, chroma, opts?.bgImage);
  destCtx.drawImage(scratch.workCanvas, 0, 0, workW, workH, 0, 0, destW, destH);
  destCtx.restore();
  return true;
}

/**
 * Samples the RGB hex color directly from a video frame at normalized (0..1) coordinates.
 */
export function sampleVideoColorAtNormalizedPoint(
  video: HTMLVideoElement,
  normX: number,
  normY: number,
  mirrored = false
): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 64;
  sampleCanvas.height = 64;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const px = Math.max(0, Math.min(1, mirrored ? 1 - normX : normX)) * (vw - 1);
  const py = Math.max(0, Math.min(1, normY)) * (vh - 1);
  try {
    ctx.drawImage(video, px, py, 1, 1, 0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return rgbToHex(r, g, b);
  } catch {
    return null;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Bakes Chroma Key + replacement background directly into an uploaded image file (for Vibes/Shorts photos).
 */
export async function bakeChromaKeyIntoImageFile(
  file: File,
  chroma: ChromaKeyConfig
): Promise<File> {
  if (!chroma.enabled) return file;
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    if (!img) return file;
    const bgImg =
      chroma.backgroundId === 'image' && chroma.backgroundImageUrl
        ? await loadImageElement(chroma.backgroundImageUrl)
        : null;

    const maxSide = 1440;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const workCanvas = document.createElement('canvas');
    workCanvas.width = w;
    workCanvas.height = h;
    const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!workCtx) return file;
    workCtx.drawImage(img, 0, 0, w, h);
    const imgData = workCtx.getImageData(0, 0, w, h);
    applyChromaKeyToImageData(imgData, chroma);
    workCtx.putImageData(imgData, 0, 0);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return file;
    drawChromaBackground(outCtx, w, h, chroma, bgImg);
    outCtx.drawImage(workCanvas, 0, 0);

    const blob: Blob | null = await new Promise(res =>
      outCanvas.toBlob(res, 'image/jpeg', 0.92)
    );
    if (!blob) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'momicore_chroma';
    return new File([blob], `${baseName}_fx.jpg`, { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Bakes Slow-Mo playback speed, optional color filter, and Chroma Key + custom background
 * directly into a real downloadable/uploadable video File using Canvas + MediaRecorder.
 */
export async function renderVideoWithEffectsToFile(
  file: File,
  opts: {
    speed: SlowMoSpeed;
    chromaKey: ChromaKeyConfig;
    filterId?: string;
    filterIntensity?: number;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  }
): Promise<File> {
  const { speed, chromaKey, filterId = 'original', filterIntensity = 100, onProgress, signal } =
    opts;
  if (speed === 1 && !chromaKey.enabled && filterId === 'original') {
    return file;
  }

  const videoUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('Could not decode video for effects processing.'));
      };
      const cleanup = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onErr);
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onErr);
      video.load();
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    // Cap max baked output size so processing stays fast on phones
    const maxEdge = 720;
    const vw = video.videoWidth || 720;
    const vh = video.videoHeight || 1280;
    const scale = Math.min(1, maxEdge / Math.max(vw, vh));
    const outW = Math.max(2, Math.round((vw * scale) / 2) * 2);
    const outH = Math.max(2, Math.round((vh * scale) / 2) * 2);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    const scratch = createChromaScratchBuffers(Math.round(outW * 0.7), Math.round(outH * 0.7));
    if (!outCtx || !scratch) {
      throw new Error('Canvas rendering is unavailable in this browser.');
    }

    const bgImg =
      chromaKey.enabled && chromaKey.backgroundId === 'image' && chromaKey.backgroundImageUrl
        ? await loadImageElement(chromaKey.backgroundImageUrl)
        : null;

    const filterPreset = getFilterById(filterId);
    const { mimeType, ext } = pickSupportedRecorderMimeType();
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Your browser does not support video effects export.');
    }

    const stream = outCanvas.captureStream(30);
    const chunks: Blob[] = [];
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_800_000 })
      : new MediaRecorder(stream);

    recorder.ondataavailable = ev => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const type = recorder.mimeType || mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm');
        const blob = new Blob(chunks, { type });
        if (blob.size === 0) reject(new Error('Exported video was empty.'));
        else resolve(blob);
      };
      recorder.onerror = () => reject(new Error('Failed while recording video effects.'));
    });

    video.currentTime = 0;
    video.playbackRate = speed;
    recorder.start(200);
    await video.play();

    let cancelled = false;
    let rafId = 0;
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        cancelled = true;
        window.cancelAnimationFrame(rafId);
        video.pause();
        reject(new Error('Effects baking cancelled.'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const finish = () => {
        signal?.removeEventListener('abort', onAbort);
        window.cancelAnimationFrame(rafId);
        video.removeEventListener('ended', finish);
        resolve();
      };
      video.addEventListener('ended', finish);

      const step = () => {
        if (cancelled) return;
        if (video.readyState >= 2) {
          drawChromaKeyedVideoFrame(outCtx, video, outW, outH, chromaKey, scratch, {
            filterPreset,
            filterIntensity,
            bgImage: bgImg,
            processScale: 0.72,
          });
        }
        onProgress?.(Math.min(98, Math.round((video.currentTime / duration) * 100)));
        if (video.ended) {
          finish();
          return;
        }
        rafId = window.requestAnimationFrame(step);
      };
      rafId = window.requestAnimationFrame(step);
    });

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await donePromise;
    onProgress?.(100);
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'momicore_fx';
    return new File([blob], `${baseName}_fx.${ext}`, {
      type: blob.type || (ext === 'mp4' ? 'video/mp4' : 'video/webm'),
    });
  } finally {
    video.pause();
    video.src = '';
    URL.revokeObjectURL(videoUrl);
  }
}

/**
 * Encodes Slow-Mo speed and Chroma Key config into URL hash params while keeping
 * any existing `mc_filter=...` parameter intact.
 * HTTP servers ignore hash fragments so Supabase serves the file cleanly without DB migrations.
 */
export function appendEffectsToMediaUrl(
  url: string,
  effects: { speed?: SlowMoSpeed; chromaKey?: ChromaKeyConfig }
): string {
  const hashIdx = (url || '').indexOf('#');
  const baseUrl = hashIdx >= 0 ? url.slice(0, hashIdx) : url || '';
  if (!baseUrl) return '';

  const params = new URLSearchParams(hashIdx >= 0 ? url.slice(hashIdx + 1) : '');

  const speed = normalizeSlowMoSpeed(effects.speed);
  if (speed !== 1) {
    params.set('mc_speed', String(speed));
  } else {
    params.delete('mc_speed');
  }

  const ck = effects.chromaKey;
  if (ck && ck.enabled && ck.backgroundId !== 'image') {
    params.set('mc_chroma', '1');
    params.set('ck', ck.keyColor.replace('#', '').toLowerCase());
    params.set('cs', String(Math.round(ck.similarity * 100)));
    params.set('sm', String(Math.round(ck.smoothness * 100)));
    params.set('sp', String(Math.round(ck.spillSuppression * 100)));
    params.set('bg', ck.backgroundId);
    if (ck.backgroundId === 'solid') {
      params.set('bc', ck.backgroundColor.replace('#', '').toLowerCase());
    } else {
      params.delete('bc');
    }
  } else {
    params.delete('mc_chroma');
    params.delete('ck');
    params.delete('cs');
    params.delete('sm');
    params.delete('sp');
    params.delete('bg');
    params.delete('bc');
  }

  const qs = params.toString();
  return qs ? `${baseUrl}#${qs}` : baseUrl;
}

export interface ParsedMediaEffects {
  speed: SlowMoSpeed;
  chromaKey: ChromaKeyConfig | null;
}

export function parseEffectsFromMediaUrl(url?: string | null): ParsedMediaEffects {
  if (!url || typeof url !== 'string') return { speed: 1, chromaKey: null };
  const hashIdx = url.indexOf('#');
  if (hashIdx < 0) return { speed: 1, chromaKey: null };

  const params = new URLSearchParams(url.slice(hashIdx + 1));
  const speed = normalizeSlowMoSpeed(params.get('mc_speed'));

  const chromaEnabled = params.get('mc_chroma') === '1';
  if (!chromaEnabled) {
    return { speed, chromaKey: null };
  }

  const rawCk = (params.get('ck') || '00ff00').replace(/[^0-9a-f]/gi, '').slice(0, 6);
  const rawBc = (params.get('bc') || '063326').replace(/[^0-9a-f]/gi, '').slice(0, 6);
  const rawBg = params.get('bg') || 'royal';
  const validBg: ChromaBgId =
    rawBg === 'royal' ||
    rawBg === 'emerald' ||
    rawBg === 'midnight' ||
    rawBg === 'sunset' ||
    rawBg === 'dark' ||
    rawBg === 'solid'
      ? rawBg
      : 'royal';

  const cs = Number(params.get('cs'));
  const sm = Number(params.get('sm'));
  const sp = Number(params.get('sp'));

  return {
    speed,
    chromaKey: {
      enabled: true,
      keyColor: `#${rawCk.padEnd(6, '0')}`,
      similarity: Number.isFinite(cs) && cs > 0 ? Math.max(0.08, Math.min(0.7, cs / 100)) : 0.34,
      smoothness: Number.isFinite(sm) && sm > 0 ? Math.max(0.02, Math.min(0.35, sm / 100)) : 0.12,
      spillSuppression: Number.isFinite(sp) ? Math.max(0, Math.min(1, sp / 100)) : 0.45,
      backgroundId: validBg,
      backgroundColor: `#${rawBc.padEnd(6, '0')}`,
    },
  };
}
