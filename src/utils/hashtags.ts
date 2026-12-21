export const HASHTAG_REGEX = /#[a-zA-Z0-9_]{2,40}/g;

export function extractHashtags(text: string): string[] {
  if (!text) return [];
  const matches = text.match(HASHTAG_REGEX) || [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const normalized = raw.toLowerCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      out.push(raw);
    }
  }
  return out;
}

export interface TrendingHashtag {
  tag: string; // normalized lowercase e.g. "#cinema"
  display: string; // first-seen display casing
  count: number;
  likes: number;
}

export function buildTrendingHashtags(
  items: Array<{ caption: string; likesCount?: number }>
): TrendingHashtag[] {
  const map = new Map<string, TrendingHashtag>();
  for (const item of items) {
    const tags = extractHashtags(item.caption || '');
    for (const raw of tags) {
      const key = raw.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.likes += Math.max(0, Number(item.likesCount || 0));
      } else {
        map.set(key, {
          tag: key,
          display: raw,
          count: 1,
          likes: Math.max(0, Number(item.likesCount || 0)),
        });
      }
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.count * 10 + b.likes - (a.count * 10 + a.likes))
    .slice(0, 14);
}

export function splitCaptionWithHashtags(
  text: string
): Array<{ type: 'text' | 'tag'; value: string }> {
  if (!text) return [];
  const parts: Array<{ type: 'text' | 'tag'; value: string }> = [];
  const re = new RegExp(HASHTAG_REGEX.source, 'g');
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push({ type: 'text', value: text.slice(lastIdx, match.index) });
    }
    parts.push({ type: 'tag', value: match[0] });
    lastIdx = re.lastIndex;
  }
  if (lastIdx < text.length) {
    parts.push({ type: 'text', value: text.slice(lastIdx) });
  }
  return parts;
}
