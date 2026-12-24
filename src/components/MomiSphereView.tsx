import React from 'react';
import { ArrowRight, Compass, Sparkles, Users, BriefcaseBusiness, Hash, Music2, Gamepad2, ShoppingBag, Film, MessageCircle, Search } from 'lucide-react';
import { MomiLogo } from './MomiLogo';
import { ThemeMenuButton } from './ThemeMenuButton';
import { MomiThemeMode } from '../lib/theme';

interface MomiSphereViewProps {
  themeMode: MomiThemeMode;
  onSelectTheme: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  onBackHome: () => void;
  onExplore: () => void;
  onMarket: () => void;
  onMusic: () => void;
  onGames: () => void;
  onMessenger: () => void;
  onShorts: () => void;
}

const spaces = [
  { title: 'Discover creators', detail: 'Find new voices, studios and original work.', icon: Compass, action: 'explore' as const },
  { title: 'Communities', detail: 'Explore shared interests and creative circles.', icon: Users, action: 'explore' as const },
  { title: 'Collaborations', detail: 'Find people and projects to build with.', icon: BriefcaseBusiness, action: 'market' as const },
  { title: 'Trending topics', detail: 'See the ideas and conversations gaining momentum.', icon: Hash, action: 'explore' as const },
  { title: 'Music & sound', detail: 'Explore sounds for your next creation.', icon: Music2, action: 'music' as const },
  { title: 'Games', detail: 'Take a break and play with the community.', icon: Gamepad2, action: 'games' as const },
];

export const MomiSphereView: React.FC<MomiSphereViewProps> = ({
  themeMode, onSelectTheme, onCycleTheme, onBackHome, onExplore, onMarket, onMusic, onGames, onMessenger, onShorts,
}) => {
  const actions = { explore: onExplore, market: onMarket, music: onMusic, games: onGames };
  return (
    <main className="momi-shell min-h-[100dvh] pb-24">
      <header className="momi-header sticky top-0 z-20 border-b backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button type="button" onClick={onBackHome} className="flex items-center gap-2 min-w-0" aria-label="Back to MomiCore home">
            <MomiLogo />
            <span className="font-bold text-sm momi-text">MomiSphere</span>
          </button>
          <ThemeMenuButton themeMode={themeMode} onSelectTheme={onSelectTheme} onCycleTheme={onCycleTheme} size="sm" />
        </div>
      </header>
      <div className="max-w-3xl mx-auto px-4 pt-7 space-y-6">
        <section className="momi-hero rounded-3xl p-5 sm:p-7 overflow-hidden relative">
          <div className="absolute -right-12 -top-16 w-48 h-48 rounded-full border border-white/20" />
          <div className="absolute -right-3 -top-7 w-32 h-32 rounded-full border border-white/15" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[.18em] font-bold opacity-80"><Sparkles size={13}/> The MomiCore discovery universe</span>
            <h1 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight">Welcome to <span className="momi-gold">MomiSphere.</span></h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed opacity-85">A place to discover creators, find your community, explore ideas and connect with opportunities.</p>
            <button type="button" onClick={onExplore} className="mt-5 mc-btn-copper rounded-xl px-4 py-2.5 text-xs font-bold inline-flex items-center gap-2">Explore the universe <ArrowRight size={15}/></button>
          </div>
        </section>
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div><p className="text-[10px] uppercase tracking-[.16em] momi-muted font-bold">Your next destination</p><h2 className="text-xl font-extrabold momi-text">Explore the Sphere</h2></div>
            <button type="button" onClick={onExplore} className="text-xs font-bold momi-gold inline-flex items-center gap-1">Discover all <ArrowRight size={13}/></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {spaces.map(({title,detail,icon:Icon,action}) => (
              <button key={title} type="button" onClick={actions[action]} className="momi-card rounded-2xl p-4 text-left flex items-start gap-3 min-h-[112px] hover:-translate-y-0.5 transition-transform">
                <span className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center border border-[var(--momi-border-strong)] momi-surface"><Icon size={19} className="momi-gold"/></span>
                <span className="min-w-0"><span className="block font-bold text-sm momi-text">{title}</span><span className="block mt-1 text-xs leading-relaxed momi-muted">{detail}</span></span>
                <ArrowRight size={14} className="ml-auto mt-1 shrink-0 momi-muted"/>
              </button>
            ))}
          </div>
        </section>
        <section className="momi-surface rounded-2xl p-4">
          <h2 className="font-bold text-sm momi-text">Keep creating, connecting and growing</h2>
          <p className="mt-1 text-xs momi-muted">Your MomiCore tools are only a step away.</p>
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button onClick={onShorts} className="mc-btn-raised rounded-xl p-3 text-xs font-semibold flex items-center justify-center gap-2"><Film size={15}/> Shorts</button>
            <button onClick={onMessenger} className="mc-btn-raised rounded-xl p-3 text-xs font-semibold flex items-center justify-center gap-2"><MessageCircle size={15}/> Messenger</button>
            <button onClick={onMusic} className="mc-btn-raised rounded-xl p-3 text-xs font-semibold flex items-center justify-center gap-2"><Music2 size={15}/> Music</button>
            <button onClick={onMarket} className="mc-btn-raised rounded-xl p-3 text-xs font-semibold flex items-center justify-center gap-2"><ShoppingBag size={15}/> Market</button>
          </div>
        </section>
      </div>
    </main>
  );
};
