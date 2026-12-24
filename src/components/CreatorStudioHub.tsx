import React from 'react';
import {
  ArrowRight,
  BarChart3,
  Image as ImageIcon,
  Mic2,
  Play,
  Radio,
  Sparkles,
  Video,
  Handshake,
} from 'lucide-react';

interface CreatorStudioHubProps {
  onCreate: () => void;
  onOpenAssistant: () => void;
  onOpenOpportunities: () => void;
}

const creationTypes = [
  { label: 'Video', detail: 'Share a video with your audience.', icon: Video },
  { label: 'Image', detail: 'Publish a photo or visual story.', icon: ImageIcon },
  { label: 'Audio', detail: 'Share a sound or audio post.', icon: Mic2 },
  { label: 'Go live', detail: 'Connect with your community live.', icon: Radio },
];

export const CreatorStudioHub: React.FC<CreatorStudioHubProps> = ({
  onCreate,
  onOpenAssistant,
  onOpenOpportunities,
}) => (
  <main className="momi-shell min-h-[100dvh] pb-24">
    <header className="momi-header sticky top-0 z-20 border-b backdrop-blur-xl">
      <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[.18em] momi-muted font-bold">MomiCore</p>
          <h1 className="text-xl font-extrabold momi-text">Creator Studio</h1>
        </div>
        <span className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: '#FFE3E8', color: '#E3174A' }}>
          <BarChart3 size={20} />
        </span>
      </div>
    </header>

    <div className="max-w-3xl mx-auto px-4 pt-6 space-y-6">
      <section className="relative overflow-hidden rounded-3xl p-5 sm:p-7 text-white" style={{ background: 'linear-gradient(130deg,#1F0F1D 0%,#5A1836 58%,#E3174A 150%)' }}>
        <div className="absolute -right-12 -top-16 w-48 h-48 rounded-full border border-white/15" />
        <div className="absolute right-8 -bottom-20 w-40 h-40 rounded-full border border-white/10" />
        <div className="relative">
          <p className="text-[10px] uppercase tracking-[.18em] font-bold text-white/70">Your creative space</p>
          <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight">What are you making?</h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-white/80">Create, publish and grow your presence with the tools already connected to MomiCore.</p>
          <button type="button" onClick={onCreate} className="mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold" style={{ background: '#FFCF4D', color: '#1F0F1D' }}>
            <Play size={16} fill="currentColor" /> Create a post
          </button>
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <p className="text-[10px] uppercase tracking-[.16em] momi-muted font-bold">Start creating</p>
          <h2 className="text-xl font-extrabold momi-text">Choose your format</h2>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {creationTypes.map(({ label, detail, icon: Icon }) => (
            <button key={label} type="button" onClick={onCreate} className="momi-card rounded-2xl p-4 min-h-[124px] text-left flex flex-col items-start gap-3">
              <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: '#FFE3E8', color: '#E3174A' }}><Icon size={19} /></span>
              <span>
                <span className="block text-sm font-bold momi-text">{label}</span>
                <span className="block mt-1 text-xs leading-relaxed momi-muted">{detail}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="momi-surface rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: '#FFF0C2', color: '#8A5B00' }}><Sparkles size={19} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-sm momi-text">Need an idea?</h2>
            <p className="text-xs momi-muted mt-0.5">Brainstorm your next post with Momi AI.</p>
          </div>
          <button type="button" onClick={onOpenAssistant} aria-label="Open Momi AI" className="w-10 h-10 rounded-xl flex items-center justify-center mc-btn-raised"><ArrowRight size={17} /></button>
        </div>
        <div className="border-t border-[var(--momi-border)] pt-3 flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center momi-surface"><Handshake size={19} className="momi-gold" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-sm momi-text">Creator opportunities</h2>
            <p className="text-xs momi-muted mt-0.5">Explore marketplace and collaboration opportunities.</p>
          </div>
          <button type="button" onClick={onOpenOpportunities} aria-label="Explore creator opportunities" className="w-10 h-10 rounded-xl flex items-center justify-center mc-btn-raised"><ArrowRight size={17} /></button>
        </div>
      </section>
    </div>
  </main>
);
