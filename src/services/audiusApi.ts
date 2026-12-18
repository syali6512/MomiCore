export interface AudiusTrack {
  id: string;
  title: string;
  artistName: string;
  artistHandle: string;
  coverUrl: string;
  durationSeconds: number;
  genre: string;
  playCount: number;
  streamUrl: string;
}

const DEFAULT_BASE_API = 'https://discoveryprovider.audius.co/v1';
const APP_NAME = 'MomiCore';

function sanitizeArtworkUrl(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function getAudiusStreamUrl(trackId: string, baseApi: string = DEFAULT_BASE_API): string {
  const cleanBase = baseApi.replace(/\/+$/, '');
  return `${cleanBase}/tracks/${encodeURIComponent(trackId)}/stream?app_name=${APP_NAME}`;
}

function mapAudiusTrack(row: any, baseApi: string): AudiusTrack | null {
  const id = String(row?.id || '').trim();
  if (!id) return null;
  const user = row?.user || {};
  const artwork = row?.artwork || {};
  const coverUrl = sanitizeArtworkUrl(
    artwork['480x480'] || artwork['1000x1000'] || artwork['150x150'] || row?.cover_art
  );
  const title = String(row?.title || 'Untitled Track').trim();
  const artistName = String(user?.name || user?.handle || 'Unknown Artist').trim();
  const artistHandle = String(user?.handle || '').trim();
  const durationSeconds = Number.isFinite(Number(row?.duration)) ? Number(row.duration) : 0;
  const genre = String(row?.genre || '').trim();
  const playCount = Number.isFinite(Number(row?.play_count)) ? Number(row.play_count) : 0;

  return {
    id,
    title,
    artistName,
    artistHandle,
    coverUrl,
    durationSeconds,
    genre,
    playCount,
    streamUrl: getAudiusStreamUrl(id, baseApi),
  };
}

let cachedWorkingBaseApi: string | null = null;

async function resolveAudiusHost(): Promise<string> {
  if (cachedWorkingBaseApi) return cachedWorkingBaseApi;
  try {
    const res = await fetch('https://api.audius.co');
    if (res.ok) {
      const json = await res.json();
      const hosts = Array.isArray(json?.data) ? json.data : [];
      const first = hosts.find((h: unknown) => typeof h === 'string' && h.startsWith('https://'));
      if (first) {
        const base = `${first.replace(/\/+$/, '')}/v1`;
        cachedWorkingBaseApi = base;
        return base;
      }
    }
  } catch {
    // Fall back to default discovery provider
  }
  return DEFAULT_BASE_API;
}

async function fetchTrackArray(url: string): Promise<any[] | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const payload = await res.json();
    const list = Array.isArray(payload?.data) ? payload.data : null;
    return list && list.length > 0 ? list : [];
  } catch {
    return null;
  }
}

export async function fetchTrendingAudiusTracks(limit = 20): Promise<AudiusTrack[]> {
  const candidates: Array<{ url: string; baseApi: string }> = [
    {
      url: `${DEFAULT_BASE_API}/trending/underground?genre=all&limit=${limit}&app_name=${APP_NAME}`,
      baseApi: DEFAULT_BASE_API,
    },
    {
      url: `${DEFAULT_BASE_API}/tracks/trending/underground?genre=all&limit=${limit}&app_name=${APP_NAME}`,
      baseApi: DEFAULT_BASE_API,
    },
    {
      url: `${DEFAULT_BASE_API}/tracks/trending?genre=all&limit=${limit}&app_name=${APP_NAME}`,
      baseApi: DEFAULT_BASE_API,
    },
  ];

  for (const cand of candidates) {
    const rows = await fetchTrackArray(cand.url);
    if (rows && rows.length > 0) {
      const mapped = rows
        .map(r => mapAudiusTrack(r, cand.baseApi))
        .filter((t): t is AudiusTrack => Boolean(t));
      if (mapped.length > 0) return mapped;
    }
  }

  // Fallback to dynamic discovery provider host from api.audius.co
  const altBase = await resolveAudiusHost();
  if (altBase !== DEFAULT_BASE_API) {
    const altUrls = [
      `${altBase}/tracks/trending/underground?genre=all&limit=${limit}&app_name=${APP_NAME}`,
      `${altBase}/tracks/trending?limit=${limit}&app_name=${APP_NAME}`,
    ];
    for (const url of altUrls) {
      const rows = await fetchTrackArray(url);
      if (rows && rows.length > 0) {
        const mapped = rows
          .map(r => mapAudiusTrack(r, altBase))
          .filter((t): t is AudiusTrack => Boolean(t));
        if (mapped.length > 0) return mapped;
      }
    }
  }

  throw new Error('Could not load trending songs from Audius right now.');
}

export async function searchAudiusTracks(query: string): Promise<AudiusTrack[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return fetchTrendingAudiusTracks(20);
  }

  const encoded = encodeURIComponent(trimmed);
  const baseCandidates = [DEFAULT_BASE_API];
  const altBase = cachedWorkingBaseApi || (await resolveAudiusHost());
  if (altBase && !baseCandidates.includes(altBase)) {
    baseCandidates.push(altBase);
  }

  for (const baseApi of baseCandidates) {
    const rows = await fetchTrackArray(
      `${baseApi}/tracks/search?query=${encoded}&app_name=${APP_NAME}`
    );
    if (rows !== null) {
      return rows
        .map(r => mapAudiusTrack(r, baseApi))
        .filter((t): t is AudiusTrack => Boolean(t));
    }
  }

  throw new Error('Could not search Audius tracks right now.');
}

export function formatTrackDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
