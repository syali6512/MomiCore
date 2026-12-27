export type LiveMood = 'natural' | 'beauty' | 'scary' | 'funny';
export type LiveStreamMode = 'camera' | 'screen' | 'external';
export type LiveExternalKind = 'video' | 'hls' | 'youtube';

export interface LiveRoom {
  id: string;
  hostUserId: string;
  hostName: string;
  hostUsername: string;
  hostAvatar: string;
  title: string;
  category: string;
  mode: LiveStreamMode;
  externalUrl?: string;
  externalKind?: LiveExternalKind;
  effectMood: LiveMood;
  viewerCount: number;
  startedAt: string;
}

export interface LiveChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  createdAt: string;
}

export interface LiveReactionEvent {
  id: string;
  roomId: string;
  emoji: string;
  timestamp: number;
}

export const LIVE_MOOD_META: Record<
  LiveMood,
  { label: string; tagline: string; badgeClass: string }
> = {
  natural: {
    label: 'Natural',
    tagline: 'Clean unfiltered camera',
    badgeClass: 'bg-[#FFFDFB] text-[#1E1B18] border-[#E9DDD2]',
  },
  beauty: {
    label: 'Beauty',
    tagline: 'Soft skin, warm glow & studio tone',
    badgeClass: 'bg-[#FDF0F2] text-[#7B0D1B] border-[#E9C4CA]',
  },
  scary: {
    label: 'Scary',
    tagline: 'Chilling mist, flicker & spooky masks',
    badgeClass: 'bg-[#1E1B18] text-[#F8B42E] border-[#4A433E]',
  },
  funny: {
    label: 'Funny',
    tagline: 'Comic color pop, warp & playful props',
    badgeClass: 'bg-[#FFF6E0] text-[#5F3A00] border-[#E9CF8C]',
  },
};

export const LIVE_REACTIONS = ['❤️', '😂', '👻', '✨', '🔥', '👏'] as const;
