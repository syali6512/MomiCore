import React, { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play } from 'lucide-react';

interface VoiceNoteBubbleProps {
  src: string;
  initialDuration?: number;
  isMine: boolean;
}

function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const VoiceNoteBubble: React.FC<VoiceNoteBubbleProps> = ({
  src,
  initialDuration = 0,
  isMine,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(initialDuration);

  useEffect(() => {
    setDuration(prev => (prev > 0 ? prev : initialDuration));
  }, [initialDuration]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div className="flex items-center gap-2 min-w-[185px] max-w-[235px] py-0.5">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={e => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
          isMine ? 'mc-btn-copper' : 'mc-btn-raised momi-gold'
        }`}
      >
        {playing ? (
          <Pause className="w-3.5 h-3.5 fill-current" />
        ) : (
          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 1}
          step={0.1}
          value={Math.min(currentTime, duration > 0 ? duration : 1)}
          aria-label="Voice note seek"
          onChange={e => {
            const next = Number(e.target.value);
            if (audioRef.current) audioRef.current.currentTime = next;
            setCurrentTime(next);
          }}
          className="w-full h-1 rounded-full appearance-none cursor-pointer bg-white/25 accent-[#eab97c]"
          style={{
            background: `linear-gradient(to right, #eab97c 0%, #eab97c ${progressPct}%, rgba(255,255,255,0.22) ${progressPct}%, rgba(255,255,255,0.22) 100%)`,
          }}
        />
        <div className="flex items-center justify-between text-[9px] font-mono-tabular opacity-85">
          <span className="inline-flex items-center gap-0.5">
            <Mic className="w-2.5 h-2.5" />
            <span>{playing || currentTime > 0 ? formatSeconds(currentTime) : formatSeconds(duration)}</span>
          </span>
          <span>Voice</span>
        </div>
      </div>
    </div>
  );
};
