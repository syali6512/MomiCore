const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function sanitizeHttpUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed or dangerous schemes (javascript:, data:, vbscript:, etc.)
  }
  return undefined;
}

const SAFE_BLOB_URL_RE = /^blob:https?:\/\/[^\s<>"'`\\]+$/i;

export function sanitizeMediaSrc(raw?: string | null, fallback = ''): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // Allow safe local relative asset/media paths without path traversal
  if (
    (trimmed.startsWith('/assets/') ||
      trimmed.startsWith('/media/') ||
      trimmed.startsWith('/shorts-media/') ||
      trimmed.startsWith('/slides-media/') ||
      trimmed.startsWith('/pioneers-media/') ||
      trimmed.startsWith('/src/assets/')) &&
    !trimmed.includes('..') &&
    !/[\s<>"'`\\]/.test(trimmed)
  ) {
    return trimmed;
  }

  // Allow raster image data URLs (explicitly excludes SVG/HTML data URLs)
  if (SAFE_IMAGE_DATA_URL_RE.test(trimmed)) {
    return trimmed;
  }

  // Allow browser-generated blob: preview URLs (origin-bound http/https only)
  if (SAFE_BLOB_URL_RE.test(trimmed)) {
    return trimmed;
  }

  const httpUrl = sanitizeHttpUrl(trimmed);
  return httpUrl || fallback;
}

export function sanitizeCsvCell(value: unknown): string {
  let raw = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(raw)) {
    raw = `'${raw}`;
  }
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}
