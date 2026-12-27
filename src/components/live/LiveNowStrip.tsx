import React, { useEffect, useState } from 'react';
import { LiveRoom, LIVE_MOOD_META } from '../../types/live';
import { buildLiveWsUrl } from '../../utils/liveStreamUrl';
import { StudioAvatar } from '../StudioMedia';
import { Eye, Monitor, Radio, Video } from 'lucide-react';

interface LiveNowStripProps {
  onOpenLive: (roomId?: string) => void;
  onStartLive?: () => void;
  compact?: boolean;
}

export const LiveNowStrip: React.FC<LiveNowStripProps> = ({
  onOpenLive,
  onStartLive,
  compact = false,
}) => {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;

    const fetchInitial = async () => {
      try {
        const res = await fetch('/api/live/rooms');
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data?.rooms)) {
          setRooms(data.rooms);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    const connectWs = () => {
      if (!active) return;
      const url = buildLiveWsUrl();
      if (!url) return;
      try {
        ws = new WebSocket(url);
        ws.onmessage = ev => {
          try {
            const msg = JSON.parse(String(ev.data));
            if (
              (msg?.type === 'live:welcome' || msg?.type === 'live:directory') &&
              Array.isArray(msg.rooms)
            ) {
              setRooms(msg.rooms);
            }
          } catch {
            // Ignore malformed payloads
          }
        };
        ws.onclose = () => {
          if (active) {
            retryTimer = window.setTimeout(connectWs, 6000);
          }
        };
      } catch {
        // Ignore WS failure in restricted contexts
      }
    };

    void fetchInitial();
    connectWs();

    return () => {
      active = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close errors
        }
      }
    };
  }, []);

  if (rooms.length === 0) {
    return (
      <section
        aria-label="Live streams"
        className={`momi-card rounded-3xl border border-[#E9DDD2] ${
          compact ? 'px-4 py-3.5' : 'px-5 py-4'
        } flex items-center justify-between gap-3`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#BA1D2F]/10 border border-[#BA1D2F]/25 flex items-center justify-center shrink-0">
            <Radio className="w-5 h-5 text-[#BA1D2F]" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm sm:text-base font-bold momi-text truncate">
              Live Streams
            </p>
            <p className="text-[11px] momi-muted truncate">
              Go live with camera, screen share, or link
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => (onStartLive ? onStartLive() : onOpenLive())}
          className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
        >
          <Video className="w-3.5 h-3.5" />
          <span>Go Live</span>
        </button>
      </section>
    );
  }

  return (
    <section aria-label="Live now" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#BA1D2F] text-white font-label text-[10px] font-bold uppercase tracking-wider">
            <Radio className="w-3 h-3" />
            <span>Live Now</span>
          </span>
          <span className="font-mono-tabular text-xs momi-muted">
            {rooms.length} {rooms.length === 1 ? 'stream' : 'streams'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onOpenLive()}
          className="text-xs font-bold text-[#BA1D2F] hover:underline whitespace-nowrap"
        >
          View all
        </button>
      </div>

      <div className="flex items-stretch gap-3 overflow-x-auto pb-1 no-scrollbar">
        {rooms.map(room => {
          const mood = LIVE_MOOD_META[room.effectMood];
          return (
            <button
              key={room.id}
              type="button"
              onClick={() => onOpenLive(room.id)}
              className="momi-card w-[210px] shrink-0 rounded-2xl border border-[#E9DDD2] p-3 text-left flex items-center gap-3 hover:border-[#BA1D2F] transition group"
            >
              <div className="relative shrink-0">
                <StudioAvatar
                  src={room.hostAvatar}
                  name={room.hostName}
                  className="w-11 h-11 rounded-full border-2 border-[#BA1D2F]"
                  textClassName="text-xs"
                />
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0 rounded bg-[#BA1D2F] text-white font-label text-[8px] font-bold uppercase tracking-wider">
                  Live
                </span>
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-display text-xs font-bold momi-text line-clamp-1 group-hover:underline">
                  {room.title}
                </p>
                <p className="text-[11px] momi-muted truncate">{room.hostName}</p>
                <p className="text-[10px] font-mono-tabular momi-muted flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-0.5 text-[#7B0D1B] font-semibold">
                    <Eye className="w-3 h-3" />
                    {room.viewerCount}
                  </span>
                  {room.mode === 'screen' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Monitor className="w-2.5 h-2.5" />
                        Screen
                      </span>
                    </>
                  )}
                  {room.effectMood !== 'natural' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{mood.label}</span>
                    </>
                  )}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
