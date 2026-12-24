import React, { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown, SunMoon } from 'lucide-react';
import {
  MomiThemeMode,
  THEME_OPTIONS,
  formatThemeModeLabel,
} from '../lib/theme';

interface ThemeMenuButtonProps {
  themeMode: MomiThemeMode;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme?: () => void;
  compactOnXs?: boolean;
  size?: 'sm' | 'md';
}

export const ThemeMenuButton: React.FC<ThemeMenuButtonProps> = ({
  themeMode,
  onSelectTheme,
  onCycleTheme,
  compactOnXs = false,
  size = 'md',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleTriggerClick = () => {
    if (onSelectTheme) {
      setOpen(prev => !prev);
      return;
    }
    onCycleTheme?.();
  };

  const buttonSizeClass =
    size === 'sm'
      ? 'min-h-[36px] px-2.5 py-1 rounded-xl text-[11px]'
      : 'h-9 px-2.5 rounded-full text-[11px]';

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={handleTriggerClick}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Theme mode: ${formatThemeModeLabel(themeMode)}`}
        className={`mc-btn-raised ${buttonSizeClass} font-semibold flex items-center gap-1 whitespace-nowrap`}
      >
        <SunMoon className="w-3.5 h-3.5 momi-gold shrink-0" />
        <span className={compactOnXs ? 'hidden xs:inline' : ''}>
          {formatThemeModeLabel(themeMode)}
        </span>
        {onSelectTheme && (
          <ChevronDown
            className={`w-3 h-3 momi-muted transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        )}
      </button>

      {open && onSelectTheme && (
        <div
          role="menu"
          aria-label="Theme options"
          className="absolute right-0 mt-1.5 w-64 max-h-[72vh] overflow-y-auto rounded-2xl momi-modal p-1.5 z-50 border border-[#d89756]/45"
        >
          <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] momi-muted">
            Theme Studio
          </p>
          <div className="space-y-1">
            {THEME_OPTIONS.map(opt => {
              const active = themeMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onSelectTheme(opt.mode);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition ${
                    active ? 'mc-btn-copper' : 'hover:bg-[#d89756]/12 momi-text'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded-full border border-[#eeb97a]/70 shrink-0"
                      style={{ background: opt.swatch }}
                    />
                    <div className="min-w-0 leading-tight">
                      <span className="block text-[11px] font-bold truncate">
                        {opt.label}
                      </span>
                      <span
                        className={`block text-[9px] truncate ${
                          active ? 'text-[#240b11]/80 font-semibold' : 'momi-muted'
                        }`}
                      >
                        {opt.hint}
                      </span>
                    </div>
                  </div>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
