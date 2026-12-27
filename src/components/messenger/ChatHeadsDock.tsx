import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from '../../types';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { getOrCreateVisitorId } from '../../lib/visitorTracker';
import {
  ChatMessage,
  MessengerMember,
  fetchConversationMessages,
  fetchMessengerMembers,
  fetchMyMessages,
  getConversationChannelName,
  markConversationSeen,
  sendMessengerMessage,
  uploadMessengerImage,
} from '../../services/messengerService';
import { sanitizeMediaSrc } from '../../utils/safeUrl';
import { StudioAvatar } from '../StudioMedia';
import { PhotoLightboxModal, PhotoStack } from './PhotoStack';
import {
  ExternalLink,
  ImagePlus,
  Loader2,
  MessageCircle,
  Send,
  X,
} from 'lucide-react';

interface ChatHeadsDockProps {
  currentUser: User | null;
  hidden?: boolean;
  aboveBottomNav?: boolean;
  onOpenFullChat: (peerUserId?: string) => void;
}

interface PillThreadItem {
  peer: MessengerMember;
  unreadCount: number;
  lastMessageAt: string;
}

const DISMISSED_KEY = 'momi_chat_heads_dismissed_v1';
const EDGE_KEY = 'momi_chat_heads_edge_v1';

function shortFirstName(name: string): string {
  const clean = (name || 'Chat').trim();
  const first = clean.split(/\s+/)[0] || clean;
  return first.length > 9 ? `${first.slice(0, 8)}…` : first;
}

export const ChatHeadsDock: React.FC<ChatHeadsDockProps> = ({
  currentUser,
  hidden = false,
  aboveBottomNav = true,
  onOpenFullChat,
}) => {
  const [threads, setThreads] = useState<PillThreadItem[]>([]);
  const [activePeerId, setActivePeerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [pendingPhotos, setPendingPhotos] = useState<Array<{ file: File; previewUrl: string }>>([]);
  const [sending, setSending] = useState(false);
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(DISMISSED_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [dockSide, setDockSide] = useState<'right' | 'left'>(() => {
    try {
      return window.localStorage.getItem(EDGE_KEY) === 'left' ? 'left' : 'right';
    } catch {
      return 'right';
    }
  });
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragDelta, setDragDelta] = useState<{ x: number; y: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; startOffsetY: number; moved: boolean } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadThreads = useCallback(async () => {
    if (!currentUser?.id || !isSupabaseConfigured) {
      setThreads([]);
      return;
    }
    try {
      const visitorKey = getOrCreateVisitorId();
      const [allMsgs, members] = await Promise.all([
        fetchMyMessages(currentUser.id),
        fetchMessengerMembers(currentUser, visitorKey),
      ]);
      const memberMap = new Map(members.map(m => [m.userId, m]));
      const byPeer = new Map<string, PillThreadItem>();

      for (const msg of allMsgs) {
        const peerId = msg.senderId === currentUser.id ? msg.receiverId : msg.senderId;
        if (!peerId || peerId === currentUser.id) continue;
        const peer = memberMap.get(peerId) || {
          userId: peerId,
          name: msg.senderId === peerId ? msg.senderName || 'Member' : 'Member',
          username: 'member',
          avatar: msg.senderId === peerId ? msg.senderAvatar || '' : '',
          isVerified: false,
          isFollowed: false,
          roleLabel: 'Audience' as const,
        };
        const existing = byPeer.get(peerId);
        const isUnread = msg.receiverId === currentUser.id && !msg.seenAt;
        byPeer.set(peerId, {
          peer,
          unreadCount: (existing?.unreadCount || 0) + (isUnread ? 1 : 0),
          lastMessageAt:
            !existing || msg.createdAt > existing.lastMessageAt
              ? msg.createdAt
              : existing.lastMessageAt,
        });
      }

      const sorted = Array.from(byPeer.values()).sort((a, b) =>
        a.lastMessageAt < b.lastMessageAt ? 1 : -1
      );
      setThreads(sorted.slice(0, 6));
    } catch {
      // Gracefully leave pills empty when unavailable
    }
  }, [currentUser]);

  useEffect(() => {
    if (hidden || !currentUser?.id) return;
    void loadThreads();
    if (!isSupabaseConfigured) return;

    const channel = supabase
      .channel(`momi-chat-heads:${currentUser.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        payload => {
          const row = payload.new as any;
          if (!row) return;
          if (row.sender_id === currentUser.id || row.receiver_id === currentUser.id) {
            // Re-appear dismissed pill automatically when a fresh message arrives
            const peerId = row.sender_id === currentUser.id ? row.receiver_id : row.sender_id;
            setDismissedIds(prev => prev.filter(id => id !== peerId));
            void loadThreads();
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [hidden, currentUser?.id, loadThreads]);

  // Load messages when a pill expands into the Quick Chat mini-panel
  useEffect(() => {
    if (!activePeerId || !currentUser?.id) return;
    let active = true;
    setLoadingMessages(true);
    fetchConversationMessages(currentUser.id, activePeerId)
      .then(list => {
        if (!active) return;
        setMessages(list);
        void markConversationSeen(currentUser.id, activePeerId).then(() => {
          setThreads(prev =>
            prev.map(t => (t.peer.userId === activePeerId ? { ...t, unreadCount: 0 } : t))
          );
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingMessages(false);
      });

    const convName = getConversationChannelName(currentUser.id, activePeerId);
    const ch = supabase
      .channel(convName)
      .on('broadcast', { event: 'message' }, ev => {
        const incoming = ev.payload?.message as ChatMessage | undefined;
        if (!incoming?.id) return;
        setMessages(prev => (prev.some(m => m.id === incoming.id) ? prev : [...prev, incoming]));
      })
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(ch);
    };
  }, [activePeerId, currentUser?.id]);

  useEffect(() => {
    if (activePeerId) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, activePeerId]);

  // Escape minimizes quick chat panel
  useEffect(() => {
    if (!activePeerId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightboxState) setActivePeerId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePeerId, lightboxState]);

  const visiblePills = useMemo(
    () => threads.filter(t => !dismissedIds.includes(t.peer.userId)).slice(0, 3),
    [threads, dismissedIds]
  );

  const activeThread = useMemo(
    () => threads.find(t => t.peer.userId === activePeerId) || null,
    [threads, activePeerId]
  );

  const dismissPill = (peerId: string) => {
    setDismissedIds(prev => {
      const next = Array.from(new Set([...prev, peerId]));
      try {
        window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    if (activePeerId === peerId) setActivePeerId(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startOffsetY: dragOffsetY,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) start.moved = true;
    setDragDelta({ x: dx, y: dy });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start) return;
    if (start.moved) {
      const nextSide = e.clientX < window.innerWidth / 2 ? 'left' : 'right';
      setDockSide(nextSide);
      try {
        window.localStorage.setItem(EDGE_KEY, nextSide);
      } catch {
        // Ignore
      }
      const nextOffsetY = Math.max(-220, Math.min(40, start.startOffsetY + (e.clientY - start.y)));
      setDragOffsetY(nextOffsetY);
    }
    setDragDelta(null);
  };

  const handlePickPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []).filter(f => f.type.startsWith('image/'));
    e.target.value = '';
    if (!list.length) return;
    setPendingPhotos(prev => {
      const slots = Math.max(0, 8 - prev.length);
      return [
        ...prev,
        ...list.slice(0, slots).map(file => ({ file, previewUrl: URL.createObjectURL(file) })),
      ];
    });
  };

  const handleSendQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !activePeerId || sending) return;
    const clean = draftText.trim();
    const photos = pendingPhotos;
    if (!clean && photos.length === 0) return;

    setSending(true);
    setDraftText('');
    try {
      const uploadedUrls = await Promise.all(
        photos.map(p => uploadMessengerImage(p.file, currentUser.id))
      );
      photos.forEach(p => URL.revokeObjectURL(p.previewUrl));
      setPendingPhotos([]);
      const sent = await sendMessengerMessage({
        sender: currentUser,
        receiverId: activePeerId,
        text: clean,
        imageUrl: uploadedUrls[0],
        imageUrls: uploadedUrls.length > 0 ? uploadedUrls : undefined,
      });
      setMessages(prev => (prev.some(m => m.id === sent.id) ? prev : [...prev, sent]));
    } catch {
      setDraftText(clean);
    } finally {
      setSending(false);
    }
  };

  if (hidden || !currentUser || visiblePills.length === 0) {
    return null;
  }

  const baseBottomClass = aboveBottomNav ? 'bottom-20' : 'bottom-5';
  const sideClass = dockSide === 'right' ? 'right-3 items-end' : 'left-3 items-start';
  const tx = dragDelta?.x || 0;
  const ty = dragOffsetY + (dragDelta?.y || 0);

  return (
    <>
      {/* Draggable Compact Pill Chat Heads Dock */}
      <div
        aria-label="Quick chat heads"
        className={`fixed z-40 flex flex-col gap-2 ${baseBottomClass} ${sideClass}`}
        style={{
          transform: `translate3d(${tx}px, ${ty}px, 0)`,
          transition: dragDelta ? 'none' : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {/* Expanded Quick Chat Mini-Panel */}
        {activeThread && (
          <div
            role="dialog"
            aria-label={`Quick chat with ${activeThread.peer.name}`}
            onPointerDown={e => e.stopPropagation()}
            className="w-[304px] sm:w-[330px] h-[390px] rounded-3xl bg-[#FFFFFF] border border-[#E9DDD2] shadow-[0_18px_40px_-10px_rgba(30,27,24,0.35)] flex flex-col overflow-hidden mb-1"
          >
            {/* Header */}
            <div className="px-3.5 py-2.5 bg-gradient-to-b from-[#FFFDFB] to-[#F6F1EC] border-b border-[#E9DDD2] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <StudioAvatar
                  src={activeThread.peer.avatar}
                  name={activeThread.peer.name}
                  className="w-8 h-8 rounded-full border border-[#E9DDD2] shrink-0"
                  textClassName="text-[10px]"
                />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-[#1E1B18] truncate">
                    {activeThread.peer.name}
                  </p>
                  <p className="text-[10px] text-[#6A5E54] truncate">Quick Chat</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActivePeerId(null);
                    onOpenFullChat(activeThread.peer.userId);
                  }}
                  aria-label="Open full chat"
                  className="w-8 h-8 rounded-xl bg-[#F6F1EC] border border-[#E9DDD2] text-[#1E1B18] flex items-center justify-center hover:bg-[#F1E5D8]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActivePeerId(null)}
                  aria-label="Minimize chat"
                  className="w-8 h-8 rounded-xl bg-[#F6F1EC] border border-[#E9DDD2] text-[#1E1B18] flex items-center justify-center hover:bg-[#F1E5D8]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2 bg-[#F6F1EC]/55">
              {loadingMessages ? (
                <div className="h-full flex items-center justify-center text-xs text-[#6A5E54] gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin text-[#BA1D2F]" />
                  <span>Loading…</span>
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[#6A5E54] gap-1.5">
                  <MessageCircle className="w-5 h-5 opacity-50" />
                  <span>Say hi or drop a photo stack.</span>
                </div>
              ) : (
                messages.slice(-25).map(msg => {
                  const mine = msg.senderId === currentUser.id;
                  const imgs = Array.from(
                    new Set(
                      [...(msg.imageUrls || []), msg.imageUrl || '']
                        .map(u => sanitizeMediaSrc(u, ''))
                        .filter(Boolean)
                    )
                  ).slice(0, 8);
                  return (
                    <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[88%] rounded-2xl px-2.5 py-1.5 text-xs space-y-1.5 ${
                          mine
                            ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white rounded-br-sm'
                            : 'bg-[#FFFFFF] text-[#1E1B18] border border-[#E9DDD2] rounded-bl-sm'
                        }`}
                      >
                        {imgs.length > 0 && (
                          <PhotoStack
                            images={imgs}
                            compact
                            onOpenIndex={idx => setLightboxState({ images: imgs, index: idx })}
                          />
                        )}
                        {msg.text && <p className="leading-snug break-words">{msg.text}</p>}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Pending multi-photo queue */}
            {pendingPhotos.length > 0 && (
              <div className="px-2.5 py-1.5 border-t border-[#E9DDD2] bg-[#FFFDFB] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {pendingPhotos.map((p, i) => (
                  <div key={p.previewUrl} className="relative w-10 h-10 rounded-lg overflow-hidden border border-[#E9DDD2] shrink-0">
                    <img src={p.previewUrl} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(p.previewUrl);
                        setPendingPhotos(prev => prev.filter((_, idx) => idx !== i));
                      }}
                      aria-label="Remove photo"
                      className="absolute top-0 right-0 w-4 h-4 bg-black/75 text-white flex items-center justify-center rounded-bl-md"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
                <span className="font-mono-tabular text-[10px] text-[#6A5E54] shrink-0">
                  {pendingPhotos.length}/8
                </span>
              </div>
            )}

            {/* Composer */}
            <form onSubmit={e => void handleSendQuick(e)} className="p-2 border-t border-[#E9DDD2] bg-[#FFFDFB] flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handlePickPhotos}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach photos"
                className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_2px_0_#D6C3B1] flex items-center justify-center shrink-0"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={draftText}
                onChange={e => setDraftText(e.target.value)}
                placeholder="Message…"
                className="flex-1 min-w-0 h-9 px-3 rounded-xl momi-input text-xs border"
              />
              <button
                type="submit"
                disabled={sending || (!draftText.trim() && pendingPhotos.length === 0)}
                aria-label="Send"
                className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_2px_0_#53060F] flex items-center justify-center disabled:opacity-40 shrink-0"
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </form>
          </div>
        )}

        {/* Compact Horizontal Pill Chat Heads */}
        <div className={`flex flex-col gap-2 ${dockSide === 'right' ? 'items-end' : 'items-start'}`}>
          {visiblePills.map(item => {
            const isOpen = activePeerId === item.peer.userId;
            return (
              <div
                key={item.peer.userId}
                className={`group flex items-center gap-1 rounded-full p-1 pr-2 border transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] cursor-pointer shadow-[0_8px_20px_-6px_rgba(30,27,24,0.34)] ${
                  isOpen
                    ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white border-[#53060F]'
                    : 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border-[#E9DDD2]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (dragStartRef.current?.moved) return;
                    setActivePeerId(prev => (prev === item.peer.userId ? null : item.peer.userId));
                  }}
                  className="flex items-center gap-2 text-left"
                >
                  <StudioAvatar
                    src={item.peer.avatar}
                    name={item.peer.name}
                    className={`w-8 h-8 rounded-full border shrink-0 ${
                      isOpen ? 'border-[#F8B42E]' : 'border-[#D6C3B1]'
                    }`}
                    textClassName="text-[10px]"
                  />
                  <span className="text-xs font-bold whitespace-nowrap max-w-[78px] truncate">
                    {shortFirstName(item.peer.name)}
                  </span>
                  {item.unreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#BA1D2F] text-white border border-white font-mono-tabular text-[9.5px] font-bold flex items-center justify-center leading-none">
                      {item.unreadCount > 9 ? '9+' : item.unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    dismissPill(item.peer.userId);
                  }}
                  aria-label={`Hide ${item.peer.name} chat head`}
                  className={`w-5 h-5 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 transition ${
                    isOpen ? 'hover:bg-white/20 text-white' : 'hover:bg-[#E9DDD2] text-[#6A5E54]'
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {lightboxState && (
        <PhotoLightboxModal
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
        />
      )}
    </>
  );
};
