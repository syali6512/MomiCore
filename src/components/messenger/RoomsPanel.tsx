import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from '../../types';
import {
  MessengerMember,
  MessengerShortOption,
  fetchShareableShorts,
  uploadMessengerImage,
} from '../../services/messengerService';
import {
  MessengerRoom,
  MessengerRoomMessage,
  addGroupMembers,
  createMessengerRoom,
  deleteMessengerRoom,
  deleteRoomMessage,
  fetchMessengerRooms,
  fetchRoomMessages,
  getRoomMessagePreview,
  joinBroadcastChannel,
  leaveMessengerRoom,
  sendRoomMessage,
  toggleRoomReaction,
} from '../../services/messengerRoomsService';
import { sanitizeMediaSrc } from '../../utils/safeUrl';
import { StudioAvatar } from '../StudioMedia';
import { VoiceNoteBubble } from './VoiceNoteBubble';
import { BeautyCamModal } from '../shorts/BeautyCamModal';
import {
  ArrowLeft,
  Camera,
  Check,
  Film,
  ImagePlus,
  Loader2,
  LogOut,
  Megaphone,
  Play,
  Plus,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '🙏', '🔥'];

function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

interface RoomsListProps {
  mode: 'group' | 'channel';
  currentUser: User;
  members: MessengerMember[];
  rooms: MessengerRoom[];
  loading: boolean;
  error: string;
  searchQuery: string;
  onRetry: () => void;
  onReauth?: () => void;
  onOpenRoom: (room: MessengerRoom) => void;
  onOpenCreate: (type: 'group' | 'channel') => void;
  onJoinChannel: (room: MessengerRoom) => Promise<void>;
}

export const RoomsListView: React.FC<RoomsListProps> = ({
  mode,
  rooms,
  loading,
  error,
  searchQuery,
  onRetry,
  onReauth,
  onOpenRoom,
  onOpenCreate,
  onJoinChannel,
}) => {
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const q = searchQuery.trim().toLowerCase();

  const filtered = useMemo(() => {
    return rooms
      .filter(r => r.type === mode)
      .filter(
        r =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.creatorName.toLowerCase().includes(q) ||
          r.creatorUsername.toLowerCase().includes(q)
      );
  }, [rooms, mode, q]);

  const isChannel = mode === 'channel';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h2 className="text-[11px] font-bold uppercase tracking-wider momi-gold flex items-center gap-1.5">
            {isChannel ? (
              <Megaphone className="w-3.5 h-3.5" />
            ) : (
              <Users className="w-3.5 h-3.5" />
            )}
            <span>{isChannel ? 'Creator Broadcast Channels' : 'Group Chats'}</span>
          </h2>
          <p className="text-[10px] momi-muted truncate">
            {isChannel
              ? 'Follow Studios for one-way drops, updates & reactions'
              : 'Private invite-only chats with Studios & friends'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenCreate(mode)}
          className="mc-btn-copper min-h-[30px] px-3 rounded-full text-[10.5px] font-bold flex items-center gap-1 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isChannel ? 'New Channel' : 'New Group'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl p-2.5 bg-[#3c0817]/90 border border-[#d89756]/55 text-[11px] text-[#f7e7c4] flex items-center justify-between gap-2">
          <span>{error}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {onReauth && /sign in/i.test(error) && (
              <button
                type="button"
                onClick={onReauth}
                className="mc-btn-copper min-h-[26px] px-2.5 rounded-full text-[10px] font-bold shrink-0"
              >
                Sign In
              </button>
            )}
            <button
              type="button"
              onClick={onRetry}
              className="mc-btn-raised min-h-[26px] px-2.5 rounded-full text-[10px] font-bold shrink-0"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {loading && filtered.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs momi-muted">
          <Loader2 className="w-5 h-5 animate-spin momi-gold" />
          <span>Loading {isChannel ? 'channels' : 'groups'}...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="momi-card rounded-2xl p-6 text-center space-y-2.5 border border-[#d89756]/40">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-[#063326] border border-[#d89756]/50 flex items-center justify-center">
            {isChannel ? (
              <Megaphone className="w-5 h-5 momi-gold" />
            ) : (
              <Users className="w-5 h-5 momi-gold" />
            )}
          </div>
          <p className="text-xs font-bold momi-text">
            {isChannel ? 'No broadcast channels yet' : 'No group chats yet'}
          </p>
          <p className="text-[11px] momi-muted">
            {isChannel
              ? 'Launch your own Creator Channel to share Shorts drops and announcements with your Audience.'
              : 'Create a group chat to plan collabs, share videos, and chat together.'}
          </p>
          <button
            type="button"
            onClick={() => onOpenCreate(mode)}
            className="mc-btn-copper min-h-[32px] px-4 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isChannel ? 'Create Channel' : 'Create Group'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-1.5">
          {filtered.map(room => (
            <div
              key={room.id}
              onClick={() => onOpenRoom(room)}
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === 'Enter') onOpenRoom(room);
              }}
              className="w-full text-left px-2.5 py-2.5 rounded-xl momi-card border border-[#d89756]/35 hover:border-[#eeb97a]/75 flex items-center gap-2.5 active:scale-[0.99] transition cursor-pointer"
            >
              <div className="relative shrink-0">
                <StudioAvatar
                  src={room.avatar}
                  name={room.name}
                  className="w-11 h-11 rounded-full border border-[#d89756]/75"
                  textClassName="text-xs"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#470819] border border-[#d89756]/70 flex items-center justify-center">
                  {isChannel ? (
                    <Megaphone className="w-2.5 h-2.5 text-[#f4cf8e]" />
                  ) : (
                    <Users className="w-2.5 h-2.5 text-emerald-300" />
                  )}
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold momi-text truncate">{room.name}</p>
                  <span className="text-[9px] font-mono-tabular momi-muted shrink-0">
                    {formatTimeShort(room.lastMessage?.createdAt || room.updatedAt)}
                  </span>
                </div>
                <p className="text-[11px] momi-muted truncate">
                  {room.lastMessage
                    ? `${room.type === 'group' ? `${room.lastMessage.senderName}: ` : ''}${getRoomMessagePreview(room.lastMessage)}`
                    : room.description || `By @${room.creatorUsername}`}
                </p>
                <div className="flex items-center gap-2 text-[9.5px] momi-gold font-mono-tabular">
                  <span>
                    {room.memberCount} {isChannel ? 'followers' : 'members'}
                  </span>
                  {room.isAdmin && (
                    <span className="px-1.5 py-0.2 rounded bg-emerald-950/90 border border-emerald-400/40 text-emerald-300 font-sans font-bold">
                      Admin
                    </span>
                  )}
                </div>
              </div>

              {isChannel && !room.isMember && (
                <button
                  type="button"
                  disabled={joiningId === room.id}
                  onClick={e => {
                    e.stopPropagation();
                    setJoiningId(room.id);
                    void onJoinChannel(room).finally(() => setJoiningId(null));
                  }}
                  className="mc-btn-copper min-h-[28px] px-3 rounded-full text-[10px] font-bold shrink-0 disabled:opacity-60"
                >
                  {joiningId === room.id ? '...' : 'Join'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface CreateRoomModalProps {
  initialType: 'group' | 'channel';
  currentUser: User;
  members: MessengerMember[];
  onClose: () => void;
  onCreated: (room: MessengerRoom) => void;
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  initialType,
  currentUser,
  members,
  onClose,
  onCreated,
}) => {
  const [type, setType] = useState<'group' | 'channel'>(initialType);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filteredMembers = members.filter(m => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || m.username.toLowerCase().includes(q);
  });

  const toggleMember = (uid: string) => {
    setSelectedIds(prev => (prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter a name (at least 2 characters).');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const room = await createMessengerRoom({
        type,
        name: name.trim(),
        description: description.trim(),
        creator: currentUser,
        memberIds: type === 'group' ? selectedIds : [],
      });
      onCreated(room);
    } catch (err: any) {
      setError(err?.message || 'Could not create room.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
    >
      <form
        onSubmit={e => void handleSubmit(e)}
        onClick={e => e.stopPropagation()}
        className="w-full max-w-md momi-modal rounded-2xl border border-[#d89756]/60 overflow-hidden max-h-[85dvh] flex flex-col"
      >
        <div className="px-4 py-3 bg-[linear-gradient(180deg,#470819,#280610)] border-b border-[#d89756]/40 flex items-center justify-between">
          <h3 className="font-display text-sm font-bold momi-gold">
            {type === 'channel' ? 'Create Broadcast Channel' : 'Create Group Chat'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5 momi-gold" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setType('group')}
              className={`min-h-[34px] rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 ${
                type === 'group' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Group Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setType('channel')}
              className={`min-h-[34px] rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 ${
                type === 'channel' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>Broadcast Channel</span>
            </button>
          </div>

          <div className="space-y-1">
            <label className="text-[10.5px] font-bold momi-gold">
              {type === 'channel' ? 'Channel Name' : 'Group Name'}
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={60}
              placeholder={
                type === 'channel' ? 'e.g. Behind the Scenes Drops' : 'e.g. Creators Squad'
              }
              className="w-full min-h-[38px] rounded-xl momi-input px-3 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10.5px] font-bold momi-gold">Description (optional)</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              maxLength={220}
              rows={2}
              placeholder={
                type === 'channel'
                  ? 'Share announcements, sneak peeks & Shorts drops with followers...'
                  : 'What is this group about?'
              }
              className="w-full rounded-xl momi-input px-3 py-2 text-xs resize-none"
            />
          </div>

          {type === 'group' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold momi-gold">
                  Add Members ({selectedIds.length} selected)
                </span>
              </div>
              <input
                type="search"
                value={memberSearch}
                onChange={e => setMemberSearch(e.target.value)}
                placeholder="Search Studios or Audience..."
                className="w-full min-h-[32px] rounded-full momi-input px-3 text-xs"
              />
              <div className="max-h-44 overflow-y-auto space-y-1 pr-0.5">
                {filteredMembers.length === 0 ? (
                  <p className="text-[11px] momi-muted text-center py-4">No members found.</p>
                ) : (
                  filteredMembers.map(member => {
                    const checked = selectedIds.includes(member.userId);
                    return (
                      <button
                        key={member.userId}
                        type="button"
                        onClick={() => toggleMember(member.userId)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-xl border flex items-center gap-2 ${
                          checked
                            ? 'bg-emerald-950/75 border-emerald-400/60'
                            : 'momi-card border-[#d89756]/30'
                        }`}
                      >
                        <StudioAvatar
                          src={member.avatar}
                          name={member.name}
                          className="w-8 h-8 rounded-full border border-[#d89756]/60 shrink-0"
                          textClassName="text-[10px]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold momi-text truncate">{member.name}</p>
                          <p className="text-[10px] momi-muted truncate">@{member.username}</p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-emerald-500 border-emerald-300 text-white'
                              : 'border-[#d89756]/50'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {error && <p className="text-[11px] text-rose-300 font-semibold">{error}</p>}
        </div>

        <div className="p-3 border-t border-[#d89756]/30 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 mc-btn-raised min-h-[36px] rounded-full text-xs font-bold momi-gold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 mc-btn-copper min-h-[36px] rounded-full text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{type === 'channel' ? 'Create Channel' : 'Create Group'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

interface RoomThreadViewProps {
  room: MessengerRoom;
  currentUser: User;
  members: MessengerMember[];
  isStandalone?: boolean;
  onBack: () => void;
  onRoomUpdated: (room: MessengerRoom) => void;
  onRoomDeleted: (roomId: string) => void;
  onOpenShort: (shortId: string) => void;
  onToast: (msg: string) => void;
}

export const RoomThreadView: React.FC<RoomThreadViewProps> = ({
  room: initialRoom,
  currentUser,
  members,
  isStandalone = false,
  onBack,
  onRoomUpdated,
  onRoomDeleted,
  onOpenShort,
  onToast,
}) => {
  const [room, setRoom] = useState<MessengerRoom>(initialRoom);
  const [messages, setMessages] = useState<MessengerRoomMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [addSelection, setAddSelection] = useState<string[]>([]);
  const [isBeautyCamOpen, setIsBeautyCamOpen] = useState(false);
  const [isShortPickerOpen, setIsShortPickerOpen] = useState(false);
  const [shortOptions, setShortOptions] = useState<MessengerShortOption[]>([]);
  const [loadingShorts, setLoadingShorts] = useState(false);
  const [reactTargetMsg, setReactTargetMsg] = useState<MessengerRoomMessage | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const isChannel = room.type === 'channel';
  const canPost = isChannel ? room.isAdmin : room.isMember || room.isAdmin;

  const membersById = useMemo(() => {
    const map = new Map<string, MessengerMember>();
    members.forEach(m => map.set(m.userId, m));
    return map;
  }, [members]);

  const loadThread = useCallback(async () => {
    try {
      const data = await fetchRoomMessages(initialRoom.id);
      setRoom(data.room);
      setMessages(data.messages);
      onRoomUpdated(data.room);
    } catch (err: any) {
      onToast(err?.message || 'Could not load room.');
    } finally {
      setLoading(false);
    }
  }, [initialRoom.id, onRoomUpdated, onToast]);

  useEffect(() => {
    void loadThread();
  }, [loadThread]);

  // Real-time refresh on WebSocket room update + 10s fallback poll
  useEffect(() => {
    const onWsMessage = () => {
      void loadThread();
    };
    window.addEventListener('momi-messenger-rooms-update', onWsMessage);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadThread();
      }
    }, 10000);
    return () => {
      window.removeEventListener('momi-messenger-rooms-update', onWsMessage);
      window.clearInterval(interval);
    };
  }, [loadThread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (payload: {
    text?: string;
    imageUrl?: string;
    shortId?: string;
    shortUrl?: string;
    shortCaption?: string;
    shortThumbUrl?: string;
  }) => {
    if (sending) return;
    const text = (payload.text ?? draft).trim();
    if (!text && !payload.imageUrl && !payload.shortId && !payload.shortUrl) return;
    setSending(true);
    try {
      const msg = await sendRoomMessage({
        roomId: room.id,
        sender: currentUser,
        text,
        imageUrl: payload.imageUrl,
        shortId: payload.shortId,
        shortUrl: payload.shortUrl,
        shortCaption: payload.shortCaption,
        shortThumbUrl: payload.shortThumbUrl,
      });
      setMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [...prev, msg]));
      if (payload.text === undefined) setDraft('');
    } catch (err: any) {
      onToast(err?.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleUploadImageFile = async (file: File) => {
    setUploadingImage(true);
    try {
      const url = await uploadMessengerImage(file, currentUser.id);
      await handleSend({ text: draft.trim(), imageUrl: url });
      setDraft('');
      onToast('Photo sent');
    } catch (err: any) {
      onToast(err?.message || 'Could not upload photo.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleReact = async (msg: MessengerRoomMessage, emoji: string) => {
    setReactTargetMsg(null);
    try {
      const nextReactions = await toggleRoomReaction(room.id, msg.id, emoji);
      setMessages(prev =>
        prev.map(m => (m.id === msg.id ? { ...m, reactions: nextReactions } : m))
      );
    } catch (err: any) {
      onToast(err?.message || 'Could not react.');
    }
  };

  const handleDeleteMsg = async (msg: MessengerRoomMessage) => {
    setReactTargetMsg(null);
    try {
      await deleteRoomMessage(room.id, msg.id);
      setMessages(prev => prev.filter(m => m.id !== msg.id));
      onToast('Message deleted');
    } catch (err: any) {
      onToast(err?.message || 'Could not delete message.');
    }
  };

  const handleJoin = async () => {
    setBusyAction(true);
    try {
      const updated = await joinBroadcastChannel(room.id);
      setRoom(updated);
      onRoomUpdated(updated);
      onToast(`Joined ${updated.name}`);
    } catch (err: any) {
      onToast(err?.message || 'Could not join.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveOrDelete = async () => {
    setBusyAction(true);
    try {
      if (room.creatorId === currentUser.id) {
        await deleteMessengerRoom(room.id);
        onToast(`${isChannel ? 'Channel' : 'Group'} deleted`);
        onRoomDeleted(room.id);
      } else {
        await leaveMessengerRoom(room.id);
        onToast(`Left ${room.name}`);
        onBack();
      }
    } catch (err: any) {
      onToast(err?.message || 'Action failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddMembersSubmit = async () => {
    if (addSelection.length === 0) return;
    setBusyAction(true);
    try {
      const updated = await addGroupMembers(room.id, addSelection);
      setRoom(updated);
      onRoomUpdated(updated);
      setAddSelection([]);
      setShowAddMembers(false);
      onToast('Members added');
    } catch (err: any) {
      onToast(err?.message || 'Could not add members.');
    } finally {
      setBusyAction(false);
    }
  };

  const openShorts = async () => {
    setIsShortPickerOpen(true);
    if (shortOptions.length > 0) return;
    setLoadingShorts(true);
    try {
      setShortOptions(await fetchShareableShorts());
    } catch {
      onToast('Could not load Shorts.');
    } finally {
      setLoadingShorts(false);
    }
  };

  const availableToAdd = members.filter(m => !room.memberIds.includes(m.userId));

  return (
    <div
      className={`h-[100dvh] momi-shell flex flex-col overflow-hidden ${
        isStandalone ? 'pb-0' : 'pb-16'
      }`}
    >
      <header className="shrink-0 z-20 bg-[linear-gradient(180deg,#470819_0%,#2d0611_100%)] border-b border-[#d89756]/45 px-2.5 py-2 shadow-md">
        <div className="max-w-lg mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="mc-btn-raised min-w-[32px] h-[32px] rounded-full flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 momi-gold" />
          </button>

          <button
            type="button"
            onClick={() => setShowInfo(true)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <StudioAvatar
              src={room.avatar}
              name={room.name}
              className="w-9 h-9 rounded-full border border-[#d89756]/75 shrink-0"
              textClassName="text-xs"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <p className="text-xs font-bold momi-text truncate">{room.name}</p>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#073326]/90 border border-[#d89756]/35 momi-gold shrink-0">
                  {isChannel ? 'Channel' : 'Group'}
                </span>
              </div>
              <p className="text-[10px] momi-muted truncate">
                {room.memberCount} {isChannel ? 'followers' : 'members'} · by @{room.creatorUsername}
              </p>
            </div>
          </button>

          {canPost && (
            <button
              type="button"
              onClick={() => void openShorts()}
              className="mc-btn-raised min-h-[30px] px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0"
            >
              <Film className="w-3 h-3 momi-gold" />
              <span className="hidden min-[380px]:inline">Short</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-3 py-3 bg-[linear-gradient(180deg,rgba(54,8,20,0.48)_0%,rgba(6,40,30,0.78)_100%)]">
        <div className="max-w-lg mx-auto space-y-2.5">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs momi-muted">
              <Loader2 className="w-4 h-4 animate-spin momi-gold" />
              <span>Loading messages...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-10 h-10 mx-auto rounded-full bg-[#063326] border border-[#d89756]/45 flex items-center justify-center">
                {isChannel ? (
                  <Megaphone className="w-4 h-4 momi-gold" />
                ) : (
                  <Users className="w-4 h-4 momi-gold" />
                )}
              </div>
              <p className="text-xs font-bold momi-text">{room.name}</p>
              <p className="text-[11px] momi-muted max-w-xs mx-auto">
                {room.description ||
                  (isChannel
                    ? 'Creator announcements & Shorts drops will appear here.'
                    : 'Say hello to the group!')}
              </p>
            </div>
          ) : (
            messages.map(msg => {
              const isMine = msg.senderId === currentUser.id;
              const reactionEntries = Object.entries(msg.reactions || {});
              const cleanImg = msg.imageUrl ? sanitizeMediaSrc(msg.imageUrl, '') : '';
              const cleanAudio = msg.audioUrl ? sanitizeMediaSrc(msg.audioUrl, '') : '';
              const cleanThumb = msg.shortThumbUrl
                ? sanitizeMediaSrc(msg.shortThumbUrl, '')
                : '';

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    onClick={() => setReactTargetMsg(msg)}
                    className={`max-w-[88%] rounded-2xl px-3 py-2 shadow-md space-y-1.5 cursor-pointer border ${
                      isMine
                        ? 'bg-[linear-gradient(135deg,#084735,#063326)] border-[#d89756]/55 rounded-br-sm'
                        : 'bg-[#2a0813]/92 border-[#d89756]/35 rounded-bl-sm'
                    }`}
                  >
                    {(!isMine || isChannel) && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold momi-gold truncate">
                          {msg.senderName}
                        </span>
                        {isChannel && msg.senderId === room.creatorId && (
                          <span className="text-[8.5px] font-bold px-1.5 py-0.2 rounded bg-emerald-950/90 border border-emerald-400/40 text-emerald-300">
                            Creator
                          </span>
                        )}
                      </div>
                    )}

                    {cleanImg && (
                      <img
                        src={cleanImg}
                        alt="Attachment"
                        onClick={e => {
                          e.stopPropagation();
                          setLightboxImage(cleanImg);
                        }}
                        className="rounded-xl max-h-60 w-auto object-cover border border-[#d89756]/35"
                      />
                    )}

                    {cleanAudio && (
                      <VoiceNoteBubble src={cleanAudio} initialDuration={msg.audioDuration} isMine={isMine} />
                    )}

                    {(msg.shortId || msg.shortUrl) && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          if (msg.shortId) onOpenShort(msg.shortId);
                        }}
                        className="w-full text-left rounded-xl overflow-hidden bg-black/50 border border-[#d89756]/45 flex items-center gap-2 p-1.5"
                      >
                        <div className="w-12 h-16 rounded-lg bg-black overflow-hidden relative shrink-0">
                          {cleanThumb && (
                            <img src={cleanThumb} alt="" className="w-full h-full object-cover" />
                          )}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <Play className="w-4 h-4 text-[#f4cf8e] fill-current" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 pr-1">
                          <span className="text-[9px] uppercase font-bold momi-gold">Short</span>
                          <p className="text-[11px] font-semibold text-white line-clamp-2">
                            {msg.shortCaption || 'Watch this Short'}
                          </p>
                        </div>
                      </button>
                    )}

                    {msg.text && (
                      <p className="text-xs text-[#fbf4e8] whitespace-pre-wrap break-words leading-relaxed">
                        {msg.text}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-1.5 pt-0.5">
                      <span className="text-[9px] font-mono-tabular text-[#d9c7aa]/75">
                        {formatTimeShort(msg.createdAt)}
                      </span>
                    </div>
                  </div>

                  {reactionEntries.length > 0 && (
                    <div className="flex items-center gap-1 mt-0.5 px-1 flex-wrap">
                      {Array.from(
                        reactionEntries.reduce((acc, [, emo]) => {
                          acc.set(emo, (acc.get(emo) || 0) + 1);
                          return acc;
                        }, new Map<string, number>())
                      ).map(([emo, count]) => (
                        <button
                          key={emo}
                          type="button"
                          onClick={() => void handleReact(msg, emo)}
                          className="px-1.5 py-0.5 rounded-full bg-[#1a0a10]/90 border border-[#d89756]/40 text-[10px] flex items-center gap-0.5"
                        >
                          <span>{emo}</span>
                          <span className="font-mono-tabular text-[#f4cf8e]">{count}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Composer or Channel Join/Read-only Footer */}
      {canPost ? (
        <form
          onSubmit={e => {
            e.preventDefault();
            void handleSend({});
          }}
          className="shrink-0 bg-[#1a070e]/95 border-t border-[#d89756]/35 px-2.5 py-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleUploadImageFile(file);
            }}
          />
          <div className="max-w-lg mx-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsBeautyCamOpen(true)}
              aria-label="Beauty Cam photo"
              className="mc-btn-raised min-w-[34px] h-[34px] rounded-full flex items-center justify-center shrink-0"
            >
              <Camera className="w-3.5 h-3.5 momi-gold" />
            </button>
            <button
              type="button"
              disabled={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach photo"
              className="mc-btn-raised min-w-[34px] h-[34px] rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              {uploadingImage ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin momi-gold" />
              ) : (
                <ImagePlus className="w-3.5 h-3.5 momi-gold" />
              )}
            </button>
            <input
              type="text"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder={isChannel ? 'Broadcast an update...' : 'Message group...'}
              className="flex-1 min-h-[36px] rounded-full momi-input px-3.5 text-xs"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send"
              className="mc-btn-copper min-w-[36px] h-[36px] rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            </button>
          </div>
        </form>
      ) : (
        <div className="shrink-0 bg-[#1a070e]/95 border-t border-[#d89756]/35 px-3 py-2.5">
          <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
            <p className="text-[11px] momi-muted truncate">
              {room.isMember
                ? 'Only the creator can post. Tap any message to react!'
                : 'Join this channel to follow updates & announcements.'}
            </p>
            {!room.isMember && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleJoin()}
                className="mc-btn-copper min-h-[30px] px-4 rounded-full text-[11px] font-bold shrink-0"
              >
                {busyAction ? '...' : 'Join'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Room Info & Members Sheet */}
      {showInfo && (
        <div
          onClick={() => setShowInfo(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-2xl border border-[#d89756]/60 overflow-hidden max-h-[80dvh] flex flex-col"
          >
            <div className="px-4 py-3 bg-[linear-gradient(180deg,#470819,#280610)] border-b border-[#d89756]/35 flex items-center justify-between">
              <span className="text-xs font-bold momi-gold">
                {isChannel ? 'Channel Info' : 'Group Info'}
              </span>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5 momi-gold" />
              </button>
            </div>
            <div className="p-3.5 overflow-y-auto space-y-3">
              <div className="flex items-center gap-3">
                <StudioAvatar
                  src={room.avatar}
                  name={room.name}
                  className="w-12 h-12 rounded-full border-2 border-[#d89756]"
                  textClassName="text-sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold momi-text truncate">{room.name}</p>
                  <p className="text-[11px] momi-gold">
                    {room.memberCount} {isChannel ? 'followers' : 'members'} · Created by @
                    {room.creatorUsername}
                  </p>
                </div>
              </div>
              {room.description && (
                <p className="text-xs momi-muted leading-relaxed">{room.description}</p>
              )}

              {!isChannel && room.isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowAddMembers(v => !v)}
                  className="w-full mc-btn-raised min-h-[34px] rounded-full text-xs font-bold momi-gold flex items-center justify-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Members</span>
                </button>
              )}

              {showAddMembers && availableToAdd.length > 0 && (
                <div className="space-y-1.5 border border-[#d89756]/35 rounded-xl p-2 bg-black/25">
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {availableToAdd.map(m => {
                      const picked = addSelection.includes(m.userId);
                      return (
                        <button
                          key={m.userId}
                          type="button"
                          onClick={() =>
                            setAddSelection(prev =>
                              picked ? prev.filter(id => id !== m.userId) : [...prev, m.userId]
                            )
                          }
                          className={`w-full text-left px-2 py-1 rounded-lg flex items-center justify-between text-xs ${
                            picked ? 'bg-emerald-950/80 text-emerald-200' : 'momi-text'
                          }`}
                        >
                          <span className="truncate">
                            {m.name} (@{m.username})
                          </span>
                          {picked && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={addSelection.length === 0 || busyAction}
                    onClick={() => void handleAddMembersSubmit()}
                    className="w-full mc-btn-copper min-h-[30px] rounded-full text-[11px] font-bold disabled:opacity-50"
                  >
                    Add Selected ({addSelection.length})
                  </button>
                </div>
              )}

              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider momi-muted">
                  {isChannel ? 'Followers' : 'Members'} ({room.memberIds.length})
                </p>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {room.memberIds.map(uid => {
                    const m = membersById.get(uid);
                    const isSelf = uid === currentUser.id;
                    const label = isSelf
                      ? `${currentUser.name || currentUser.username} (You)`
                      : m?.name || `Member ${uid.slice(0, 6)}`;
                    return (
                      <div
                        key={uid}
                        className="px-2 py-1.5 rounded-lg bg-black/25 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="momi-text truncate">{label}</span>
                        {uid === room.creatorId && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/40 text-emerald-300">
                            Creator
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {(room.isMember || room.creatorId === currentUser.id) && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleLeaveOrDelete()}
                  className="w-full mc-btn-raised min-h-[34px] rounded-full text-xs font-bold text-rose-200 flex items-center justify-center gap-1.5"
                >
                  {room.creatorId === currentUser.id ? (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete {isChannel ? 'Channel' : 'Group'}</span>
                    </>
                  ) : (
                    <>
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Leave {isChannel ? 'Channel' : 'Group'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Message Reaction / Delete Sheet */}
      {reactTargetMsg && (
        <div
          onClick={() => setReactTargetMsg(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-2xl border border-[#d89756]/60 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-1 bg-black/30 rounded-full px-2 py-1 border border-[#d89756]/35">
              {QUICK_REACTIONS.map(emoji => {
                const active = reactTargetMsg.reactions?.[currentUser.id] === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => void handleReact(reactTargetMsg, emoji)}
                    className={`w-9 h-9 rounded-full text-lg flex items-center justify-center ${
                      active ? 'bg-[#d89756]/30 ring-1 ring-[#eab97c]' : 'hover:bg-white/10'
                    }`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
            {(reactTargetMsg.senderId === currentUser.id || room.isAdmin) && (
              <button
                type="button"
                onClick={() => void handleDeleteMsg(reactTargetMsg)}
                className="w-full mc-btn-raised min-h-[34px] rounded-xl text-xs font-bold text-rose-200 flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete message</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Short Picker Modal */}
      {isShortPickerOpen && (
        <div
          onClick={() => setIsShortPickerOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-2xl border border-[#d89756]/60 overflow-hidden max-h-[75dvh] flex flex-col"
          >
            <div className="px-3.5 py-2.5 bg-[linear-gradient(180deg,#470819,#280610)] border-b border-[#d89756]/35 flex items-center justify-between">
              <span className="text-xs font-bold momi-gold flex items-center gap-1.5">
                <Film className="w-4 h-4" />
                <span>Share a Short</span>
              </span>
              <button
                type="button"
                onClick={() => setIsShortPickerOpen(false)}
                className="mc-btn-raised w-7 h-7 rounded-full flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5 momi-gold" />
              </button>
            </div>
            <div className="p-2.5 overflow-y-auto grid grid-cols-2 gap-2">
              {loadingShorts ? (
                <div className="col-span-2 py-8 flex items-center justify-center gap-2 text-xs momi-muted">
                  <Loader2 className="w-4 h-4 animate-spin momi-gold" />
                  <span>Loading Shorts...</span>
                </div>
              ) : shortOptions.length === 0 ? (
                <p className="col-span-2 py-8 text-center text-xs momi-muted">
                  No Shorts available yet.
                </p>
              ) : (
                shortOptions.map(short => (
                  <button
                    key={short.id}
                    type="button"
                    onClick={() => {
                      setIsShortPickerOpen(false);
                      void handleSend({
                        text: draft.trim(),
                        shortId: short.id,
                        shortUrl: short.shareUrl,
                        shortCaption: short.caption,
                        shortThumbUrl: short.thumbnailUrl || undefined,
                      });
                      setDraft('');
                    }}
                    className="rounded-xl overflow-hidden momi-card border border-[#d89756]/40 text-left"
                  >
                    <div className="aspect-[9/12] bg-black relative">
                      {short.thumbnailUrl && (
                        <img
                          src={sanitizeMediaSrc(short.thumbnailUrl, '')}
                          alt={short.caption}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <span className="absolute bottom-1.5 left-1.5 right-1.5 text-[10px] font-bold text-white line-clamp-2 drop-shadow">
                        {short.caption}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Beauty Cam Modal */}
      {isBeautyCamOpen && (
        <BeautyCamModal
          isOpen={isBeautyCamOpen}
          onClose={() => setIsBeautyCamOpen(false)}
          onUsePhoto={file => {
            setIsBeautyCamOpen(false);
            void handleUploadImageFile(file);
          }}
        />
      )}

      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 mc-btn-raised w-9 h-9 rounded-full flex items-center justify-center"
          >
            <X className="w-4 h-4 momi-gold" />
          </button>
          <img
            src={lightboxImage}
            alt="Full preview"
            className="max-w-full max-h-[85dvh] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
