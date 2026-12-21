import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { User } from '../types';
import { fetchMyMessages, getMessagePreviewText } from './messengerService';
import { sanitizeMediaSrc } from '../utils/safeUrl';

export type NotificationKind = 'like' | 'follow' | 'chat' | 'milestone';

export interface UnifiedNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  subtitle: string;
  createdAt: string;
  avatar: string;
  thumbnail?: string;
  unread: boolean;
  targetType: 'short' | 'studio' | 'chat' | 'profile';
  targetId?: string;
}

const READ_AT_KEY_PREFIX = 'momi_notifs_last_read_';

export function getNotificationsLastReadAt(userId: string): number {
  if (typeof window === 'undefined' || !userId) return 0;
  try {
    const raw = window.localStorage.getItem(`${READ_AT_KEY_PREFIX}${userId}`);
    if (!raw) return 0;
    const ms = new Date(raw).getTime();
    return Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  }
}

export function markNotificationsAllRead(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${READ_AT_KEY_PREFIX}${userId}`, new Date().toISOString());
    window.dispatchEvent(new CustomEvent('momi-notifications-read'));
  } catch {
    // Ignore storage errors
  }
}

export async function fetchUnifiedNotifications(
  currentUser: User
): Promise<UnifiedNotification[]> {
  if (!isSupabaseConfigured || !currentUser?.id) return [];

  const lastReadMs = getNotificationsLastReadAt(currentUser.id);
  const myUsernameLower = String(currentUser.username || '').trim().toLowerCase();
  const items: UnifiedNotification[] = [];

  const [postsRes, followsRes, messages] = await Promise.all([
    supabase
      .from('posts')
      .select('id, media_type, media_url, thumbnail_url, caption, likes_count, created_at')
      .eq('user_id', currentUser.id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('studio_follows')
      .select('id, studio_key, studio_user_id, follower_user_id, visitor_key, created_at')
      .order('created_at', { ascending: false })
      .limit(120),
    fetchMyMessages(currentUser.id).catch(() => []),
  ]);

  const myPosts = Array.isArray(postsRes.data) ? postsRes.data : [];
  const myPostIds = myPosts.map(p => String(p.id));
  const postById = new Map<string, any>();
  myPosts.forEach(p => postById.set(String(p.id), p));

  // 1. Likes on my posts (real rows from post_likes)
  if (myPostIds.length > 0) {
    const likesRes = await supabase
      .from('post_likes')
      .select('id, post_id, visitor_key, created_at')
      .in('post_id', myPostIds)
      .order('created_at', { ascending: false })
      .limit(40);

    if (!likesRes.error && Array.isArray(likesRes.data) && likesRes.data.length > 0) {
      for (const like of likesRes.data) {
        const post = postById.get(String(like.post_id));
        if (!post) continue;
        const createdAt = String(like.created_at || post.created_at || new Date().toISOString());
        const thumb = sanitizeMediaSrc(
          post.thumbnail_url || (post.media_type === 'image' ? post.media_url : ''),
          ''
        );
        const cap = String(post.caption || 'your post').trim().slice(0, 48);
        items.push({
          id: `like_${like.id || `${like.post_id}_${like.visitor_key}`}`,
          kind: 'like',
          title: `Someone liked "${cap}"`,
          subtitle: `${Number(post.likes_count || 1)} total likes`,
          createdAt,
          avatar: '',
          thumbnail: thumb || undefined,
          unread: new Date(createdAt).getTime() > lastReadMs,
          targetType: 'short',
          targetId: String(post.id),
        });
      }
    } else {
      // Fallback summary using real likes_count on posts if post_likes isn't readable
      for (const post of myPosts) {
        const count = Number(post.likes_count || 0);
        if (count <= 0) continue;
        const createdAt = String(post.created_at || new Date().toISOString());
        const thumb = sanitizeMediaSrc(
          post.thumbnail_url || (post.media_type === 'image' ? post.media_url : ''),
          ''
        );
        const cap = String(post.caption || 'your post').trim().slice(0, 48);
        items.push({
          id: `like_sum_${post.id}`,
          kind: 'like',
          title: `"${cap}" has ${count} ${count === 1 ? 'like' : 'likes'}`,
          subtitle: 'Creator engagement',
          createdAt,
          avatar: '',
          thumbnail: thumb || undefined,
          unread: new Date(createdAt).getTime() > lastReadMs,
          targetType: 'short',
          targetId: String(post.id),
        });
      }
    }
  }

  // 2. Follows on my Studio
  const myFollows = (!followsRes.error && Array.isArray(followsRes.data) ? followsRes.data : []).filter(
    row =>
      String(row.studio_user_id || '') === currentUser.id ||
      String(row.studio_key || '').toLowerCase() === currentUser.id.toLowerCase() ||
      (myUsernameLower && String(row.studio_key || '').toLowerCase() === myUsernameLower)
  );

  if (myFollows.length > 0) {
    const followerIds = Array.from(
      new Set(myFollows.map(f => String(f.follower_user_id || '')).filter(Boolean))
    );
    const followerMap = new Map<string, any>();
    if (followerIds.length > 0) {
      const profRes = await supabase
        .from('profiles')
        .select('id, name, username, avatar')
        .in('id', followerIds);
      if (!profRes.error && Array.isArray(profRes.data)) {
        for (const p of profRes.data) followerMap.set(String(p.id), p);
      }
    }

    for (const f of myFollows.slice(0, 30)) {
      const fid = String(f.follower_user_id || '');
      if (fid && fid === currentUser.id) continue;
      const prof = fid ? followerMap.get(fid) : null;
      const createdAt = String(f.created_at || new Date().toISOString());
      items.push({
        id: `follow_${f.id || `${fid}_${f.visitor_key}_${createdAt}`}`,
        kind: 'follow',
        title: prof
          ? `${prof.name || prof.username} followed your Studio`
          : 'New Audience member followed your Studio',
        subtitle: prof?.username ? `@${prof.username}` : 'Studio Audience',
        createdAt,
        avatar: sanitizeMediaSrc(prof?.avatar, ''),
        unread: new Date(createdAt).getTime() > lastReadMs,
        targetType: prof?.username ? 'studio' : 'profile',
        targetId: prof?.id || prof?.username,
      });
    }
  }

  // 3. Incoming Chat Messages
  const incomingMsgs = messages.filter(m => m.receiverId === currentUser.id);
  const latestBySender = new Map<string, { msg: (typeof incomingMsgs)[0]; unread: number }>();
  for (const msg of incomingMsgs) {
    const prev = latestBySender.get(msg.senderId);
    const isUnread = !msg.seenAt;
    if (!prev) {
      latestBySender.set(msg.senderId, { msg, unread: isUnread ? 1 : 0 });
    } else {
      const newer =
        new Date(msg.createdAt).getTime() >= new Date(prev.msg.createdAt).getTime();
      latestBySender.set(msg.senderId, {
        msg: newer ? msg : prev.msg,
        unread: prev.unread + (isUnread ? 1 : 0),
      });
    }
  }

  for (const { msg, unread } of latestBySender.values()) {
    items.push({
      id: `chat_${msg.id}`,
      kind: 'chat',
      title: `${msg.senderName || 'Member'} sent a message`,
      subtitle:
        unread > 1
          ? `${unread} unread · ${getMessagePreviewText(msg)}`
          : getMessagePreviewText(msg),
      createdAt: msg.createdAt,
      avatar: sanitizeMediaSrc(msg.senderAvatar, ''),
      unread: unread > 0 || new Date(msg.createdAt).getTime() > lastReadMs,
      targetType: 'chat',
      targetId: msg.senderId,
    });
  }

  // 4. Real Pioneer Verification Progress Milestone
  const videoCount = myPosts.filter(p => p.media_type === 'video').length;
  if (currentUser.isVerified || videoCount >= 5) {
    items.push({
      id: `milestone_verified_${currentUser.id}`,
      kind: 'milestone',
      title: 'Verified Pioneer Studio unlocked!',
      subtitle: `${videoCount} videos uploaded · +25% Launch Reward active`,
      createdAt: myPosts[0]?.created_at || new Date().toISOString(),
      avatar: sanitizeMediaSrc(currentUser.avatar, ''),
      unread: false,
      targetType: 'profile',
    });
  } else {
    const remaining = Math.max(1, 5 - videoCount);
    items.push({
      id: `milestone_pioneer_${videoCount}`,
      kind: 'milestone',
      title: `${videoCount}/5 videos to Verified Studio`,
      subtitle: `Upload ${remaining} more ${remaining === 1 ? 'video' : 'videos'} to unlock Verified +25%.`,
      createdAt: myPosts[0]?.created_at || new Date().toISOString(),
      avatar: sanitizeMediaSrc(currentUser.avatar, ''),
      unread: false,
      targetType: 'profile',
    });
  }

  return items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
