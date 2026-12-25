import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  drawFilteredFrame,
  getFilterById,
  pickSupportedRecorderMimeType,
} from './videoFilters';
import { VideoFilterDrawer } from './VideoFilterDrawer';
import {
  ChromaKeyConfig,
  DEFAULT_CHROMA_KEY,
  SlowMoSpeed,
  createChromaScratchBuffers,
  cycleSlowMoSpeed,
  drawChromaKeyedVideoFrame,
  formatSpeedLabel,
  renderVideoWithEffectsToFile,
  sampleVideoColorAtNormalizedPoint,
} from './videoEffects';
import { VideoEffectsPanel } from './VideoEffectsPanel';
import {
  AlertCircle,
  Camera,
  Check,
  Gauge,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Timer,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';

interface ShortsRecorderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUseRecordedVideo: (file: File, filterName: string) => void;
  titleLabel?: string;
}

const MAX_SHORT_SECONDS = 60;
const RECORD_W = 720;
const RECORD_H = 1280;

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ShortsRecorderModal: React.FC<ShortsRecorderModalProps> = ({
  isOpen,
  onClose,
  onUseRecordedVideo,
  titleLabel = 'Shorts Recorder',
}) => {
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [micEnabled, setMicEnabled] = useState(true);
  const [timerSeconds, setTimerSeconds] = useState<0 | 3 | 10>(0);
  const [countdown, setCountdown] = useState<number | null>(null);

  const [cameraStatus, setCameraStatus] = useState<'starting' | 'ready' | 'error'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [sourceMode, setSourceMode] = useState<'camera' | 'file'>('camera');
  const [fileSourceUrl, setFileSourceUrl] = useState<string>('');
  const [hasLiveFrame, setHasLiveFrame] = useState(false);

  // Real-time filter + effects state
  const [selectedFilterId, setSelectedFilterId] = useState('original');
  const [filterIntensity, setFilterIntensity] = useState(100);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [isEffectsDrawerOpen, setIsEffectsDrawerOpen] = useState(false);
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);
  const [slowMoSpeed, setSlowMoSpeed] = useState<SlowMoSpeed>(1);
  const [chromaKey, setChromaKey] = useState<ChromaKeyConfig>({ ...DEFAULT_CHROMA_KEY });
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [bakeProgress, setBakeProgress] = useState(0);

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState('');
  const [recordedExt, setRecordedExt] = useState('webm');
  const [exportingFile, setExportingFile] = useState(false);

  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const reviewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  // Live refs read inside the requestAnimationFrame render loop without restarting it
  const filterIdRef = useRef(selectedFilterId);
  const intensityRef = useRef(filterIntensity);
  const compareRef = useRef(isComparingOriginal);
  const chromaRef = useRef(chromaKey);
  const mirroredRef = useRef(facingMode === 'user' && sourceMode === 'camera');

  useEffect(() => {
    filterIdRef.current = selectedFilterId;
  }, [selectedFilterId]);
  useEffect(() => {
    intensityRef.current = filterIntensity;
  }, [filterIntensity]);
  useEffect(() => {
    compareRef.current = isComparingOriginal;
  }, [isComparingOriginal]);
  useEffect(() => {
    chromaRef.current = chromaKey;
  }, [chromaKey]);
  useEffect(() => {
    mirroredRef.current = facingMode === 'user' && sourceMode === 'camera';
  }, [facingMode, sourceMode]);

  // Apply slow-mo speed live to loaded source video and post-record review video
  useEffect(() => {
    if (sourceMode === 'file' && sourceVideoRef.current) {
      sourceVideoRef.current.playbackRate = slowMoSpeed;
      try {
        (sourceVideoRef.current as any).preservesPitch = true;
      } catch {
        // ignore
      }
    }
    if (reviewVideoRef.current && sourceMode === 'camera') {
      reviewVideoRef.current.playbackRate = slowMoSpeed;
      try {
        (reviewVideoRef.current as any).preservesPitch = true;
      } catch {
        // ignore
      }
    }
  }, [slowMoSpeed, sourceMode, recordedPreviewUrl]);

  // Preload custom background image when chosen for chroma key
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

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (sourceVideoRef.current) {
      sourceVideoRef.current.srcObject = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  }, []);

  const cleanupAll = useCallback(() => {
    clearTimers();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    recorderRef.current = null;
    stopStream();
    window.cancelAnimationFrame(rafRef.current);
    setHasLiveFrame(false);
    setIsRecording(false);
    setElapsedSeconds(0);
  }, [clearTimers, stopStream]);

  const startCamera = useCallback(
    async (mode: 'user' | 'environment', wantAudio: boolean) => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('error');
        setCameraError('Camera access is not supported in this browser. Pick a video below to apply live filters.');
        return;
      }
      stopStream();
      setSourceMode('camera');
      setCameraStatus('starting');
      setCameraError('');
      setHasLiveFrame(false);

      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: mode,
            width: { ideal: 1080 },
            height: { ideal: 1920 },
          },
          audio: wantAudio,
        });
      } catch {
        // Retry video-only if mic permission was denied or unavailable
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: mode },
            audio: false,
          });
        } catch (err: any) {
          setCameraStatus('error');
          setCameraError(
            err?.name === 'NotAllowedError'
              ? 'Camera permission denied. Enable camera access or load a video to preview live filters.'
              : 'No camera found on this device. Load a video from your device to test real-time filters.'
          );
          return;
        }
      }

      streamRef.current = stream;
      const video = sourceVideoRef.current;
      if (video) {
        video.srcObject = stream;
        video.muted = true;
        try {
          await video.play();
        } catch {
          // Wait for autoplay on interaction
        }
      }
      setCameraStatus('ready');
    },
    [stopStream]
  );

  // Start/stop camera when modal opens or closes
  useEffect(() => {
    if (!isOpen) {
      cleanupAll();
      if (fileSourceUrl && fileSourceUrl.startsWith('blob:')) {
        URL.revokeObjectURL(fileSourceUrl);
      }
      if (recordedPreviewUrl && recordedPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(recordedPreviewUrl);
      }
      setFileSourceUrl('');
      setRecordedBlob(null);
      setRecordedPreviewUrl('');
      return;
    }

    void startCamera(facingMode, micEnabled);
    return () => {
      cleanupAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Toggle live microphone track without restarting camera
  useEffect(() => {
    if (!streamRef.current) return;
    streamRef.current.getAudioTracks().forEach(track => {
      track.enabled = micEnabled;
    });
  }, [micEnabled]);

  // Main real-time 60fps canvas rendering loop (filter + YCbCr chroma key onto recordable canvas)
  useEffect(() => {
    if (!isOpen || recordedPreviewUrl) return;
    let active = true;
    const scratch = createChromaScratchBuffers(360, 640);

    const renderLoop = () => {
      if (!active) return;
      rafRef.current = window.requestAnimationFrame(renderLoop);
      const video = sourceVideoRef.current;
      const canvas = previewCanvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const preset = getFilterById(filterIdRef.current);
      const activeChroma = chromaRef.current;
      if (activeChroma.enabled && scratch && !compareRef.current) {
        drawChromaKeyedVideoFrame(
          ctx,
          video,
          canvas.width,
          canvas.height,
          activeChroma,
          scratch,
          {
            filterPreset: preset,
            filterIntensity: intensityRef.current,
            mirrored: mirroredRef.current,
            bypassFilter: compareRef.current,
            bgImage: bgImageRef.current,
            processScale: 0.55,
          }
        );
      } else {
        drawFilteredFrame(
          ctx,
          video,
          canvas.width,
          canvas.height,
          preset,
          intensityRef.current,
          mirroredRef.current,
          compareRef.current
        );
      }
      if (!hasLiveFrame) {
        setHasLiveFrame(true);
      }
    };

    rafRef.current = window.requestAnimationFrame(renderLoop);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafRef.current);
    };
  }, [isOpen, recordedPreviewUrl, hasLiveFrame]);

  const handleFlipCamera = () => {
    if (isRecording) return;
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    void startCamera(next, micEnabled);
  };

  const handlePickLocalVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    stopStream();
    if (fileSourceUrl && fileSourceUrl.startsWith('blob:')) {
      URL.revokeObjectURL(fileSourceUrl);
    }
    const url = URL.createObjectURL(file);
    setFileSourceUrl(url);
    setSourceMode('file');
    setCameraStatus('ready');
    setCameraError('');
    setRecordedBlob(null);
    if (recordedPreviewUrl && recordedPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(recordedPreviewUrl);
    }
    setRecordedPreviewUrl('');
    setIsFilterDrawerOpen(true);

    const video = sourceVideoRef.current;
    if (video) {
      video.srcObject = null;
      video.src = url;
      video.loop = true;
      video.muted = true;
      video.playbackRate = slowMoSpeed;
      void video.play().catch(() => {});
    }
  };

  const stopRecording = useCallback(() => {
    clearTimers();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  }, [clearTimers]);

  const beginMediaRecording = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setCameraError('Video recording is not supported in this browser.');
      return;
    }

    const canvasStream = canvas.captureStream(30);
    // Attach audio tracks when recording from live camera
    if (sourceMode === 'camera' && streamRef.current) {
      streamRef.current.getAudioTracks().forEach(track => {
        track.enabled = micEnabled;
        canvasStream.addTrack(track);
      });
    }

    const { mimeType, ext } = pickSupportedRecorderMimeType();
    setRecordedExt(ext);
    recordedChunksRef.current = [];

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 3_500_000 })
        : new MediaRecorder(canvasStream);
    } catch {
      recorder = new MediaRecorder(canvasStream);
    }

    recorder.ondataavailable = ev => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      const finalMime = recorder.mimeType || mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm');
      const blob = new Blob(recordedChunksRef.current, { type: finalMime });
      if (blob.size > 0) {
        if (recordedPreviewUrl && recordedPreviewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(recordedPreviewUrl);
        }
        setRecordedBlob(blob);
        setRecordedPreviewUrl(URL.createObjectURL(blob));
      }
      setIsRecording(false);
      clearTimers();
    };

    recorderRef.current = recorder;
    recorder.start(200);
    setIsRecording(true);
    setElapsedSeconds(0);
    setIsFilterDrawerOpen(false);
    setIsEffectsDrawerOpen(false);
    setEyedropperActive(false);

    const startedAt = Date.now();
    recordTimerRef.current = window.setInterval(() => {
      const secs = (Date.now() - startedAt) / 1000;
      setElapsedSeconds(secs);
      if (secs >= MAX_SHORT_SECONDS) {
        stopRecording();
      }
    }, 100);
  }, [sourceMode, micEnabled, clearTimers, recordedPreviewUrl, stopRecording]);

  const handleShutterPress = () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    if (countdown !== null) {
      clearTimers();
      return;
    }
    if (cameraStatus !== 'ready' || !hasLiveFrame) return;

    if (timerSeconds > 0) {
      let remaining = timerSeconds;
      setCountdown(remaining);
      countdownTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearTimers();
          beginMediaRecording();
        } else {
          setCountdown(remaining);
        }
      }, 1000);
    } else {
      beginMediaRecording();
    }
  };

  const handleRetake = () => {
    if (recordedPreviewUrl && recordedPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(recordedPreviewUrl);
    }
    setRecordedBlob(null);
    setRecordedPreviewUrl('');
    setElapsedSeconds(0);
    if (sourceMode === 'file' && sourceVideoRef.current) {
      sourceVideoRef.current.currentTime = 0;
      void sourceVideoRef.current.play().catch(() => {});
    }
  };

  const handleConfirmUseVideo = async () => {
    if (!recordedBlob) return;
    setExportingFile(true);
    setBakeProgress(0);
    const activePreset = getFilterById(selectedFilterId);
    const fileType = recordedBlob.type || (recordedExt === 'mp4' ? 'video/mp4' : 'video/webm');
    let file = new File(
      [recordedBlob],
      `momicore_short_${Date.now()}.${recordedExt}`,
      { type: fileType }
    );

    // If recorded live from camera with Slow-Mo enabled, bake the genuine slow-motion speed into the file
    if (sourceMode === 'camera' && slowMoSpeed !== 1) {
      try {
        file = await renderVideoWithEffectsToFile(file, {
          speed: slowMoSpeed,
          chromaKey: { ...DEFAULT_CHROMA_KEY },
          filterId: 'original',
          onProgress: pct => setBakeProgress(pct),
        });
      } catch (err: any) {
        setCameraError(err?.message || 'Could not bake slow-mo; using recorded clip.');
      }
    }

    const tags: string[] = [];
    if (activePreset.id !== 'original') tags.push(activePreset.name);
    if (slowMoSpeed !== 1) tags.push(`Slow-Mo ${formatSpeedLabel(slowMoSpeed)}`);
    if (chromaKey.enabled) tags.push('Chroma Key');

    setExportingFile(false);
    onUseRecordedVideo(file, tags.join(' · ') || activePreset.name);
  };

  const handleClose = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    cleanupAll();
    onClose();
  };

  if (!isOpen) return null;

  const activePreset = getFilterById(selectedFilterId);
  const progressRatio = Math.min(1, elapsedSeconds / MAX_SHORT_SECONDS);
  const ringCircumference = 2 * Math.PI * 34;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titleLabel}
      className="fixed inset-0 z-50 bg-[#050306] text-[#fbf4e8] flex flex-col items-center justify-center overflow-hidden"
    >
      {/* Hidden source video element feeding the real-time canvas filter + chroma key pipeline */}
      <video
        ref={sourceVideoRef}
        playsInline
        muted
        autoPlay
        loop={sourceMode === 'file'}
        className="sr-only"
      />

      <div className="relative w-full h-full max-w-[460px] mx-auto bg-black flex flex-col overflow-hidden">
        {/* LIVE FILTERED / CHROMA-KEYED 9:16 CANVAS OR RECORDED REVIEW PLAYER */}
        <div
          onClick={e => {
            if (eyedropperActive && !recordedPreviewUrl && sourceVideoRef.current && previewCanvasRef.current) {
              e.stopPropagation();
              const rect = previewCanvasRef.current.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
              const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
              const sampled = sampleVideoColorAtNormalizedPoint(
                sourceVideoRef.current,
                nx,
                ny,
                facingMode === 'user' && sourceMode === 'camera'
              );
              if (sampled) {
                setChromaKey(prev => ({ ...prev, enabled: true, keyColor: sampled }));
              }
              setEyedropperActive(false);
              return;
            }
            if ((isFilterDrawerOpen || isEffectsDrawerOpen) && !recordedPreviewUrl) {
              setIsFilterDrawerOpen(false);
              setIsEffectsDrawerOpen(false);
            }
          }}
          className="relative flex-1 w-full overflow-hidden bg-black flex items-center justify-center"
        >
          {recordedPreviewUrl ? (
            <video
              ref={reviewVideoRef}
              src={recordedPreviewUrl}
              playsInline
              autoPlay
              loop
              controls={false}
              className="w-full h-full object-cover"
            />
          ) : (
            <canvas
              ref={previewCanvasRef}
              width={RECORD_W}
              height={RECORD_H}
              className={`w-full h-full object-cover ${
                eyedropperActive ? 'cursor-crosshair' : ''
              }`}
            />
          )}

          {/* Camera Error / Fallback State */}
          {!recordedPreviewUrl && cameraStatus === 'error' && (
            <div className="absolute inset-0 bg-[linear-gradient(180deg,#2f0613_0%,#061e17_100%)] flex flex-col items-center justify-center px-6 text-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#4b091a] border border-[#d89756]/60 flex items-center justify-center text-[#eab97c] shadow-xl">
                <Camera className="w-8 h-8" />
              </div>
              <div className="space-y-1.5 max-w-xs">
                <h2 className="font-display text-lg font-bold text-[#f9eed4]">
                  Camera Unavailable
                </h2>
                <p className="text-xs text-[#d2c1ab] leading-relaxed flex items-start gap-1.5 justify-center">
                  <AlertCircle className="w-4 h-4 text-[#eab97c] shrink-0 mt-0.5" />
                  <span>{cameraError}</span>
                </p>
              </div>
              <div className="flex flex-col gap-2.5 w-full max-w-[240px]">
                <label className="cursor-pointer w-full">
                  <input
                    type="file"
                    accept="video/*"
                    onChange={handlePickLocalVideo}
                    className="hidden"
                  />
                  <div className="w-full min-h-[44px] rounded-full mc-btn-copper text-xs font-bold flex items-center justify-center gap-2">
                    <UploadCloud className="w-4 h-4" />
                    <span>Load Video to Filter</span>
                  </div>
                </label>
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode, micEnabled)}
                  className="w-full min-h-[40px] rounded-full mc-btn-raised text-xs font-bold momi-gold flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Try Camera Again</span>
                </button>
              </div>
            </div>
          )}

          {/* Top Bar */}
          <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between px-3 pt-3 pb-6 bg-gradient-to-b from-black/75 via-black/30 to-transparent pointer-events-none">
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close Shorts recorder"
              className="pointer-events-auto w-10 h-10 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center justify-center text-white hover:bg-black/75"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="pointer-events-auto flex items-center gap-2">
              {isRecording ? (
                <div className="px-3 py-1 rounded-full bg-rose-600/90 border border-rose-300/60 text-xs font-mono-tabular font-bold text-white flex items-center gap-1.5 shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  <span>
                    {formatTimer(elapsedSeconds)} / {formatTimer(MAX_SHORT_SECONDS)}
                  </span>
                </div>
              ) : (
                !recordedPreviewUrl && (
                  <button
                    type="button"
                    onClick={() => setIsFilterDrawerOpen(v => !v)}
                    className={`px-3 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-bold flex items-center gap-1.5 transition ${
                      selectedFilterId !== 'original' || isFilterDrawerOpen
                        ? 'bg-[#4b091a]/85 border-[#eab97c]/75 text-[#f4cf8e]'
                        : 'bg-black/55 border-white/20 text-white'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{activePreset.name}</span>
                  </button>
                )
              )}
            </div>

            {!recordedPreviewUrl ? (
              <button
                type="button"
                onClick={handleFlipCamera}
                disabled={isRecording}
                aria-label="Flip camera"
                className="pointer-events-auto w-10 h-10 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center justify-center text-white disabled:opacity-40"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-10" />
            )}
          </div>

          {/* Live Countdown Overlay */}
          {countdown !== null && (
            <div className="absolute inset-0 z-25 flex items-center justify-center pointer-events-none bg-black/25">
              <span className="font-display text-8xl font-bold text-[#f4cf8e] drop-shadow-[0_6px_28px_rgba(0,0,0,0.85)] animate-pulse">
                {countdown}
              </span>
            </div>
          )}

          {/* Right Vertical Tool Rail (matches MomiCore Shorts ergonomics) */}
          {!recordedPreviewUrl && (
            <div className="absolute right-3 top-20 z-20 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setIsEffectsDrawerOpen(false);
                  setIsFilterDrawerOpen(v => !v);
                }}
                aria-label="Toggle video filter drawer"
                className="flex flex-col items-center gap-1 group"
              >
                <span
                  className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center shadow-lg transition ${
                    isFilterDrawerOpen || selectedFilterId !== 'original'
                      ? 'bg-gradient-to-b from-[#eab97c] to-[#9e5d24] text-[#1b080d] border-[#f6d4a0]'
                      : 'bg-black/55 text-white border-white/25 group-hover:border-[#eab97c]/75'
                  }`}
                >
                  <Sparkles className="w-5 h-5" />
                </span>
                <span className="text-[10px] font-bold text-white drop-shadow">Filters</span>
              </button>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setIsFilterDrawerOpen(false);
                  setIsEffectsDrawerOpen(v => !v);
                }}
                aria-label="Toggle Slow-Mo and Chroma Key effects"
                className="flex flex-col items-center gap-1 group"
              >
                <span
                  className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center shadow-lg transition ${
                    isEffectsDrawerOpen || chromaKey.enabled || slowMoSpeed !== 1
                      ? 'bg-[#065f46] text-emerald-50 border-emerald-300/80'
                      : 'bg-black/55 text-white border-white/25 group-hover:border-emerald-300/75'
                  }`}
                >
                  <Wand2 className="w-5 h-5" />
                </span>
                <span className="text-[10px] font-bold text-white drop-shadow">Effects</span>
              </button>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setSlowMoSpeed(prev => cycleSlowMoSpeed(prev));
                }}
                disabled={isRecording}
                aria-label="Cycle slow motion speed"
                className="flex flex-col items-center gap-1 disabled:opacity-40"
              >
                <span
                  className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center shadow-lg font-mono text-[11px] font-bold ${
                    slowMoSpeed !== 1
                      ? 'bg-[#4b091a] border-[#eab97c] text-[#f4cf8e]'
                      : 'bg-black/55 border-white/25 text-white'
                  }`}
                >
                  {slowMoSpeed !== 1 ? formatSpeedLabel(slowMoSpeed) : <Gauge className="w-5 h-5" />}
                </span>
                <span className="text-[10px] font-bold text-white drop-shadow">
                  {slowMoSpeed !== 1 ? 'Slow-Mo' : 'Speed'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMicEnabled(v => !v)}
                aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                className="flex flex-col items-center gap-1"
              >
                <span className="w-11 h-11 rounded-full bg-black/55 border border-white/25 backdrop-blur-md flex items-center justify-center text-white shadow-lg">
                  {micEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5 text-rose-400" />}
                </span>
                <span className="text-[10px] font-bold text-white drop-shadow">
                  {micEnabled ? 'Mic' : 'Muted'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setTimerSeconds(prev => (prev === 0 ? 3 : prev === 3 ? 10 : 0))
                }
                disabled={isRecording}
                aria-label="Set recording countdown timer"
                className="flex flex-col items-center gap-1 disabled:opacity-40"
              >
                <span
                  className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center shadow-lg ${
                    timerSeconds > 0
                      ? 'bg-[#072e23]/90 border-emerald-400/70 text-emerald-200'
                      : 'bg-black/55 border-white/25 text-white'
                  }`}
                >
                  <Timer className="w-5 h-5" />
                </span>
                <span className="text-[10px] font-bold text-white drop-shadow">
                  {timerSeconds > 0 ? `${timerSeconds}s` : 'Timer'}
                </span>
              </button>
            </div>
          )}

          {/* Bottom Capture Controls (above bottom edge, or hidden smoothly while reviewing or drawer open) */}
          {!recordedPreviewUrl && !isFilterDrawerOpen && !isEffectsDrawerOpen && (
            <div className="absolute bottom-5 inset-x-0 z-20 flex items-center justify-around px-6">
              {/* Load Video File for Live Filtering */}
              <label className="cursor-pointer flex flex-col items-center gap-1">
                <input
                  type="file"
                  accept="video/*"
                  onChange={handlePickLocalVideo}
                  className="hidden"
                />
                <span className="w-11 h-11 rounded-2xl bg-black/55 border border-white/25 backdrop-blur-md flex items-center justify-center text-[#f4cf8e]">
                  <UploadCloud className="w-5 h-5" />
                </span>
                <span className="text-[10px] font-semibold text-white drop-shadow">Video</span>
              </label>

              {/* Circular Shutter Button with 60s Progress Ring */}
              <button
                type="button"
                onClick={handleShutterPress}
                disabled={cameraStatus !== 'ready' || !hasLiveFrame}
                aria-label={isRecording ? 'Stop recording' : 'Start recording'}
                className="relative w-20 h-20 flex items-center justify-center disabled:opacity-40 active:scale-95 transition"
              >
                <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 80 80">
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    fill="none"
                    stroke="rgba(255,255,255,0.35)"
                    strokeWidth="4"
                  />
                  {isRecording && (
                    <circle
                      cx="40"
                      cy="40"
                      r="34"
                      fill="none"
                      stroke="#eab97c"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringCircumference * (1 - progressRatio)}
                    />
                  )}
                </svg>
                <span
                  className={`transition-all duration-150 ${
                    isRecording
                      ? 'w-7 h-7 rounded-lg bg-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.85)]'
                      : 'w-14 h-14 rounded-full bg-gradient-to-b from-[#eab97c] via-[#c88644] to-[#9e5d24] border-2 border-[#fbf4e8] shadow-xl'
                  }`}
                />
              </button>

              {/* Quick Filter Drawer Trigger */}
              <button
                type="button"
                onClick={() => setIsFilterDrawerOpen(true)}
                className="flex flex-col items-center gap-1"
              >
                <span
                  className="w-11 h-11 rounded-2xl border border-[#eab97c]/70 flex items-center justify-center shadow-lg"
                  style={{ background: activePreset.swatchGradient }}
                >
                  <Sparkles className="w-4 h-4 text-white drop-shadow" />
                </span>
                <span className="text-[10px] font-semibold text-white drop-shadow truncate max-w-[64px]">
                  {activePreset.shortLabel}
                </span>
              </button>
            </div>
          )}

          {/* Post-Record Review Actions */}
          {recordedPreviewUrl && (
            <div className="absolute bottom-0 inset-x-0 z-20 p-4 pb-6 bg-gradient-to-t from-black/90 via-black/60 to-transparent flex items-center gap-3">
              <button
                type="button"
                onClick={handleRetake}
                className="flex-1 min-h-[48px] rounded-full mc-btn-raised text-xs font-bold text-[#f9eed4] flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4 text-[#eab97c]" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmUseVideo()}
                disabled={exportingFile}
                className="flex-[1.4] min-h-[48px] rounded-full mc-btn-copper text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-65"
              >
                {exportingFile ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {slowMoSpeed !== 1 && sourceMode === 'camera'
                        ? `Processing Slow-Mo ${bakeProgress}%`
                        : 'Preparing...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Use Video</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* REAL-TIME EFFECTS DRAWER (Slow-Mo & Chroma Key) */}
        {!recordedPreviewUrl && isEffectsDrawerOpen && (
          <div
            onClick={e => e.stopPropagation()}
            className="relative z-30 w-full rounded-t-3xl border-t border-[#d89756]/55 bg-[linear-gradient(175deg,rgba(46,8,20,0.97)_0%,rgba(6,31,24,0.98)_100%)] px-3 pt-2.5 pb-4 shadow-[0_-18px_48px_rgba(0,0,0,0.75)] space-y-2"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-[#eeb97a]" />
                <span className="font-display text-sm font-bold text-[#f9eed4]">
                  Effects · Slow-Mo &amp; Chroma Key
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsEffectsDrawerOpen(false);
                  setEyedropperActive(false);
                }}
                className="h-7 px-3 rounded-full mc-btn-copper text-[11px] font-bold"
              >
                Done
              </button>
            </div>
            <VideoEffectsPanel
              mediaType="video"
              speed={slowMoSpeed}
              chromaKey={chromaKey}
              eyedropperActive={eyedropperActive}
              onChangeSpeed={setSlowMoSpeed}
              onChangeChromaKey={setChromaKey}
              onToggleEyedropper={() => setEyedropperActive(prev => !prev)}
              compact
            />
          </div>
        )}

        {/* REAL-TIME VIDEO FILTER SELECTION DRAWER */}
        {!recordedPreviewUrl && (
          <VideoFilterDrawer
            isOpen={isFilterDrawerOpen}
            selectedFilterId={selectedFilterId}
            intensity={filterIntensity}
            hasLiveFrame={hasLiveFrame}
            mirrored={facingMode === 'user' && sourceMode === 'camera'}
            isComparingOriginal={isComparingOriginal}
            sourceVideoRef={sourceVideoRef}
            onSelectFilter={setSelectedFilterId}
            onChangeIntensity={setFilterIntensity}
            onCompareStart={() => setIsComparingOriginal(true)}
            onCompareEnd={() => setIsComparingOriginal(false)}
            onReset={() => {
              setSelectedFilterId('original');
              setFilterIntensity(100);
            }}
            onClose={() => setIsFilterDrawerOpen(false)}
          />
        )}
      </div>
    </div>
  );
};
