import { createClient, type SupabaseClient } from '@supabase/supabase-js';

declare const __SUPABASE_URL__: string;
declare const __SUPABASE_KEY__: string;

const supabaseUrl = (
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  (typeof __SUPABASE_URL__ !== 'undefined' ? __SUPABASE_URL__ : '')
)?.trim();

const supabasePublishableKey = (
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  (typeof __SUPABASE_KEY__ !== 'undefined' ? __SUPABASE_KEY__ : '')
)?.trim();

function isValidHttpUrl(value?: string): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = Boolean(
  isValidHttpUrl(supabaseUrl) &&
    supabasePublishableKey &&
    !supabaseUrl.includes('your-project-id') &&
    !supabasePublishableKey.includes('PASTE_YOUR') &&
    !supabasePublishableKey.includes('your-')
);

const clientUrl = isValidHttpUrl(supabaseUrl)
  ? supabaseUrl
  : 'https://gwwhdxpjxtjquluemldq.supabase.co';

const clientKey =
  supabasePublishableKey && supabasePublishableKey.length > 0
    ? supabasePublishableKey
    : 'sb_publishable_placeholder';

// Safe storage adapter that never throws SecurityError in restricted iframes / WebViews
const memoryStorage = new Map<string, string>();
const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryStorage.get(key) ?? null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      memoryStorage.set(key, value);
    }
  },
  removeItem: (key: string): void => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      memoryStorage.delete(key);
    }
  },
};

export const supabaseClientUrl = clientUrl;
export const supabaseClientKey = clientKey;

export function getSupabaseResumableEndpoint(): string {
  try {
    const parsed = new URL(clientUrl);
    if (parsed.hostname.endsWith('.supabase.co') && !parsed.hostname.endsWith('.storage.supabase.co')) {
      const ref = parsed.hostname.replace(/\.supabase\.co$/i, '');
      return `https://${ref}.storage.supabase.co/storage/v1/upload/resumable`;
    }
    return `${clientUrl.replace(/\/$/, '')}/storage/v1/upload/resumable`;
  } catch {
    return `${clientUrl.replace(/\/$/, '')}/storage/v1/upload/resumable`;
  }
}

export const supabase: SupabaseClient = createClient(clientUrl, clientKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: safeStorage,
  },
});
