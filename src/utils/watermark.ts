export type WatermarkVariant = 'media' | 'banner' | 'avatar';

function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  variant: WatermarkVariant
): void {
  ctx.save();

  // Subtle diagonal translucent "© MomiCore" across the center (inspired by editorial proof watermarks)
  const minDim = Math.min(width, height);
  const centerSize =
    variant === 'avatar'
      ? Math.max(18, Math.round(minDim * 0.17))
      : variant === 'banner'
      ? Math.max(30, Math.round(minDim * 0.22))
      : Math.max(28, Math.round(minDim * 0.16));

  ctx.translate(width / 2, height / 2);
  ctx.rotate((-28 * Math.PI) / 180);
  ctx.font = `800 ${centerSize}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Soft dark shadow for visibility on bright backgrounds
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = Math.max(4, Math.round(centerSize * 0.18));
  ctx.fillStyle =
    variant === 'avatar' ? 'rgba(255, 255, 255, 0.26)' : 'rgba(255, 255, 255, 0.34)';
  ctx.fillText('© MomiCore', 0, 0);

  if (variant !== 'avatar') {
    ctx.lineWidth = Math.max(1, centerSize * 0.025);
    ctx.strokeStyle = 'rgba(229, 193, 88, 0.28)';
    ctx.strokeText('© MomiCore', 0, 0);
  }
  ctx.restore();

  // Crisp bottom-right MomiCore signature stamp
  ctx.save();
  const cornerSize = Math.max(13, Math.round(minDim * (variant === 'avatar' ? 0.085 : 0.048)));
  const padX = Math.max(10, Math.round(width * 0.03));
  const padY = Math.max(10, Math.round(height * 0.035));

  ctx.font = `700 ${cornerSize}px "Cinzel", Georgia, serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 6;
  ctx.fillStyle = 'rgba(245, 242, 235, 0.88)';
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

        ctx.drawImage(img, 0, 0, width, height);
        drawWatermarkOnCanvas(ctx, width, height, variant);

        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.88));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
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
      let posterDataUrl = '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg';
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        drawWatermarkOnCanvas(ctx, canvas.width, canvas.height, 'media');
        posterDataUrl = canvas.toDataURL('image/jpeg', 0.86);
      }

      const durationSeconds = Math.max(
        60,
        Math.min(1800, Math.round(video.duration || 60))
      );

      // Keep small videos portable via Data URL, otherwise retain Object URL for session preview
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
