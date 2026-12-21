import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  VIDEO_FILTER_CATEGORIES,
  VIDEO_FILTER_PRESETS,
  VideoFilterCategory,
  getFilterById,
} from './videoFilters';
import {
  BEAUTY_PRESETS,
  BeautyAdjustments,
  DEFAULT_BEAUTY_ADJUSTMENTS,
  ZERO_BEAUTY_ADJUSTMENTS,
  drawBeautyFilteredImage,
  renderBeautySourceToFile,
} from './beautyCamEngine';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FlipHorizontal2,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';

interface BeautyCamModalProps {
  isOpen: boolean;
  initialFile?: File | null;
  onClose: () => void;
  onUsePhoto?: (file: File, label: string) => void;
  onPublishToStudio?: (file: File, label: string) => Promise<boolean>;
}

const BEAUTY_SLIDERS: Array<{
  key: keyof BeautyAdjustments;
  label: string;
  min: number;
  max: number;
}> = [
  { key: 'smooth', label: 'Smooth Skin', min: 0, max: 100 },
  { key: 'glow', label: 'Soft Glow', min: 0, max: 100 },
  { key: 'brighten', label: 'Brighten', min: 0, max: 100 },
  { key: 'rosy', label: 'Rosy Tone', min: 0, max: 100 },
  { key: 'warmth', label: 'Warmth', min: -50, max: 50 },
  { key: 'clarity', label: 'Clarity', min: -50, max: 50 },
];

type AspectRatioId = '1:1' | '4:5' | '9:16';

const ASPECT_OPTIONS: Array<{
  id: AspectRatioId;
  label: string;
  ratio: number;
  previewW: number;
  previewH: number;
  iconClass: string;
}> = [
  { id: '1:1', label: '1:1', ratio: 1, previewW: 840, previewH: 840, iconClass: 'w-2.5 h-2.5' },
  { id: '4:5', label: '4:5', ratio: 4 / 5, previewW: 760, previewH: 950, iconClass: 'w-2.5 h-3' },
  { id: '9:16', label: '9:16', ratio: 9 / 16, previewW: 630, previewH: 1120, iconClass: 'w-2 h-3.5' },
];

export const BeautyCamModal: React.FC<BeautyCamModalProps> = ({
  isOpen,
  initialFile = null,
  onClose,
  onUsePhoto,
  onPublishToStudio,
}) => {
  const [sourceMode, setSourceMode] = useState<'camera' | 'photo'>(
    initialFile ? 'photo' : 'camera'
  );
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mirrored, setMirrored] = useState(true);
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
  const [cameraError, setCameraError] = useState('');

  const [photoUrl, setPhotoUrl] = useState('');
  const [photoReady, setPhotoReady] = useState(false);

  const [activeTab, setActiveTab] = useState<'beauty' | 'filters'>('beauty');
  const [selectedBeautyPresetId, setSelectedBeautyPresetId] = useState('natural');
  const [beauty, setBeauty] = useState<BeautyAdjustments>(DEFAULT_BEAUTY_ADJUSTMENTS);
  const [selectedFilterId, setSelectedFilterId] = useState('original');
  const [filterIntensity, setFilterIntensity] = useState(90);
  const [filterCategory, setFilterCategory] = useState<VideoFilterCategory>('all');
  const [isComparing, setIsComparing] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('4:5');

  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState('');
  const [exporting, setExporting] = useState(false);
  const [publishingToStudio, setPublishingToStudio] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [publishDone, setPublishDone] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number>(0);

  const beautyRef = useRef(beauty);
  const filterIdRef = useRef(selectedFilterId);
  const filterIntensityRef = useRef(filterIntensity);
  const mirroredRef = useRef(mirrored);
  const compareRef = useRef(isComparing);
  const aspectRatioRef = useRef<AspectRatioId>(aspectRatio);
  beautyRef.current = beauty;
  filterIdRef.current = selectedFilterId;
  filterIntensityRef.current = filterIntensity;
  mirroredRef.current = mirrored;
  compareRef.current = isComparing;
  aspectRatioRef.current = aspectRatio;

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearCaptured = useCallback(() => {
    if (capturedPreviewUrl && capturedPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(capturedPreviewUrl);
    }
    setCapturedPreviewUrl('');
    setCapturedFile(null);
    setPublishingToStudio(false);
    setPublishError('');
    setPublishDone(false);
  }, [capturedPreviewUrl]);

  // Reset when modal opens or closes
  useEffect(() => {
    if (!isOpen) {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      stopStream();
      clearCaptured();
      return;
    }

    if (initialFile) {
      const nextUrl = URL.createObjectURL(initialFile);
      setSourceMode('photo');
      setMirrored(false);
      setPhotoReady(false);
      setPhotoUrl(nextUrl);
      setCameraStatus('idle');
      setCameraError('');
      return () => {
        URL.revokeObjectURL(nextUrl);
      };
    }

    setSourceMode('camera');
    setMirrored(facingMode === 'user');
    setPhotoUrl('');
    setPhotoReady(false);
  }, [isOpen, initialFile]); // eslint-disable-line react-hooks/exhaustive-deps

  // Start camera when in camera mode & not reviewing captured shot
  useEffect(() => {
    if (!isOpen || sourceMode !== 'camera' || capturedPreviewUrl) {
      stopStream();
      return;
    }

    let cancelled = false;
    const startCam = async () => {
      stopStream();
      setCameraStatus('starting');
      setCameraError('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('error');
        setCameraError('Camera is not available on this device. Tap Gallery to edit a photo.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 1080 },
            height: { ideal: 1440 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraStatus('ready');
      } catch {
        if (!cancelled) {
          setCameraStatus('error');
          setCameraError(
            'Camera permission was denied or unavailable. Tap Gallery to load any photo into Beauty Cam.'
          );
        }
      }
    };

    void startCam();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, sourceMode, facingMode, capturedPreviewUrl, stopStream]);

  // Live render loop for camera mode
  useEffect(() => {
    if (!isOpen || capturedPreviewUrl || sourceMode !== 'camera' || cameraStatus !== 'ready') {
      return;
    }

    let active = true;
    const draw = () => {
      if (!active) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2) {
        const aspectOpt =
          ASPECT_OPTIONS.find(a => a.id === aspectRatioRef.current) || ASPECT_OPTIONS[1];
        const targetW = aspectOpt.previewW;
        const targetH = aspectOpt.previewH;
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawBeautyFilteredImage(
            ctx,
            video,
            canvas.width,
            canvas.height,
            getFilterById(filterIdRef.current),
            filterIntensityRef.current,
            beautyRef.current,
            {
              mirrored: mirroredRef.current,
              coverFit: true,
              bypass: compareRef.current,
            }
          );
        }
      }
      rafRef.current = window.requestAnimationFrame(draw);
    };

    rafRef.current = window.requestAnimationFrame(draw);
    return () => {
      active = false;
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, [isOpen, capturedPreviewUrl, sourceMode, cameraStatus]);

  // Re-render photo canvas whenever sliders, preset, mirror, or compare change
  useEffect(() => {
    if (!isOpen || sourceMode !== 'photo' || !photoReady || capturedPreviewUrl) return;
    const img = imageRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !img.naturalWidth) return;

    const aspectOpt = ASPECT_OPTIONS.find(a => a.id === aspectRatio) || ASPECT_OPTIONS[1];
    canvas.width = aspectOpt.previewW;
    canvas.height = aspectOpt.previewH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawBeautyFilteredImage(
      ctx,
      img,
      canvas.width,
      canvas.height,
      getFilterById(selectedFilterId),
      filterIntensity,
      beauty,
      {
        mirrored,
        coverFit: true,
        bypass: isComparing,
      }
    );
  }, [
    isOpen,
    sourceMode,
    photoReady,
    capturedPreviewUrl,
    selectedFilterId,
    filterIntensity,
    beauty,
    mirrored,
    isComparing,
    aspectRatio,
  ]);

  const visibleFilters = useMemo(() => {
    if (filterCategory === 'all') return VIDEO_FILTER_PRESETS;
    return VIDEO_FILTER_PRESETS.filter(p => p.id === 'original' || p.category === filterCategory);
  }, [filterCategory]);

  const activeFilterName = getFilterById(selectedFilterId).name;
  const activeBeautyName =
    BEAUTY_PRESETS.find(p => p.id === selectedBeautyPresetId)?.name || 'Custom';

  const resultLabel = useMemo(() => {
    const parts: string[] = [];
    if (activeBeautyName !== 'Original') parts.push(`Beauty: ${activeBeautyName}`);
    if (activeFilterName !== 'Original') parts.push(activeFilterName);
    return parts.join(' · ') || 'Beauty Cam';
  }, [activeBeautyName, activeFilterName]);

  if (!isOpen) return null;

  const handlePickGalleryFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    clearCaptured();
    if (photoUrl && photoUrl.startsWith('blob:')) URL.revokeObjectURL(photoUrl);
    setPhotoReady(false);
    setPhotoUrl(URL.createObjectURL(file));
    setSourceMode('photo');
    setMirrored(false);
  };

  const handleSwitchCamera = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    setMirrored(next === 'user');
  };

  const handleSelectBeautyPreset = (presetId: string) => {
    const preset = BEAUTY_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    setSelectedBeautyPresetId(presetId);
    setBeauty({ ...preset.values });
  };

  const handleSliderChange = (key: keyof BeautyAdjustments, val: number) => {
    setSelectedBeautyPresetId('custom');
    setBeauty(prev => ({ ...prev, [key]: val }));
  };

  const handleResetAll = () => {
    setSelectedBeautyPresetId('none');
    setBeauty(ZERO_BEAUTY_ADJUSTMENTS);
    setSelectedFilterId('original');
    setFilterIntensity(90);
  };

  const handleCapture = async () => {
    const source = sourceMode === 'camera' ? videoRef.current : imageRef.current;
    if (!source) return;
    setExporting(true);
    try {
      const aspectOpt = ASPECT_OPTIONS.find(a => a.id === aspectRatio) || ASPECT_OPTIONS[1];
      const file = await renderBeautySourceToFile(source, {
        filterId: selectedFilterId,
        filterIntensity,
        beauty,
        mirrored,
        coverAspect: aspectOpt.ratio,
        maxDimension: 1600,
        fileNamePrefix: 'momicore_beauty',
      });
      if (capturedPreviewUrl && capturedPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(capturedPreviewUrl);
      }
      setCapturedFile(file);
      setCapturedPreviewUrl(URL.createObjectURL(file));
    } catch {
      // Ignore transient capture failure
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadCaptured = () => {
    if (!capturedPreviewUrl) return;
    const a = document.createElement('a');
    a.href = capturedPreviewUrl;
    a.download = `momicore-beauty-${Date.now()}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleUsePhoto = () => {
    if (!capturedFile || !onUsePhoto) return;
    onUsePhoto(capturedFile, resultLabel);
  };

  const handlePublishToStudio = async () => {
    if (!capturedFile || !onPublishToStudio || publishingToStudio || publishDone) return;
    setPublishError('');
    setPublishingToStudio(true);
    try {
      const published = await onPublishToStudio(capturedFile, resultLabel);
      if (published) {
        setPublishDone(true);
      }
    } catch (err: any) {
      setPublishError(err?.message || 'Could not publish photo to Studio. Please try again.');
    } finally {
      setPublishingToStudio(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col justify-between text-[#fbf4e8]">
      {/* Hidden native sources */}
      <video ref={videoRef} playsInline muted className="hidden" />
      {photoUrl && (
        <img
          ref={imageRef}
          src={photoUrl}
          alt="Beauty source"
          className="hidden"
          onLoad={() => setPhotoReady(true)}
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePickGalleryFile}
        className="hidden"
      />

      {/* Top Bar */}
      <header className="shrink-0 px-3 py-2 bg-[linear-gradient(180deg,rgba(71,8,25,0.96),rgba(32,6,14,0.9))] border-b border-[#d89756]/40 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-full bg-[#073326] border border-[#d89756]/65 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 momi-gold" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold momi-gold leading-tight truncate">
              Beauty Cam
            </h2>
            <p className="text-[10px] momi-muted leading-none truncate">
              {isComparing ? 'Original Preview' : `${resultLabel} · ${aspectRatio}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!capturedPreviewUrl && (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Choose photo from gallery"
                className="mc-btn-raised min-h-[30px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1"
              >
                <ImagePlus className="w-3.5 h-3.5 momi-gold" />
                <span>Gallery</span>
              </button>

              {sourceMode === 'camera' && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  aria-label="Switch camera"
                  className="mc-btn-raised w-8 h-8 rounded-full flex items-center justify-center"
                >
                  <RefreshCw className="w-3.5 h-3.5 momi-gold" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setMirrored(m => !m)}
                aria-label="Mirror flip"
                className={`w-8 h-8 rounded-full flex items-center justify-center ${
                  mirrored ? 'mc-btn-copper' : 'mc-btn-raised momi-gold'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Beauty Cam"
            className="mc-btn-raised w-8 h-8 rounded-full flex items-center justify-center"
          >
            <X className="w-4 h-4 momi-gold" />
          </button>
        </div>
      </header>

      {/* Center Live Canvas / Review Stage */}
      <main className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4 bg-[#070508] relative overflow-hidden">
        {capturedPreviewUrl ? (
          <img
            src={capturedPreviewUrl}
            alt="Beauty Cam result"
            className="max-h-full max-w-full rounded-2xl border border-[#d89756]/55 object-contain shadow-2xl"
          />
        ) : sourceMode === 'camera' && cameraStatus === 'error' ? (
          <div className="max-w-xs w-full momi-card rounded-2xl p-5 text-center space-y-3 border border-[#d89756]/50">
            <AlertCircle className="w-8 h-8 momi-gold mx-auto" />
            <p className="text-xs momi-text leading-relaxed">{cameraError}</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mc-btn-copper min-h-[34px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Pick Photo from Gallery</span>
            </button>
          </div>
        ) : (
          <div className="relative h-full w-full flex items-center justify-center">
            <canvas
              ref={canvasRef}
              className="max-h-full max-w-full rounded-2xl border border-[#d89756]/45 shadow-2xl object-contain bg-black"
            />
            {sourceMode === 'camera' && cameraStatus === 'starting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 rounded-2xl">
                <Loader2 className="w-7 h-7 momi-gold animate-spin" />
                <span className="text-xs momi-text">Opening Beauty Cam...</span>
              </div>
            )}

            {/* Quick Aspect-Ratio Crop Selector */}
            <div
              role="group"
              aria-label="Aspect ratio crop"
              className="absolute bottom-3 left-3 flex items-center gap-0.5 rounded-full bg-[#1f050d]/80 border border-[#d89756]/50 backdrop-blur-md p-0.5 shadow-lg"
            >
              {ASPECT_OPTIONS.map(opt => {
                const active = aspectRatio === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAspectRatio(opt.id)}
                    aria-pressed={active}
                    aria-label={`Crop to ${opt.label}`}
                    className={`min-h-[28px] px-2 rounded-full text-[10px] font-bold flex items-center gap-1 transition ${
                      active
                        ? 'mc-btn-copper'
                        : 'text-[#e7d7be] hover:text-[#f6d4a0]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block rounded-[2px] border-[1.5px] ${opt.iconClass} ${
                        active ? 'border-current' : 'border-[#d89756]/75'
                      }`}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Floating Before/After Hold Button */}
            <button
              type="button"
              onPointerDown={() => setIsComparing(true)}
              onPointerUp={() => setIsComparing(false)}
              onPointerLeave={() => setIsComparing(false)}
              onPointerCancel={() => setIsComparing(false)}
              aria-label="Hold to compare before and after"
              className={`absolute bottom-3 right-3 min-h-[30px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 select-none touch-none ${
                isComparing ? 'mc-btn-copper' : 'mc-btn-raised momi-gold'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>{isComparing ? 'Original' : 'Compare'}</span>
            </button>
          </div>
        )}
      </main>

      {/* Bottom Controls Drawer */}
      <footer className="shrink-0 bg-[linear-gradient(180deg,#2c0612_0%,#05281e_100%)] border-t border-[#d89756]/45 px-3 pt-2.5 pb-4 space-y-2.5">
        {capturedPreviewUrl ? (
          <div className="max-w-lg mx-auto space-y-2">
            {publishError && (
              <div className="rounded-xl bg-[#4b0c1c]/90 border border-rose-400/50 px-3 py-1.5 text-[11px] text-rose-100 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span className="line-clamp-2">{publishError}</span>
              </div>
            )}

            {onPublishToStudio && (
              <button
                type="button"
                disabled={publishingToStudio || publishDone}
                onClick={() => void handlePublishToStudio()}
                className={`w-full min-h-[40px] px-4 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg transition disabled:opacity-90 ${
                  publishDone
                    ? 'bg-[linear-gradient(180deg,#0f6b4b_0%,#063c2a_100%)] border border-[#eeb97a]/80 text-[#fbf4e8]'
                    : 'mc-btn-copper'
                }`}
              >
                {publishingToStudio ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Publishing to Studio...</span>
                  </>
                ) : publishDone ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#f4cf8e]" />
                    <span>Published to Studio!</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Publish to Studio</span>
                  </>
                )}
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={publishingToStudio || publishDone}
                onClick={() => {
                  clearCaptured();
                  if (sourceMode === 'photo') setPhotoReady(true);
                }}
                className="mc-btn-raised min-h-[34px] px-3 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 flex-1 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5 momi-gold" />
                <span>Edit</span>
              </button>

              <button
                type="button"
                disabled={publishingToStudio}
                onClick={handleDownloadCaptured}
                className="mc-btn-raised min-h-[34px] px-3 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 flex-1 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 momi-gold" />
                <span>Save</span>
              </button>

              {onUsePhoto && (
                <button
                  type="button"
                  disabled={publishingToStudio || publishDone}
                  onClick={handleUsePhoto}
                  className={`min-h-[34px] px-3 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 flex-1 disabled:opacity-50 ${
                    onPublishToStudio ? 'mc-btn-raised momi-gold' : 'mc-btn-copper'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>{onPublishToStudio ? 'Add Caption' : 'Use Photo'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="max-w-lg mx-auto space-y-2">
            {/* Compact Tab Bar */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('beauty')}
                  className={`min-h-[28px] px-3 rounded-full text-[11px] font-bold flex items-center gap-1 ${
                    activeTab === 'beauty' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Beauty</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('filters')}
                  className={`min-h-[28px] px-3 rounded-full text-[11px] font-bold flex items-center gap-1 ${
                    activeTab === 'filters' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Filters</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleResetAll}
                className="mc-btn-raised min-h-[28px] px-2.5 rounded-full text-[10px] font-semibold momi-muted flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {activeTab === 'beauty' ? (
              <div className="space-y-2">
                {/* One-Tap Beauty Presets */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {BEAUTY_PRESETS.map(preset => {
                    const active = selectedBeautyPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectBeautyPreset(preset.id)}
                        className="flex flex-col items-center gap-1 shrink-0 w-[56px]"
                      >
                        <span
                          className={`relative w-11 h-11 rounded-full border flex items-center justify-center transition ${
                            active
                              ? 'border-[#f6d4a0] ring-2 ring-[#eab97c] scale-105'
                              : 'border-[#d89756]/45'
                          }`}
                          style={{ background: preset.swatch }}
                        >
                          {active && (
                            <Check className="w-4 h-4 text-[#1b080d] drop-shadow" />
                          )}
                        </span>
                        <span
                          className={`text-[9.5px] font-semibold truncate w-full text-center ${
                            active ? 'text-[#f4cf8e]' : 'momi-muted'
                          }`}
                        >
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Compact 2-Col Beauty Sliders */}
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {BEAUTY_SLIDERS.map(sl => (
                    <div key={sl.key} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[9.5px]">
                        <span className="font-semibold text-[#e7d7be]">{sl.label}</span>
                        <span className="font-mono-tabular font-bold text-[#f4cf8e]">
                          {beauty[sl.key]}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={sl.min}
                        max={sl.max}
                        step={1}
                        value={beauty[sl.key]}
                        onChange={e => handleSliderChange(sl.key, Number(e.target.value))}
                        className="w-full h-1 rounded-full appearance-none cursor-pointer bg-white/20 accent-[#d89756]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {VIDEO_FILTER_CATEGORIES.map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setFilterCategory(cat.id)}
                      className={`min-h-[26px] px-2.5 rounded-full text-[10px] font-bold shrink-0 ${
                        filterCategory === cat.id ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {visibleFilters.map(preset => {
                    const active = selectedFilterId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedFilterId(preset.id)}
                        className="flex flex-col items-center gap-1 shrink-0 w-[56px]"
                      >
                        <span
                          className={`relative w-12 h-12 rounded-xl border flex items-center justify-center transition ${
                            active
                              ? 'border-[#f6d4a0] ring-2 ring-[#eab97c] scale-105'
                              : 'border-[#d89756]/40'
                          }`}
                          style={{ background: preset.swatchGradient }}
                        >
                          <span className="text-[9px] font-bold text-white drop-shadow">
                            {preset.shortLabel}
                          </span>
                        </span>
                        <span
                          className={`text-[9.5px] font-semibold truncate w-full text-center ${
                            active ? 'text-[#f4cf8e]' : 'momi-muted'
                          }`}
                        >
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedFilterId !== 'original' && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[9.5px]">
                      <span className="font-semibold text-[#e7d7be]">Filter Intensity</span>
                      <span className="font-mono-tabular font-bold text-[#f4cf8e]">
                        {filterIntensity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={filterIntensity}
                      onChange={e => setFilterIntensity(Number(e.target.value))}
                      className="w-full h-1 rounded-full appearance-none cursor-pointer bg-white/20 accent-[#d89756]"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Shutter / Capture Action */}
            <div className="flex items-center justify-center pt-1 gap-3">
              {sourceMode === 'photo' && (
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode('camera');
                    setMirrored(facingMode === 'user');
                  }}
                  className="mc-btn-raised min-h-[34px] px-3 rounded-full text-[10px] font-bold flex items-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5 momi-gold" />
                  <span>Camera</span>
                </button>
              )}

              <button
                type="button"
                disabled={
                  exporting ||
                  (sourceMode === 'camera' && cameraStatus !== 'ready') ||
                  (sourceMode === 'photo' && !photoReady)
                }
                onClick={() => void handleCapture()}
                className="mc-btn-copper min-h-[42px] px-6 rounded-full text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-45 shadow-xl"
              >
                {exporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                <span>{sourceMode === 'camera' ? 'Capture Photo' : 'Apply & Review'}</span>
              </button>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
};
