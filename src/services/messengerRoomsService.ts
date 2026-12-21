import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { User } from '../types';

export interface MessengerRoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  senderAvatar: string;
  text: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDuration?: number;
  shortId?: string;
  shortUrl?: string;
  shortCaption?: string;
  shortThumbUrl?: string;
  reactions: Record<string, string>;
  createdAt: string;
}

export interface MessengerRoom {
  id: string;
  type: 'group' | 'channel';
  name: string;
  description: string;
  avatar: string;
  creatorId: string;
  creatorName: string;
  creatorUsername: string;
  memberIds: string[];
  adminIds: string[];
  memberCount: number;
  messageCount: number;
  isMember: boolean;
  isAdmin: boolean;
  lastMessage: MessengerRoomMessage | null;
  createdAt: string;
  updatedAt: string;
}

async function getBearerToken(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Authentication is not configured.');
  }
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) {
    throw new Error('Please sign in again to access Groups & Channels.');
  }
  return token;
}

async function roomFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = await getBearerToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { ...init, headers });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Request failed (${res.status})`);
  }
  return payload as T;
}

export async function fetchMessengerRooms(): Promise<MessengerRoom[]> {
  const data = await roomFetch<{ rooms: MessengerRoom[] }>('/api/messenger/rooms');
  return Array.isArray(data.rooms) ? data.rooms : [];
}

export async function createMessengerRoom(params: {
  type: 'group' | 'channel';
  name: string;
  description: string;
  creator: User;
  memberIds?: string[];
}): Promise<MessengerRoom> {
  const data = await roomFetch<{ room: MessengerRoom }>('/api/messenger/rooms', {
    method: 'POST',
    body: JSON.stringify({
      type: params.type,
      name: params.name,
      description: params.description,
      avatar: params.creator.avatar || '',
      creatorName: params.creator.name || params.creator.username || 'Creator',
      creatorUsername: params.creator.username || 'creator',
      memberIds: params.memberIds || [],
    }),
  });
  return data.room;
}

export async function fetchRoomMessages(roomId: string): Promise<{
  room: MessengerRoom;
  messages: MessengerRoomMessage[];
}> {
  return roomFetch(`/api/messenger/rooms/${encodeURIComponent(roomId)}/messages`);
}

export async function sendRoomMessage(params: {
  roomId: string;
  sender: User;
  text: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDuration?: number;
  shortId?: string;
  shortUrl?: string;
  shortCaption?: string;
  shortThumbUrl?: string;
}): Promise<MessengerRoomMessage> {
  const data = await roomFetch<{ message: MessengerRoomMessage }>(
    `/api/messenger/rooms/${encodeURIComponent(params.roomId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        text: params.text,
        senderName: params.sender.name || params.sender.username || 'Member',
        senderUsername: params.sender.username || 'member',
        senderAvatar: params.sender.avatar || '',
        imageUrl: params.imageUrl,
        audioUrl: params.audioUrl,
        audioDuration: params.audioDuration,
        shortId: params.shortId,
        shortUrl: params.shortUrl,
        shortCaption: params.shortCaption,
        shortThumbUrl: params.shortThumbUrl,
      }),
    }
  );
  return data.message;
}

export async function toggleRoomReaction(
  roomId: string,
  msgId: string,
  emoji: string
): Promise<Record<string, string>> {
  const data = await roomFetch<{ reactions: Record<string, string> }>(
    `/api/messenger/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(msgId)}/react`,
    {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    }
  );
  return data.reactions || {};
}

export async function deleteRoomMessage(roomId: string, msgId: string): Promise<void> {
  await roomFetch(
    `/api/messenger/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(msgId)}`,
    { method: 'DELETE' }
  );
}

export async function joinBroadcastChannel(roomId: string): Promise<MessengerRoom> {
  const data = await roomFetch<{ room: MessengerRoom }>(
    `/api/messenger/rooms/${encodeURIComponent(roomId)}/join`,
    { method: 'POST' }
  );
  return data.room;
}

export async function leaveMessengerRoom(roomId: string): Promise<void> {
  await roomFetch(`/api/messenger/rooms/${encodeURIComponent(roomId)}/leave`, {
    method: 'POST',
  });
}

export async function addGroupMembers(
  roomId: string,
  memberIds: string[]
): Promise<MessengerRoom> {
  const data = await roomFetch<{ room: MessengerRoom }>(
    `/api/messenger/rooms/${encodeURIComponent(roomId)}/members`,
    {
      method: 'POST',
      body: JSON.stringify({ memberIds }),
    }
  );
  return data.room;
}

export async function deleteMessengerRoom(roomId: string): Promise<void> {
  await roomFetch(`/api/messenger/rooms/${encodeURIComponent(roomId)}`, {
    method: 'DELETE',
  });
}

export function getRoomMessagePreview(msg: MessengerRoomMessage | null): string {
  if (!msg) return 'No messages yet';
  if (msg.text?.trim()) return msg.text.trim();
  if (msg.audioUrl) return 'Voice note';
  if (msg.imageUrl) return 'Photo';
  if (msg.shortUrl || msg.shortId) return 'Shared a Short';
  return 'Message';
}
