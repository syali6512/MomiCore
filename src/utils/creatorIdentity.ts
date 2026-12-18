const GENERIC_HANDLES = new Set([
  'studio',
  'creator',
  'user',
  'momicore',
  'momicore.studio',
  'momicore_studio',
  'visitor',
]);

const GENERIC_NAMES = new Set([
  'momicore studio',
  'momicore creator',
  'studio',
  'creator',
  'user',
]);

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isRealHandle(value: string): boolean {
  const normalized = value.replace(/^@+/, '').trim().toLowerCase();
  return Boolean(normalized) && !GENERIC_HANDLES.has(normalized);
}

function isRealName(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return Boolean(normalized) && !GENERIC_NAMES.has(normalized);
}

function toHandleSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32);
}

export interface CreatorIdentityInput {
  studio?: Record<string, any> | null;
  profile?: Record<string, any> | null;
  post?: Record<string, any> | null;
  currentUser?: { id?: string; name?: string; username?: string; email?: string } | null;
  ownerUserId?: string | null;
}

export interface ResolvedCreatorIdentity {
  studioName: string;
  username: string;
}

/**
 * Resolves the uploader's actual Studio name and username/handle from
 * studio, profile, post snapshot, and (if matching) the signed-in user.
 * Avoids displaying generic "@studio" whenever any real name or handle exists.
 */
export function resolveCreatorIdentity(input: CreatorIdentityInput): ResolvedCreatorIdentity {
  const { studio, profile, post, currentUser, ownerUserId } = input;
  const uid = clean(ownerUserId || post?.user_id || profile?.id || studio?.user_id);
  const isSelf = Boolean(currentUser?.id && uid && currentUser.id === uid);

  const nameCandidates = [
    clean(studio?.name),
    clean(studio?.studio_name),
    clean(profile?.studio_name),
    clean(profile?.name),
    clean(post?.author_name),
    isSelf ? clean(currentUser?.name) : '',
  ].filter(Boolean);

  const realName = nameCandidates.find(isRealName) || '';

  const handleCandidates = [
    clean(studio?.username),
    clean(studio?.handle),
    clean(profile?.username),
    clean(post?.author_username),
    isSelf ? clean(currentUser?.username) : '',
  ]
    .map(h => h.replace(/^@+/, '').trim())
    .filter(Boolean);

  let resolvedUsername = handleCandidates.find(isRealHandle) || '';

  if (!resolvedUsername && realName) {
    const slug = toHandleSlug(realName);
    if (slug && isRealHandle(slug)) {
      resolvedUsername = slug;
    }
  }

  if (!resolvedUsername && isSelf && currentUser?.email) {
    const emailSlug = toHandleSlug(currentUser.email.split('@')[0] || '');
    if (emailSlug) resolvedUsername = emailSlug;
  }

  if (!resolvedUsername) {
    resolvedUsername = handleCandidates[0] || (uid ? `user_${uid.slice(0, 6)}` : 'creator');
  }

  const resolvedName = realName || nameCandidates[0] || resolvedUsername;

  return {
    studioName: resolvedName,
    username: resolvedUsername,
  };
}
