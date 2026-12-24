import React, { useState } from 'react';
import {
  Box,
  MapPin,
  Film,
  Gamepad2,
  Lock,
  Sparkles,
  ExternalLink,
  Monitor,
  Smartphone,
  ShieldCheck,
} from 'lucide-react';
import { Studio3DShowcase } from './Studio3DShowcase';
import { CreatorMapFinder } from './CreatorMapFinder';

type ToolTab = 'studio3d' | 'maps' | 'video' | 'genie';

const TOOL_ITEMS: Array<{
  id: ToolTab;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  locked?: boolean;
}> = [
  {
    id: 'studio3d',
    label: '3D Studio Showcase',
    subtitle: 'Interactive WebGL stage',
    icon: Box,
  },
  {
    id: 'maps',
    label: 'Creator Map Finder',
    subtitle: 'Live Maps grounding',
    icon: MapPin,
  },
  {
    id: 'video',
    label: 'Text-to-Video Studio',
    subtitle: '16:9 & 9:16 • Paid key',
    icon: Film,
    locked: true,
  },
  {
    id: 'genie',
    label: 'Genie 4 Playable Worlds',
    subtitle: 'Live worlds • Paid key',
    icon: Gamepad2,
    locked: true,
  },
];

export const AdminToolsSection: React.FC = () => {
  const [activeTool, setActiveTool] = useState<ToolTab>('studio3d');
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoPromptDraft, setVideoPromptDraft] = useState('');
  const [geniePromptDraft, setGeniePromptDraft] = useState('');

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d89756]/30 bg-[#19050b]/85 px-5 py-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#eeb97a]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#34d399]" />
            <span>Admin-Only Lab</span>
          </div>
          <h2 className="text-base font-bold text-[#fff4df]" style={{ fontFamily: 'Cinzel, serif' }}>
            MomiCore Tools Workspace
          </h2>
          <p className="text-xs text-[#cbbba2]">
            Free-tier tools are active now. Paid video and live-world tools are staged and wait for your signal.
          </p>
        </div>

        <a
          href="/assistant"
          className="momi-btn-secondary inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-semibold whitespace-nowrap"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#eeb97a]" />
          <span>Open MomiCore AI</span>
          <ExternalLink className="h-3 w-3 opacity-75" />
        </a>
      </div>

      {/* Tool switcher */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {TOOL_ITEMS.map(item => {
          const Icon = item.icon;
          const isActive = activeTool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTool(item.id)}
              className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                isActive
                  ? 'border-[#eeb97a] bg-gradient-to-br from-[#470819] to-[#063326]'
                  : 'border-[#d89756]/25 bg-[#150509] hover:border-[#eeb97a]/55'
              }`}
            >
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  isActive
                    ? 'border-[#eeb97a]/60 bg-[#1a050b]/70 text-[#eeb97a]'
                    : 'border-[#d89756]/25 bg-[#1f070e] text-[#cbbba2]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-bold text-[#fff4df]">{item.label}</span>
                  {item.locked && <Lock className="h-3 w-3 shrink-0 text-[#eeb97a]" />}
                </div>
                <p className="mt-0.5 truncate text-[11px] text-[#cbbba2]">{item.subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Tool View */}
      {activeTool === 'studio3d' && <Studio3DShowcase />}
      {activeTool === 'maps' && <CreatorMapFinder />}

      {activeTool === 'video' && (
        <div className="rounded-3xl border border-[#d89756]/35 bg-[#16050a] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#eeb97a]">
                <Lock className="h-3.5 w-3.5" />
                <span>Staged · Paid Key Required</span>
              </div>
              <h3 className="text-lg font-bold text-[#fff4df]" style={{ fontFamily: 'Cinzel, serif' }}>
                Text-to-Video Studio (16:9 &amp; 9:16)
              </h3>
              <p className="text-xs leading-relaxed text-[#cbbba2]">
                Requires a paid Gemini API key (<code className="font-mono text-[#eeb97a]">gemini-omni-1.2-flash</code>) — ready to activate when you choose. No paid API calls are made in this phase.
              </p>
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-[#d89756]/30 bg-[#0d0206] p-1">
              <button
                type="button"
                onClick={() => setVideoAspect('16:9')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  videoAspect === '16:9'
                    ? 'bg-[#470819] text-[#fff4df]'
                    : 'text-[#cbbba2] hover:text-white'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>16:9</span>
              </button>
              <button
                type="button"
                onClick={() => setVideoAspect('9:16')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  videoAspect === '9:16'
                    ? 'bg-[#470819] text-[#fff4df]'
                    : 'text-[#cbbba2] hover:text-white'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>9:16</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-3">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#cbbba2]">
                Draft Scene Prompt
              </label>
              <textarea
                rows={4}
                value={videoPromptDraft}
                onChange={e => setVideoPromptDraft(e.target.value)}
                placeholder="Describe a shot for your next MomiCore reel or promo..."
                className="w-full rounded-2xl border border-[#d89756]/25 bg-[#0e0307] p-3.5 text-xs text-[#fff4df] placeholder-[#8f7b6a] focus:border-[#eeb97a] focus:outline-none"
              />
              <button
                type="button"
                disabled
                className="inline-flex min-h-[42px] cursor-not-allowed items-center gap-2 rounded-xl border border-[#d89756]/30 bg-[#2a0c15]/60 px-4 text-xs font-semibold text-[#cbbba2]"
              >
                <Lock className="h-3.5 w-3.5 text-[#eeb97a]" />
                <span>Generate Video — Waiting for Paid Key Activation</span>
              </button>
            </div>

            <div className="lg:col-span-5 flex items-center justify-center">
              <div
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#d89756]/40 bg-[#0d0206] text-center p-4 transition-all ${
                  videoAspect === '16:9' ? 'w-full aspect-video max-w-md' : 'h-[300px] aspect-[9/16]'
                }`}
              >
                <Film className="h-7 w-7 text-[#eeb97a]/70" />
                <p className="text-xs font-semibold text-[#f7e7c4]">{videoAspect} Output Frame</p>
                <p className="text-[11px] text-[#8f7b6a]">
                  Supports synchronized audio &amp; MP4 download when enabled
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTool === 'genie' && (
        <div className="rounded-3xl border border-[#d89756]/35 bg-[#16050a] p-6 space-y-5">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#eeb97a]">
              <Lock className="h-3.5 w-3.5" />
              <span>Staged · Paid Key Required</span>
            </div>
            <h3 className="text-lg font-bold text-[#fff4df]" style={{ fontFamily: 'Cinzel, serif' }}>
              Genie 4 Real-Time Playable Worlds
            </h3>
            <p className="text-xs leading-relaxed text-[#cbbba2]">
              Requires a paid Gemini API key (<code className="font-mono text-[#eeb97a]">models/genie-4</code>) — ready to activate when you choose. No live sessions are billed or started in this phase.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-3">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#cbbba2]">
                Draft World Prompt
              </label>
              <textarea
                rows={4}
                value={geniePromptDraft}
                onChange={e => setGeniePromptDraft(e.target.value)}
                placeholder="Describe an interactive creator world (e.g., moody neon rooftop film set at dusk)..."
                className="w-full rounded-2xl border border-[#d89756]/25 bg-[#0e0307] p-3.5 text-xs text-[#fff4df] placeholder-[#8f7b6a] focus:border-[#eeb97a] focus:outline-none"
              />
              <button
                type="button"
                disabled
                className="inline-flex min-h-[42px] cursor-not-allowed items-center gap-2 rounded-xl border border-[#d89756]/30 bg-[#2a0c15]/60 px-4 text-xs font-semibold text-[#cbbba2]"
              >
                <Lock className="h-3.5 w-3.5 text-[#eeb97a]" />
                <span>Launch Playable World — Waiting for Paid Key Activation</span>
              </button>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[#d89756]/25 bg-[#0e0307] p-4 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#eeb97a]">
                Planned Session Controls
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-[#d89756]/20 bg-[#18050b] p-2.5">
                  <p className="font-mono text-[11px] text-[#fff4df]">W A S D</p>
                  <p className="text-[10px] text-[#cbbba2]">Move camera / avatar</p>
                </div>
                <div className="rounded-xl border border-[#d89756]/20 bg-[#18050b] p-2.5">
                  <p className="font-mono text-[11px] text-[#fff4df]">Arrow Keys</p>
                  <p className="text-[10px] text-[#cbbba2]">Look &amp; turn</p>
                </div>
                <div className="rounded-xl border border-[#d89756]/20 bg-[#18050b] p-2.5">
                  <p className="font-mono text-[11px] text-[#34d399]">120s Cap</p>
                  <p className="text-[10px] text-[#cbbba2]">Auto session limit</p>
                </div>
                <div className="rounded-xl border border-[#d89756]/20 bg-[#18050b] p-2.5">
                  <p className="font-mono text-[11px] text-[#eeb97a]">Stop Button</p>
                  <p className="text-[10px] text-[#cbbba2]">Ends billing immediately</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
