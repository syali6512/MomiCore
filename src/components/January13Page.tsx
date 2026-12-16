import React from 'react';
import { User } from '../types';
import { MomiLogo } from './MomiLogo';
import { MomiThemeMode, formatThemeModeLabel } from '../lib/theme';
import { ArrowLeft, SunMoon } from 'lucide-react';

interface January13PageProps {
  currentUser: User | null;
  themeMode: MomiThemeMode;
  onCycleTheme: () => void;
  onBackHome: () => void;
  onOpenAuth: () => void;
  onOpenShorts: () => void;
}

export const January13Page: React.FC<January13PageProps> = ({
  currentUser,
  themeMode,
  onCycleTheme,
  onBackHome,
  onOpenAuth,
  onOpenShorts,
}) => {
  return (
    <div className="min-h-[100dvh] w-full momi-shell flex flex-col justify-between px-4 py-3.5 sm:py-6">
      {/* Compact Top Controls + Pioneer Message Line */}
      <div className="w-full max-w-md mx-auto space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackHome}
            className="mc-btn-raised min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5 momi-gold" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={onCycleTheme}
            aria-label={`Switch theme mode (${formatThemeModeLabel(themeMode)})`}
            className="mc-btn-raised min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <SunMoon className="w-3.5 h-3.5 momi-gold" />
            <span>{formatThemeModeLabel(themeMode)}</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d89756]/70" />
          <span className="font-display text-sm sm:text-base font-semibold tracking-wide momi-gold">
            Pioneer Message
          </span>
          <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d89756]/70" />
        </div>
      </div>

      {/* Main Centered Poster Stack — One Screen Fit */}
      <main className="w-full max-w-md mx-auto flex flex-col items-center text-center my-auto py-2 space-y-3.5">
        <MomiLogo size={66} />

        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight tracking-tight momi-gold">
            We Launch
            <span className="block">Jan 13, 2027</span>
          </h1>
          <p className="text-base sm:text-lg font-bold momi-text">
            Be First. Join MomiCore.
          </p>
        </div>

        {/* First 100 Pioneers Framed Card */}
        <section
          aria-label="First 100 Pioneers"
          className="w-full rounded-2xl p-1 border border-[#d89756]/75 momi-card"
        >
          <div className="rounded-xl border border-[#d89756]/45 px-4 py-4 sm:px-6 sm:py-5 space-y-2.5">
            {/* Inline 100 Laurel Crest (No Gem) */}
            <div className="flex justify-center">
              <svg
                width="48"
                height="40"
                viewBox="0 0 64 52"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M22 44C12 40 8 29 12 18M25 46C18 41 16 32 19 22M42 44C52 40 56 29 52 18M39 46C46 41 48 32 45 22"
                  stroke="#d89756"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M24 14L27 9L32 13L37 9L40 14H24Z"
                  fill="#eeb97a"
                />
                <circle
                  cx="32"
                  cy="28"
                  r="12"
                  stroke="#eeb97a"
                  strokeWidth="1.8"
                  fill="rgba(75,9,26,0.65)"
                />
                <text
                  x="32"
                  y="32"
                  textAnchor="middle"
                  fill="#f7d49c"
                  fontSize="10"
                  fontWeight="800"
                  fontFamily="Cinzel, Georgia, serif"
                >
                  100
                </text>
              </svg>
            </div>

            <h2 className="font-display text-lg sm:text-xl font-bold tracking-[0.12em] momi-gold">
              FIRST 100 PIONEERS
            </h2>

            <p className="font-display italic text-lg sm:text-xl mc-copper-glow">
              &ldquo;Join us&rdquo;
            </p>

            <div className="space-y-1 text-[15px] sm:text-base font-bold leading-snug momi-text">
              <p>As soon as you have 5 video uploads,</p>
              <p>(Shorts 9:16/long)</p>
              <p>
                Your studio will be <span className="mc-copper-glow">&ldquo;Verified&rdquo;</span>
              </p>
              <p>
                and also be granted with a <span className="mc-copper-glow">&ldquo;BADGE&rdquo;</span>
              </p>
              <p>
                to Add <span className="mc-copper-glow">&ldquo;EXTRA 25%&rdquo;</span>
              </p>
              <p>ON your Revenue.</p>
            </div>

            <div className="pt-2 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={currentUser ? onOpenShorts : onOpenAuth}
                className="mc-btn-copper px-5 py-2 rounded-full text-xs font-bold whitespace-nowrap"
              >
                {currentUser ? 'Upload Your 5 Videos' : 'Create Your Studio'}
              </button>
            </div>
          </div>
        </section>

        {/* Bottom Pioneer Message */}
        <div className="space-y-1 px-2">
          <p className="font-display italic text-sm momi-gold">
            A message from our pioneer —
          </p>
          <p className="text-xs sm:text-sm momi-text opacity-90 leading-relaxed max-w-sm mx-auto">
            Thank you for believing in MomiCore from day one. This is just the beginning.
            We&apos;re building something transformative for you.
          </p>
          <p className="text-xs font-semibold momi-gold pt-0.5">
            The MomiCore Pioneer Team
          </p>
        </div>
      </main>

      {/* Bottom Launch Teaser Pill (Interactive Button) */}
      <footer className="w-full max-w-md mx-auto flex justify-center pt-1 pb-2">
        <button
          type="button"
          onClick={onOpenShorts}
          className="mc-btn-raised px-5 py-2 rounded-full text-[10px] sm:text-xs font-bold tracking-[0.16em] uppercase momi-gold whitespace-nowrap"
        >
          LAUNCH TEASER · PREMIUM · EXCLUSIVE ACCESS
        </button>
      </footer>
    </div>
  );
};
