import { RoyaltyFreePlaylist } from '../types';

const PLAYLISTS_STORAGE_PREFIX = 'momicore_rf_playlists_v1_';
const QUEUE_STORAGE_PREFIX = 'momicore_rf_queue_v1_';

const PLAYLISTS_SEED_V2_PREFIX = 'momicore_rf_playlists_v2_seeded_';

function getCreatorKitPlaylists(now: string): RoyaltyFreePlaylist[] {
  return [
    {
      id: 'pl_default_video_greenscreen',
      name: 'Green Screen Overlays (5–7s)',
      description: 'Chroma key #00B140 Subscribe + Bell, Lower Thirds, and Countdown overlays free for any video.',
      mediaType: 'video',
      itemIds: ['rf_vid_gs_subscribe', 'rf_vid_gs_lower_third', 'rf_vid_gs_countdown'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pl_default_video_intros_outros',
      name: 'Channel Intros & Outros Pack (5–10s)',
      description: 'Ready-to-use CC0 studio openers and dual-card end screen outros for creators.',
      mediaType: 'video',
      itemIds: [
        'rf_vid_intro_noir',
        'rf_vid_intro_kinetic',
        'rf_vid_intro_horizon',
        'rf_vid_outro_dual',
        'rf_vid_outro_lofi',
        'rf_vid_outro_credits',
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function getDefaultPlaylists(): RoyaltyFreePlaylist[] {
  const now = new Date().toISOString();
  return [
    ...getCreatorKitPlaylists(now),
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
  const safeUser = userId || 'guest';
  const key = `${PLAYLISTS_STORAGE_PREFIX}${safeUser}`;
  const seedKey = `${PLAYLISTS_SEED_V2_PREFIX}${safeUser}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      const defaults = getDefaultPlaylists();
      window.localStorage.setItem(key, JSON.stringify(defaults));
      window.localStorage.setItem(seedKey, '1');
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      if (!window.localStorage.getItem(seedKey)) {
        const existingIds = new Set(parsed.map((p: RoyaltyFreePlaylist) => p.id));
        const additions = getCreatorKitPlaylists(new Date().toISOString()).filter(
          p => !existingIds.has(p.id)
        );
        const merged = additions.length > 0 ? [...additions, ...parsed] : parsed;
        window.localStorage.setItem(key, JSON.stringify(merged));
        window.localStorage.setItem(seedKey, '1');
        return merged;
      }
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
