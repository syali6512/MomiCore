import React, { useEffect, useRef, useState } from 'react';
import { AudiusTrack, formatTrackDuration } from '../../services/audiusApi';
import {
  Loader2,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';

interface BottomMusicPlayerProps {
  track: AudiusTrack | null;
  isPlaying: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  aboveBottomNav: boolean;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenMusicPage: () => void;
  onClose: () => void;
}

export const BottomMusicPlayer: React.FC<BottomMusicPlayerProps> = ({
  track,
  isPlaying,
  hasPrev,
  hasNext,
  aboveBottomNav,
  onTogglePlayPause,
  onPrev,
  onNext,
  onOpenMusicPage,
  onClose,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [buffering, setBuffering] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [coverBroken, setCoverBroken] = useState(false);

  // Reset error & cover flag whenever track changes
  useEffect(() => {
    setStreamError('');
    setCoverBroken(false);
    setCurrentTime(0);
    setDuration(track?.durationSeconds || 0);
  }, [track?.id, track?.durationSeconds]);

  // Load new stream URL when track changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    if (audio.src !== track.streamUrl) {
      audio.src = track.streamUrl;
      audio.load();
    }
    if (isPlaying) {
      setBuffering(true);
      audio.play().catch(() => {
        setBuffering(false);
      });
    } else {
      audio.pause();
      setBuffering(false);
    }
  }, [track?.id, track?.streamUrl, isPlaying]);

  if (!track) return null;

  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = ratio * duration;
    audio.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  return (
    <div
      role="region"
      aria-label="Music player"
      className={`fixed left-0 right-0 z-40 border-t border-[#E9DDD2] bg-[#FFFDFB]/95 backdrop-blur-xl shadow-[0_-10px_28px_-12px_rgba(30,27,24,0.28)] ${
        aboveBottomNav ? 'bottom-16' : 'bottom-0 pb-safe'
      }`}
    >
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => {
          setBuffering(false);
          setStreamError('');
        }}
        onWaiting={() => setBuffering(true)}
        onPause={() => setBuffering(false)}
        onTimeUpdate={e => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={e => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onEnded={() => {
          if (hasNext) {
            onNext();
          } else {
            onTogglePlayPause();
          }
        }}
        onError={() => {
          setBuffering(false);
          setStreamError('Stream unavailable');
        }}
      />

      {/* Interactive Progress Bar */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        onClick={handleSeek}
        className="w-full h-1.5 bg-[#F1E5D8] cursor-pointer relative group"
      >
        <div
          className="h-full bg-gradient-to-r from-[#F8B42E] to-[#BA1D2F] transition-[width] duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2.5">
        {/* Track Info */}
        <button
          type="button"
          onClick={onOpenMusicPage}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
        >
          <div className="w-11 h-11 rounded-xl overflow-hidden border border-[#E9DDD2] bg-[#7B0D1B] shrink-0 flex items-center justify-center">
            {track.coverUrl && !coverBroken ? (
              <img
                src={track.coverUrl}
                alt={track.title}
                referrerPolicy="no-referrer"
                onError={() => setCoverBroken(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Music className="w-5 h-5 text-[#F8B42E]" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xs sm:text-sm font-bold text-[#1E1B18] truncate">{track.title}</p>
            <p className="text-[11px] text-[#6A5E54] truncate">
              {streamError ? (
                <span className="text-[#BA1D2F] font-semibold">{streamError}</span>
              ) : (
                <>
                  {track.artistName}
                  {duration > 0 && (
                    <span className="font-mono-tabular opacity-85">
                      {' '}· {formatTrackDuration(currentTime)} / {formatTrackDuration(duration)}
                    </span>
                  )}
                </>
              )}
            </p>
          </div>
        </button>

        {/* Playback Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasPrev}
            aria-label="Previous song"
            className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center disabled:opacity-35"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'Pause song' : 'Play song'}
            className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] flex items-center justify-center"
          >
            {buffering && isPlaying ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!hasNext}
            aria-label="Next song"
            className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center disabled:opacity-35"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close music player"
            className="w-8 h-8 rounded-xl flex items-center justify-center text-[#6A5E54] hover:text-[#1E1B18] hover:bg-[#F1E5D8] transition ml-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
