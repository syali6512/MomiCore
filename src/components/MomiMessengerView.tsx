import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import {
  ChatMessage,
  ChatThreadSummary,
  MessengerMember,
  MessengerShortOption,
  deleteMessengerMessage,
  fetchMessengerMembers,
  fetchMyMessages,
  fetchShareableShorts,
  getConversationChannelName,
  getMessagePreviewText,
  markConversationSeen,
  sendMessengerMessage,
  uploadMessengerImage,
  uploadMessengerVoice,
} from '../services/messengerService';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { StudioAvatar } from './StudioMedia';
import { MomiLogo } from './MomiLogo';
import { VerifiedBadge } from './VerifiedBadge';
import { VoiceNoteBubble } from './messenger/VoiceNoteBubble';
import { PhotoLightboxModal, PhotoStack } from './messenger/PhotoStack';
import {
  CreateRoomModal,
  RoomThreadView,
  RoomsListView,
} from './messenger/RoomsPanel';
import {
  MessengerRoom,
  fetchMessengerRooms,
  joinBroadcastChannel,
} from '../services/messengerRoomsService';
import { AppSwitcherButton } from './AppSwitcherButton';
import { BeautyCamModal } from './shorts/BeautyCamModal';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  Copy,
  Download,
  Film,
  Forward,
  Home,
  ImagePlus,
  Loader2,
  LogOut,
  Megaphone,
  MessageCircle,
  Mic,
  MoreVertical,
  Play,
  Reply,
  Search,
  Send,
  ShoppingBag,
  Star,
  Trash2,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';

export interface TradeInquiryProduct {
  id: string;
  name: string;
  price: number;
  category: string;
}

interface MomiMessengerViewProps {
  currentUser: User | null;
  hasAuthSession?: boolean;
  initialPeerUserId?: string | null;
  isStandalone?: boolean;
  tradeMode?: boolean;
  inquiryProduct?: TradeInquiryProduct | null;
  onClearInquiry?: () => void;
  onOpenMarket?: () => void;
  onClearInitialPeer?: () => void;
  onRequireAuth: () => void;
  onLogout?: () => Promise<void> | void;
  onOpenShort: (shortId: string) => void;
  onOpenStandaloneApp?: () => void;
  onOpenMainApp?: () => void;
  onUnreadChange?: (count: number) => void;
}

type InboxFilterTab = 'all' | 'unread' | 'online' | 'groups' | 'channels' | 'follow';

const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '🙏', '🔥'];

function getStorageKey(prefix: string, userId: string): string {
  return `momi_msg_${prefix}_${userId}`;
}

function readJsonMap<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonMap(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function formatDateLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const todayKey = formatDateKey(now.toISOString());
  const yest = new Date(now.getTime() - 86_400_000);
  const yestKey = formatDateKey(yest.toISOString());
  const key = formatDateKey(iso);
  if (key === todayKey) return 'Today';
  if (key === yestKey) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatThreadTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = formatDateKey(iso) === formatDateKey(now.toISOString());
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yest = new Date(now.getTime() - 86_400_000);
  if (formatDateKey(iso) === formatDateKey(yest.toISOString())) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatDurationClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function extractShortIdFromText(text: string): string | null {
  const match = text.match(/[?&]short=([A-Za-z0-9_-]+)/);
  return match?.[1] || null;
}

function mergeMessageList(prev: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  const idx = prev.findIndex(m => m.id === incoming.id);
  if (idx >= 0) {
    const next = [...prev];
    next[idx] = { ...next[idx], ...incoming };
    return next;
  }
  return [...prev, incoming].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export const MomiMessengerView: React.FC<MomiMessengerViewProps> = ({
  currentUser,
  hasAuthSession = true,
  initialPeerUserId,
  isStandalone = false,
  tradeMode = false,
  inquiryProduct = null,
  onClearInquiry,
  onOpenMarket,
  onClearInitialPeer,
  onRequireAuth,
  onLogout,
  onOpenShort,
  onOpenStandaloneApp,
  onOpenMainApp,
  onUnreadChange,
}) => {
  const isOnlineNet = useOnlineStatus();
  const { isInstalled, isInstallable, isIOS, isInAppBrowser, install } = usePWAInstall();
  const [copiedInquiry, setCopiedInquiry] = useState(false);

  const [listTab, setListTab] = useState<InboxFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [members, setMembers] = useState<MessengerMember[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [rooms, setRooms] = useState<MessengerRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState('');
  const [activeRoom, setActiveRoom] = useState<MessengerRoom | null>(null);
  const [createRoomType, setCreateRoomType] = useState<'group' | 'channel' | null>(null);
  const [activePeerId, setActivePeerId] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());
  const [lastSeenByUser, setLastSeenByUser] = useState<Record<string, string>>({});
  const [peerTyping, setPeerTyping] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const [composerText, setComposerText] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState<Array<{ file: File; previewUrl: string }>>([]);
  const [isUploadingVoice, setIsUploadingVoice] = useState(false);
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [isBeautyCamOpen, setIsBeautyCamOpen] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordCancelRef = useRef(false);
  const recordSecondsRef = useRef(0);

  const [actionMessage, setActionMessage] = useState<ChatMessage | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showStarredModal, setShowStarredModal] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  // Per-user local state for reactions, stars & "Delete for me"
  const [reactionsMap, setReactionsMap] = useState<Record<string, Record<string, string>>>({});
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);

  const [isShortPickerOpen, setIsShortPickerOpen] = useState(false);
  const [shortOptions, setShortOptions] = useState<MessengerShortOption[]>([]);
  const [isLoadingShorts, setIsLoadingShorts] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageNodeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const convChannelRef = useRef<RealtimeChannel | null>(null);
  const typingClearTimerRef = useRef<number | null>(null);
  const lastTypingSentAtRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const activePeerIdRef = useRef<string | null>(null);

  activePeerIdRef.current = activePeerId;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(''), 2600);
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setReactionsMap({});
      setStarredIds([]);
      setHiddenIds([]);
      return;
    }
    setReactionsMap(readJsonMap(getStorageKey('react', currentUser.id), {}));
    setStarredIds(readJsonMap(getStorageKey('star', currentUser.id), []));
    setHiddenIds(readJsonMap(getStorageKey('hide', currentUser.id), []));
  }, [currentUser]);

  const stopVoiceRecorderCleanup = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach(t => t.stop());
      recordStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    recordChunksRef.current = [];
    setIsRecording(false);
    setRecordSeconds(0);
    recordSecondsRef.current = 0;
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (typingClearTimerRef.current) window.clearTimeout(typingClearTimerRef.current);
      stopVoiceRecorderCleanup();
    };
  }, [stopVoiceRecorderCleanup]);

  const refreshData = useCallback(async () => {
    if (!currentUser || !isSupabaseConfigured) return;
    setIsLoading(true);
    setLoadError('');
    try {
      const visitorKey = getOrCreateVisitorId();
      const [fetchedMembers, fetchedMessages] = await Promise.all([
        fetchMessengerMembers(currentUser, visitorKey),
        fetchMyMessages(currentUser.id),
      ]);
      setMembers(fetchedMembers);
      setMessages(fetchedMessages);
    } catch (err: any) {
      setLoadError(
        err?.message || 'Could not load Momi Messenger. Please check your connection.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  const refreshRooms = useCallback(async () => {
    if (!currentUser || !isSupabaseConfigured || !hasAuthSession) return;
    setRoomsLoading(true);
    setRoomsError('');
    try {
      const list = await fetchMessengerRooms();
      setRooms(list);
    } catch (err: any) {
      setRoomsError(err?.message || 'Could not load groups & channels.');
    } finally {
      setRoomsLoading(false);
    }
  }, [currentUser, hasAuthSession]);

  useEffect(() => {
    if (!currentUser) {
      setMembers([]);
      setMessages([]);
      setRooms([]);
      setActiveRoom(null);
      setActivePeerId(null);
      setRoomsError('');
      onUnreadChange?.(0);
      return;
    }
    if (!hasAuthSession) return;
    void refreshData();
    void refreshRooms();
  }, [currentUser, hasAuthSession, refreshData, refreshRooms, onUnreadChange]);

  useEffect(() => {
    if (!currentUser) return;
    const onRoomWs = () => {
      void refreshRooms();
    };
    window.addEventListener('momi-messenger-rooms-update', onRoomWs);
    return () => window.removeEventListener('momi-messenger-rooms-update', onRoomWs);
  }, [currentUser, refreshRooms]);

  // Auto-sync when connectivity returns
  useEffect(() => {
    if (!currentUser) return;
    const onOnline = () => {
      void refreshData();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [currentUser, refreshData]);

  // Honor initialPeerUserId deep link (/chat?to=<userId> or /messenger?to=<userId>)
  useEffect(() => {
    if (!initialPeerUserId || !currentUser) return;
    if (initialPeerUserId !== currentUser.id) {
      setActivePeerId(initialPeerUserId);
    }
    onClearInitialPeer?.();
  }, [initialPeerUserId, currentUser, onClearInitialPeer]);

  // Global Online Presence channel + last seen tracking
  useEffect(() => {
    if (!currentUser || !isSupabaseConfigured) return;

    const channel = supabase.channel('momi-messenger-presence', {
      config: {
        presence: { key: currentUser.id },
      },
    });

    const syncPresence = () => {
      const state = channel.presenceState();
      const next = new Set<string>();
      const seenPatch: Record<string, string> = {};
      Object.values(state).forEach(entries => {
        (entries as any[]).forEach(entry => {
          if (entry?.user_id) {
            const uid = String(entry.user_id);
            next.add(uid);
            if (entry?.online_at) seenPatch[uid] = String(entry.online_at);
          }
        });
      });
      setOnlineUserIds(next);
      if (Object.keys(seenPatch).length > 0) {
        setLastSeenByUser(prev => ({ ...prev, ...seenPatch }));
      }
    };

    channel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, ({ leftPresences }) => {
        const nowIso = new Date().toISOString();
        const patch: Record<string, string> = {};
        (leftPresences as any[] || []).forEach(p => {
          if (p?.user_id) patch[String(p.user_id)] = nowIso;
        });
        if (Object.keys(patch).length > 0) {
          setLastSeenByUser(prev => ({ ...prev, ...patch }));
        }
        syncPresence();
      })
      .subscribe(async status => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: currentUser.id,
            name: currentUser.name || currentUser.username || 'Member',
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUser]);

  // Global postgres_changes listener for incoming messages, deletes & seen receipts
  useEffect(() => {
    if (!currentUser || !isSupabaseConfigured) return;

    const channel = supabase
      .channel(`momi-inbox:${currentUser.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        payload => {
          const row = (payload.new || payload.old) as any;
          if (!row) return;
          const sId = String(row.sender_id || '');
          const rId = String(row.receiver_id || '');
          if (payload.eventType === 'DELETE') {
            const deletedId = String(row.id || '');
            if (deletedId) {
              setMessages(prev => prev.filter(m => m.id !== deletedId));
            }
            return;
          }
          if (sId !== currentUser.id && rId !== currentUser.id) return;

          void fetchMyMessages(currentUser.id)
            .then(latest => setMessages(latest))
            .catch(() => {});

          if (
            payload.eventType === 'INSERT' &&
            rId === currentUser.id &&
            activePeerIdRef.current === sId
          ) {
            void markConversationSeen(currentUser.id, sId).then(seenIso => {
              if (!seenIso) return;
              convChannelRef.current?.send({
                type: 'broadcast',
                event: 'seen',
                payload: { readerId: currentUser.id, seenAt: seenIso },
              });
            });
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUser]);

  const markActiveSeen = useCallback(
    async (peerId: string) => {
      if (!currentUser) return;
      const seenIso = await markConversationSeen(currentUser.id, peerId);
      if (!seenIso) return;
      setMessages(prev =>
        prev.map(m =>
          m.senderId === peerId && m.receiverId === currentUser.id && !m.seenAt
            ? { ...m, seenAt: seenIso }
            : m
        )
      );
      convChannelRef.current?.send({
        type: 'broadcast',
        event: 'seen',
        payload: { readerId: currentUser.id, seenAt: seenIso },
      });
    },
    [currentUser]
  );

  // Per-pair Broadcast channel for instant typing, seen ticks, messages, reactions & deletes
  useEffect(() => {
    if (!currentUser || !activePeerId || !isSupabaseConfigured) {
      setPeerTyping(false);
      return;
    }

    const channelName = getConversationChannelName(currentUser.id, activePeerId);
    const channel = supabase
      .channel(channelName, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (String(payload?.userId || '') !== activePeerId) return;
        const isTyping = Boolean(payload?.isTyping);
        setPeerTyping(isTyping);
        if (typingClearTimerRef.current) window.clearTimeout(typingClearTimerRef.current);
        if (isTyping) {
          typingClearTimerRef.current = window.setTimeout(() => setPeerTyping(false), 3200);
        }
      })
      .on('broadcast', { event: 'seen' }, ({ payload }) => {
        if (String(payload?.readerId || '') !== activePeerId) return;
        const seenAt = String(payload?.seenAt || new Date().toISOString());
        setMessages(prev =>
          prev.map(m =>
            m.senderId === currentUser.id && m.receiverId === activePeerId && !m.seenAt
              ? { ...m, seenAt }
              : m
          )
        );
      })
      .on('broadcast', { event: 'message' }, ({ payload }) => {
        const msg = payload?.message as ChatMessage | undefined;
        if (!msg || !msg.id) return;
        setPeerTyping(false);
        setMessages(prev => mergeMessageList(prev, msg));
        if (msg.receiverId === currentUser.id && msg.senderId === activePeerId) {
          void markActiveSeen(activePeerId);
        }
      })
      .on('broadcast', { event: 'delete' }, ({ payload }) => {
        const deletedId = String(payload?.messageId || '');
        if (!deletedId) return;
        setMessages(prev => prev.filter(m => m.id !== deletedId));
      })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        const messageId = String(payload?.messageId || '');
        const userId = String(payload?.userId || '');
        const emoji = payload?.emoji ? String(payload.emoji) : '';
        if (!messageId || !userId) return;
        setReactionsMap(prev => {
          const next = { ...prev };
          const row = { ...(next[messageId] || {}) };
          if (!emoji) delete row[userId];
          else row[userId] = emoji;
          if (Object.keys(row).length === 0) delete next[messageId];
          else next[messageId] = row;
          writeJsonMap(getStorageKey('react', currentUser.id), next);
          return next;
        });
      })
      .subscribe();

    convChannelRef.current = channel;
    void markActiveSeen(activePeerId);

    return () => {
      convChannelRef.current = null;
      setPeerTyping(false);
      setReplyingTo(null);
      setActionMessage(null);
      void supabase.removeChannel(channel);
    };
  }, [currentUser, activePeerId, markActiveSeen]);

  const hiddenSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);
  const starredSet = useMemo(() => new Set(starredIds), [starredIds]);

  const visibleMessages = useMemo(
    () => messages.filter(m => !hiddenSet.has(m.id)),
    [messages, hiddenSet]
  );

  const membersById = useMemo(() => {
    const map = new Map<string, MessengerMember>();
    for (const m of members) map.set(m.userId, m);
    return map;
  }, [members]);

  const threads = useMemo<ChatThreadSummary[]>(() => {
    if (!currentUser) return [];
    const byPeer = new Map<string, { lastMessage: ChatMessage; unreadCount: number }>();

    for (const msg of visibleMessages) {
      const peerId = msg.senderId === currentUser.id ? msg.receiverId : msg.senderId;
      if (!peerId || peerId === currentUser.id) continue;
      const existing = byPeer.get(peerId);
      const isUnread = msg.receiverId === currentUser.id && !msg.seenAt;
      if (!existing) {
        byPeer.set(peerId, {
          lastMessage: msg,
          unreadCount: isUnread ? 1 : 0,
        });
      } else {
        const prevTime = new Date(existing.lastMessage.createdAt).getTime();
        const currTime = new Date(msg.createdAt).getTime();
        if (currTime >= prevTime) {
          existing.lastMessage = msg;
        }
        if (isUnread) existing.unreadCount += 1;
      }
    }

    const list: ChatThreadSummary[] = [];
    for (const [peerId, entry] of byPeer.entries()) {
      const known = membersById.get(peerId);
      const fallbackName =
        entry.lastMessage.senderId === peerId
          ? entry.lastMessage.senderName || 'Member'
          : 'Member';
      const fallbackAvatar =
        entry.lastMessage.senderId === peerId ? entry.lastMessage.senderAvatar || '' : '';
      const peer: MessengerMember = known || {
        userId: peerId,
        name: fallbackName,
        username: fallbackName.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'member',
        avatar: fallbackAvatar,
        isVerified: false,
        isFollowed: false,
        roleLabel: 'Audience',
      };
      list.push({
        peer,
        lastMessage: entry.lastMessage,
        unreadCount: entry.unreadCount,
      });
    }

    return list.sort(
      (a, b) =>
        new Date(b.lastMessage.createdAt).getTime() -
        new Date(a.lastMessage.createdAt).getTime()
    );
  }, [currentUser, visibleMessages, membersById]);

  const totalUnreadCount = useMemo(
    () => threads.reduce((sum, t) => sum + t.unreadCount, 0),
    [threads]
  );

  useEffect(() => {
    onUnreadChange?.(totalUnreadCount);
  }, [totalUnreadCount, onUnreadChange]);

  const activePeer = useMemo<MessengerMember | null>(() => {
    if (!activePeerId) return null;
    const found = membersById.get(activePeerId);
    if (found) return found;
    const fromThread = threads.find(t => t.peer.userId === activePeerId)?.peer;
    if (fromThread) return fromThread;
    return {
      userId: activePeerId,
      name: 'Member',
      username: 'member',
      avatar: '',
      isVerified: false,
      isFollowed: false,
      roleLabel: 'Audience',
    };
  }, [activePeerId, membersById, threads]);

  const activeMessages = useMemo(() => {
    if (!currentUser || !activePeerId) return [];
    return visibleMessages.filter(
      m =>
        (m.senderId === currentUser.id && m.receiverId === activePeerId) ||
        (m.senderId === activePeerId && m.receiverId === currentUser.id)
    );
  }, [currentUser, activePeerId, visibleMessages]);

  const starredMessages = useMemo(
    () =>
      visibleMessages
        .filter(m => starredSet.has(m.id))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [visibleMessages, starredSet]
  );

  useEffect(() => {
    if (!activePeerId) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, peerTyping, activePeerId]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter(t => {
      if (listTab === 'unread' && t.unreadCount <= 0) return false;
      if (listTab === 'online' && !onlineUserIds.has(t.peer.userId)) return false;
      if (!q) return true;
      return (
        t.peer.name.toLowerCase().includes(q) ||
        t.peer.username.toLowerCase().includes(q) ||
        getMessagePreviewText(t.lastMessage).toLowerCase().includes(q)
      );
    });
  }, [threads, searchQuery, listTab, onlineUserIds]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      m =>
        m.name.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.roleLabel.toLowerCase().includes(q)
    );
  }, [members, searchQuery]);

  const followedMembers = useMemo(
    () => filteredMembers.filter(m => m.isFollowed),
    [filteredMembers]
  );
  const otherMembers = useMemo(
    () => filteredMembers.filter(m => !m.isFollowed),
    [filteredMembers]
  );

  const onlineMembersCount = useMemo(() => {
    if (!currentUser) return 0;
    let count = 0;
    onlineUserIds.forEach(uid => {
      if (uid !== currentUser.id) count += 1;
    });
    return count;
  }, [onlineUserIds, currentUser]);

  const emitTyping = useCallback(
    (isTyping: boolean) => {
      if (!currentUser || !activePeerId || !convChannelRef.current) return;
      const now = Date.now();
      if (isTyping && now - lastTypingSentAtRef.current < 1200) return;
      lastTypingSentAtRef.current = now;
      convChannelRef.current.send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId: currentUser.id, isTyping },
      });
    },
    [currentUser, activePeerId]
  );

  const dispatchMessage = useCallback(
    async (
      payload: {
        text: string;
        imageUrl?: string;
        imageUrls?: string[];
        audioUrl?: string;
        audioDuration?: number;
        shortId?: string;
        shortUrl?: string;
        shortCaption?: string;
        shortThumbUrl?: string;
        replyToId?: string;
        replyToText?: string;
        replyToSender?: string;
      },
      targetPeerId?: string
    ) => {
      const peerId = targetPeerId || activePeerId;
      if (!currentUser || !peerId) return;
      setIsSending(true);
      try {
        const sent = await sendMessengerMessage({
          sender: currentUser,
          receiverId: peerId,
          ...payload,
        });
        setMessages(prev => mergeMessageList(prev, sent));
        if (!targetPeerId || targetPeerId === activePeerId) {
          emitTyping(false);
          convChannelRef.current?.send({
            type: 'broadcast',
            event: 'message',
            payload: { message: sent },
          });
        }
      } catch (err: any) {
        showToast(err?.message || 'Could not send message.');
      } finally {
        setIsSending(false);
      }
    },
    [currentUser, activePeerId, emitTyping, showToast]
  );

  const handleSendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = composerText.trim();
    const photosSnapshot = pendingPhotos;
    if ((!clean && photosSnapshot.length === 0) || isSending || isUploadingImage) return;
    const replySnapshot = replyingTo;
    setComposerText('');
    setReplyingTo(null);

    if (photosSnapshot.length > 0 && currentUser && activePeerId) {
      setIsUploadingImage(true);
      try {
        const uploadedUrls = await Promise.all(
          photosSnapshot.map(p => uploadMessengerImage(p.file, currentUser.id))
        );
        photosSnapshot.forEach(p => URL.revokeObjectURL(p.previewUrl));
        setPendingPhotos([]);
        const linkedShortId = extractShortIdFromText(clean);
        await dispatchMessage({
          text: clean,
          imageUrl: uploadedUrls[0],
          imageUrls: uploadedUrls,
          shortId: linkedShortId || undefined,
          shortUrl: linkedShortId ? clean : undefined,
          replyToId: replySnapshot?.id,
          replyToText: replySnapshot ? getMessagePreviewText(replySnapshot) : undefined,
          replyToSender: replySnapshot
            ? replySnapshot.senderId === currentUser.id
              ? 'You'
              : activePeer?.name || replySnapshot.senderName || 'Member'
            : undefined,
        });
        showToast(uploadedUrls.length > 1 ? `${uploadedUrls.length} photos sent as stack` : 'Photo sent');
      } catch (err: any) {
        showToast(err?.message || 'Photo upload failed');
      } finally {
        setIsUploadingImage(false);
      }
      return;
    }

    const linkedShortId = extractShortIdFromText(clean);
    await dispatchMessage({
      text: clean,
      shortId: linkedShortId || undefined,
      shortUrl: linkedShortId ? clean : undefined,
      replyToId: replySnapshot?.id,
      replyToText: replySnapshot ? getMessagePreviewText(replySnapshot) : undefined,
      replyToSender: replySnapshot
        ? replySnapshot.senderId === currentUser?.id
          ? 'You'
          : activePeer?.name || replySnapshot.senderName || 'Member'
        : undefined,
    });
  };

  const handlePickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []).filter(f => f.type.startsWith('image/'));
    e.target.value = '';
    if (fileList.length === 0) return;
    setPendingPhotos(prev => {
      const remaining = Math.max(0, 8 - prev.length);
      if (remaining === 0) {
        showToast('Up to 8 photos per stack');
        return prev;
      }
      const nextSlice = fileList.slice(0, remaining);
      if (fileList.length > remaining) {
        showToast(`Added ${remaining} photo${remaining === 1 ? '' : 's'} (max 8 per stack)`);
      }
      return [
        ...prev,
        ...nextSlice.map(file => ({
          file,
          previewUrl: URL.createObjectURL(file),
        })),
      ];
    });
  };

  const handleSendBeautyPhoto = async (file: File, label: string) => {
    setIsBeautyCamOpen(false);
    if (!currentUser || !activePeerId) return;
    setIsUploadingImage(true);
    try {
      const publicUrl = await uploadMessengerImage(file, currentUser.id);
      await dispatchMessage({
        text: label && label !== 'Beauty Cam' ? label : '',
        imageUrl: publicUrl,
      });
      showToast('Beauty photo sent');
    } catch (err: any) {
      showToast(err?.message || 'Could not send photo');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleStartVoiceRecord = async () => {
    if (!currentUser || !activePeerId || isRecording || isUploadingVoice) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Voice notes are not supported on this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];
      recordCancelRef.current = false;
      recordSecondsRef.current = 0;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = ev => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const shouldCancel = recordCancelRef.current;
        const duration = Math.max(1, recordSecondsRef.current);
        const blobType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordChunksRef.current, { type: blobType });
        stopVoiceRecorderCleanup();
        if (shouldCancel || blob.size === 0) return;

        setIsUploadingVoice(true);
        try {
          const audioUrl = await uploadMessengerVoice(blob, currentUser.id);
          const replySnapshot = replyingTo;
          setReplyingTo(null);
          await dispatchMessage({
            text: '',
            audioUrl,
            audioDuration: duration,
            replyToId: replySnapshot?.id,
            replyToText: replySnapshot ? getMessagePreviewText(replySnapshot) : undefined,
            replyToSender: replySnapshot
              ? replySnapshot.senderId === currentUser.id
                ? 'You'
                : activePeer?.name || 'Member'
              : undefined,
          });
          showToast('Voice note sent');
        } catch (err: any) {
          showToast(err?.message || 'Could not send voice note.');
        } finally {
          setIsUploadingVoice(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
        if (recordSecondsRef.current >= 120) {
          recorder.stop();
        }
      }, 1000);
    } catch {
      stopVoiceRecorderCleanup();
      showToast('Microphone permission denied.');
    }
  };

  const handleCancelVoiceRecord = () => {
    recordCancelRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      stopVoiceRecorderCleanup();
    }
  };

  const handleFinishVoiceRecord = () => {
    recordCancelRef.current = false;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const handleOpenShortPicker = async () => {
    setIsShortPickerOpen(true);
    if (shortOptions.length > 0) return;
    setIsLoadingShorts(true);
    try {
      const list = await fetchShareableShorts();
      setShortOptions(list);
    } catch {
      showToast('Could not load Shorts right now.');
    } finally {
      setIsLoadingShorts(false);
    }
  };

  const handleSendShort = async (short: MessengerShortOption) => {
    setIsShortPickerOpen(false);
    await dispatchMessage({
      text: composerText.trim(),
      shortId: short.id,
      shortUrl: short.shareUrl,
      shortCaption: short.caption,
      shortThumbUrl: short.thumbnailUrl || undefined,
    });
    if (composerText.trim()) setComposerText('');
    showToast('Short link sent');
  };

  const handleReactMessage = (msg: ChatMessage, emoji: string) => {
    if (!currentUser) return;
    setActionMessage(null);
    const currentMine = reactionsMap[msg.id]?.[currentUser.id] || '';
    const nextEmoji = currentMine === emoji ? '' : emoji;
    setReactionsMap(prev => {
      const next = { ...prev };
      const row = { ...(next[msg.id] || {}) };
      if (!nextEmoji) delete row[currentUser.id];
      else row[currentUser.id] = nextEmoji;
      if (Object.keys(row).length === 0) delete next[msg.id];
      else next[msg.id] = row;
      writeJsonMap(getStorageKey('react', currentUser.id), next);
      return next;
    });
    convChannelRef.current?.send({
      type: 'broadcast',
      event: 'reaction',
      payload: { messageId: msg.id, userId: currentUser.id, emoji: nextEmoji },
    });
  };

  const handleToggleStar = (msg: ChatMessage) => {
    if (!currentUser) return;
    setActionMessage(null);
    setStarredIds(prev => {
      const exists = prev.includes(msg.id);
      const next = exists ? prev.filter(id => id !== msg.id) : [...prev, msg.id];
      writeJsonMap(getStorageKey('star', currentUser.id), next);
      showToast(exists ? 'Removed from Starred' : 'Message starred');
      return next;
    });
  };

  const handleDeleteForMe = (msg: ChatMessage) => {
    if (!currentUser) return;
    setActionMessage(null);
    setHiddenIds(prev => {
      if (prev.includes(msg.id)) return prev;
      const next = [...prev, msg.id];
      writeJsonMap(getStorageKey('hide', currentUser.id), next);
      return next;
    });
    showToast('Deleted for you');
  };

  const handleDeleteForEveryone = async (msg: ChatMessage) => {
    if (!currentUser || msg.senderId !== currentUser.id) return;
    setActionMessage(null);
    try {
      await deleteMessengerMessage(msg.id, currentUser.id);
      setMessages(prev => prev.filter(m => m.id !== msg.id));
      convChannelRef.current?.send({
        type: 'broadcast',
        event: 'delete',
        payload: { messageId: msg.id },
      });
      showToast('Deleted for everyone');
    } catch (err: any) {
      showToast(err?.message || 'Could not delete message.');
    }
  };

  const handleCopyText = async (text: string) => {
    setActionMessage(null);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied to clipboard');
    } catch {
      showToast('Could not copy text.');
    }
  };

  const handleForwardToMember = async (member: MessengerMember) => {
    const src = forwardingMessage;
    setForwardingMessage(null);
    if (!src) return;
    await dispatchMessage(
      {
        text: src.text,
        imageUrl: src.imageUrl,
        audioUrl: src.audioUrl,
        audioDuration: src.audioDuration,
        shortId: src.shortId,
        shortUrl: src.shortUrl,
        shortCaption: src.shortCaption,
        shortThumbUrl: src.shortThumbUrl,
      },
      member.userId
    );
    setActivePeerId(member.userId);
    showToast(`Forwarded to ${member.name}`);
  };

  const scrollToMessage = (messageId: string) => {
    const node = messageNodeRefs.current[messageId];
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => setHighlightedMsgId(prev => (prev === messageId ? null : prev)), 1400);
  };

  const handleInstallMessenger = async () => {
    if (!isStandalone) {
      onOpenStandaloneApp?.();
      return;
    }
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        showToast('Momi Messenger installed!');
        return;
      }
      if (outcome === 'dismissed') return;
    }
    setShowInstallGuide(true);
  };

  const renderInstallButton = () => {
    if (isStandalone) {
      if (isInstalled) return null;
      return (
        <button
          type="button"
          onClick={() => void handleInstallMessenger()}
          className="mc-btn-raised min-h-[28px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0"
        >
          <Download className="w-3 h-3 momi-gold" />
          <span>Install</span>
        </button>
      );
    }
    if (!onOpenStandaloneApp) return null;
    return (
      <button
        type="button"
        onClick={onOpenStandaloneApp}
        title="Open standalone installable Momi Messenger app"
        className="mc-btn-raised min-h-[28px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0"
      >
        <Download className="w-3 h-3 momi-gold" />
        <span>Install</span>
      </button>
    );
  };

  const renderBrandMark = (size = 28) =>
    tradeMode ? (
      <img
        src="/trade-pwa-192x192.png"
        alt="Momi Trade"
        style={{ width: size, height: size }}
        className="rounded-lg border border-[#d89756]/65 shadow-sm shrink-0 object-cover"
      />
    ) : isStandalone ? (
      <img
        src="/messenger-pwa-192x192.png"
        alt="Momi Messenger"
        style={{ width: size, height: size }}
        className="rounded-lg border border-[#d89756]/65 shadow-sm shrink-0 object-cover"
      />
    ) : (
      <MomiLogo size={size} />
    );

  const renderInquiryBanner = () => {
    if (!inquiryProduct) return null;
    const inquiryText = `Hi! I'm interested in "${inquiryProduct.name}" ($${inquiryProduct.price.toFixed(2)}, ${inquiryProduct.category}) from Momi Trade. Is it available?`;
    return (
      <div className="max-w-lg mx-auto w-full px-3 pt-2.5">
        <div className="rounded-xl p-2.5 bg-[linear-gradient(135deg,rgba(6,51,38,0.88),rgba(71,8,25,0.88))] border border-[#d89756]/55 flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2 min-w-0">
            <ShoppingBag className="w-4 h-4 momi-gold shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold momi-gold truncate">
                Product Inquiry · ${inquiryProduct.price.toFixed(2)}
              </p>
              <p className="text-[10.5px] text-emerald-100/90 leading-snug line-clamp-2">
                {inquiryProduct.name} ({inquiryProduct.category})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(inquiryText);
                  setCopiedInquiry(true);
                  setTimeout(() => setCopiedInquiry(false), 2000);
                } catch {
                  // Ignore clipboard errors
                }
              }}
              className="mc-btn-copper min-h-[26px] px-2.5 rounded-lg text-[10px] font-bold flex items-center gap-1"
            >
              {copiedInquiry ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedInquiry ? 'Copied' : 'Copy'}</span>
            </button>
            {onClearInquiry && (
              <button
                type="button"
                onClick={onClearInquiry}
                aria-label="Dismiss product inquiry"
                className="mc-btn-raised w-[26px] h-[26px] rounded-lg flex items-center justify-center"
              >
                <X className="w-3 h-3 momi-gold" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Guest / Signed-out state
  if (!currentUser) {
    return (
      <div
        className={`min-h-[100dvh] momi-shell flex flex-col ${
          tradeMode ? 'pb-24' : isStandalone ? 'pb-6' : 'pb-24'
        }`}
      >
        <header className="sticky top-0 z-20 bg-[linear-gradient(180deg,#470819_0%,#063326_100%)] border-b border-[#d89756]/40 backdrop-blur-xl">
          <div className="max-w-lg mx-auto px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {renderBrandMark(28)}
              <div>
                <h1 className="font-display text-sm font-bold momi-gold leading-tight">
                  {tradeMode ? 'Momi Trade Chat' : 'Momi Messenger'}
                </h1>
                <p className="text-[10px] text-emerald-200/80 leading-none">
                  {tradeMode
                    ? 'Buyer & Seller Messaging'
                    : isStandalone
                    ? 'Standalone Chat App'
                    : 'Studio & Audience Chat'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {!tradeMode && renderInstallButton()}
              <AppSwitcherButton
                currentApp={tradeMode ? 'trade' : 'messenger'}
                compact
                onOpenCore={onOpenMainApp}
                onOpenMarket={onOpenMarket}
              />
              {!tradeMode && isStandalone && onOpenMainApp && (
                <button
                  type="button"
                  onClick={onOpenMainApp}
                  className="mc-btn-raised min-h-[28px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0"
                >
                  <Home className="w-3 h-3 momi-gold" />
                  <span>Main</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {renderInquiryBanner()}

        <main className="flex-1 max-w-lg w-full mx-auto px-4 flex items-center justify-center">
          <div className="w-full momi-card rounded-2xl p-5 text-center space-y-3 border border-[#d89756]/45">
            <div className="w-14 h-14 mx-auto rounded-2xl overflow-hidden border border-[#d89756]/70 shadow-lg">
              <img
                src={tradeMode ? '/trade-pwa-192x192.png' : '/messenger-pwa-192x192.png'}
                alt={tradeMode ? 'Momi Trade' : 'Momi Messenger'}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold momi-gold">
                {tradeMode ? 'Buyer & Seller Chat' : 'Momi Messenger'}
              </h2>
              <p className="text-xs momi-muted leading-relaxed">
                {tradeMode
                  ? 'Sign in with your Momi account to message buyers or sellers, share product inquiries, send photos and voice notes, and close deals smoothly.'
                  : 'Fast WhatsApp-style 1-to-1 chat with any Studio or Audience member. Send text, voice notes, Beauty Cam photos, replies, and Shorts links with live Online, typing & Seen ticks.'}
              </p>
            </div>
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={onRequireAuth}
                className="mc-btn-copper min-h-[36px] px-5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 w-full max-w-[220px]"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Sign In to Chat</span>
              </button>
              {!tradeMode && isStandalone && !isInstalled && (
                <button
                  type="button"
                  onClick={() => void handleInstallMessenger()}
                  className="mc-btn-raised min-h-[32px] px-4 rounded-full text-[11px] font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 momi-gold" />
                  <span>Install Momi Chat App</span>
                </button>
              )}
            </div>
          </div>
        </main>

        {/* iOS / Manual Standalone Install Guide */}
        {showInstallGuide && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm momi-modal rounded-2xl p-5 space-y-3 border border-[#d89756]/60 text-left">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold momi-gold">
                  Install Momi Messenger
                </h3>
                <button
                  type="button"
                  onClick={() => setShowInstallGuide(false)}
                  aria-label="Close install guide"
                  className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5 momi-gold" />
                </button>
              </div>
              <p className="text-xs momi-text leading-relaxed">
                {isIOS
                  ? '1. Tap the Share button in Safari.\n2. Scroll down and tap "Add to Home Screen".\n3. Open Momi Chat as its own standalone app!'
                  : isInAppBrowser
                  ? 'Open this /messenger/ link in Chrome or Safari, then tap the browser menu → "Install app" / "Add to Home screen".'
                  : 'Open your browser menu (⋮) and tap "Install app" or "Add to Home screen" to install Momi Chat separately alongside MomiCore.'}
              </p>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="w-full mc-btn-copper min-h-[34px] rounded-full text-xs font-bold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Active Group Chat or Creator Broadcast Channel Thread View
  if (activeRoom) {
    return (
      <RoomThreadView
        room={activeRoom}
        currentUser={currentUser}
        members={members}
        isStandalone={isStandalone}
        onBack={() => {
          setActiveRoom(null);
          void refreshRooms();
        }}
        onRoomUpdated={updated => {
          setActiveRoom(updated);
          setRooms(prev => prev.map(r => (r.id === updated.id ? updated : r)));
        }}
        onRoomDeleted={roomId => {
          setActiveRoom(null);
          setRooms(prev => prev.filter(r => r.id !== roomId));
        }}
        onOpenShort={onOpenShort}
        onToast={showToast}
      />
    );
  }

  // Active 1-to-1 Chat Thread view (WhatsApp style)
  if (activePeerId && activePeer) {
    const isPeerOnline = onlineUserIds.has(activePeer.userId);
    const peerLastSeen = lastSeenByUser[activePeer.userId];
    const hasDraft = Boolean(composerText.trim()) || pendingPhotos.length > 0;

    return (
      <div
        className={`h-[100dvh] momi-shell flex flex-col overflow-hidden ${
          isStandalone ? 'pb-0' : 'pb-16'
        }`}
      >
        {/* Compact Maroon + Copper Thread Header */}
        <header className="shrink-0 z-20 bg-[linear-gradient(180deg,#470819_0%,#2d0611_100%)] border-b border-[#d89756]/45 px-2.5 py-2 shadow-md">
          <div className="max-w-lg mx-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActivePeerId(null)}
              aria-label="Back to chats"
              className="mc-btn-raised min-w-[32px] h-[32px] rounded-full flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 momi-gold" />
            </button>

            <div className="relative shrink-0">
              <StudioAvatar
                src={activePeer.avatar}
                name={activePeer.name}
                className="w-9 h-9 rounded-full border border-[#d89756]/75"
                textClassName="text-xs"
              />
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#1d070e] ${
                  isPeerOnline
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                    : 'bg-stone-500'
                }`}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <p className="text-xs font-bold momi-text truncate">{activePeer.name}</p>
                {activePeer.isVerified && <VerifiedBadge isVerified={true} mode="icon" />}
                <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-[#073326]/90 border border-[#d89756]/35 momi-gold shrink-0">
                  {activePeer.roleLabel}
                </span>
              </div>
              <p
                className={`text-[10px] leading-tight truncate ${
                  peerTyping
                    ? 'text-emerald-300 font-semibold'
                    : isPeerOnline
                    ? 'text-emerald-400'
                    : 'momi-muted'
                }`}
              >
                {peerTyping
                  ? 'typing...'
                  : isPeerOnline
                  ? `Online · @${activePeer.username}`
                  : peerLastSeen
                  ? `last seen ${formatMessageTime(peerLastSeen)}`
                  : `@${activePeer.username}`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleOpenShortPicker()}
              aria-label="Share a Short"
              className="mc-btn-raised min-h-[30px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0"
            >
              <Film className="w-3 h-3 momi-gold" />
              <span>Short</span>
            </button>
          </div>
        </header>

        {!isOnlineNet && (
          <div className="shrink-0 bg-amber-950/90 border-b border-amber-500/40 px-3 py-1 text-[10px] font-semibold text-amber-200 flex items-center justify-center gap-1.5">
            <WifiOff className="w-3 h-3" />
            <span>Offline — messages will sync when reconnected.</span>
          </div>
        )}

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-3 py-3 bg-[linear-gradient(180deg,rgba(54,8,20,0.48)_0%,rgba(6,40,30,0.78)_100%)]">
          <div className="max-w-lg mx-auto space-y-2">
            {activeMessages.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <div className="w-10 h-10 mx-auto rounded-full bg-[#063326] border border-[#d89756]/45 flex items-center justify-center">
                  <MessageCircle className="w-4 h-4 momi-gold" />
                </div>
                <p className="text-xs font-semibold momi-text">
                  Say hello to {activePeer.name}
                </p>
                <p className="text-[10px] momi-muted">
                  Send text, voice notes, Beauty Cam photos, or a Short link.
                </p>
              </div>
            ) : (
              activeMessages.map((msg, idx) => {
                const isMine = msg.senderId === currentUser.id;
                const linkedShortId = msg.shortId || extractShortIdFromText(msg.text);
                const cleanImg = msg.imageUrl ? sanitizeMediaSrc(msg.imageUrl, '') : '';
                const cleanImgs = Array.from(
                  new Set(
                    [...(msg.imageUrls || []), cleanImg]
                      .map(u => sanitizeMediaSrc(u || '', ''))
                      .filter(Boolean)
                  )
                ).slice(0, 8);
                const cleanAudio = msg.audioUrl ? sanitizeMediaSrc(msg.audioUrl, '') : '';
                const cleanShortThumb = msg.shortThumbUrl
                  ? sanitizeMediaSrc(msg.shortThumbUrl, '')
                  : '';
                const prevMsg = idx > 0 ? activeMessages[idx - 1] : null;
                const showDateChip =
                  !prevMsg || formatDateKey(prevMsg.createdAt) !== formatDateKey(msg.createdAt);
                const isStarred = starredSet.has(msg.id);
                const msgReactions = Object.entries(reactionsMap[msg.id] || {});
                const isHighlighted = highlightedMsgId === msg.id;

                return (
                  <React.Fragment key={msg.id}>
                    {showDateChip && (
                      <div className="flex justify-center py-1">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#1a0a10]/85 border border-[#d89756]/30 text-[9.5px] font-semibold text-[#ebd7b7]">
                          {formatDateLabel(msg.createdAt)}
                        </span>
                      </div>
                    )}

                    <div
                      ref={el => {
                        messageNodeRefs.current[msg.id] = el;
                      }}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div className={`flex items-end gap-1 max-w-[85%] ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
                        <div
                          onClick={() => setActionMessage(msg)}
                          className={`group relative rounded-2xl px-2.5 py-2 shadow-md space-y-1.5 cursor-pointer transition ${
                            isHighlighted ? 'ring-2 ring-[#f4cf8e]' : ''
                          } ${
                            isMine
                              ? 'rounded-br-sm bg-[linear-gradient(155deg,#5a1126,#380917)] border border-[#d89756]/55 text-[#fbf4e8]'
                              : 'rounded-bl-sm bg-[linear-gradient(155deg,#0b4434,#062a20)] border border-[#d89756]/40 text-[#fbf4e8]'
                          }`}
                        >
                          {/* Quoted Reply Snippet */}
                          {msg.replyToText && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                if (msg.replyToId) scrollToMessage(msg.replyToId);
                              }}
                              className="w-full text-left rounded-lg bg-black/30 border-l-2 border-[#eab97c] px-2 py-1 space-y-0.5 hover:bg-black/45 transition"
                            >
                              <p className="text-[9.5px] font-bold text-[#f4cf8e] truncate">
                                {msg.replyToSender || 'Reply'}
                              </p>
                              <p className="text-[10px] text-[#e7d7be]/85 line-clamp-1">
                                {msg.replyToText}
                              </p>
                            </button>
                          )}

                          {cleanImgs.length > 0 && (
                            <PhotoStack
                              images={cleanImgs}
                              altPrefix="Shared in chat"
                              onOpenIndex={idx => setLightboxState({ images: cleanImgs, index: idx })}
                            />
                          )}

                          {cleanAudio && (
                            <div onClick={e => e.stopPropagation()}>
                              <VoiceNoteBubble
                                src={cleanAudio}
                                initialDuration={msg.audioDuration}
                                isMine={isMine}
                              />
                            </div>
                          )}

                          {linkedShortId && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onOpenShort(linkedShortId);
                              }}
                              className="w-full text-left rounded-xl p-1.5 bg-black/30 border border-[#d89756]/50 flex items-center gap-2 hover:border-[#eeb97a] transition"
                            >
                              <div className="relative w-11 h-14 rounded-lg overflow-hidden bg-[#1a0a10] border border-[#d89756]/40 shrink-0 flex items-center justify-center">
                                {cleanShortThumb ? (
                                  <img
                                    src={cleanShortThumb}
                                    alt={msg.shortCaption || 'Short'}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Film className="w-4 h-4 momi-gold" />
                                )}
                                <span className="absolute inset-0 bg-black/30 flex items-center justify-center">
                                  <Play className="w-3.5 h-3.5 text-[#eeb97a] fill-[#eeb97a]" />
                                </span>
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                                  Shared Short
                                </p>
                                <p className="text-[11px] font-semibold text-[#fbf4e8] line-clamp-2">
                                  {msg.shortCaption || 'Tap to watch this Short'}
                                </p>
                              </div>
                            </button>
                          )}

                          {msg.text && (
                            <p className="text-[12px] leading-snug whitespace-pre-wrap break-words">
                              {msg.text}
                            </p>
                          )}

                          <div
                            className={`flex items-center gap-1 text-[9px] font-mono-tabular ${
                              isMine
                                ? 'justify-end text-[#e7cda9]/80'
                                : 'justify-start text-[#c7ddd4]/75'
                            }`}
                          >
                            {isStarred && (
                              <Star className="w-2.5 h-2.5 fill-[#f4cf8e] text-[#f4cf8e]" />
                            )}
                            <span>{formatMessageTime(msg.createdAt)}</span>
                            {isMine &&
                              (msg.seenAt ? (
                                <span
                                  title={`Seen ${formatMessageTime(msg.seenAt)}`}
                                  className="inline-flex items-center text-emerald-300"
                                >
                                  <CheckCheck className="w-3 h-3 stroke-[2.5]" />
                                </span>
                              ) : (
                                <span title="Sent" className="inline-flex items-center opacity-75">
                                  <Check className="w-3 h-3 stroke-[2.3]" />
                                </span>
                              ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setActionMessage(msg)}
                          aria-label="Message actions"
                          className="w-6 h-6 rounded-full bg-black/30 text-[#e7d7be]/70 hover:text-[#f4cf8e] flex items-center justify-center shrink-0 mb-1"
                        >
                          <MoreVertical className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Reactions Pill Strip */}
                      {msgReactions.length > 0 && (
                        <div
                          className={`-mt-1.5 z-10 flex items-center gap-0.5 rounded-full bg-[#1a0a10]/95 border border-[#d89756]/55 px-1.5 py-0.5 shadow ${
                            isMine ? 'mr-7' : 'ml-7'
                          }`}
                        >
                          {Array.from(new Set(msgReactions.map(([, e]) => e))).map(emoji => (
                            <span key={emoji} className="text-[11px] leading-none">
                              {emoji}
                            </span>
                          ))}
                          {msgReactions.length > 1 && (
                            <span className="text-[9px] font-mono-tabular text-[#f4cf8e] pl-0.5">
                              {msgReactions.length}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })
            )}

            {peerTyping && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm px-3 py-1.5 bg-[linear-gradient(155deg,#0b4434,#062a20)] border border-[#d89756]/40 text-[10px] text-emerald-300 font-semibold flex items-center gap-1.5">
                  <span>{activePeer.name} is typing</span>
                  <span className="inline-flex gap-0.5">
                    <span className="w-1 h-1 rounded-full bg-emerald-300 animate-pulse" />
                    <span className="w-1 h-1 rounded-full bg-emerald-300 animate-pulse [animation-delay:150ms]" />
                    <span className="w-1 h-1 rounded-full bg-emerald-300 animate-pulse [animation-delay:300ms]" />
                  </span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Quoted Reply Bar */}
        {replyingTo && (
          <div className="shrink-0 bg-[#260711] border-t border-[#d89756]/35 px-3 py-1.5">
            <div className="max-w-lg mx-auto flex items-center justify-between gap-2 rounded-lg bg-black/30 border-l-2 border-[#eab97c] px-2.5 py-1">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-[#f4cf8e] truncate">
                  Replying to{' '}
                  {replyingTo.senderId === currentUser.id
                    ? 'yourself'
                    : activePeer.name}
                </p>
                <p className="text-[10px] momi-muted truncate">
                  {getMessagePreviewText(replyingTo)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                aria-label="Cancel reply"
                className="mc-btn-raised w-6 h-6 rounded-full flex items-center justify-center shrink-0"
              >
                <X className="w-3 h-3 momi-gold" />
              </button>
            </div>
          </div>
        )}

        {/* Multi-Photo Stack Preview Tray */}
        {pendingPhotos.length > 0 && (
          <div className="shrink-0 bg-[#05231a] border-t border-[#d89756]/40 px-3 py-2">
            <div className="max-w-lg mx-auto space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#f4cf8e]">
                <span className="font-mono-tabular font-semibold">
                  {pendingPhotos.length} {pendingPhotos.length === 1 ? 'photo' : 'photos'} selected (max 8)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    pendingPhotos.forEach(p => URL.revokeObjectURL(p.previewUrl));
                    setPendingPhotos([]);
                  }}
                  className="text-[10px] font-bold text-[#e7d7be] hover:text-white underline"
                >
                  Clear all
                </button>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
                {pendingPhotos.map((item, idx) => (
                  <div key={`${item.previewUrl}-${idx}`} className="relative w-14 h-14 rounded-xl overflow-hidden border border-[#d89756]/60 shrink-0">
                    <img
                      src={item.previewUrl}
                      alt={`Pending photo ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(item.previewUrl);
                        setPendingPhotos(prev => prev.filter((_, i) => i !== idx));
                      }}
                      aria-label={`Remove photo ${idx + 1}`}
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {pendingPhotos.length < 8 && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Add more photos"
                    className="w-14 h-14 rounded-xl border border-dashed border-[#d89756]/60 text-[#f4cf8e] flex items-center justify-center shrink-0 hover:bg-white/5"
                  >
                    <ImagePlus className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Compact Embossed WhatsApp-Style Composer */}
        <form
          onSubmit={e => void handleSendText(e)}
          className="shrink-0 bg-[linear-gradient(180deg,#062a20_0%,#041d16_100%)] border-t border-[#d89756]/45 px-2 py-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handlePickImage}
            className="hidden"
          />

          {isRecording ? (
            <div className="max-w-lg mx-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelVoiceRecord}
                aria-label="Cancel voice note"
                className="mc-btn-raised min-w-[34px] h-[34px] rounded-full flex items-center justify-center shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-300" />
              </button>
              <div className="flex-1 h-[34px] rounded-full px-3 bg-[#360814]/90 border border-[#d89756]/55 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-200">
                  <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
                  <span>Recording voice...</span>
                </span>
                <span className="font-mono-tabular text-[11px] font-bold text-[#f4cf8e]">
                  {formatDurationClock(recordSeconds)}
                </span>
              </div>
              <button
                type="button"
                onClick={handleFinishVoiceRecord}
                aria-label="Send voice note"
                className="mc-btn-copper min-h-[34px] px-3.5 rounded-full text-[11px] font-bold flex items-center gap-1 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </div>
          ) : (
            <div className="max-w-lg mx-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsBeautyCamOpen(true)}
                disabled={isUploadingImage || isUploadingVoice || isSending}
                aria-label="Open Beauty Cam"
                className="mc-btn-raised min-w-[32px] h-[32px] rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5 momi-gold" />
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingImage || isUploadingVoice || isSending}
                aria-label="Send photo"
                className="mc-btn-raised min-w-[32px] h-[32px] rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
              >
                {isUploadingImage ? (
                  <Loader2 className="w-3.5 h-3.5 momi-gold animate-spin" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5 momi-gold" />
                )}
              </button>

              <input
                type="text"
                value={composerText}
                onChange={e => {
                  setComposerText(e.target.value);
                  if (e.target.value.trim()) emitTyping(true);
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendText();
                  }
                }}
                placeholder="Write a message..."
                className="flex-1 min-w-0 h-[34px] rounded-full px-3 text-xs momi-input border border-[#d89756]/45"
              />

              {hasDraft ? (
                <button
                  type="submit"
                  disabled={isSending}
                  aria-label="Send message"
                  className="mc-btn-copper min-h-[32px] px-3 rounded-full text-[11px] font-bold flex items-center gap-1 shrink-0 disabled:opacity-50"
                >
                  {isSending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3 h-3" />
                  )}
                  <span>Send</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartVoiceRecord()}
                  disabled={isUploadingVoice || isSending}
                  aria-label="Record voice note"
                  className="mc-btn-copper min-w-[34px] h-[34px] rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
                >
                  {isUploadingVoice ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          )}
        </form>

        {/* Message Actions & Quick Reaction Sheet */}
        {actionMessage && (
          <div
            onClick={() => setActionMessage(null)}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm momi-modal rounded-2xl border border-[#d89756]/60 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-1 bg-black/30 rounded-full px-2 py-1 border border-[#d89756]/35">
                {QUICK_REACTIONS.map(emoji => {
                  const isMineEmoji = reactionsMap[actionMessage.id]?.[currentUser.id] === emoji;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleReactMessage(actionMessage, emoji)}
                      className={`w-9 h-9 rounded-full text-lg flex items-center justify-center transition active:scale-90 ${
                        isMineEmoji ? 'bg-[#d89756]/30 ring-1 ring-[#eab97c]' : 'hover:bg-white/10'
                      }`}
                    >
                      {emoji}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setReplyingTo(actionMessage);
                    setActionMessage(null);
                  }}
                  className="mc-btn-raised min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5"
                >
                  <Reply className="w-3.5 h-3.5 momi-gold" />
                  <span>Reply</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setForwardingMessage(actionMessage);
                    setActionMessage(null);
                  }}
                  className="mc-btn-raised min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5"
                >
                  <Forward className="w-3.5 h-3.5 momi-gold" />
                  <span>Forward</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleStar(actionMessage)}
                  className="mc-btn-raised min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5"
                >
                  <Star
                    className={`w-3.5 h-3.5 momi-gold ${
                      starredSet.has(actionMessage.id) ? 'fill-[#f4cf8e]' : ''
                    }`}
                  />
                  <span>{starredSet.has(actionMessage.id) ? 'Unstar' : 'Star'}</span>
                </button>

                {actionMessage.text && (
                  <button
                    type="button"
                    onClick={() => void handleCopyText(actionMessage.text)}
                    className="mc-btn-raised min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5 momi-gold" />
                    <span>Copy</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleDeleteForMe(actionMessage)}
                  className="mc-btn-raised min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5 text-rose-200"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-300" />
                  <span>Delete for me</span>
                </button>

                {actionMessage.senderId === currentUser.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteForEveryone(actionMessage)}
                    className="mc-btn-copper min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete for all</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Forward To Member Modal */}
        {forwardingMessage && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-sm momi-modal rounded-2xl border border-[#d89756]/60 overflow-hidden max-h-[70dvh] flex flex-col">
              <div className="px-3.5 py-2.5 bg-[linear-gradient(180deg,#470819,#280610)] border-b border-[#d89756]/35 flex items-center justify-between">
                <span className="text-xs font-bold momi-gold flex items-center gap-1.5">
                  <Forward className="w-3.5 h-3.5" />
                  <span>Forward to...</span>
                </span>
                <button
                  type="button"
                  onClick={() => setForwardingMessage(null)}
                  className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5 momi-gold" />
                </button>
              </div>
              <div className="p-2.5 overflow-y-auto space-y-1.5">
                {members.length === 0 ? (
                  <p className="text-center text-xs momi-muted py-6">No members found.</p>
                ) : (
                  members.map(member => (
                    <button
                      key={member.userId}
                      type="button"
                      onClick={() => void handleForwardToMember(member)}
                      className="w-full text-left px-2.5 py-2 rounded-xl momi-card border border-[#d89756]/35 hover:border-[#eeb97a]/70 flex items-center gap-2.5"
                    >
                      <StudioAvatar
                        src={member.avatar}
                        name={member.name}
                        className="w-9 h-9 rounded-full border border-[#d89756]/65"
                        textClassName="text-xs"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold momi-text truncate">{member.name}</p>
                        <p className="text-[10px] momi-muted truncate">@{member.username}</p>
                      </div>
                      <Send className="w-3.5 h-3.5 momi-gold shrink-0" />
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Share a Short Picker Modal */}
        {isShortPickerOpen && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-md momi-modal rounded-2xl border border-[#d89756]/60 overflow-hidden max-h-[75dvh] flex flex-col">
              <div className="px-3.5 py-2.5 bg-[linear-gradient(180deg,#470819,#280610)] border-b border-[#d89756]/35 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Film className="w-4 h-4 momi-gold" />
                  <span className="text-xs font-bold momi-gold">Share a Short</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsShortPickerOpen(false)}
                  aria-label="Close Shorts picker"
                  className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5 momi-gold" />
                </button>
              </div>
              <div className="p-2.5 overflow-y-auto grid grid-cols-2 gap-2">
                {isLoadingShorts ? (
                  <div className="col-span-2 py-8 flex items-center justify-center gap-2 text-xs momi-muted">
                    <Loader2 className="w-4 h-4 animate-spin momi-gold" />
                    <span>Loading Shorts...</span>
                  </div>
                ) : shortOptions.length === 0 ? (
                  <p className="col-span-2 py-8 text-center text-xs momi-muted">
                    No Shorts available yet to share.
                  </p>
                ) : (
                  shortOptions.map(short => (
                    <button
                      key={short.id}
                      type="button"
                      onClick={() => void handleSendShort(short)}
                      className="text-left rounded-xl overflow-hidden bg-[#062a20]/85 border border-[#d89756]/40 hover:border-[#eeb97a] active:scale-[0.98] transition"
                    >
                      <div className="aspect-[9/12] bg-[#1b0910] relative flex items-center justify-center overflow-hidden">
                        {short.thumbnailUrl ? (
                          <img
                            src={short.thumbnailUrl}
                            alt={short.caption}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-6 h-6 momi-gold opacity-70" />
                        )}
                        <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full mc-btn-copper flex items-center justify-center">
                          <Send className="w-3 h-3" />
                        </span>
                      </div>
                      <div className="p-2">
                        <p className="text-[10px] font-bold text-[#fbf4e8] line-clamp-1">
                          {short.caption}
                        </p>
                        <p className="text-[9px] momi-muted truncate">@{short.username}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Beauty Cam inside Chat */}
        <BeautyCamModal
          isOpen={isBeautyCamOpen}
          onClose={() => setIsBeautyCamOpen(false)}
          onUsePhoto={(file, label) => {
            void handleSendBeautyPhoto(file, label);
          }}
        />

        {/* Multi-Photo Stack Lightbox */}
        {lightboxState && (
          <PhotoLightboxModal
            images={lightboxState.images}
            initialIndex={lightboxState.index}
            onClose={() => setLightboxState(null)}
          />
        )}

        {toastMsg && (
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-full bg-[#2a0712]/95 border border-[#d89756]/70 text-[11px] font-semibold text-[#f7e7c4] shadow-xl whitespace-nowrap">
            {toastMsg}
          </div>
        )}
      </div>
    );
  }

  // Inbox / Chat List + Unread / Online / Follow List (WhatsApp style)
  const renderMemberRow = (member: MessengerMember) => {
    const isOnline = onlineUserIds.has(member.userId);
    return (
      <button
        key={member.userId}
        type="button"
        onClick={() => setActivePeerId(member.userId)}
        className="w-full text-left px-2.5 py-2 rounded-xl momi-card border border-[#d89756]/35 hover:border-[#eeb97a]/70 flex items-center gap-2.5 active:scale-[0.99] transition"
      >
        <div className="relative shrink-0">
          <StudioAvatar
            src={member.avatar}
            name={member.name}
            className="w-10 h-10 rounded-full border border-[#d89756]/70"
            textClassName="text-xs"
          />
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#140a10] ${
              isOnline ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]' : 'bg-stone-500'
            }`}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <p className="text-xs font-bold momi-text truncate">{member.name}</p>
            {member.isVerified && <VerifiedBadge isVerified={true} mode="icon" />}
            {member.isFollowed && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/40 text-emerald-300 shrink-0">
                Following
              </span>
            )}
          </div>
          <p className="text-[10px] momi-muted truncate">
            @{member.username} · {member.roleLabel} · {isOnline ? 'Online' : 'Offline'}
          </p>
        </div>

        <span className="mc-btn-copper min-h-[28px] px-2.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
          <MessageCircle className="w-3 h-3" />
          <span>Chat</span>
        </span>
      </button>
    );
  };

  return (
    <div
      className={`min-h-[100dvh] momi-shell flex flex-col ${
        tradeMode ? 'pb-24' : isStandalone ? 'pb-6' : 'pb-24'
      }`}
    >
      {/* Compact Maroon + Copper Header */}
      <header className="sticky top-0 z-20 bg-[linear-gradient(180deg,#470819_0%,#2b0611_100%)] border-b border-[#d89756]/40 backdrop-blur-xl shadow-md">
        <div className="max-w-lg mx-auto px-3 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {renderBrandMark(28)}
              <div className="min-w-0">
                <h1 className="font-display text-sm font-bold momi-gold leading-tight truncate">
                  {tradeMode ? 'Momi Trade Chat' : 'Momi Messenger'}
                </h1>
                <p className="text-[10px] text-emerald-300/90 leading-none flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                  <span>
                    {onlineMembersCount} online
                    {tradeMode ? ' · Buyer/Seller' : isStandalone ? ' · Standalone' : ''}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowStarredModal(true)}
                aria-label="Starred messages"
                className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center relative"
              >
                <Star className="w-3.5 h-3.5 momi-gold" />
              </button>
              {!tradeMode && renderInstallButton()}
              <AppSwitcherButton
                currentApp={tradeMode ? 'trade' : 'messenger'}
                compact
                onOpenCore={onOpenMainApp}
                onOpenMarket={onOpenMarket}
              />
              {!tradeMode && isStandalone && onOpenMainApp && (
                <button
                  type="button"
                  onClick={onOpenMainApp}
                  aria-label="Open main MomiCore app"
                  className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
                >
                  <Home className="w-3.5 h-3.5 momi-gold" />
                </button>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  aria-label="Sign out"
                  title="Sign out"
                  className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
                >
                  <LogOut className="w-3.5 h-3.5 momi-gold" />
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setCreateRoomType(listTab === 'channels' ? 'channel' : 'group')
                }
                className="mc-btn-copper min-h-[28px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1"
              >
                <UserPlus className="w-3 h-3" />
                <span>New</span>
              </button>
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 momi-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search chats, groups, channels..."
              className="w-full h-[32px] rounded-full pl-8 pr-3 text-xs momi-input border border-[#d89756]/40"
            />
          </div>

          {/* WhatsApp-style Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unread', label: 'Unread', count: totalUnreadCount },
                { id: 'online', label: 'Online', count: onlineMembersCount },
                {
                  id: 'groups',
                  label: 'Groups',
                  count: rooms.filter(r => r.type === 'group').length,
                },
                {
                  id: 'channels',
                  label: 'Channels',
                  count: rooms.filter(r => r.type === 'channel').length,
                },
                { id: 'follow', label: 'Follow List' },
              ] as Array<{ id: InboxFilterTab; label: string; count?: number }>
            ).map(chip => {
              const active = listTab === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setListTab(chip.id)}
                  className={`min-h-[28px] px-3 rounded-full text-[10.5px] font-bold flex items-center gap-1 shrink-0 ${
                    active ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                  }`}
                >
                  {chip.id === 'groups' && <Users className="w-3 h-3" />}
                  {chip.id === 'channels' && <Megaphone className="w-3 h-3" />}
                  {chip.id === 'follow' && <UserPlus className="w-3 h-3" />}
                  <span>{chip.label}</span>
                  {chip.count !== undefined && chip.count > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-mono-tabular leading-none">
                      {chip.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {renderInquiryBanner()}

      {!isOnlineNet && (
        <div className="bg-amber-950/90 border-b border-amber-500/40 px-3 py-1 text-[10px] font-semibold text-amber-200 flex items-center justify-center gap-1.5">
          <WifiOff className="w-3 h-3" />
          <span>Offline mode — showing synced chats.</span>
        </div>
      )}

      <main className="flex-1 max-w-lg w-full mx-auto px-3 py-3 space-y-2">
        {loadError && (
          <div className="rounded-xl p-2.5 bg-[#3c0817]/90 border border-[#d89756]/55 text-[11px] text-[#f7e7c4] flex items-center justify-between gap-2">
            <span className="leading-snug">{loadError}</span>
            <button
              type="button"
              onClick={() => void refreshData()}
              className="mc-btn-raised min-h-[26px] px-2.5 rounded-full text-[10px] font-bold shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {listTab === 'groups' || listTab === 'channels' ? (
          <RoomsListView
            mode={listTab === 'channels' ? 'channel' : 'group'}
            currentUser={currentUser}
            members={members}
            rooms={rooms}
            loading={roomsLoading}
            error={roomsError}
            searchQuery={searchQuery}
            onRetry={() => void refreshRooms()}
            onReauth={onRequireAuth}
            onOpenRoom={room => setActiveRoom(room)}
            onOpenCreate={t => setCreateRoomType(t)}
            onJoinChannel={async room => {
              try {
                const updated = await joinBroadcastChannel(room.id);
                setRooms(prev => prev.map(r => (r.id === updated.id ? updated : r)));
                showToast(`Joined ${updated.name}`);
              } catch (err: any) {
                showToast(err?.message || 'Could not join channel.');
              }
            }}
          />
        ) : isLoading && members.length === 0 && messages.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs momi-muted">
            <Loader2 className="w-5 h-5 animate-spin momi-gold" />
            <span>Loading conversations...</span>
          </div>
        ) : listTab !== 'follow' ? (
          filteredThreads.length === 0 ? (
            <div className="momi-card rounded-2xl p-6 text-center space-y-2.5 border border-[#d89756]/40 mt-2">
              <div className="w-11 h-11 mx-auto rounded-2xl bg-[#063326] border border-[#d89756]/50 flex items-center justify-center">
                <MessageCircle className="w-5 h-5 momi-gold" />
              </div>
              <p className="text-xs font-bold momi-text">
                {listTab === 'unread'
                  ? 'No unread messages'
                  : listTab === 'online'
                  ? 'No active chats online right now'
                  : 'No chats yet'}
              </p>
              <p className="text-[11px] momi-muted">
                Open your Follow List to start a 1-to-1 chat with any Studio or Audience
                member.
              </p>
              <button
                type="button"
                onClick={() => setListTab('follow')}
                className="mc-btn-copper min-h-[32px] px-4 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Open Follow List</span>
              </button>
            </div>
          ) : (
            filteredThreads.map(({ peer, lastMessage, unreadCount }) => {
              const isOnline = onlineUserIds.has(peer.userId);
              const isMine = lastMessage.senderId === currentUser.id;
              return (
                <button
                  key={peer.userId}
                  type="button"
                  onClick={() => setActivePeerId(peer.userId)}
                  className="w-full text-left px-2.5 py-2.5 rounded-xl momi-card border border-[#d89756]/35 hover:border-[#eeb97a]/75 flex items-center gap-2.5 active:scale-[0.99] transition"
                >
                  <div className="relative shrink-0">
                    <StudioAvatar
                      src={peer.avatar}
                      name={peer.name}
                      className="w-11 h-11 rounded-full border border-[#d89756]/75"
                      textClassName="text-xs"
                    />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#160a10] ${
                        isOnline
                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                          : 'bg-stone-500'
                      }`}
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0">
                        <p className="text-xs font-bold momi-text truncate">{peer.name}</p>
                        {peer.isVerified && <VerifiedBadge isVerified={true} mode="icon" />}
                      </div>
                      <span
                        className={`text-[9px] font-mono-tabular shrink-0 ${
                          unreadCount > 0 ? 'text-emerald-300 font-bold' : 'momi-muted'
                        }`}
                      >
                        {formatThreadTime(lastMessage.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0">
                        {isMine &&
                          (lastMessage.seenAt ? (
                            <CheckCheck className="w-3 h-3 text-emerald-300 shrink-0" />
                          ) : (
                            <Check className="w-3 h-3 momi-muted shrink-0" />
                          ))}
                        <p
                          className={`text-[11px] truncate ${
                            unreadCount > 0 ? 'font-bold text-[#fbf4e8]' : 'momi-muted'
                          }`}
                        >
                          {getMessagePreviewText(lastMessage)}
                        </p>
                      </div>

                      {unreadCount > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 border border-[#d89756]/60 text-white text-[9px] font-mono-tabular font-bold flex items-center justify-center shrink-0">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )
        ) : (
          <div className="space-y-3">
            {followedMembers.length > 0 && (
              <section className="space-y-1.5">
                <h2 className="text-[10px] font-bold uppercase tracking-wider momi-gold px-1">
                  Following ({followedMembers.length})
                </h2>
                <div className="space-y-1.5">{followedMembers.map(renderMemberRow)}</div>
              </section>
            )}

            <section className="space-y-1.5">
              <h2 className="text-[10px] font-bold uppercase tracking-wider momi-muted px-1">
                {followedMembers.length > 0
                  ? `All Studios & Audience (${otherMembers.length})`
                  : `Studios & Audience (${filteredMembers.length})`}
              </h2>
              {otherMembers.length === 0 && followedMembers.length === 0 ? (
                <p className="text-center py-8 text-xs momi-muted">
                  No matching Studios or Audience members found.
                </p>
              ) : (
                <div className="space-y-1.5">{otherMembers.map(renderMemberRow)}</div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Starred Messages Modal */}
      {showStarredModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-md momi-modal rounded-2xl border border-[#d89756]/60 overflow-hidden max-h-[75dvh] flex flex-col">
            <div className="px-3.5 py-2.5 bg-[linear-gradient(180deg,#470819,#280610)] border-b border-[#d89756]/35 flex items-center justify-between">
              <span className="text-xs font-bold momi-gold flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 fill-[#f4cf8e]" />
                <span>Starred Messages ({starredMessages.length})</span>
              </span>
              <button
                type="button"
                onClick={() => setShowStarredModal(false)}
                className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5 momi-gold" />
              </button>
            </div>
            <div className="p-2.5 overflow-y-auto space-y-2">
              {starredMessages.length === 0 ? (
                <p className="text-center text-xs momi-muted py-8">
                  No starred messages yet. Tap any message in a chat to star it.
                </p>
              ) : (
                starredMessages.map(msg => {
                  const peerId = msg.senderId === currentUser.id ? msg.receiverId : msg.senderId;
                  const peerName = membersById.get(peerId)?.name || msg.senderName || 'Member';
                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => {
                        setShowStarredModal(false);
                        setActivePeerId(peerId);
                        window.setTimeout(() => scrollToMessage(msg.id), 250);
                      }}
                      className="w-full text-left p-2.5 rounded-xl momi-card border border-[#d89756]/35 hover:border-[#eeb97a]/70 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="font-bold momi-gold truncate">
                          {msg.senderId === currentUser.id ? `You → ${peerName}` : peerName}
                        </span>
                        <span className="font-mono-tabular momi-muted shrink-0">
                          {formatThreadTime(msg.createdAt)}
                        </span>
                      </div>
                      <p className="text-[11px] momi-text line-clamp-2">
                        {getMessagePreviewText(msg)}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* iOS / Manual Standalone Install Guide */}
      {showInstallGuide && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm momi-modal rounded-2xl p-5 space-y-3 border border-[#d89756]/60 text-left">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold momi-gold">
                Install Momi Messenger
              </h3>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                aria-label="Close install guide"
                className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5 momi-gold" />
              </button>
            </div>
            <p className="text-xs momi-text leading-relaxed whitespace-pre-line">
              {isIOS
                ? '1. Tap the Share button in Safari.\n2. Scroll down and tap "Add to Home Screen".\n3. Open Momi Chat as its own standalone app!'
                : isInAppBrowser
                ? 'Open this /messenger/ link in Chrome or Safari, then tap the browser menu → "Install app" / "Add to Home screen".'
                : 'Open your browser menu (⋮) and tap "Install app" or "Add to Home screen" to install Momi Chat separately alongside MomiCore.'}
            </p>
            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="w-full mc-btn-copper min-h-[34px] rounded-full text-xs font-bold"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Create Group Chat / Broadcast Channel Modal */}
      {createRoomType && (
        <CreateRoomModal
          initialType={createRoomType}
          currentUser={currentUser}
          members={members}
          onClose={() => setCreateRoomType(null)}
          onCreated={room => {
            setCreateRoomType(null);
            setRooms(prev => [room, ...prev.filter(r => r.id !== room.id)]);
            setListTab(room.type === 'channel' ? 'channels' : 'groups');
            setActiveRoom(room);
            showToast(
              room.type === 'channel' ? 'Broadcast channel created!' : 'Group chat created!'
            );
          }}
        />
      )}

      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-full bg-[#2a0712]/95 border border-[#d89756]/70 text-[11px] font-semibold text-[#f7e7c4] shadow-xl whitespace-nowrap">
          {toastMsg}
        </div>
      )}
    </div>
  );
};
