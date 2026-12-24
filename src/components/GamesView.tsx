import React from 'react';
import { ArrowLeft, ExternalLink, Gamepad2, Maximize2, Trophy } from 'lucide-react';

const POOL_HQ_URL = 'https://hassanali62313-byte.github.io/Pool-hq/';

interface GamesViewProps {
  onBackHome: () => void;
}

export function GamesView({ onBackHome }: GamesViewProps) {
  return (
    <main className="min-h-[100dvh] w-full momi-shell text-white">
      <header className="sticky top-0 z-30 momi-header border-b border-[#d89756]/25 px-3 py-3 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="mc-btn-raised flex min-h-10 items-center gap-2 rounded-full px-3 text-xs font-bold momi-gold"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#d89756]/45 bg-[#4b091a] text-[#f0cf7b]">
              <Gamepad2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-black tracking-wide momi-gold">MomiCore Games</h1>
              <p className="text-[10px] momi-muted">Play. Compete. Connect.</p>
            </div>
          </div>
          <a
            href={POOL_HQ_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mc-btn-copper flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[11px] font-bold"
          >
            Open <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      <section className="mx-auto w-full max-w-5xl space-y-4 px-3 py-5 sm:px-5">
        <div className="overflow-hidden rounded-3xl border border-[#d89756]/30 bg-gradient-to-br from-[#4b091a] via-[#210d14] to-[#100b0d] p-4 shadow-xl sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#d89756]/45 bg-black/20 text-[#f0cf7b]">
              <Trophy className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#e7b96d]">Partner gaming experience</p>
              <h2 className="mt-1 text-xl font-black text-[#fff7ed] sm:text-2xl">The table is yours.</h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#e6d7cf] sm:text-sm">
                Explore the Pool-HQ game experience, featuring 8-ball pool, snooker and Ludo.
                More MomiCore community features can be connected as the partnership integration develops.
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {['8-Ball Pool', 'Snooker', 'Ludo', 'Tournaments', 'Leaderboards'].map(item => (
              <span key={item} className="rounded-full border border-[#d89756]/30 bg-black/20 px-3 py-1.5 text-[10px] font-semibold text-[#f0cfaa]">
                {item}
              </span>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#d89756]/25 bg-[#100b0d] shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-[#d89756]/20 px-3 py-2.5">
            <div>
              <p className="text-xs font-bold text-[#f5e9dd]">Pool-HQ</p>
              <p className="text-[10px] text-[#bba99e]">Partner preview · hosted by Pool-HQ</p>
            </div>
            <a
              href={POOL_HQ_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-9 items-center gap-1.5 rounded-full border border-[#d89756]/35 px-3 text-[10px] font-bold text-[#f0cf7b]"
            >
              <Maximize2 className="h-3.5 w-3.5" /> Full screen
            </a>
          </div>
          <iframe
            title="Pool-HQ partner games"
            src={POOL_HQ_URL}
            className="block h-[72dvh] min-h-[520px] w-full bg-[#0d0b0a]"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="autoplay; fullscreen; gamepad; clipboard-read; clipboard-write"
            allowFullScreen
          />
        </div>

        <p className="px-1 text-[10px] leading-relaxed momi-muted">
          Pool-HQ remains operated and hosted by its developers. Until secure account linking is completed,
          game sign-in, player profiles and progress may remain separate from your MomiCore account.
        </p>
      </section>
    </main>
  );
}
