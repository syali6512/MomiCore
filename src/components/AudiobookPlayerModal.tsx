import React, { useEffect, useRef, useState } from 'react';
import {
  AudiobookProgress,
  PublicAudiobookFull,
  saveAudioProgress,
} from '../services/ebooksService';
import {
  ArrowLeft,
  Headphones,
  List,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_OPTIONS = [0, 15, 30, 60];

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface AudiobookPlayerViewProps {
  book: PublicAudiobookFull;
  initialProgress?: AudiobookProgress;
  onProgressChange: (map: Record<string, AudiobookProgress>) => void;
  onClose: () => void;
}

export const AudiobookPlayerView: React.FC<AudiobookPlayerViewProps> = ({
  book,
  initialProgress,
  onProgressChange,
  onClose,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sleepTimerRef = useRef<number | null>(null);
  const lastSaveRef = useRef<number>(0);

  const safeInitialTrack = Math.max(
    0,
    Math.min(book.tracks.length - 1, initialProgress?.trackIndex ?? 0)
  );

  const [trackIndex, setTrackIndex] = useState(safeInitialTrack);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialProgress?.positionSec ?? 0);
  const [duration, setDuration] = useState(
    book.tracks[safeInitialTrack]?.durationSec ?? 0
  );
  const [playbackRate, setPlaybackRate] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('momicore_audio_speed'));
      return SPEEDS.includes(saved) ? saved : 1;
    } catch {
      return 1;
    }
  });
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepNotice, setSleepNotice] = useState('');
  const [showChapters, setShowChapters] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [audioError, setAudioError] = useState('');
  const pendingSeekRef = useRef<number>(initialProgress?.positionSec ?? 0);
  const autoPlayNextRef = useRef<boolean>(false);

  const currentTrack = book.tracks[trackIndex] || book.tracks[0];

  useEffect(() => {
    try {
      window.localStorage.setItem('momicore_audio_speed', String(playbackRate));
    } catch {
      // Ignore
    }
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (sleepTimerRef.current) {
      window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    if (sleepMinutes <= 0) {
      setSleepNotice('');
      return;
    }
    setSleepNotice(`Stops in ${sleepMinutes} min`);
    sleepTimerRef.current = window.setTimeout(() => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      setSleepMinutes(0);
      setSleepNotice('Sleep timer paused playback');
    }, sleepMinutes * 60 * 1000);

    return () => {
      if (sleepTimerRef.current) {
        window.clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = null;
      }
    };
  }, [sleepMinutes]);

  useEffect(() => {
    // Cleanup on unmount: save position and release audio
    return () => {
      const el = audioRef.current;
      if (el) {
        onProgressChange(saveAudioProgress(book.id, trackIndex, el.currentTime || 0));
        el.pause();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistProgress = (idx: number, pos: number, force = false) => {
    const now = Date.now();
    if (!force && now - lastSaveRef.current < 4000) return;
    lastSaveRef.current = now;
    onProgressChange(saveAudioProgress(book.id, idx, pos));
  };

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    setAudioError('');
    if (el.paused) {
      try {
        await el.play();
      } catch {
        setAudioError('Could not start audio playback. Please try again.');
      }
    } else {
      el.pause();
      persistProgress(trackIndex, el.currentTime || 0, true);
    }
  };

  const skipBy = (deltaSec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const maxTime = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const next = Math.max(0, Math.min(maxTime || 0, el.currentTime + deltaSec));
    el.currentTime = next;
    setCurrentTime(next);
    persistProgress(trackIndex, next, true);
  };

  const selectTrack = (idx: number, shouldPlay = true) => {
    const clamped = Math.max(0, Math.min(book.tracks.length - 1, idx));
    setAudioError('');
    setShowChapters(false);
    pendingSeekRef.current = 0;
    autoPlayNextRef.current = shouldPlay;
    setTrackIndex(clamped);
    setCurrentTime(0);
    setDuration(book.tracks[clamped]?.durationSec ?? 0);
    persistProgress(clamped, 0, true);
  };

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(playbackRate);
    setPlaybackRate(SPEEDS[(idx + 1) % SPEEDS.length]);
  };

  const cycleSleep = () => {
    const idx = SLEEP_OPTIONS.indexOf(sleepMinutes);
    setSleepMinutes(SLEEP_OPTIONS[(idx + 1) % SLEEP_OPTIONS.length]);
  };

  const handleClose = () => {
    const el = audioRef.current;
    if (el) {
      persistProgress(trackIndex, el.currentTime || 0, true);
      el.pause();
    }
    onClose();
  };

  return (
    <div className="min-h-[100dvh] w-full momi-shell flex flex-col pb-24">
      <header className="sticky top-0 z-20 momi-nav backdrop-blur-xl border-b border-[#d89756]/30 px-3 py-2.5">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Back to Audiobooks"
            className="mc-btn-raised min-h-[38px] px-3 rounded-full text-xs font-bold flex items-center gap-1.5 momi-gold shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <span className="text-[11px] font-bold uppercase tracking-wider momi-gold flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5" />
            <span>Audiobook</span>
          </span>

          <button
            type="button"
            onClick={() => setShowChapters(v => !v)}
            aria-label="Show chapters"
            className="mc-btn-raised min-h-[38px] px-3 rounded-full text-xs font-bold flex items-center gap-1.5 momi-text shrink-0"
          >
            <List className="w-4 h-4 momi-gold" />
            <span className="hidden sm:inline">Chapters</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-md mx-auto px-5 pt-6 pb-8 flex flex-col items-center justify-center gap-6">
        {/* Cover art */}
        <div className="w-52 h-52 sm:w-60 sm:h-60 rounded-3xl overflow-hidden border border-[#d89756]/55 shadow-[0_20px_50px_rgba(0,0,0,0.55)] bg-[linear-gradient(155deg,#5b0c22_0%,#2b0711_62%,#14040a_100%)] flex items-center justify-center">
          {book.coverUrl && !coverFailed ? (
            <img
              src={book.coverUrl}
              alt={book.title}
              referrerPolicy="no-referrer"
              onError={() => setCoverFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <Headphones className="w-16 h-16 text-[#eeb97a]/85" />
          )}
        </div>

        {/* Title & current chapter */}
        <div className="w-full text-center space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-bold momi-text leading-tight line-clamp-2">
            {book.title}
          </h1>
          <p className="text-sm momi-muted truncate">{book.author}</p>
          <p className="text-xs font-semibold momi-gold pt-1 truncate">
            Track {trackIndex + 1} of {book.tracks.length}: {currentTrack?.title}
          </p>
        </div>

        {audioError && (
          <div className="w-full p-3 rounded-xl bg-rose-950/80 border border-rose-400/50 text-rose-100 text-xs text-center">
            {audioError}
          </div>
        )}

        {/* Seek bar */}
        <div className="w-full space-y-1.5">
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.floor(duration || 1))}
            value={Math.min(Math.floor(currentTime), Math.max(1, Math.floor(duration || 1)))}
            onChange={e => {
              const next = Number(e.target.value);
              setCurrentTime(next);
              if (audioRef.current) {
                audioRef.current.currentTime = next;
              }
            }}
            onMouseUp={() => persistProgress(trackIndex, currentTime, true)}
            onTouchEnd={() => persistProgress(trackIndex, currentTime, true)}
            aria-label="Audio progress"
            className="w-full accent-[#d89756] cursor-pointer h-2"
          />
          <div className="flex items-center justify-between text-[11px] font-mono-tabular momi-muted">
            <span>{formatClock(currentTime)}</span>
            <span>{duration > 0 ? formatClock(duration) : currentTrack?.duration || '--:--'}</span>
          </div>
        </div>

        {/* Main transport controls */}
        <div className="flex items-center justify-center gap-3 sm:gap-4 w-full">
          <button
            type="button"
            disabled={trackIndex <= 0}
            onClick={() => selectTrack(trackIndex - 1, true)}
            aria-label="Previous chapter"
            className="mc-btn-raised w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-35"
          >
            <SkipBack className="w-4 h-4 momi-text" />
          </button>

          <button
            type="button"
            onClick={() => skipBy(-15)}
            aria-label="Back 15 seconds"
            className="mc-btn-raised h-11 px-3 rounded-full flex items-center gap-1 text-[11px] font-bold momi-text"
          >
            <RotateCcw className="w-4 h-4 momi-gold" />
            <span>15s</span>
          </button>

          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label={isPlaying ? 'Pause audiobook' : 'Play audiobook'}
            className="mc-btn-copper w-16 h-16 rounded-full flex items-center justify-center shadow-[0_10px_28px_rgba(216,151,86,0.35)]"
          >
            {isBuffering ? (
              <Loader2 className="w-7 h-7 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-7 h-7 fill-current" />
            ) : (
              <Play className="w-7 h-7 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => skipBy(15)}
            aria-label="Forward 15 seconds"
            className="mc-btn-raised h-11 px-3 rounded-full flex items-center gap-1 text-[11px] font-bold momi-text"
          >
            <span>15s</span>
            <RotateCw className="w-4 h-4 momi-gold" />
          </button>

          <button
            type="button"
            disabled={trackIndex >= book.tracks.length - 1}
            onClick={() => selectTrack(trackIndex + 1, true)}
            aria-label="Next chapter"
            className="mc-btn-raised w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-35"
          >
            <SkipForward className="w-4 h-4 momi-text" />
          </button>
        </div>

        {/* Speed & Sleep controls */}
        <div className="flex items-center justify-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={cycleSpeed}
            className="mc-btn-raised min-h-[38px] px-4 rounded-full text-xs font-bold momi-gold"
          >
            Speed: {playbackRate}x
          </button>
          <button
            type="button"
            onClick={cycleSleep}
            className="mc-btn-raised min-h-[38px] px-4 rounded-full text-xs font-bold momi-text flex items-center gap-1.5"
          >
            <Moon className="w-3.5 h-3.5 momi-gold" />
            <span>{sleepMinutes > 0 ? `Sleep: ${sleepMinutes}m` : 'Sleep Timer'}</span>
          </button>
        </div>

        {sleepNotice && (
          <p className="text-[11px] font-semibold momi-gold">{sleepNotice}</p>
        )}

        <p className="text-center text-[11px] momi-muted pt-1">
          Free human-narrated public-domain audiobook via LibriVox &amp; Internet Archive.
        </p>

        {/* Hidden real HTML5 audio stream element */}
        <audio
          ref={audioRef}
          key={currentTrack?.url}
          src={currentTrack?.url}
          preload="metadata"
          onLoadedMetadata={e => {
            const el = e.currentTarget;
            el.playbackRate = playbackRate;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setDuration(el.duration);
            }
            if (pendingSeekRef.current > 1 && pendingSeekRef.current < el.duration - 2) {
              el.currentTime = pendingSeekRef.current;
              setCurrentTime(pendingSeekRef.current);
            }
            pendingSeekRef.current = 0;
            if (autoPlayNextRef.current) {
              autoPlayNextRef.current = false;
              void el.play().catch(() => {});
            }
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => {
            setIsPlaying(false);
            setIsBuffering(false);
          }}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => setIsBuffering(false)}
          onCanPlay={() => setIsBuffering(false)}
          onTimeUpdate={e => {
            const pos = e.currentTarget.currentTime || 0;
            setCurrentTime(pos);
            persistProgress(trackIndex, pos, false);
          }}
          onEnded={() => {
            if (trackIndex < book.tracks.length - 1) {
              selectTrack(trackIndex + 1, true);
            } else {
              setIsPlaying(false);
              persistProgress(trackIndex, 0, true);
            }
          }}
          onError={() => {
            setIsPlaying(false);
            setIsBuffering(false);
            setAudioError('This chapter could not stream right now. Try another chapter or check your connection.');
          }}
        />
      </main>

      {/* Simple Chapter Picker */}
      {showChapters && (
        <div
          onClick={() => setShowChapters(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-t-3xl sm:rounded-3xl border border-[#d89756]/55 p-4 max-h-[75dvh] flex flex-col gap-3"
          >
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-sm font-bold momi-gold">
                Chapters ({book.tracks.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowChapters(false)}
                aria-label="Close chapters"
                className="mc-btn-raised w-8 h-8 rounded-full flex items-center justify-center"
              >
                <X className="w-4 h-4 momi-gold" />
              </button>
            </div>
            <div className="overflow-y-auto space-y-1.5 pr-1">
              {book.tracks.map((tr, idx) => {
                const active = idx === trackIndex;
                return (
                  <button
                    key={tr.url}
                    type="button"
                    onClick={() => selectTrack(idx, true)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition ${
                      active
                        ? 'bg-[#d89756]/25 border border-[#d89756]/60 momi-text'
                        : 'hover:bg-white/10 momi-muted border border-transparent'
                    }`}
                  >
                    <span className="truncate">
                      {idx + 1}. {tr.title}
                    </span>
                    <span className="text-[10px] font-mono-tabular shrink-0 opacity-80">
                      {active && isPlaying ? 'Playing' : tr.duration || ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
