import { supabase, isSupabaseConfigured } from '../lib/supabase';

const FOLLOWS_STORAGE_KEY = 'momicore_followed_studios';
const VIBE_LIKES_STORAGE_KEY = 'momicore_liked_vibes_map';
const COMMENTS_STORAGE_KEY = 'momicore_comments_cache_v1';

export interface PersistentComment {
  id: string;
  author: string;
  text: string;
  createdAt?: string;
}

export interface StudioFollowSnapshot {
  followedMap: Record<string, boolean>;
  countsByStudio: Record<string, number>;
}

export interface VibeLikesSnapshot {
  likedMap: Record<string, boolean>;
  countsByVibe: Record<string, number>;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedFollowedStudios(): Record<string, boolean> {
  return readLocalJson<Record<string, boolean>>(FOLLOWS_STORAGE_KEY, {});
}

export async function fetchStudioFollows(visitorKey: string): Promise<StudioFollowSnapshot> {
  const cachedMap = getCachedFollowedStudios();
  const countsByStudio: Record<string, number> = {};

  if (!isSupabaseConfigured) {
    return { followedMap: cachedMap, countsByStudio };
  }

  try {
    const { data, error } = await supabase
      .from('studio_follows')
      .select('studio_key, visitor_key');

    if (error || !Array.isArray(data)) {
      return { followedMap: cachedMap, countsByStudio };
    }

    const dbMap: Record<string, boolean> = { ...cachedMap };
    for (const row of data) {
      const sKey = String((row as any).studio_key || '');
      const vKey = String((row as any).visitor_key || '');
      if (!sKey) continue;
      countsByStudio[sKey] = (countsByStudio[sKey] || 0) + 1;
      if (vKey === visitorKey) {
        dbMap[sKey] = true;
      }
    }

    writeLocalJson(FOLLOWS_STORAGE_KEY, dbMap);
    return { followedMap: dbMap, countsByStudio };
  } catch {
    return { followedMap: cachedMap, countsByStudio };
  }
}

export async function toggleStudioFollowPersisted(
  studioKey: string,
  visitorKey: string,
  studioUserId?: string
): Promise<{ isFollowing: boolean; audienceCount?: number; map: Record<string, boolean> }> {
  const currentMap = getCachedFollowedStudios();
  const optimisticNext = !currentMap[studioKey];
  const nextMap = { ...currentMap, [studioKey]: optimisticNext };

  writeLocalJson(FOLLOWS_STORAGE_KEY, nextMap);
  window.dispatchEvent(new CustomEvent('momicore-follows-updated', { detail: { map: nextMap } }));

  if (!isSupabaseConfigured) {
    return { isFollowing: optimisticNext, map: nextMap };
  }

  const validUuid =
    studioUserId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studioUserId)
      ? studioUserId
      : null;

  try {
    const { data, error } = await supabase.rpc('toggle_studio_follow', {
      p_studio_key: studioKey,
      p_visitor_key: visitorKey,
      p_studio_user_id: validUuid,
    });

    const row = Array.isArray(data) ? data[0] : data;
    if (!error && row) {
      const confirmed = Boolean(row.is_following);
      const syncedMap = { ...getCachedFollowedStudios(), [studioKey]: confirmed };
      writeLocalJson(FOLLOWS_STORAGE_KEY, syncedMap);
      window.dispatchEvent(
        new CustomEvent('momicore-follows-updated', {
          detail: { map: syncedMap, studioKey, audienceCount: Number(row.audience_count) },
        })
      );
      return {
        isFollowing: confirmed,
        audienceCount: Number(row.audience_count),
        map: syncedMap,
      };
    }
  } catch {
    // Fallback below if RPC is missing
  }

  return { isFollowing: optimisticNext, map: nextMap };
}

export async function fetchTargetComments(
  targetKey: string,
  seedComments: PersistentComment[] = []
): Promise<PersistentComment[]> {
  const localMap = readLocalJson<Record<string, PersistentComment[]>>(COMMENTS_STORAGE_KEY, {});
  const localItems = localMap[targetKey] || [];

  if (!isSupabaseConfigured) {
    return localItems.length > 0 ? localItems : seedComments;
  }

  try {
    const { data, error } = await supabase
      .from('post_comments')
      .select('id, author_username, author_name, text, created_at')
      .eq('target_key', targetKey)
      .order('created_at', { ascending: true })
      .limit(100);

    if (!error && Array.isArray(data) && data.length > 0) {
      const dbComments: PersistentComment[] = data.map((row: any) => ({
        id: String(row.id),
        author: String(row.author_username || row.author_name || 'visitor'),
        text: String(row.text || ''),
        createdAt: row.created_at ? String(row.created_at) : undefined,
      }));
      localMap[targetKey] = dbComments;
      writeLocalJson(COMMENTS_STORAGE_KEY, localMap);
      return dbComments;
    }
  } catch {
    // Fallback to local cache
  }

  return localItems.length > 0 ? localItems : seedComments;
}

export async function postTargetComment(params: {
  targetKey: string;
  postId?: string;
  authorName: string;
  authorUsername: string;
  text: string;
  userId?: string;
  visitorKey: string;
}): Promise<PersistentComment> {
  const cleanText = params.text.trim();
  const tempComment: PersistentComment = {
    id: `c-${Date.now()}`,
    author: params.authorUsername || params.authorName || 'visitor',
    text: cleanText,
    createdAt: new Date().toISOString(),
  };

  const localMap = readLocalJson<Record<string, PersistentComment[]>>(COMMENTS_STORAGE_KEY, {});
  const prevList = localMap[params.targetKey] || [];
  localMap[params.targetKey] = [...prevList, tempComment];
  writeLocalJson(COMMENTS_STORAGE_KEY, localMap);

  if (!isSupabaseConfigured) return tempComment;

  const isUuid = (val?: string) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  try {
    const { data, error } = await supabase
      .from('post_comments')
      .insert({
        target_key: params.targetKey,
        post_id: isUuid(params.postId) ? params.postId : null,
        user_id: isUuid(params.userId) ? params.userId : null,
        visitor_key: params.visitorKey,
        author_name: params.authorName || 'Visitor',
        author_username: params.authorUsername || 'visitor',
        text: cleanText,
      })
      .select('id, author_username, author_name, text, created_at')
      .single();

    if (!error && data) {
      const persisted: PersistentComment = {
        id: String(data.id),
        author: String(data.author_username || data.author_name || tempComment.author),
        text: String(data.text || cleanText),
        createdAt: String(data.created_at || tempComment.createdAt),
      };
      const refreshedMap = readLocalJson<Record<string, PersistentComment[]>>(COMMENTS_STORAGE_KEY, {});
      refreshedMap[params.targetKey] = (refreshedMap[params.targetKey] || []).map(c =>
        c.id === tempComment.id ? persisted : c
      );
      writeLocalJson(COMMENTS_STORAGE_KEY, refreshedMap);
      return persisted;
    }
  } catch {
    // Keep local comment cache
  }

  return tempComment;
}

export async function fetchVibeLikes(visitorKey: string): Promise<VibeLikesSnapshot> {
  const cachedMap = readLocalJson<Record<string, boolean>>(VIBE_LIKES_STORAGE_KEY, {});
  const countsByVibe: Record<string, number> = {};

  if (!isSupabaseConfigured) {
    return { likedMap: cachedMap, countsByVibe };
  }

  try {
    const { data, error } = await supabase.from('vibe_likes').select('vibe_key, visitor_key');
    if (error || !Array.isArray(data)) {
      return { likedMap: cachedMap, countsByVibe };
    }

    const dbMap: Record<string, boolean> = { ...cachedMap };
    for (const row of data) {
      const vKey = String((row as any).vibe_key || '');
      const visitor = String((row as any).visitor_key || '');
      if (!vKey) continue;
      countsByVibe[vKey] = (countsByVibe[vKey] || 0) + 1;
      if (visitor === visitorKey) {
        dbMap[vKey] = true;
      }
    }

    writeLocalJson(VIBE_LIKES_STORAGE_KEY, dbMap);
    return { likedMap: dbMap, countsByVibe };
  } catch {
    return { likedMap: cachedMap, countsByVibe };
  }
}

export async function toggleVibeLikePersisted(
  vibeKey: string,
  visitorKey: string
): Promise<{ isLiked: boolean; likesCount?: number }> {
  const currentMap = readLocalJson<Record<string, boolean>>(VIBE_LIKES_STORAGE_KEY, {});
  const optimisticNext = !currentMap[vibeKey];
  writeLocalJson(VIBE_LIKES_STORAGE_KEY, { ...currentMap, [vibeKey]: optimisticNext });

  if (!isSupabaseConfigured) {
    return { isLiked: optimisticNext };
  }

  try {
    const { data, error } = await supabase.rpc('toggle_vibe_like', {
      p_vibe_key: vibeKey,
      p_visitor_key: visitorKey,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (!error && row) {
      const confirmed = Boolean(row.is_liked);
      const latestMap = readLocalJson<Record<string, boolean>>(VIBE_LIKES_STORAGE_KEY, {});
      writeLocalJson(VIBE_LIKES_STORAGE_KEY, { ...latestMap, [vibeKey]: confirmed });
      return { isLiked: confirmed, likesCount: Number(row.likes_count) };
    }
  } catch {
    // Fallback to optimistic
  }

  return { isLiked: optimisticNext };
}

export async function syncPioneerAutoVerification(
  userId?: string
): Promise<{ videoUploads: number; newlyUnlocked: boolean }> {
  if (!isSupabaseConfigured || !userId) {
    return { videoUploads: 0, newlyUnlocked: false };
  }

  try {
    // 1. Count user's video uploads (Shorts 9:16 + Landscape 16:9, excluding 24h Vibes)
    const { data: postsData } = await supabase
      .from('posts')
      .select('id, media_type, category')
      .eq('user_id', userId);

    const videoUploads = (Array.isArray(postsData) ? postsData : []).filter(row => {
      const cat = String((row as any)?.category || '').toLowerCase();
      return (row as any)?.media_type === 'video' && !cat.startsWith('vibe');
    }).length;

    if (videoUploads < 5) {
      return { videoUploads, newlyUnlocked: false };
    }

    // 2. Check current profile verification status
    const { data: prof } = await supabase
      .from('profiles')
      .select('is_verified')
      .eq('id', userId)
      .maybeSingle();

    const wasAlreadyVerified = Boolean(prof?.is_verified);

    // 3. Call security-definer RPC (works cleanly under RLS + protect_profile_sensitive_columns trigger)
    const { data: rpcData, error: rpcErr } = await supabase.rpc('claim_pioneer_verification', {
      p_user_id: userId,
    });
    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;

    if (rpcErr) {
      // Best-effort direct studio update if RPC isn't deployed yet
      await supabase.from('studios').update({ is_verified: true }).eq('user_id', userId);
    }

    return {
      videoUploads: Number(row?.video_uploads ?? videoUploads),
      newlyUnlocked: !wasAlreadyVerified && Boolean(row?.is_verified ?? true),
    };
  } catch {
    return { videoUploads: 0, newlyUnlocked: false };
  }
}
