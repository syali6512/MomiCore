import { RoyaltyFreePlaylist } from '../types';

const PLAYLISTS_STORAGE_PREFIX = 'momicore_rf_playlists_v1_';
const QUEUE_STORAGE_PREFIX = 'momicore_rf_queue_v1_';

function getDefaultPlaylists(): RoyaltyFreePlaylist[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'pl_default_video_cinema',
      name: 'Editorial & Showcase B-Roll',
      description: 'Ready-to-use HD reels and dark studio backdrops for product launches.',
      mediaType: 'video',
      itemIds: ['rf_vid_atelier', 'rf_vid_fashion', 'rf_vid_noir_bag'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pl_default_video_motion',
      name: 'Motion & Ambient Visualizers',
      description: 'Looping abstract waves and horizon title backdrops.',
      mediaType: 'video',
      itemIds: ['rf_vid_crimson_waves', 'rf_vid_amber_spectrum', 'rf_vid_golden_broll'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pl_default_audio_chill',
      name: 'Creator Vlog & Study Lo-Fi',
      description: 'Warm Rhodes and chill beats for talking-head videos and vlogs.',
      mediaType: 'audio',
      itemIds: ['rf_aud_velvet', 'rf_aud_matcha', 'rf_aud_rhodes'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pl_default_audio_cinema',
      name: 'Cinematic & Tech Showcase',
      description: 'Upbeat grooves and moody underscores for commercial broadcasts.',
      mediaType: 'audio',
      itemIds: ['rf_aud_emerald', 'rf_aud_tech', 'rf_aud_cinema', 'rf_aud_amber'],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function loadPlaylists(userId?: string | null): RoyaltyFreePlaylist[] {
  if (typeof window === 'undefined') return getDefaultPlaylists();
  const key = `${PLAYLISTS_STORAGE_PREFIX}${userId || 'guest'}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      const defaults = getDefaultPlaylists();
      window.localStorage.setItem(key, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return getDefaultPlaylists();
}

export function savePlaylists(userId: string | null | undefined, playlists: RoyaltyFreePlaylist[]): void {
  if (typeof window === 'undefined') return;
  const key = `${PLAYLISTS_STORAGE_PREFIX}${userId || 'guest'}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(playlists));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadChannelQueue(userId: string | null | undefined, mediaType: 'video' | 'audio'): string[] {
  if (typeof window === 'undefined') return [];
  const key = `${QUEUE_STORAGE_PREFIX}${userId || 'guest'}_${mediaType}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveChannelQueue(
  userId: string | null | undefined,
  mediaType: 'video' | 'audio',
  itemIds: string[]
): void {
  if (typeof window === 'undefined') return;
  const key = `${QUEUE_STORAGE_PREFIX}${userId || 'guest'}_${mediaType}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(itemIds));
  } catch {
    // Ignore storage quota errors
  }
}
