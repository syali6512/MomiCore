export type DetectedMediaType = 'image' | 'video';
export type DetectedOrientation = 'landscape' | 'portrait';

export interface InspectedMediaResult {
  mediaType: DetectedMediaType;
  orientation: DetectedOrientation;
  aspectLabel: '16:9' | '9:16';
  width: number;
  height: number;
  durationSeconds: number;
  previewUrl: string;
  thumbnailBlob: Blob | null;
  thumbnailPreviewUrl: string;
  normalizedFile?: File;
}

const VIDEO_EXT_RE =
  /\.(mp4|mov|m4v|webm|ogv|ogg|3gp|3g2|mkv|avi|wmv|flv|f4v|ts|mts|m2ts|mpg|mpeg|mpe|vob|asf|divx|rm|rmvb|hevc|h265|mxf|dv)$/i;

export const MEDIA_FILE_ACCEPT =
  'image/*,video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi,.wmv,.flv,.f4v,.ogv,.ogg,.3gp,.3g2,.ts,.mts,.m2ts,.mpg,.mpeg,.vob,.asf,.divx,.mxf';

export const MAX_VIDEO_SIZE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB
export const MAX_VIDEO_SIZE_LABEL = '2GB';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function inferMediaTypeFromFile(file: File): DetectedMediaType {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  return VIDEO_EXT_RE.test(file.name || '') ? 'video' : 'image';
}

export function inferVideoContentType(file: File): string {
  const mime = (file.type || '').toLowerCase();
  if (mime && mime.startsWith('video/')) return mime;
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.m4v') || name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.ogv') || name.endsWith('.ogg')) return 'video/ogg';
  if (name.endsWith('.3gp')) return 'video/3gpp';
  if (name.endsWith('.3g2')) return 'video/3gpp2';
  if (name.endsWith('.mkv')) return 'video/x-matroska';
  if (name.endsWith('.avi') || name.endsWith('.divx')) return 'video/x-msvideo';
  if (name.endsWith('.wmv') || name.endsWith('.asf')) return 'video/x-ms-wmv';
  if (name.endsWith('.flv') || name.endsWith('.f4v')) return 'video/x-flv';
  if (name.endsWith('.ts') || name.endsWith('.mts') || name.endsWith('.m2ts')) return 'video/mp2t';
  if (name.endsWith('.mpg') || name.endsWith('.mpeg') || name.endsWith('.mpe')) return 'video/mpeg';
  if (name.endsWith('.vob')) return 'video/dvd';
  if (name.endsWith('.mxf')) return 'application/mxf';
  return 'video/mp4';
}

function isFrameTooDark(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const sample = ctx.getImageData(0, 0, Math.min(w, 64), Math.min(h, 64)).data;
    if (!sample.length) return false;
    let totalLum = 0;
    let count = 0;
    for (let i = 0; i < sample.length; i += 16) {
      const a = sample[i + 3];
      if (a < 10) continue;
      totalLum += sample[i] * 0.299 + sample[i + 1] * 0.587 + sample[i + 2] * 0.114;
      count += 1;
    }
    if (count === 0) return true;
    return totalLum / count < 10;
  } catch {
    return false;
  }
}

export async function captureVideoFrameBlob(
  video: HTMLVideoElement,
  maxWidth = 960
): Promise<{ blob: Blob | null; tooDark: boolean }> {
  const vw = video.videoWidth || 0;
  const vh = video.videoHeight || 0;
  if (!vw || !vh) return { blob: null, tooDark: true };

  try {
    const w = Math.min(maxWidth, vw);
    const h = Math.max(1, Math.round(w * (vh / Math.max(1, vw))));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: null, tooDark: false };

    ctx.drawImage(video, 0, 0, w, h);
    const tooDark = isFrameTooDark(ctx, w, h);
    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(b => resolve(b), 'image/jpeg', 0.85)
    );
    return { blob, tooDark };
  } catch {
    return { blob: null, tooDark: false };
  }
}

export async function processCustomThumbnail(
  file: File,
  maxDimension = 1280
): Promise<{ blob: Blob; previewUrl: string }> {
  if (!file.type.startsWith('image/') && !/\.(jpg|jpeg|png|webp|gif|avif)$/i.test(file.name || '')) {
    throw new Error('Please choose an image file for the thumbnail.');
  }

  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected thumbnail image.'));
      el.src = rawUrl;
    });

    let w = img.naturalWidth || img.width || 1280;
    let h = img.naturalHeight || img.height || 720;
    if (w > maxDimension || h > maxDimension) {
      const ratio = Math.min(maxDimension / w, maxDimension / h);
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise<Blob | null>(resolve =>
        canvas.toBlob(b => resolve(b), 'image/jpeg', 0.88)
      );
      if (blob) {
        URL.revokeObjectURL(rawUrl);
        return {
          blob,
          previewUrl: URL.createObjectURL(blob),
        };
      }
    }

    return {
      blob: file,
      previewUrl: rawUrl,
    };
  } catch (err) {
    URL.revokeObjectURL(rawUrl);
    throw err;
  }
}

export async function inspectMediaUpload(
  file: File,
  maxImageDimension = 1600
): Promise<InspectedMediaResult> {
  const mediaType = inferMediaTypeFromFile(file);

  if (mediaType === 'video' && file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new Error(
      `Video is ${formatBytes(file.size)}, which exceeds the ${MAX_VIDEO_SIZE_LABEL} maximum size limit.`
    );
  }

  if (mediaType === 'image') {
    const rawPreviewUrl = URL.createObjectURL(file);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not load selected photo.'));
        el.src = rawPreviewUrl;
      });

      const origW = img.naturalWidth || img.width || 1080;
      const origH = img.naturalHeight || img.height || 1080;
      const orientation: DetectedOrientation = origW >= origH ? 'landscape' : 'portrait';
      const aspectLabel: '16:9' | '9:16' = orientation === 'landscape' ? '16:9' : '9:16';

      if (file.type === 'image/gif') {
        return {
          mediaType: 'image',
          orientation,
          aspectLabel,
          width: origW,
          height: origH,
          durationSeconds: 0,
          previewUrl: rawPreviewUrl,
          thumbnailBlob: null,
          thumbnailPreviewUrl: '',
        };
      }

      let w = origW;
      let h = origH;
      if (w > maxImageDimension || h > maxImageDimension) {
        const ratio = Math.min(maxImageDimension / w, maxImageDimension / h);
        w = Math.max(1, Math.round(w * ratio));
        h = Math.max(1, Math.round(h * ratio));
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const jpegBlob = await new Promise<Blob | null>(resolve =>
          canvas.toBlob(b => resolve(b), 'image/jpeg', 0.9)
        );
        if (jpegBlob) {
          URL.revokeObjectURL(rawPreviewUrl);
          const cleanFile = new File(
            [jpegBlob],
            `${(file.name || 'photo').replace(/\.[^.]+$/, '') || 'photo'}.jpg`,
            { type: 'image/jpeg' }
          );
          return {
            mediaType: 'image',
            orientation,
            aspectLabel,
            width: origW,
            height: origH,
            durationSeconds: 0,
            previewUrl: URL.createObjectURL(jpegBlob),
            thumbnailBlob: null,
            thumbnailPreviewUrl: '',
            normalizedFile: cleanFile,
          };
        }
      }

      return {
        mediaType: 'image',
        orientation,
        aspectLabel,
        width: origW,
        height: origH,
        durationSeconds: 0,
        previewUrl: rawPreviewUrl,
        thumbnailBlob: null,
        thumbnailPreviewUrl: '',
      };
    } catch {
      return {
        mediaType: 'image',
        orientation: 'portrait',
        aspectLabel: '9:16',
        width: 1080,
        height: 1920,
        durationSeconds: 0,
        previewUrl: rawPreviewUrl,
        thumbnailBlob: null,
        thumbnailPreviewUrl: '',
      };
    }
  }

  // Video inspection: duration_seconds + natural width/height + smart non-black automatic thumbnail
  const previewUrl = URL.createObjectURL(file);

  return await new Promise(resolve => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = previewUrl;

    let settled = false;
    let seekAttempt = 0;
    let candidateTimes: number[] = [];

    const finish = (
      duration: number,
      width: number,
      height: number,
      thumbnailBlob: Blob | null
    ) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      const safeW = Math.max(1, width || 1280);
      const safeH = Math.max(1, height || 720);
      const orientation: DetectedOrientation = safeW >= safeH ? 'landscape' : 'portrait';
      const safeDur = Number.isFinite(duration) && duration > 0 ? Math.max(1, Math.round(duration)) : 10;
      resolve({
        mediaType: 'video',
        orientation,
        aspectLabel: orientation === 'landscape' ? '16:9' : '9:16',
        width: safeW,
        height: safeH,
        durationSeconds: safeDur,
        previewUrl,
        thumbnailBlob,
        thumbnailPreviewUrl: thumbnailBlob ? URL.createObjectURL(thumbnailBlob) : '',
      });
    };

    const timeout = window.setTimeout(async () => {
      if (settled) return;
      const fallbackGrab = await captureVideoFrameBlob(video, 960);
      finish(
        video.duration || 0,
        video.videoWidth || 1280,
        video.videoHeight || 720,
        fallbackGrab.blob
      );
    }, 8000);

    const tryNextSeek = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      if (seekAttempt >= candidateTimes.length) {
        void captureVideoFrameBlob(video, 960).then(({ blob }) =>
          finish(dur, video.videoWidth, video.videoHeight, blob)
        );
        return;
      }
      const nextTime = candidateTimes[seekAttempt];
      seekAttempt += 1;
      try {
        video.currentTime = nextTime;
      } catch {
        void captureVideoFrameBlob(video, 960).then(({ blob }) =>
          finish(dur, video.videoWidth, video.videoHeight, blob)
        );
      }
    };

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      if (dur >= 15) {
        candidateTimes = [
          Math.min(3, dur * 0.1),
          Math.min(12, dur * 0.25),
          Math.min(30, dur * 0.5),
        ];
      } else if (dur > 0) {
        candidateTimes = [
          Math.min(0.8, Math.max(0.1, dur * 0.2)),
          Math.min(2, Math.max(0.2, dur * 0.5)),
        ];
      } else {
        candidateTimes = [0.2];
      }
      tryNextSeek();
    };

    video.onseeked = () => {
      if (settled) return;
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;

      void captureVideoFrameBlob(video, 960).then(({ blob, tooDark }) => {
        if (blob && !tooDark) {
          finish(dur, vw, vh, blob);
          return;
        }
        if (seekAttempt < candidateTimes.length) {
          tryNextSeek();
          return;
        }
        finish(dur, vw, vh, blob);
      });
    };

    video.onloadeddata = () => {
      // Fallback for browsers where seeked doesn't fire on short/streaming files
      if (seekAttempt === 0 && candidateTimes.length === 0) {
        const dur = Number.isFinite(video.duration) ? video.duration : 0;
        void captureVideoFrameBlob(video, 960).then(({ blob }) => {
          if (blob) {
            finish(dur, video.videoWidth, video.videoHeight, blob);
          }
        });
      }
    };

    video.onerror = () => {
      // Never block uploading non-standard containers (MKV, AVI, WMV, FLV, etc.) that the browser can't preview inline
      finish(0, 1280, 720, null);
    };
  });
}

export type UploadDestination = 'community_posts' | 'shorts' | 'long_video';

export interface UploadDestinationMeta {
  destination: UploadDestination;
  label: string;
  category: string;
}

export function detectUploadDestination(
  mediaType: DetectedMediaType,
  orientation: DetectedOrientation | null,
  durationSeconds: number
): UploadDestinationMeta {
  if (mediaType === 'image') {
    return {
      destination: 'community_posts',
      label: 'Community Posts',
      category: 'Community · Studio',
    };
  }
  if (orientation === 'portrait' && durationSeconds < 120) {
    return {
      destination: 'shorts',
      label: 'Shorts',
      category: 'Shorts · Studio',
    };
  }
  return {
    destination: 'long_video',
    label: 'Long Video',
    category: 'Long Video · Studio',
  };
}

export type PostFeedKind = 'vibe' | 'community' | 'short' | 'long_video';

export function classifyPostRowKind(row: {
  media_type?: string | null;
  category?: string | null;
  duration_seconds?: number | null;
}): PostFeedKind {
  const catLower = String(row?.category || '').trim().toLowerCase();
  if (catLower.startsWith('vibe')) return 'vibe';
  if (row?.media_type === 'image' || catLower.startsWith('community')) return 'community';
  const dur = Number(row?.duration_seconds || 0);
  if (catLower.startsWith('long') || catLower.startsWith('landscape') || dur >= 120) {
    return 'long_video';
  }
  return 'short';
}
