export type ShareTargetKind = 'post' | 'video' | 'short' | 'vibe' | 'studio';

function getAppOrigin(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

/**
 * Generates a real-time deep-link URL pointing directly to the exact
 * MomiCore post, long video, short, vibe, or studio page.
 */
export function buildShareUrl(kind: ShareTargetKind, targetId: string): string {
  const origin = getAppOrigin();
  const safeId = encodeURIComponent(String(targetId || '').trim());
  if (!safeId) return origin || '/';

  if (kind === 'short') {
    return `${origin}/shorts?short=${safeId}`;
  }
  if (kind === 'vibe') {
    return `${origin}/?vibe=${safeId}`;
  }
  if (kind === 'studio') {
    return `${origin}/studio?u=${safeId}`;
  }
  // 'post' and 'video' (Community Posts & Long Videos on Home)
  return `${origin}/?post=${safeId}`;
}

export async function copyTextReliably(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted webviews / iframes
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

export async function shareExactLink(params: {
  title: string;
  text?: string;
  url: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  const { title, text, url } = params;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title,
        text: text || title,
        url,
      });
      return 'shared';
    } catch (err: any) {
      // If the user explicitly cancelled the native share sheet, don't overwrite with toast error
      if (err && err.name === 'AbortError') {
        return 'shared';
      }
      // Otherwise fall through to copying the exact URL
    }
  }

  const copied = await copyTextReliably(url);
  return copied ? 'copied' : 'failed';
}
