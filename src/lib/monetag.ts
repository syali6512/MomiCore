declare const __MONETAG_VERIFICATION__: string;
declare const __MONETAG_ZONE_ID__: string;
declare const __MONETAG_SCRIPT_URL__: string;
declare const __MONETAG_DIRECT_LINK__: string;

const DEFAULT_MONETAG_SCRIPT_URL = 'https://alwingulla.com/88/tag.min.js';

function readEnvValue(metaValue: unknown, definedValue: unknown): string {
  if (typeof metaValue === 'string' && metaValue.trim().length > 0) {
    return metaValue.trim();
  }
  if (typeof definedValue === 'string' && definedValue.trim().length > 0) {
    return definedValue.trim();
  }
  return '';
}

function validateHttpsUrl(value: string): string {
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return '';
}

function validateZoneId(value: string): string {
  const trimmed = value.trim();
  return /^\d{4,14}$/.test(trimmed) ? trimmed : '';
}

function validateVerificationToken(value: string): string {
  const trimmed = value.trim();
  return /^[a-zA-Z0-9_-]{6,128}$/.test(trimmed) ? trimmed : '';
}

const rawVerification = readEnvValue(
  import.meta.env.VITE_MONETAG_VERIFICATION,
  typeof __MONETAG_VERIFICATION__ !== 'undefined' ? __MONETAG_VERIFICATION__ : ''
);
const rawZoneId = readEnvValue(
  import.meta.env.VITE_MONETAG_ZONE_ID,
  typeof __MONETAG_ZONE_ID__ !== 'undefined' ? __MONETAG_ZONE_ID__ : ''
);
const rawScriptUrl = readEnvValue(
  import.meta.env.VITE_MONETAG_SCRIPT_URL,
  typeof __MONETAG_SCRIPT_URL__ !== 'undefined' ? __MONETAG_SCRIPT_URL__ : ''
);
const rawDirectLink = readEnvValue(
  import.meta.env.VITE_MONETAG_DIRECT_LINK,
  typeof __MONETAG_DIRECT_LINK__ !== 'undefined' ? __MONETAG_DIRECT_LINK__ : ''
);

const verificationCode = validateVerificationToken(rawVerification);
const zoneId = validateZoneId(rawZoneId);
const scriptUrl = validateHttpsUrl(rawScriptUrl) || DEFAULT_MONETAG_SCRIPT_URL;
const directLinkUrl = validateHttpsUrl(rawDirectLink);

export const monetagConfig = {
  verificationCode,
  zoneId,
  scriptUrl,
  directLinkUrl,
  isEnabled: Boolean(zoneId),
};

let initialized = false;

export function initMonetag(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  // Ensure Monetag site verification meta tag is present
  if (verificationCode) {
    const existingMeta = document.querySelector('meta[name="monetag"]');
    if (!existingMeta) {
      const meta = document.createElement('meta');
      meta.name = 'monetag';
      meta.content = verificationCode;
      document.head.appendChild(meta);
    }
  }

  // Inject Monetag MultiTag / Zone script once when a numeric Zone ID is configured
  if (zoneId && scriptUrl) {
    const existingScript = document.querySelector(`script[data-zone="${zoneId}"]`);
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = scriptUrl;
      script.setAttribute('data-zone', zoneId);
      script.async = true;
      script.setAttribute('data-cfasync', 'false');
      document.head.appendChild(script);
    }
  }
}
