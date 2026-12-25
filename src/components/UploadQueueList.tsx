import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  DetectedMediaType,
  DetectedOrientation,
  detectUploadDestination,
} from '../utils/mediaInspect';
import { VideoThumbnailPicker } from './VideoThumbnailPicker';

export type QueueItemStatus =
  | 'inspecting'
  | 'queued'
  | 'uploading'
  | 'done'
  | 'error';

export interface UploadQueueItem {
  id: string;
  file: File;
  fileName: string;
  previewUrl: string;
  mediaType: DetectedMediaType | null;
  orientation: DetectedOrientation | null;
  dims: { w: number; h: number } | null;
  durationSeconds: number;
  autoThumbBlob: Blob | null;
  autoThumbPreviewUrl: string;
  customThumbBlob: Blob | null;
  customThumbPreviewUrl: string;
  caption: string;
  filterBadge?: string;
  filterId?: string;
  filterIntensity?: number;
  playbackSpeed?: import('./shorts/videoEffects').SlowMoSpeed;
  chromaKey?: import('./shorts/videoEffects').ChromaKeyConfig;
  status: QueueItemStatus;
  progress: number;
  bytesUploaded?: number;
  bytesTotal?: number;
  statusNote?: string;
  destinationLabel: string;
  error: string;
}

export function createQueueItem(file: File, filterBadge?: string): UploadQueueItem {
  return {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    file,
    fileName: file.name || 'media',
    previewUrl: '',
    mediaType: null,
    orientation: null,
    dims: null,
    durationSeconds: 0,
    autoThumbBlob: null,
    autoThumbPreviewUrl: '',
    customThumbBlob: null,
    customThumbPreviewUrl: '',
    caption: '',
    filterBadge: filterBadge && filterBadge !== 'Original' ? filterBadge : undefined,
    status: 'inspecting',
    progress: 0,
    destinationLabel: '',
    error: '',
  };
}

export function revokeQueueItemUrls(item: UploadQueueItem): void {
  if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
    URL.revokeObjectURL(item.previewUrl);
  }
  if (item.autoThumbPreviewUrl && item.autoThumbPreviewUrl.startsWith('blob:')) {
    URL.revokeObjectURL(item.autoThumbPreviewUrl);
  }
  if (item.customThumbPreviewUrl && item.customThumbPreviewUrl.startsWith('blob:')) {
    URL.revokeObjectURL(item.customThumbPreviewUrl);
  }
}

interface UploadQueueListProps {
  items: UploadQueueItem[];
  isRunning: boolean;
  onUpdateCaption: (id: string, caption: string) => void;
  onRemoveItem: (id: string) => void;
  onRetryItem: (id: string) => void;
  onSelectCustomThumb: (id: string, e: React.ChangeEvent<HTMLInputElement>) => void;
  onCaptureFrame: (id: string, videoEl: HTMLVideoElement | null) => void;
  onResetThumbToAuto: (id: string) => void;
}

export const UploadQueueList: React.FC<UploadQueueListProps> = ({
  items,
  isRunning,
  onUpdateCaption,
  onRemoveItem,
  onRetryItem,
  onSelectCustomThumb,
  onCaptureFrame,
  onResetThumbToAuto,
}) => {
  const [expandedThumbId, setExpandedThumbId] = useState<string | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  return (
    <div className="space-y-2.5 max-h-[42dvh] overflow-y-auto pr-0.5">
      {items.map((item, idx) => {
        const dest =
          item.mediaType
            ? detectUploadDestination(item.mediaType, item.orientation, item.durationSeconds)
            : null;
        const thumbShown =
          item.customThumbPreviewUrl ||
          item.autoThumbPreviewUrl ||
          (item.mediaType === 'image' ? item.previewUrl : '');
        const isLocked = item.status === 'uploading' || item.status === 'done';
        const isThumbExpanded = expandedThumbId === item.id;

        return (
          <div
            key={item.id}
            className={`rounded-2xl border p-2.5 space-y-2 transition ${
              item.status === 'done'
                ? 'border-emerald-400/45 bg-emerald-950/25'
                : item.status === 'error'
                ? 'border-rose-400/50 bg-rose-950/25'
                : item.status === 'uploading'
                ? 'border-[#e5c158]/70 bg-black/50'
                : 'border-[#d89756]/35 bg-black/35'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {/* Thumbnail */}
              <div className="relative w-14 h-16 rounded-xl overflow-hidden bg-black border border-white/15 shrink-0 flex items-center justify-center">
                {item.status === 'inspecting' ? (
                  <Loader2 className="w-4 h-4 animate-spin momi-gold" />
                ) : thumbShown ? (
                  <img
                    src={thumbShown}
                    alt={item.fileName}
                    className="w-full h-full object-cover"
                  />
                ) : item.mediaType === 'video' && item.previewUrl ? (
                  <video
                    src={`${item.previewUrl}#t=0.3`}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                ) : item.mediaType === 'image' ? (
                  <ImageIcon className="w-5 h-5 momi-muted" />
                ) : (
                  <Film className="w-5 h-5 momi-muted" />
                )}
                <span className="absolute top-0.5 left-0.5 px-1 rounded bg-black/80 text-[9px] font-bold text-[#f0cf7b]">
                  {idx + 1}
                </span>
              </div>

              {/* Meta + optional title */}
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.status === 'done' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    {item.status === 'uploading' && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f0cf7b] shrink-0" />
                    )}
                    {item.status === 'error' && (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    )}
                    <span className="text-[11px] font-bold momi-text truncate">
                      {dest ? dest.label : item.status === 'inspecting' ? 'Detecting...' : 'Media'}
                    </span>
                    {item.status === 'queued' && (
                      <span className="text-[10px] momi-muted">Queued</span>
                    )}
                    {item.status === 'uploading' && (
                      <span className="text-[10px] font-mono-tabular font-bold text-[#f0cf7b]">
                        {item.progress}%
                      </span>
                    )}
                    {item.status === 'done' && (
                      <span className="text-[10px] font-bold text-emerald-300">Done</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {item.status === 'error' && !isRunning && (
                      <button
                        type="button"
                        onClick={() => onRetryItem(item.id)}
                        className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-[10px] font-bold text-rose-100 flex items-center gap-1"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Retry</span>
                      </button>
                    )}
                    {item.status !== 'uploading' && (
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Remove ${item.fileName}`}
                        className="w-6 h-6 rounded-full bg-black/50 border border-white/15 flex items-center justify-center momi-muted hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Optional title input */}
                <input
                  type="text"
                  value={item.caption}
                  disabled={isLocked || item.status === 'inspecting'}
                  onChange={e => onUpdateCaption(item.id, e.target.value)}
                  placeholder="Title (optional)"
                  className="w-full min-h-[34px] rounded-lg momi-input px-2.5 text-xs disabled:opacity-60"
                />

                {/* Video thumbnail toggle + filename hint */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] momi-muted truncate">
                    {item.filterBadge ? `Filter: ${item.filterBadge}` : item.fileName}
                  </span>
                  {item.mediaType === 'video' && !isLocked && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedThumbId(prev => (prev === item.id ? null : item.id))
                      }
                      className="text-[10px] font-bold momi-gold hover:underline flex items-center gap-1 shrink-0"
                    >
                      <ImagePlus className="w-3 h-3" />
                      <span>
                        {item.customThumbPreviewUrl ? 'Custom Thumb' : isThumbExpanded ? 'Hide Thumb' : 'Thumbnail'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Per-item progress bar (chunked resumable %) */}
            {item.status === 'uploading' && (
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-black/60 overflow-hidden border border-[#d89756]/30">
                  <div
                    className="h-full bg-gradient-to-r from-[#8b1738] via-[#d89756] to-[#10b981] transition-all duration-300"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
                {(item.statusNote || (item.bytesTotal && item.bytesTotal > 0)) && (
                  <div className="flex items-center justify-between text-[10px] momi-muted font-mono-tabular">
                    <span className="truncate">{item.statusNote || 'Uploading chunks...'}</span>
                    {item.bytesTotal && item.bytesTotal > 0 ? (
                      <span>
                        {((item.bytesUploaded || 0) / (1024 * 1024)).toFixed(1)} /{' '}
                        {(item.bytesTotal / (1024 * 1024)).toFixed(1)} MB
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            )}

            {/* Error message */}
            {item.status === 'error' && item.error && (
              <p className="text-[10px] text-rose-200 leading-snug">{item.error}</p>
            )}

            {/* Expandable video thumbnail picker */}
            {isThumbExpanded && item.mediaType === 'video' && !isLocked && (
              <div className="pt-1 space-y-2 border-t border-white/10">
                {item.previewUrl && (
                  <div className="rounded-xl overflow-hidden bg-black aspect-video max-h-36 mx-auto">
                    <video
                      ref={el => {
                        videoRefs.current[item.id] = el;
                      }}
                      src={item.previewUrl}
                      muted
                      playsInline
                      controls
                      className="w-full h-full object-contain bg-black"
                    />
                  </div>
                )}
                <VideoThumbnailPicker
                  orientation={item.orientation}
                  autoPreviewUrl={item.autoThumbPreviewUrl}
                  customPreviewUrl={item.customThumbPreviewUrl}
                  onSelectCustomFile={e => onSelectCustomThumb(item.id, e)}
                  onCaptureCurrentFrame={() =>
                    onCaptureFrame(item.id, videoRefs.current[item.id] || null)
                  }
                  onResetToAuto={() => onResetThumbToAuto(item.id)}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
