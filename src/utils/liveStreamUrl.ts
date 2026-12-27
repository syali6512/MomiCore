import { LiveExternalKind } from '../types/live';

export interface ParsedExternalStream {
  url: string;
  kind: LiveExternalKind;
  embedUrl?: string;
}

/** Extracts safe YouTube embed URL if given a youtube.com or youtu.be link. */
function parseYouTubeEmbed(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  let videoId = '';
  if (host === 'youtu.be') {
    videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
  } else if (host.includes('youtube.com')) {
    if (parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.split('/live/')[1]?.split('/')[0] || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || '';
    } else {
      videoId = parsed.searchParams.get('v') || '';
    }
  }
  const clean = videoId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  if (!clean) return null;
  return `https://www.youtube-nocookie.com/embed/${clean}?autoplay=1&playsinline=1&rel=0`;
}

export function parseExternalStreamUrl(raw: string): ParsedExternalStream | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtube.com') || host === 'youtu.be') {
      const embedUrl = parseYouTubeEmbed(parsed);
      if (!embedUrl) return null;
      return { url: parsed.toString(), kind: 'youtube', embedUrl };
    }
    if (/\.m3u8(\?|$)/i.test(parsed.pathname + parsed.search)) {
      return { url: parsed.toString(), kind: 'hls' };
    }
    return { url: parsed.toString(), kind: 'video' };
  } catch {
    return null;
  }
}

export function buildLiveWsUrl(): string {
  if (typeof window === 'undefined') return '';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/live`;
}
