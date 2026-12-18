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
      className={`fixed left-0 right-0 z-40 border-t border-[#d89756]/55 bg-[linear-gradient(90deg,rgba(46,7,18,0.96)_0%,rgba(6,33,25,0.97)_100%)] backdrop-blur-xl shadow-[0_-10px_30px_rgba(0,0,0,0.65)] ${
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
        className="w-full h-1.5 bg-white/15 cursor-pointer relative group"
      >
        <div
          className="h-full bg-gradient-to-r from-[#8b1738] via-[#eab97c] to-[#10b981] transition-[width] duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="max-w-lg mx-auto px-3 py-2 flex items-center justify-between gap-2.5">
        {/* Track Info */}
        <button
          type="button"
          onClick={onOpenMusicPage}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
        >
          <div className="w-11 h-11 rounded-xl overflow-hidden border border-[#d89756]/55 bg-[#2a0813] shrink-0 flex items-center justify-center">
            {track.coverUrl && !coverBroken ? (
              <img
                src={track.coverUrl}
                alt={track.title}
                referrerPolicy="no-referrer"
                onError={() => setCoverBroken(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Music className="w-5 h-5 text-[#eab97c]" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#fbf4e8] truncate">{track.title}</p>
            <p className="text-[11px] text-[#d2c1ab] truncate">
              {streamError ? (
                <span className="text-rose-300">{streamError}</span>
              ) : (
                <>
                  {track.artistName}
                  {duration > 0 && (
                    <span className="font-mono-tabular opacity-80">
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
            className="mc-btn-raised w-9 h-9 rounded-full flex items-center justify-center text-[#f4cf8e] disabled:opacity-35"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'Pause song' : 'Play song'}
            className="mc-btn-copper w-10 h-10 rounded-full flex items-center justify-center"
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
            className="mc-btn-raised w-9 h-9 rounded-full flex items-center justify-center text-[#f4cf8e] disabled:opacity-35"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close music player"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#d2c1ab] hover:text-white hover:bg-white/10 transition ml-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
