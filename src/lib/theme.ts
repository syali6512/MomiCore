export type MomiThemeMode =
  | 'momi'
  | 'dark'
  | 'light'
  | 'silk'
  | 'amethyst'
  | 'sapphire'
  | 'ruby'
  | 'obsidian-teal';

export const DEFAULT_THEME_MODE: MomiThemeMode = 'ruby';

const PERSISTENT_THEME_KEY = 'momicore_theme_preference_v1';
const LEGACY_LOCAL_KEYS = ['momicore_theme_mode', 'momi_theme', 'theme'];

export interface ThemeOptionItem {
  mode: MomiThemeMode;
  label: string;
  shortLabel: string;
  hint: string;
  swatch: string;
}

export const THEME_OPTIONS: ThemeOptionItem[] = [
  { mode: 'momi', label: 'Emerald Royal', shortLabel: 'Emerald', hint: 'Emerald · Off-white · Gold', swatch: 'linear-gradient(135deg, #064b36, #0d8b65, #f2e9d8)' },
  { mode: 'silk', label: 'Silk Blue', shortLabel: 'Silk Blue', hint: 'Silk blue · Off-white · Gold', swatch: 'linear-gradient(135deg, #173e70, #79a9d2, #f6f1e7)' },
  { mode: 'amethyst', label: 'Royal Amethyst', shortLabel: 'Amethyst', hint: 'Amethyst · Pearl · Gold', swatch: 'linear-gradient(135deg, #35104f, #9658bd, #f4e8f2)' },
  { mode: 'sapphire', label: 'Sapphire Teal', shortLabel: 'Sapphire', hint: 'Deep teal · Icy white · Gold', swatch: 'linear-gradient(135deg, #063d49, #078d91, #d9f1e9)' },
  { mode: 'ruby', label: 'Ruby Signature', shortLabel: 'Ruby', hint: 'Ruby · Plum · Butter · White', swatch: 'linear-gradient(135deg, #650d2b, #b51e48, #f7eee2)' },
  { mode: 'dark', label: 'Obsidian Gold', shortLabel: 'Obsidian Gold', hint: 'Black · Metallic gold', swatch: 'linear-gradient(135deg, #050505, #292018, #d8a64d)' },
  { mode: 'obsidian-teal', label: 'Obsidian Teal', shortLabel: 'Obsidian Teal', hint: 'Black · Electric teal', swatch: 'linear-gradient(135deg, #05090b, #063b40, #22d3c5)' },
  { mode: 'light', label: 'Ivory Lagoon', shortLabel: 'Ivory Lagoon', hint: 'Off-white · Teal · Gold', swatch: 'linear-gradient(135deg, #fffaf0, #dff2ed, #0b7777)' },
];

const THEME_MODES = THEME_OPTIONS.map(option => option.mode);

export function getInitialThemeMode(): MomiThemeMode {
  if (typeof window === 'undefined') return DEFAULT_THEME_MODE;
  try {
    for (const key of LEGACY_LOCAL_KEYS) window.localStorage.removeItem(key);
    const raw = window.localStorage.getItem(PERSISTENT_THEME_KEY);
    if (THEME_MODES.includes(raw as MomiThemeMode)) return raw as MomiThemeMode;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_THEME_MODE;
}

export const getSavedThemeMode = getInitialThemeMode;

export function applyThemeMode(mode: MomiThemeMode): MomiThemeMode {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', mode);
    const lightModes: MomiThemeMode[] = ['light', 'silk', 'amethyst', 'sapphire', 'ruby'];
    if (lightModes.includes(mode)) root.classList.remove('dark');
    else root.classList.add('dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const colors: Record<MomiThemeMode, string> = {
        momi: '#073d2e',
        dark: '#080808',
        light: '#fffaf0',
        silk: '#eaf2f8',
        amethyst: '#f5edf7',
        sapphire: '#eaf7f4',
        ruby: '#fbf1eb',
        'obsidian-teal': '#061416',
      };
      meta.setAttribute('content', colors[mode]);
    }
  }
  return mode;
}

export function saveThemeOption(mode: MomiThemeMode): MomiThemeMode {
  if (typeof window !== 'undefined') {
    try {
      if (mode === DEFAULT_THEME_MODE) window.localStorage.removeItem(PERSISTENT_THEME_KEY);
      else window.localStorage.setItem(PERSISTENT_THEME_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }
  return applyThemeMode(mode);
}

export function nextThemeMode(current: MomiThemeMode): MomiThemeMode {
  const index = THEME_MODES.indexOf(current);
  return THEME_MODES[(index + 1) % THEME_MODES.length];
}

export function formatThemeModeLabel(mode: MomiThemeMode): string {
  return THEME_OPTIONS.find(option => option.mode === mode)?.shortLabel || 'Emerald';
}
