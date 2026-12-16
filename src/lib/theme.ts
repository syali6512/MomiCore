export type MomiThemeMode = 'momi' | 'dark' | 'light';

export const DEFAULT_THEME_MODE: MomiThemeMode = 'momi';

const SESSION_THEME_KEY = 'momicore_session_theme_v1';
const LEGACY_LOCAL_KEYS = ['momicore_theme_mode', 'momi_theme', 'theme'];

export interface ThemeOptionItem {
  mode: MomiThemeMode;
  label: string;
  shortLabel: string;
  hint: string;
  swatch: string;
}

export const THEME_OPTIONS: ThemeOptionItem[] = [
  {
    mode: 'momi',
    label: 'Momi (Default)',
    shortLabel: 'Momi',
    hint: 'Maroon & Emerald',
    swatch: 'linear-gradient(135deg, #5e0c21 0%, #093b2d 100%)',
  },
  {
    mode: 'dark',
    label: 'Dark',
    shortLabel: 'Dark',
    hint: 'Deep Obsidian',
    swatch: 'linear-gradient(135deg, #1b1b24 0%, #0b0c10 100%)',
  },
  {
    mode: 'light',
    label: 'Light',
    shortLabel: 'Light',
    hint: 'Warm Ivory',
    swatch: 'linear-gradient(135deg, #faf4ee 0%, #e4f2eb 100%)',
  },
];

export function getInitialThemeMode(): MomiThemeMode {
  if (typeof window === 'undefined') return DEFAULT_THEME_MODE;
  try {
    // Clear any legacy permanent theme overrides so every fresh entry starts in Momi theme
    for (const key of LEGACY_LOCAL_KEYS) {
      window.localStorage.removeItem(key);
    }
    const raw = window.sessionStorage.getItem(SESSION_THEME_KEY);
    if (raw === 'momi' || raw === 'dark' || raw === 'light') {
      return raw;
    }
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
    if (mode === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        'content',
        mode === 'light' ? '#faf6ef' : mode === 'dark' ? '#0d0e13' : '#4b091a'
      );
    }
  }
  return mode;
}

export function saveThemeOption(mode: MomiThemeMode): MomiThemeMode {
  if (typeof window !== 'undefined') {
    try {
      if (mode === DEFAULT_THEME_MODE) {
        window.sessionStorage.removeItem(SESSION_THEME_KEY);
      } else {
        window.sessionStorage.setItem(SESSION_THEME_KEY, mode);
      }
    } catch {
      // Ignore storage errors
    }
  }
  return applyThemeMode(mode);
}

export function nextThemeMode(current: MomiThemeMode): MomiThemeMode {
  if (current === 'momi') return 'dark';
  if (current === 'dark') return 'light';
  return 'momi';
}

export function formatThemeModeLabel(mode: MomiThemeMode): string {
  if (mode === 'light') return 'Light';
  if (mode === 'dark') return 'Dark';
  return 'Momi';
}
