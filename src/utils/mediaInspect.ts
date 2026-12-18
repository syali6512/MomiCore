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
  normalizedFile?: File;
}

const VIDEO_EXT_RE = /\.(mp4|mov|m4v|webm|ogv|3gp|mkv)$/i;

export function inferMediaTypeFromFile(file: File): DetectedMediaType {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/')) return 'image';
  return VIDEO_EXT_RE.test(file.name || '') ? 'video' : 'image';
}

export async function inspectMediaUpload(
  file: File,
  maxImageDimension = 1600
): Promise<InspectedMediaResult> {
  const mediaType = inferMediaTypeFromFile(file);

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
      };
    }
  }

  // Video inspection: duration_seconds + natural width/height + thumbnail capture
  const previewUrl = URL.createObjectURL(file);

  return await new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = previewUrl;

    let settled = false;
    const finish = (
      duration: number,
      width: number,
      height: number,
      thumbnailBlob: Blob | null
    ) => {
      if (settled) return;
      settled = true;
      const safeW = Math.max(1, width || 1080);
      const safeH = Math.max(1, height || 1920);
      const orientation: DetectedOrientation = safeW >= safeH ? 'landscape' : 'portrait';
      resolve({
        mediaType: 'video',
        orientation,
        aspectLabel: orientation === 'landscape' ? '16:9' : '9:16',
        width: safeW,
        height: safeH,
        durationSeconds: Math.max(1, Math.round(Number.isFinite(duration) ? duration : 10)),
        previewUrl,
        thumbnailBlob,
      });
    };

    const timeout = window.setTimeout(() => {
      finish(video.duration || 10, video.videoWidth || 1080, video.videoHeight || 1920, null);
    }, 8000);

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const seekTime = Math.min(0.8, Math.max(0.1, dur / 4));
      try {
        video.currentTime = seekTime;
      } catch {
        window.clearTimeout(timeout);
        finish(dur, video.videoWidth, video.videoHeight, null);
      }
    };

    video.onseeked = () => {
      window.clearTimeout(timeout);
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const vw = video.videoWidth || 1080;
      const vh = video.videoHeight || 1920;
      try {
        const w = Math.min(640, vw);
        const h = Math.max(1, Math.round(w * (vh / Math.max(1, vw))));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          canvas.toBlob(
            blob => finish(dur, vw, vh, blob),
            'image/jpeg',
            0.8
          );
          return;
        }
      } catch {
        // Fallback without thumbnail
      }
      finish(dur, vw, vh, null);
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      URL.revokeObjectURL(previewUrl);
      reject(new Error('Could not read this video on your device. Please try an MP4 or WebM file.'));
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

