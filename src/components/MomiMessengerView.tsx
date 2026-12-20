import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getOrCreateVisitorId } from '../lib/visitorTracker';
import {
  ChatMessage,
  ChatThreadSummary,
  MessengerMember,
  MessengerShortOption,
  fetchMessengerMembers,
  fetchMyMessages,
  fetchShareableShorts,
  getConversationChannelName,
  getMessagePreviewText,
  markConversationSeen,
  sendMessengerMessage,
  uploadMessengerImage,
} from '../services/messengerService';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { StudioAvatar } from './StudioMedia';
import { MomiLogo } from './MomiLogo';
import { VerifiedBadge } from './VerifiedBadge';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Film,
  ImagePlus,
  Loader2,
  MessageCircle,
  Play,
  Search,
  Send,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface MomiMessengerViewProps {
  currentUser: User | null;
  initialPeerUserId?: string | null;
  onClearInitialPeer?: () => void;
  onRequireAuth: () => void;
  onOpenShort: (shortId: string) => void;
  onUnreadChange?: (count: number) => void;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatThreadTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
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
  initialPeerUserId,
  onClearInitialPeer,
  onRequireAuth,
  onOpenShort,
  onUnreadChange,
}) => {
  const [listTab, setListTab] = useState<'chats' | 'follow'>('chats');
  const [searchQuery, setSearchQuery] = useState('');
  const [members, setMembers] = useState<MessengerMember[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activePeerId, setActivePeerId] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());
  const [peerTyping, setPeerTyping] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const [composerText, setComposerText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const [isShortPickerOpen, setIsShortPickerOpen] = useState(false);
  const [shortOptions, setShortOptions] = useState<MessengerShortOption[]>([]);
  const [isLoadingShorts, setIsLoadingShorts] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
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
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (typingClearTimerRef.current) window.clearTimeout(typingClearTimerRef.current);
    };
  }, []);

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

  useEffect(() => {
    if (!currentUser) {
      setMembers([]);
      setMessages([]);
      setActivePeerId(null);
      onUnreadChange?.(0);
      return;
    }
    void refreshData();
  }, [currentUser, refreshData, onUnreadChange]);

  // Honor initialPeerUserId deep link (/chat?to=<userId>)
  useEffect(() => {
    if (!initialPeerUserId || !currentUser) return;
    if (initialPeerUserId !== currentUser.id) {
      setActivePeerId(initialPeerUserId);
    }
    onClearInitialPeer?.();
  }, [initialPeerUserId, currentUser, onClearInitialPeer]);

  // Global Online Presence channel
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
      Object.values(state).forEach(entries => {
        (entries as any[]).forEach(entry => {
          if (entry?.user_id) next.add(String(entry.user_id));
        });
      });
      setOnlineUserIds(next);
    };

    channel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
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

  // Global postgres_changes listener for incoming messages & seen receipts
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
          if (sId !== currentUser.id && rId !== currentUser.id) return;

          // Reload clean decoded rows on insert/update
          void fetchMyMessages(currentUser.id)
            .then(latest => {
              setMessages(latest);
            })
            .catch(() => {
              // Ignore transient realtime refresh errors
            });

          // If viewing this sender right now and a new incoming message arrives, mark seen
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

  // Mark active conversation incoming messages as seen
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

  // Per-pair Broadcast channel for instant typing, seen ticks & message delivery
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
      .subscribe();

    convChannelRef.current = channel;
    void markActiveSeen(activePeerId);

    return () => {
      convChannelRef.current = null;
      setPeerTyping(false);
      void supabase.removeChannel(channel);
    };
  }, [currentUser, activePeerId, markActiveSeen]);

  const membersById = useMemo(() => {
    const map = new Map<string, MessengerMember>();
    for (const m of members) map.set(m.userId, m);
    return map;
  }, [members]);

  const threads = useMemo<ChatThreadSummary[]>(() => {
    if (!currentUser) return [];
    const byPeer = new Map<string, { lastMessage: ChatMessage; unreadCount: number }>();

    for (const msg of messages) {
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
  }, [currentUser, messages, membersById]);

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
    return messages.filter(
      m =>
        (m.senderId === currentUser.id && m.receiverId === activePeerId) ||
        (m.senderId === activePeerId && m.receiverId === currentUser.id)
    );
  }, [currentUser, activePeerId, messages]);

  useEffect(() => {
    if (!activePeerId) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, peerTyping, activePeerId]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      t =>
        t.peer.name.toLowerCase().includes(q) ||
        t.peer.username.toLowerCase().includes(q) ||
        getMessagePreviewText(t.lastMessage).toLowerCase().includes(q)
    );
  }, [threads, searchQuery]);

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
    async (payload: {
      text: string;
      imageUrl?: string;
      shortId?: string;
      shortUrl?: string;
      shortCaption?: string;
      shortThumbUrl?: string;
    }) => {
      if (!currentUser || !activePeerId) return;
      setIsSending(true);
      try {
        const sent = await sendMessengerMessage({
          sender: currentUser,
          receiverId: activePeerId,
          ...payload,
        });
        setMessages(prev => mergeMessageList(prev, sent));
        emitTyping(false);
        convChannelRef.current?.send({
          type: 'broadcast',
          event: 'message',
          payload: { message: sent },
        });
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
    if (!clean || isSending) return;
    setComposerText('');
    const linkedShortId = extractShortIdFromText(clean);
    await dispatchMessage({
      text: clean,
      shortId: linkedShortId || undefined,
      shortUrl: linkedShortId ? clean : undefined,
    });
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUser || !activePeerId) return;
    setIsUploadingImage(true);
    try {
      const publicUrl = await uploadMessengerImage(file, currentUser.id);
      await dispatchMessage({
        text: composerText.trim(),
        imageUrl: publicUrl,
      });
      if (composerText.trim()) setComposerText('');
      showToast('Image sent');
    } catch (err: any) {
      showToast(err?.message || 'Image upload failed');
    } finally {
      setIsUploadingImage(false);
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

  // Guest / Signed-out state
  if (!currentUser) {
    return (
      <div className="min-h-[100dvh] momi-shell pb-24 flex flex-col">
        <header className="sticky top-0 z-20 momi-header border-b border-[#d89756]/35 backdrop-blur-xl">
          <div className="max-w-lg mx-auto px-3 py-2.5 flex items-center gap-2">
            <MomiLogo size={26} />
            <div>
              <h1 className="font-display text-sm font-bold momi-gold leading-tight">
                Momi Messenger
              </h1>
              <p className="text-[10px] momi-muted leading-none">
                Studio &amp; Audience Chat
              </p>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-lg w-full mx-auto px-4 flex items-center justify-center">
          <div className="w-full momi-card rounded-2xl p-5 text-center space-y-3 border border-[#d89756]/45">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[linear-gradient(155deg,#5a1126,#063326)] border border-[#d89756]/65 flex items-center justify-center shadow-lg">
              <MessageCircle className="w-5 h-5 momi-gold" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold momi-gold">
                Momi Messenger
              </h2>
              <p className="text-xs momi-muted leading-relaxed">
                Sign in to chat 1-to-1 with any Studio or Audience member, share photos,
                and send Shorts links with live Online, typing, and Seen ticks.
              </p>
            </div>
            <button
              type="button"
              onClick={onRequireAuth}
              className="mc-btn-copper min-h-[34px] px-5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Sign In to Chat</span>
            </button>
          </div>
        </main>
      </div>
    );
  }

  // Active 1-to-1 Chat Thread view
  if (activePeerId && activePeer) {
    const isPeerOnline = onlineUserIds.has(activePeer.userId);
    return (
      <div className="h-[100dvh] momi-shell flex flex-col overflow-hidden pb-16">
        {/* Compact Maroon + Copper Thread Header */}
        <header className="shrink-0 z-20 bg-[linear-gradient(180deg,#470819_0%,#2d0611_100%)] border-b border-[#d89756]/40 px-2.5 py-2 shadow-md">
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
                  isPeerOnline ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]' : 'bg-stone-500'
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
                  : `Offline · @${activePeer.username}`}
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

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-3 py-3 bg-[linear-gradient(180deg,rgba(54,8,20,0.45)_0%,rgba(6,40,30,0.72)_100%)]">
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
                  Send text, photos, or share a Short link right here.
                </p>
              </div>
            ) : (
              activeMessages.map(msg => {
                const isMine = msg.senderId === currentUser.id;
                const linkedShortId = msg.shortId || extractShortIdFromText(msg.text);
                const cleanImg = msg.imageUrl ? sanitizeMediaSrc(msg.imageUrl, '') : '';
                const cleanShortThumb = msg.shortThumbUrl
                  ? sanitizeMediaSrc(msg.shortThumbUrl, '')
                  : '';

                return (
                  <div
                    key={msg.id}
                    className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-2.5 py-2 shadow-md space-y-1.5 ${
                        isMine
                          ? 'rounded-br-sm bg-[linear-gradient(155deg,#5a1126,#380917)] border border-[#d89756]/55 text-[#fbf4e8]'
                          : 'rounded-bl-sm bg-[linear-gradient(155deg,#0b4434,#062a20)] border border-[#d89756]/40 text-[#fbf4e8]'
                      }`}
                    >
                      {cleanImg && (
                        <button
                          type="button"
                          onClick={() => setLightboxImage(cleanImg)}
                          className="block rounded-xl overflow-hidden border border-[#d89756]/40 active:scale-[0.98] transition"
                        >
                          <img
                            src={cleanImg}
                            alt="Shared in chat"
                            className="max-h-56 w-full object-cover"
                            loading="lazy"
                          />
                        </button>
                      )}

                      {linkedShortId && (
                        <button
                          type="button"
                          onClick={() => onOpenShort(linkedShortId)}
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
                          isMine ? 'justify-end text-[#e7cda9]/80' : 'justify-start text-[#c7ddd4]/75'
                        }`}
                      >
                        <span>{formatMessageTime(msg.createdAt)}</span>
                        {isMine &&
                          (msg.seenAt ? (
                            <span
                              title={`Seen ${formatMessageTime(msg.seenAt)}`}
                              className="inline-flex items-center gap-0.5 text-emerald-300"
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
                  </div>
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

        {/* Compact Embossed Composer */}
        <form
          onSubmit={e => void handleSendText(e)}
          className="shrink-0 bg-[linear-gradient(180deg,#062a20_0%,#041d16_100%)] border-t border-[#d89756]/40 px-2 py-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={e => void handlePickImage(e)}
            className="hidden"
          />
          <div className="max-w-lg mx-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingImage || isSending}
              aria-label="Send photo"
              className="mc-btn-raised min-w-[32px] h-[32px] rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              {isUploadingImage ? (
                <Loader2 className="w-3.5 h-3.5 momi-gold animate-spin" />
              ) : (
                <ImagePlus className="w-3.5 h-3.5 momi-gold" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleOpenShortPicker()}
              disabled={isSending}
              aria-label="Attach Short link"
              className="mc-btn-raised min-w-[32px] h-[32px] rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              <Film className="w-3.5 h-3.5 momi-gold" />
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

            <button
              type="submit"
              disabled={!composerText.trim() || isSending}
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
          </div>
        </form>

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

        {/* Image Lightbox */}
        {lightboxImage && (
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image"
              className="absolute top-4 right-4 mc-btn-raised w-9 h-9 rounded-full flex items-center justify-center"
            >
              <X className="w-4 h-4 momi-gold" />
            </button>
            <img
              src={lightboxImage}
              alt="Full size"
              className="max-h-[85dvh] max-w-full rounded-xl border border-[#d89756]/50 object-contain"
            />
          </div>
        )}

        {/* Compact Toast */}
        {toastMsg && (
          <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-full bg-[#2a0712]/95 border border-[#d89756]/70 text-[11px] font-semibold text-[#f7e7c4] shadow-xl whitespace-nowrap">
            {toastMsg}
          </div>
        )}
      </div>
    );
  }

  // Inbox / Chat List + Follow List view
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
    <div className="min-h-[100dvh] momi-shell pb-24 flex flex-col">
      {/* Compact Maroon + Copper Header */}
      <header className="sticky top-0 z-20 bg-[linear-gradient(180deg,#470819_0%,#2b0611_100%)] border-b border-[#d89756]/40 backdrop-blur-xl shadow-md">
        <div className="max-w-lg mx-auto px-3 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MomiLogo size={26} />
              <div className="min-w-0">
                <h1 className="font-display text-sm font-bold momi-gold leading-tight truncate">
                  Momi Messenger
                </h1>
                <p className="text-[10px] text-emerald-300/90 leading-none flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                  <span>{onlineMembersCount} online</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setListTab(prev => (prev === 'follow' ? 'chats' : 'follow'))}
              className="mc-btn-copper min-h-[30px] px-3 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0"
            >
              <UserPlus className="w-3 h-3" />
              <span>{listTab === 'follow' ? 'Chats' : 'New'}</span>
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 momi-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search Studios, Audience or messages..."
              className="w-full h-[32px] rounded-full pl-8 pr-3 text-xs momi-input border border-[#d89756]/40"
            />
          </div>

          {/* Compact Embossed Tabs */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setListTab('chats')}
              className={`min-h-[30px] rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 ${
                listTab === 'chats' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
              }`}
            >
              <MessageCircle className="w-3 h-3" />
              <span>Chats</span>
              {totalUnreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-mono-tabular leading-none">
                  {totalUnreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setListTab('follow')}
              className={`min-h-[30px] rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 ${
                listTab === 'follow' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>Follow List</span>
            </button>
          </div>
        </div>
      </header>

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

        {isLoading && members.length === 0 && messages.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs momi-muted">
            <Loader2 className="w-5 h-5 animate-spin momi-gold" />
            <span>Loading conversations...</span>
          </div>
        ) : listTab === 'chats' ? (
          filteredThreads.length === 0 ? (
            <div className="momi-card rounded-2xl p-6 text-center space-y-2.5 border border-[#d89756]/40 mt-2">
              <div className="w-11 h-11 mx-auto rounded-2xl bg-[#063326] border border-[#d89756]/50 flex items-center justify-center">
                <MessageCircle className="w-5 h-5 momi-gold" />
              </div>
              <p className="text-xs font-bold momi-text">No chats yet</p>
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
                        {peer.isVerified && (
                          <VerifiedBadge isVerified={true} mode="icon" />
                        )}
                      </div>
                      <span className="text-[9px] font-mono-tabular momi-muted shrink-0">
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
    </div>
  );
};
