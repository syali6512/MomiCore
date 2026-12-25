import React, { useState } from 'react';
import {
  CHROMA_BACKGROUND_PRESETS,
  CHROMA_KEY_COLOR_PRESETS,
  ChromaKeyConfig,
  DEFAULT_CHROMA_KEY,
  SLOW_MO_PRESETS,
  SlowMoSpeed,
} from './videoEffects';
import {
  Gauge,
  ImagePlus,
  Loader2,
  Pipette,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';

interface VideoEffectsPanelProps {
  mediaType: 'video' | 'image';
  durationSeconds?: number;
  speed: SlowMoSpeed;
  chromaKey: ChromaKeyConfig;
  eyedropperActive?: boolean;
  baking?: boolean;
  bakeProgress?: number;
  onChangeSpeed: (speed: SlowMoSpeed) => void;
  onChangeChromaKey: (next: ChromaKeyConfig) => void;
  onToggleEyedropper?: () => void;
  onBakeVideo?: () => void;
  /** Hides Slow-Mo tab for image-only uploads (e.g. Vibe photos) */
  hideSlowMo?: boolean;
  compact?: boolean;
}

export const VideoEffectsPanel: React.FC<VideoEffectsPanelProps> = ({
  mediaType,
  durationSeconds = 0,
  speed,
  chromaKey,
  eyedropperActive = false,
  baking = false,
  bakeProgress = 0,
  onChangeSpeed,
  onChangeChromaKey,
  onToggleEyedropper,
  onBakeVideo,
  hideSlowMo = false,
  compact = false,
}) => {
  const showSlowMoTab = mediaType === 'video' && !hideSlowMo;
  const [activeTab, setActiveTab] = useState<'slowmo' | 'chroma'>(
    showSlowMoTab ? 'slowmo' : 'chroma'
  );

  const effectiveTab = showSlowMoTab ? activeTab : 'chroma';
  const hasAnyEffect = speed !== 1 || chromaKey.enabled;

  const handlePickBgImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeChromaKey({
          ...chromaKey,
          enabled: true,
          backgroundId: 'image',
          backgroundImageUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const resultedDuration =
    durationSeconds > 0 ? Math.round((durationSeconds / speed) * 10) / 10 : 0;

  return (
    <div
      className={`rounded-2xl border border-[#d89756]/45 bg-[linear-gradient(160deg,rgba(62,9,24,0.72)_0%,rgba(6,38,29,0.82)_100%)] ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      } shadow-lg`}
    >
      {/* Header + Tabs */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {showSlowMoTab && (
            <button
              type="button"
              onClick={() => setActiveTab('slowmo')}
              className={`min-h-[28px] px-3 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition ${
                effectiveTab === 'slowmo'
                  ? 'mc-btn-copper'
                  : 'mc-btn-raised text-[#dcd0bc]'
              }`}
            >
              <Gauge className="w-3 h-3" />
              <span>Slow-Mo</span>
              {speed !== 1 && (
                <span className="font-mono text-[10px] opacity-90">{speed}x</span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('chroma')}
            className={`min-h-[28px] px-3 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition ${
              effectiveTab === 'chroma'
                ? 'mc-btn-copper'
                : 'mc-btn-raised text-[#dcd0bc]'
            }`}
          >
            <Wand2 className="w-3 h-3" />
            <span>Chroma Key</span>
            {chromaKey.enabled && (
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            )}
          </button>
        </div>

        {hasAnyEffect && (
          <button
            type="button"
            onClick={() => {
              onChangeSpeed(1);
              onChangeChromaKey({ ...DEFAULT_CHROMA_KEY });
            }}
            aria-label="Reset effects"
            className="mc-btn-raised h-7 px-2 rounded-full text-[10px] font-semibold flex items-center gap-1 text-[#eeb97a]"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        )}
      </div>

      {/* SLOW-MO TAB */}
      {effectiveTab === 'slowmo' && showSlowMoTab && (
        <div className="space-y-2">
          <div className="grid grid-cols-4 gap-1.5">
            {SLOW_MO_PRESETS.map(preset => {
              const active = speed === preset.speed;
              return (
                <button
                  key={preset.speed}
                  type="button"
                  onClick={() => onChangeSpeed(preset.speed)}
                  aria-pressed={active}
                  className={`rounded-xl border px-2 py-2 text-center transition ${
                    active
                      ? 'border-[#eeb97a] bg-[#470819] text-[#fff4df] shadow-[0_0_12px_rgba(238,185,122,0.28)]'
                      : 'border-[#d89756]/25 bg-black/35 text-[#cbbba2] hover:border-[#eeb97a]/55'
                  }`}
                >
                  <div className="font-mono text-xs font-bold tabular-nums">
                    {preset.shortLabel}
                  </div>
                  <div className="text-[9px] font-semibold opacity-85 truncate">
                    {preset.label}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[10px] text-[#d8c7b2] px-0.5">
            <span>
              {speed === 1
                ? 'Select a slow-mo speed to preview and apply.'
                : `Slow-Mo active at ${speed}x playback speed`}
            </span>
            {resultedDuration > 0 && speed !== 1 && (
              <span className="font-mono tabular-nums text-[#6ee7b7] font-semibold">
                {Math.round(durationSeconds)}s → {resultedDuration}s
              </span>
            )}
          </div>
        </div>
      )}

      {/* CHROMA KEY TAB */}
      {effectiveTab === 'chroma' && (
        <div className="space-y-2.5">
          {/* Enable Switch + Key Color Picker */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                onChangeChromaKey({ ...chromaKey, enabled: !chromaKey.enabled })
              }
              aria-pressed={chromaKey.enabled}
              className={`min-h-[30px] px-3 rounded-full text-[11px] font-bold border transition flex items-center gap-1.5 ${
                chromaKey.enabled
                  ? 'bg-[#065f46] border-emerald-400/75 text-emerald-50'
                  : 'bg-black/40 border-[#d89756]/35 text-[#d8c7b2]'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>{chromaKey.enabled ? 'Green Screen ON' : 'Enable Chroma Key'}</span>
            </button>

            <div className="flex items-center gap-1.5">
              {CHROMA_KEY_COLOR_PRESETS.map(p => {
                const selected =
                  chromaKey.keyColor.toLowerCase() === p.hex.toLowerCase();
                return (
                  <button
                    key={p.hex}
                    type="button"
                    title={p.label}
                    aria-label={`Key color ${p.label}`}
                    onClick={() =>
                      onChangeChromaKey({
                        ...chromaKey,
                        enabled: true,
                        keyColor: p.hex,
                      })
                    }
                    className={`w-6 h-6 rounded-full border-2 transition ${
                      selected
                        ? 'border-[#f6d4a0] scale-110'
                        : 'border-white/30 hover:border-white/70'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                );
              })}

              <label
                title="Custom key color"
                className="relative w-6 h-6 rounded-full border-2 border-[#d89756]/60 overflow-hidden cursor-pointer"
                style={{ backgroundColor: chromaKey.keyColor }}
              >
                <input
                  type="color"
                  value={chromaKey.keyColor}
                  onChange={e =>
                    onChangeChromaKey({
                      ...chromaKey,
                      enabled: true,
                      keyColor: e.target.value,
                    })
                  }
                  className="opacity-0 w-full h-full cursor-pointer"
                />
              </label>

              {onToggleEyedropper && (
                <button
                  type="button"
                  onClick={() => {
                    if (!chromaKey.enabled) {
                      onChangeChromaKey({ ...chromaKey, enabled: true });
                    }
                    onToggleEyedropper();
                  }}
                  title="Pick color from preview"
                  aria-label="Pick chroma key color from preview"
                  className={`h-7 px-2 rounded-full text-[10px] font-bold border flex items-center gap-1 transition ${
                    eyedropperActive
                      ? 'bg-[#eeb97a] text-[#1b080d] border-[#fff4df]'
                      : 'bg-black/40 text-[#eeb97a] border-[#d89756]/40'
                  }`}
                >
                  <Pipette className="w-3 h-3" />
                  <span className="hidden sm:inline">Pick</span>
                </button>
              )}
            </div>
          </div>

          {chromaKey.enabled && (
            <>
              {eyedropperActive && (
                <p className="text-[10px] text-[#6ee7b7] font-semibold">
                  Tap directly on the background color in the preview above to key it out.
                </p>
              )}

              {/* Sliders: Tolerance, Edge Softness, Spill */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-[#d8c7b2] font-semibold">Tolerance</span>
                    <span className="font-mono tabular-nums text-[#eeb97a]">
                      {Math.round(chromaKey.similarity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.08}
                    max={0.68}
                    step={0.01}
                    value={chromaKey.similarity}
                    onChange={e =>
                      onChangeChromaKey({
                        ...chromaKey,
                        similarity: Number(e.target.value),
                      })
                    }
                    className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-white/20 accent-[#eeb97a]"
                  />
                </label>

                <label className="space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-[#d8c7b2] font-semibold">Edge Soft</span>
                    <span className="font-mono tabular-nums text-[#eeb97a]">
                      {Math.round(chromaKey.smoothness * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.02}
                    max={0.32}
                    step={0.01}
                    value={chromaKey.smoothness}
                    onChange={e =>
                      onChangeChromaKey({
                        ...chromaKey,
                        smoothness: Number(e.target.value),
                      })
                    }
                    className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-white/20 accent-[#eeb97a]"
                  />
                </label>

                <label className="space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-[#d8c7b2] font-semibold">Despill</span>
                    <span className="font-mono tabular-nums text-[#eeb97a]">
                      {Math.round(chromaKey.spillSuppression * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={chromaKey.spillSuppression}
                    onChange={e =>
                      onChangeChromaKey({
                        ...chromaKey,
                        spillSuppression: Number(e.target.value),
                      })
                    }
                    className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-white/20 accent-[#10b981]"
                  />
                </label>
              </div>

              {/* Replacement Background Picker */}
              <div className="space-y-1">
                <span className="block text-[10px] font-semibold text-[#d8c7b2]">
                  Replacement Background
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {CHROMA_BACKGROUND_PRESETS.map(bg => {
                    const active = chromaKey.backgroundId === bg.id;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() =>
                          onChangeChromaKey({
                            ...chromaKey,
                            backgroundId: bg.id,
                          })
                        }
                        className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-[10px] font-bold text-white transition ${
                          active
                            ? 'border-[#f6d4a0] ring-1 ring-[#eeb97a]'
                            : 'border-white/20 opacity-85 hover:opacity-100'
                        }`}
                        style={{ background: bg.css }}
                      >
                        {bg.label}
                      </button>
                    );
                  })}

                  <label
                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[10px] font-bold cursor-pointer ${
                      chromaKey.backgroundId === 'solid'
                        ? 'border-[#f6d4a0] text-white'
                        : 'border-white/25 text-[#d8c7b2]'
                    }`}
                    style={{ backgroundColor: chromaKey.backgroundColor }}
                  >
                    <span>Color</span>
                    <input
                      type="color"
                      value={chromaKey.backgroundColor}
                      onChange={e =>
                        onChangeChromaKey({
                          ...chromaKey,
                          backgroundId: 'solid',
                          backgroundColor: e.target.value,
                        })
                      }
                      className="sr-only"
                    />
                  </label>

                  <label className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#d89756]/45 bg-black/45 text-[10px] font-bold text-[#f7e7c4] cursor-pointer hover:border-[#eeb97a]">
                    <ImagePlus className="w-3 h-3 text-[#eeb97a]" />
                    <span>
                      {chromaKey.backgroundId === 'image' ? 'Change BG' : 'Photo BG'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePickBgImage}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Optional Bake-Into-File Action (for upload modals) */}
      {mediaType === 'video' && hasAnyEffect && onBakeVideo && (
        <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-2">
          <span className="text-[10px] text-[#cbbba2] leading-tight">
            {chromaKey.backgroundId === 'image' && chromaKey.enabled
              ? 'Custom photo BG will be baked into your video.'
              : 'Live FX work automatically — or bake into the file.'}
          </span>
          <button
            type="button"
            onClick={onBakeVideo}
            disabled={baking}
            className="shrink-0 min-h-[28px] px-3 rounded-full mc-btn-raised border border-[#eeb97a]/55 text-[10px] font-bold text-[#f7e7c4] flex items-center gap-1.5 disabled:opacity-60"
          >
            {baking ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-[#eeb97a]" />
                <span className="font-mono tabular-nums">{bakeProgress}%</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3 h-3 text-[#eeb97a]" />
                <span>Bake FX</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
