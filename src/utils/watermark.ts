export type WatermarkVariant = 'media' | 'banner' | 'avatar';

/**
 * Draws a soft, light, low-opacity MomiCore watermark onto a canvas.
 * Used exclusively for offline saves / downloads so normal viewing stays unobstructed.
 */
function drawSoftLowOpacityWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  variant: WatermarkVariant
): void {
  ctx.save();

  const minDim = Math.min(width, height);
  const centerSize =
    variant === 'avatar'
      ? Math.max(16, Math.round(minDim * 0.14))
      : variant === 'banner'
      ? Math.max(24, Math.round(minDim * 0.16))
      : Math.max(22, Math.round(minDim * 0.13));

  ctx.translate(width / 2, height / 2);
  ctx.rotate((-24 * Math.PI) / 180);
  ctx.font = `600 ${centerSize}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Very soft, light, low-opacity diagonal mark
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillText('MomiCore', 0, 0);
  ctx.restore();

  // Gentle low-opacity bottom-right stamp
  ctx.save();
  const cornerSize = Math.max(12, Math.round(minDim * (variant === 'avatar' ? 0.07 : 0.038)));
  const padX = Math.max(12, Math.round(width * 0.03));
  const padY = Math.max(12, Math.round(height * 0.032));

  ctx.font = `600 ${cornerSize}px "Cinzel", Georgia, serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
  ctx.shadowBlur = 3;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillText('MomiCore', width - padX, height - padY);
  ctx.restore();
}

export function applyMomiCoreWatermarkToImageFile(
  file: File,
  variant: WatermarkVariant = 'media'
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const maxWidth = variant === 'avatar' ? 640 : 1600;
        const maxHeight = variant === 'avatar' ? 640 : 1200;
        let { width, height } = img;

        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }

        // Preserve clean un-watermarked image during upload/viewing; watermark applies on offline download
        ctx.drawImage(img, 0, 0, width, height);

        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.9));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Downloads / saves an image offline with a soft, light, low-opacity MomiCore watermark baked in.
 */
export async function downloadImageWithSoftWatermark(
  imageUrl: string,
  filename = 'momicore-media.jpg'
): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const width = img.naturalWidth || img.width || 1200;
        const height = img.naturalHeight || img.height || 1200;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        drawSoftLowOpacityWatermark(ctx, width, height, 'media');

        canvas.toBlob(
          blob => {
            if (!blob) {
              reject(new Error('Failed to generate offline download.'));
              return;
            }
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = filename.endsWith('.jpg') || filename.endsWith('.png') ? filename : `${filename}.jpg`;
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            setTimeout(() => URL.revokeObjectURL(url), 2500);
            resolve();
          },
          'image/jpeg',
          0.92
        );
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      // Fallback direct download if remote host forbids CORS canvas export
      const anchor = document.createElement('a');
      anchor.href = imageUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      resolve();
    };
    img.src = imageUrl;
  });
}

export function extractWatermarkedVideoPoster(file: File): Promise<{
  videoUrl: string;
  posterDataUrl: string;
  durationSeconds: number;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    const cleanupFailure = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not process the selected video file.'));
    };

    video.onerror = cleanupFailure;

    video.onloadedmetadata = () => {
      const seekTime = Math.min(1, (video.duration || 2) / 3);
      video.currentTime = Number.isFinite(seekTime) ? seekTime : 0;
    };

    video.onseeked = () => {
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(width, 1280);
      canvas.height = Math.round((canvas.width / width) * height);
      const ctx = canvas.getContext('2d');
      let posterDataUrl =
        '/assets/aistudio/Meta_AI_AQPn4qrwKDItJQW6OzvNlc9SYdqA9blCRAu3606LPd7trwVRu0dvDSY-G6lecvCCRYXCYU52EJ8EpzaVOP8vB8Lb_20261214_212205_c000b946.jpg';
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        posterDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      }

      const durationSeconds = Math.max(60, Math.min(1800, Math.round(video.duration || 60)));

      if (file.size <= 8 * 1024 * 1024) {
        const fileReader = new FileReader();
        fileReader.onload = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({
            videoUrl: String(fileReader.result),
            posterDataUrl,
            durationSeconds,
          });
        };
        fileReader.onerror = () => {
          resolve({ videoUrl: objectUrl, posterDataUrl, durationSeconds });
        };
        fileReader.readAsDataURL(file);
      } else {
        resolve({ videoUrl: objectUrl, posterDataUrl, durationSeconds });
      }
    };
  });
}
