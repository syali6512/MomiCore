export type MomiAppKey = 'core' | 'lite' | 'messenger' | 'trade';

const RETURN_PATH_STORAGE_KEY = 'momi_auth_return_path';
const RETURN_PATH_TTL_MS = 30 * 60 * 1000; // 30 minutes
const FALLBACK_LIVE_ORIGIN =
  'https://ais-pre-jjkj2so66eaj4j7ftf2xme-116947563947.asia-east1.run.app';

const ALLOWED_PATH_PREFIXES = [
  '/',
  '/shorts',
  '/explore',
  '/chat',
  '/messenger',
  '/lite',
  '/trade',
  '/studio',
  '/profile',
  '/notifications',
  '/market',
  '/ebooks',
  '/books',
  '/music',
  '/anime',
  '/january-13',
  '/launch',
  '/pioneer',
  '/admin',
];

const AUTH_FLOW_PREFIXES = ['/login', '/signup', '/verify', '/forgot-password'];

function isAuthFlowPath(pathname: string): boolean {
  return AUTH_FLOW_PREFIXES.some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Strictly validates that a redirect target is a safe relative internal path
 * within MomiCore, Momi Lite, or Momi Messenger (blocks open redirects).
 */
export function sanitizeInternalReturnPath(
  raw: string | null | undefined,
  fallback = '/shorts'
): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // Reject control characters, backslashes, protocol-relative URLs, and schemes
  if (
    /[\u0000-\u001f\u007f\\]/.test(trimmed) ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//')
  ) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'https://momicore.local');
  } catch {
    return fallback;
  }

  if (parsed.origin !== 'https://momicore.local') {
    return fallback;
  }

  let pathname = parsed.pathname || '/';
  // Collapse any duplicate slashes
  pathname = pathname.replace(/\/{2,}/g, '/');

  // Never bounce users back to an auth screen
  if (isAuthFlowPath(pathname)) {
    return fallback;
  }

  const isAllowed =
    pathname === '/' ||
    ALLOWED_PATH_PREFIXES.some(
      prefix => prefix !== '/' && (pathname === prefix || pathname.startsWith(`${prefix}/`))
    );

  if (!isAllowed) {
    return fallback;
  }

  // Canonicalize standalone PWA roots to trailing slash to avoid redirect bounce
  if (pathname === '/messenger') pathname = '/messenger/';
  if (pathname === '/lite') pathname = '/lite/';
  if (pathname === '/trade') pathname = '/trade/';

  // Strip Supabase auth callback params if any leaked into search
  const params = new URLSearchParams(parsed.search);
  ['code', 'token_hash', 'type', 'access_token', 'refresh_token', 'error', 'error_description'].forEach(
    key => params.delete(key)
  );
  const cleanSearch = params.toString();

  return `${pathname}${cleanSearch ? `?${cleanSearch}` : ''}`;
}

export function getCurrentAppKey(pathname?: string): MomiAppKey {
  const path =
    pathname ??
    (typeof window !== 'undefined' ? window.location.pathname || '/' : '/');
  if (path === '/trade' || path.startsWith('/trade/')) return 'trade';
  if (path === '/messenger' || path.startsWith('/messenger/')) return 'messenger';
  if (path === '/lite' || path.startsWith('/lite/')) return 'lite';
  return 'core';
}

export function getDefaultReturnPathForApp(appKey: MomiAppKey): string {
  if (appKey === 'trade') return '/trade/';
  if (appKey === 'messenger') return '/messenger/';
  if (appKey === 'lite') return '/lite/';
  return '/shorts';
}

export function getCurrentReturnPath(): string {
  if (typeof window === 'undefined') return '/shorts';
  const rawPath = window.location.pathname || '/';
  if (isAuthFlowPath(rawPath)) {
    const queryReturn = new URLSearchParams(window.location.search).get('returnTo');
    if (queryReturn) {
      return sanitizeInternalReturnPath(queryReturn, '/shorts');
    }
    return peekAuthReturnPath() || '/shorts';
  }
  return sanitizeInternalReturnPath(`${rawPath}${window.location.search || ''}`, '/shorts');
}

export function saveAuthReturnPath(path: string): string {
  const safePath = sanitizeInternalReturnPath(path, '/shorts');
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        RETURN_PATH_STORAGE_KEY,
        JSON.stringify({ path: safePath, savedAt: Date.now() })
      );
    } catch {
      // Ignore storage restriction
    }
  }
  return safePath;
}

export function peekAuthReturnPath(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RETURN_PATH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { path?: unknown; savedAt?: unknown };
    if (typeof parsed?.path !== 'string' || typeof parsed?.savedAt !== 'number') {
      window.localStorage.removeItem(RETURN_PATH_STORAGE_KEY);
      return null;
    }
    if (Date.now() - parsed.savedAt > RETURN_PATH_TTL_MS) {
      window.localStorage.removeItem(RETURN_PATH_STORAGE_KEY);
      return null;
    }
    return sanitizeInternalReturnPath(parsed.path, '/shorts');
  } catch {
    return null;
  }
}

export function consumeAuthReturnPath(): string | null {
  const path = peekAuthReturnPath();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(RETURN_PATH_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return path;
}

export function getLiveOrigin(): string {
  if (
    typeof window !== 'undefined' &&
    window.location.origin &&
    !window.location.origin.includes('localhost') &&
    !window.location.origin.includes('127.0.0.1')
  ) {
    return window.location.origin;
  }
  return FALLBACK_LIVE_ORIGIN;
}

export function buildAuthRedirectUrl(returnPath?: string): string {
  const safePath = sanitizeInternalReturnPath(
    returnPath ?? getCurrentReturnPath(),
    '/shorts'
  );
  return `${getLiveOrigin()}${safePath}`;
}

export function isStandaloneEntryPath(path: string): boolean {
  const clean = path.split('?')[0] || '/';
  return (
    clean === '/messenger' ||
    clean.startsWith('/messenger/') ||
    clean === '/lite' ||
    clean.startsWith('/lite/') ||
    clean === '/trade' ||
    clean.startsWith('/trade/')
  );
}

/**
 * Returns true if the URL currently carries Supabase email-confirmation,
 * magic-link, or OAuth callback parameters.
 */
export function hasSupabaseAuthCallbackParams(): boolean {
  if (typeof window === 'undefined') return false;
  const search = window.location.search || '';
  const hash = window.location.hash || '';
  const params = new URLSearchParams(search);
  return Boolean(
    params.has('code') ||
      params.has('token_hash') ||
      params.get('type') === 'signup' ||
      params.get('type') === 'magiclink' ||
      params.get('type') === 'email' ||
      hash.includes('access_token=') ||
      hash.includes('type=signup') ||
      hash.includes('type=magiclink') ||
      hash.includes('type=email')
  );
}
