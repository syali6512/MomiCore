import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getCachedFollowedStudios } from './socialPersistence';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { resolveCreatorIdentity } from '../utils/creatorIdentity';
import { classifyPostRowKind } from '../utils/mediaInspect';
import { buildShareUrl } from '../utils/shareLink';
import { User } from '../types';

export interface MessengerMember {
  userId: string;
  name: string;
  username: string;
  avatar: string;
  isVerified: boolean;
  isFollowed: boolean;
  roleLabel: 'Studio' | 'Audience';
}

export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  text: string;
  senderName: string;
  senderAvatar: string;
  imageUrl?: string;
  imageUrls?: string[];
  audioUrl?: string;
  audioDuration?: number;
  replyToId?: string;
  replyToText?: string;
  replyToSender?: string;
  shortId?: string;
  shortUrl?: string;
  shortCaption?: string;
  shortThumbUrl?: string;
  seenAt?: string | null;
  createdAt: string;
}

export interface ChatThreadSummary {
  peer: MessengerMember;
  lastMessage: ChatMessage;
  unreadCount: number;
}

export interface MessengerShortOption {
  id: string;
  caption: string;
  username: string;
  studioName: string;
  thumbnailUrl: string;
  mediaUrl: string;
  shareUrl: string;
}

const META_PREFIX = '[[MOMI_MSG:';
const META_SUFFIX = ']]';

interface EmbeddedMeta {
  img?: string;
  imgs?: string[];
  aud?: string;
  adur?: number;
  rid?: string;
  rtxt?: string;
  rsnd?: string;
  sid?: string;
  surl?: string;
  scap?: string;
  sthumb?: string;
}

function encodeMetaText(text: string, meta: EmbeddedMeta): string {
  const clean = text.trim();
  const hasMeta =
    meta.img || (meta.imgs && meta.imgs.length > 0) || meta.aud || meta.rid || meta.sid || meta.surl;
  if (!hasMeta) return clean;
  return `${META_PREFIX}${JSON.stringify(meta)}${META_SUFFIX}${clean ? `\n${clean}` : ''}`;
}

function decodeFallbackRow(row: any): ChatMessage {
  let rawText = String(row?.text || '');
  let imageUrl = row?.image_url ? String(row.image_url) : undefined;
  let imageUrls: string[] = [];
  if (Array.isArray(row?.image_urls)) {
    imageUrls = row.image_urls
      .map((u: unknown) => sanitizeMediaSrc(String(u || ''), ''))
      .filter(Boolean)
      .slice(0, 8);
  }
  let audioUrl = row?.audio_url ? String(row.audio_url) : undefined;
  let audioDuration =
    typeof row?.audio_duration === 'number' ? row.audio_duration : undefined;
  let replyToId = row?.reply_to_id ? String(row.reply_to_id) : undefined;
  let replyToText = row?.reply_to_text ? String(row.reply_to_text) : undefined;
  let replyToSender = row?.reply_to_sender ? String(row.reply_to_sender) : undefined;
  let shortId = row?.short_id ? String(row.short_id) : undefined;
  let shortUrl = row?.short_url ? String(row.short_url) : undefined;
  let shortCaption = row?.short_caption ? String(row.short_caption) : undefined;
  let shortThumbUrl = row?.short_thumb_url ? String(row.short_thumb_url) : undefined;

  if (rawText.startsWith(META_PREFIX)) {
    const endIdx = rawText.indexOf(META_SUFFIX);
    if (endIdx > META_PREFIX.length) {
      const jsonStr = rawText.slice(META_PREFIX.length, endIdx);
      rawText = rawText.slice(endIdx + META_SUFFIX.length).replace(/^\n/, '');
      try {
        const parsed = JSON.parse(jsonStr) as EmbeddedMeta;
        if (!imageUrl && parsed.img) imageUrl = sanitizeMediaSrc(parsed.img, '');
        if (Array.isArray(parsed.imgs) && parsed.imgs.length > 0 && imageUrls.length === 0) {
          imageUrls = parsed.imgs
            .map(u => sanitizeMediaSrc(String(u || ''), ''))
            .filter(Boolean)
            .slice(0, 8);
        }
        if (!audioUrl && parsed.aud) audioUrl = sanitizeMediaSrc(parsed.aud, '');
        if (audioDuration === undefined && typeof parsed.adur === 'number') {
          audioDuration = parsed.adur;
        }
        if (!replyToId && parsed.rid) replyToId = String(parsed.rid);
        if (!replyToText && parsed.rtxt) replyToText = String(parsed.rtxt);
        if (!replyToSender && parsed.rsnd) replyToSender = String(parsed.rsnd);
        if (!shortId && parsed.sid) shortId = String(parsed.sid);
        if (!shortUrl && parsed.surl) shortUrl = String(parsed.surl);
        if (!shortCaption && parsed.scap) shortCaption = String(parsed.scap);
        if (!shortThumbUrl && parsed.sthumb) shortThumbUrl = sanitizeMediaSrc(parsed.sthumb, '');
      } catch {
        // Leave text untouched if malformed
      }
    }
  }

  return {
    id: String(row?.id || `msg-${Date.now()}`),
    senderId: String(row?.sender_id || ''),
    receiverId: String(row?.receiver_id || ''),
    text: rawText,
    senderName: String(row?.sender_name || 'Member'),
    senderAvatar: sanitizeMediaSrc(row?.sender_avatar, ''),
    imageUrl: (() => {
      const primary = imageUrl ? sanitizeMediaSrc(imageUrl, '') : '';
      if (primary) return primary;
      return imageUrls[0] || undefined;
    })(),
    imageUrls: (() => {
      const primary = imageUrl ? sanitizeMediaSrc(imageUrl, '') : '';
      const merged = [primary, ...imageUrls].filter(Boolean);
      const unique = Array.from(new Set(merged)).slice(0, 8);
      return unique.length > 0 ? unique : undefined;
    })(),
    audioUrl: audioUrl ? sanitizeMediaSrc(audioUrl, '') || undefined : undefined,
    audioDuration,
    replyToId,
    replyToText,
    replyToSender,
    shortId,
    shortUrl,
    shortCaption,
    shortThumbUrl: shortThumbUrl ? sanitizeMediaSrc(shortThumbUrl, '') || undefined : undefined,
    seenAt: row?.seen_at ? String(row.seen_at) : null,
    createdAt: String(row?.created_at || new Date().toISOString()),
  };
}

export function getConversationChannelName(userA: string, userB: string): string {
  const [first, second] = [userA, userB].sort();
  return `momi-chat:${first}:${second}`;
}

export function getMessagePreviewText(msg: ChatMessage): string {
  if (msg.text.trim()) return msg.text.trim();
  if (msg.audioUrl) return 'Voice note';
  if (msg.imageUrls && msg.imageUrls.length > 1) return `${msg.imageUrls.length} photos`;
  if (msg.imageUrl) return 'Photo';
  if (msg.shortUrl || msg.shortId) return 'Shared a Short';
  return 'Message';
}

export async function fetchMessengerMembers(
  currentUser: User,
  visitorKey: string
): Promise<MessengerMember[]> {
  if (!isSupabaseConfigured) return [];

  const cachedFollows = getCachedFollowedStudios();
  const [studiosRes, profilesRes, followsRes] = await Promise.all([
    supabase.from('studios').select('*').limit(150),
    supabase
      .from('profiles')
      .select('id, username, name, avatar, is_verified, is_banned')
      .limit(150),
    supabase
      .from('studio_follows')
      .select('studio_key, studio_user_id, visitor_key, follower_user_id')
      .limit(300),
  ]);

  const followedKeys = new Set<string>(
    Object.entries(cachedFollows)
      .filter(([, val]) => Boolean(val))
      .map(([k]) => k.toLowerCase())
  );

  if (!followsRes.error && Array.isArray(followsRes.data)) {
    for (const row of followsRes.data) {
      const matchesMe =
        String(row.follower_user_id || '') === currentUser.id ||
        String(row.visitor_key || '') === visitorKey;
      if (!matchesMe) continue;
      if (row.studio_key) followedKeys.add(String(row.studio_key).toLowerCase());
      if (row.studio_user_id) followedKeys.add(String(row.studio_user_id).toLowerCase());
    }
  }

  const studioByUser = new Map<string, any>();
  if (!studiosRes.error && Array.isArray(studiosRes.data)) {
    for (const st of studiosRes.data) {
      const uid = String(st?.user_id || st?.owner_id || '');
      if (uid) studioByUser.set(uid, st);
    }
  }

  const membersById = new Map<string, MessengerMember>();
  const addOrMerge = (uid: string, prof?: any, studio?: any) => {
    if (!uid || uid === currentUser.id) return;
    if (prof?.is_banned) return;
    const identity = resolveCreatorIdentity({
      studio,
      profile: prof,
      currentUser: null,
      ownerUserId: uid,
    });
    const isFollowed =
      followedKeys.has(uid.toLowerCase()) ||
      followedKeys.has(identity.username.toLowerCase()) ||
      (studio?.handle && followedKeys.has(String(studio.handle).toLowerCase()));
    const avatar = sanitizeMediaSrc(
      studio?.avatar || studio?.avatar_url || studio?.dp_url || prof?.avatar,
      ''
    );
    const hasStudio = Boolean(studio?.id || studio?.name || studio?.studio_name);
    membersById.set(uid, {
      userId: uid,
      name: identity.studioName || prof?.name || 'Member',
      username: identity.username || prof?.username || 'member',
      avatar,
      isVerified: Boolean(studio?.is_verified || prof?.is_verified),
      isFollowed,
      roleLabel: hasStudio ? 'Studio' : 'Audience',
    });
  };

  if (!profilesRes.error && Array.isArray(profilesRes.data)) {
    for (const prof of profilesRes.data) {
      const uid = String(prof?.id || '');
      addOrMerge(uid, prof, studioByUser.get(uid));
    }
  }

  for (const [uid, studio] of studioByUser.entries()) {
    if (!membersById.has(uid)) {
      addOrMerge(uid, undefined, studio);
    }
  }

  return Array.from(membersById.values()).sort((a, b) => {
    if (a.isFollowed !== b.isFollowed) return a.isFollowed ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export async function fetchMyMessages(currentUserId: string): Promise<ChatMessage[]> {
  if (!isSupabaseConfigured || !currentUserId) return [];

  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .or(`sender_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`)
    .order('created_at', { ascending: true })
    .limit(500);

  if (error) {
    throw new Error(error.message || 'Could not load messages from Supabase.');
  }

  return (data || []).map(decodeFallbackRow);
}

export async function fetchConversationMessages(
  currentUserId: string,
  peerUserId: string
): Promise<ChatMessage[]> {
  if (!isSupabaseConfigured || !currentUserId || !peerUserId) return [];

  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .or(
      `and(sender_id.eq.${currentUserId},receiver_id.eq.${peerUserId}),and(sender_id.eq.${peerUserId},receiver_id.eq.${currentUserId})`
    )
    .order('created_at', { ascending: true })
    .limit(300);

  if (error) {
    throw new Error(error.message || 'Could not load conversation.');
  }

  return (data || []).map(decodeFallbackRow);
}

export async function uploadMessengerImage(file: File, userId: string): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Image must be under 12MB.');
  }
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const filePath = `messenger/chat_${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const { error } = await supabase.storage.from('shorts').upload(filePath, file, {
    cacheControl: '3600',
    upsert: true,
    contentType: file.type || 'image/jpeg',
  });
  if (error) {
    throw new Error(error.message || 'Could not upload chat image.');
  }
  const { data } = supabase.storage.from('shorts').getPublicUrl(filePath);
  if (!data?.publicUrl) {
    throw new Error('Could not retrieve uploaded image URL.');
  }
  return data.publicUrl;
}

export async function uploadMessengerVoice(blob: Blob, userId: string): Promise<string> {
  if (blob.size <= 0) {
    throw new Error('Voice note is empty.');
  }
  if (blob.size > 10 * 1024 * 1024) {
    throw new Error('Voice note must be under 10MB.');
  }
  const mime = (blob.type || 'audio/webm').toLowerCase();
  const ext = mime.includes('mp4') || mime.includes('m4a')
    ? 'm4a'
    : mime.includes('ogg')
    ? 'ogg'
    : mime.includes('wav')
    ? 'wav'
    : 'webm';
  const filePath = `messenger/voice_${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const { error } = await supabase.storage.from('shorts').upload(filePath, blob, {
    cacheControl: '3600',
    upsert: true,
    contentType: blob.type || 'audio/webm',
  });
  if (error) {
    throw new Error(error.message || 'Could not upload voice note.');
  }
  const { data } = supabase.storage.from('shorts').getPublicUrl(filePath);
  if (!data?.publicUrl) {
    throw new Error('Could not retrieve voice note URL.');
  }
  return data.publicUrl;
}

export async function deleteMessengerMessage(
  messageId: string,
  currentUserId: string
): Promise<void> {
  if (!isSupabaseConfigured || !messageId || !currentUserId) return;
  const { error } = await supabase
    .from('messages')
    .delete()
    .eq('id', messageId)
    .eq('sender_id', currentUserId);
  if (error) {
    throw new Error(error.message || 'Could not delete message.');
  }
}

export async function sendMessengerMessage(params: {
  sender: User;
  receiverId: string;
  text: string;
  imageUrl?: string;
  imageUrls?: string[];
  audioUrl?: string;
  audioDuration?: number;
  replyToId?: string;
  replyToText?: string;
  replyToSender?: string;
  shortId?: string;
  shortUrl?: string;
  shortCaption?: string;
  shortThumbUrl?: string;
}): Promise<ChatMessage> {
  const cleanText = params.text.trim();
  const normalizedImages = Array.from(
    new Set(
      [...(params.imageUrls || []), params.imageUrl || '']
        .map(u => sanitizeMediaSrc(u, ''))
        .filter(Boolean)
    )
  ).slice(0, 8);
  const primaryImage = normalizedImages[0] || undefined;

  if (!cleanText && normalizedImages.length === 0 && !params.audioUrl && !params.shortUrl && !params.shortId) {
    throw new Error('Type a message, record a voice note, attach photos, or pick a Short.');
  }

  const basePayload = {
    sender_id: params.sender.id,
    receiver_id: params.receiverId,
    sender_name: params.sender.name || params.sender.username || 'Member',
    sender_avatar: params.sender.avatar || '',
    created_at: new Date().toISOString(),
  };

  // Encode optional multi-photo/voice/reply metadata safely inside text so no DB migration is required
  const textWithExtraMeta = encodeMetaText(cleanText, {
    imgs: normalizedImages.length > 1 ? normalizedImages : undefined,
    aud: params.audioUrl,
    adur: params.audioDuration,
    rid: params.replyToId,
    rtxt: params.replyToText ? params.replyToText.slice(0, 120) : undefined,
    rsnd: params.replyToSender ? params.replyToSender.slice(0, 48) : undefined,
  });

  const extendedPayload = {
    ...basePayload,
    text: textWithExtraMeta,
    image_url: primaryImage || null,
    short_id: params.shortId || null,
    short_url: params.shortUrl || null,
    short_caption: params.shortCaption || null,
    short_thumb_url: params.shortThumbUrl || null,
  };

  let { data, error } = await supabase
    .from('messages')
    .insert(extendedPayload)
    .select('*')
    .single();

  // Graceful fallback if the optional extended columns haven't been migrated yet in Supabase
  if (error && /column|schema cache/i.test(error.message || '')) {
    const encodedText = encodeMetaText(cleanText, {
      img: primaryImage,
      imgs: normalizedImages.length > 1 ? normalizedImages : undefined,
      aud: params.audioUrl,
      adur: params.audioDuration,
      rid: params.replyToId,
      rtxt: params.replyToText ? params.replyToText.slice(0, 120) : undefined,
      rsnd: params.replyToSender ? params.replyToSender.slice(0, 48) : undefined,
      sid: params.shortId,
      surl: params.shortUrl,
      scap: params.shortCaption,
      sthumb: params.shortThumbUrl,
    });
    const retry = await supabase
      .from('messages')
      .insert({
        ...basePayload,
        text: encodedText,
      })
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    throw new Error(error?.message || 'Could not send message.');
  }

  return decodeFallbackRow(data);
}

export async function markConversationSeen(
  currentUserId: string,
  peerUserId: string
): Promise<string | null> {
  if (!isSupabaseConfigured || !currentUserId || !peerUserId) return null;
  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('messages')
    .update({ seen_at: nowIso })
    .eq('sender_id', peerUserId)
    .eq('receiver_id', currentUserId)
    .is('seen_at', null);

  if (error) return null;
  return nowIso;
}

export async function fetchShareableShorts(): Promise<MessengerShortOption[]> {
  if (!isSupabaseConfigured) return [];
  const [postsRes, profilesRes, studiosRes] = await Promise.all([
    supabase
      .from('posts')
      .select('id, user_id, media_type, media_url, thumbnail_url, caption, category, duration_seconds, author_name, author_username')
      .order('created_at', { ascending: false })
      .limit(60),
    supabase.from('profiles').select('id, username, name'),
    supabase.from('studios').select('user_id, name, handle, username'),
  ]);

  if (postsRes.error || !Array.isArray(postsRes.data)) return [];

  const profileById = new Map<string, any>();
  for (const p of profilesRes.data || []) {
    if (p?.id) profileById.set(String(p.id), p);
  }
  const studioById = new Map<string, any>();
  for (const s of studiosRes.data || []) {
    if (s?.user_id) studioById.set(String(s.user_id), s);
  }

  const shorts: MessengerShortOption[] = [];
  for (const row of postsRes.data) {
    const kind = classifyPostRowKind({
      media_type: row.media_type,
      category: row.category,
      duration_seconds: row.duration_seconds,
    });
    if (kind !== 'short') continue;
    const uid = String(row.user_id || '');
    const identity = resolveCreatorIdentity({
      studio: studioById.get(uid),
      profile: profileById.get(uid),
      post: row,
      ownerUserId: uid,
    });
    const id = String(row.id);
    shorts.push({
      id,
      caption: String(row.caption || 'Watch this Short'),
      username: identity.username,
      studioName: identity.studioName,
      thumbnailUrl: sanitizeMediaSrc(row.thumbnail_url || '', ''),
      mediaUrl: sanitizeMediaSrc(row.media_url || '', ''),
      shareUrl: buildShareUrl('short', id),
    });
    if (shorts.length >= 24) break;
  }

  return shorts;
}
