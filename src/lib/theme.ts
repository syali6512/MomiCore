export type MomiThemeMode = 'momi' | 'dark' | 'light';

const THEME_STORAGE_KEY = 'momicore_theme_mode';

export function getSavedThemeMode(): MomiThemeMode {
  if (typeof window === 'undefined') return 'momi';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'momi') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'momi';
}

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
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }
  return mode;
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
