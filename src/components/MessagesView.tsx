import React, { useState, useEffect } from 'react';
import { User, Message, NotificationItem, ChatProfile } from '../types';
import { supabaseService } from '../services/supabaseService';
import { Heart, UserPlus, MessageCircle, Send, Bell, Loader2, AlertCircle } from 'lucide-react';

interface MessagesViewProps {
  currentUser: User | null;
  onRequireAuth?: () => void;
}

export const MessagesView: React.FC<MessagesViewProps> = ({ currentUser, onRequireAuth }) => {
  const [activeTab, setActiveTab] = useState<'notifications' | 'dms'>('notifications');
  const [selectedChatUser, setSelectedChatUser] = useState<ChatProfile | null>(null);
  const [dmText, setDmText] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [contacts, setContacts] = useState<ChatProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadData = async () => {
    if (!currentUser) {
      setMessages([]);
      setNotifications([]);
      setContacts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [msgs, notifs, chatUsers] = await Promise.all([
        supabaseService.getMessages(),
        supabaseService.getNotifications(),
        supabaseService.getChatContacts(),
      ]);
      setMessages(msgs);
      setNotifications(notifs);
      setContacts(chatUsers);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser?.id]);

  const handleSendDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !dmText.trim() || !selectedChatUser || sending) return;
    setSending(true);
    setErrorMsg('');
    try {
      const newMsg = await supabaseService.sendMessage(currentUser, selectedChatUser.id, dmText.trim());
      setMessages(prev => [...prev, newMsg]);
      setDmText('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    await supabaseService.markNotificationRead(id);
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
  };

  if (!currentUser) {
    return (
      <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 pb-24 pt-6 overflow-x-clip">
        <div className="momi-hero rounded-2xl p-6 sm:p-10 text-center space-y-4">
          <MessageCircle className="w-10 h-10 momi-gold mx-auto" />
          <h3 className="font-display text-lg font-bold momi-text">Sign in for Communications &amp; Alerts</h3>
          <p className="text-xs momi-muted max-w-md mx-auto">
            Direct messages and activity alerts are protected by Supabase Row-Level Security.
          </p>
          <button
            onClick={onRequireAuth}
            className="min-h-[44px] px-6 py-3 momi-btn-primary text-xs font-semibold rounded-xl"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const likesCount = notifications.filter(n => n.type === 'like' && !n.read).length;
  const followsCount = notifications.filter(n => n.type === 'follow' && !n.read).length;
  const commentsCount = notifications.filter(n => (n.type === 'comment' || n.type === 'system') && !n.read).length;

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 pb-24 pt-4 space-y-6 overflow-x-clip">
      {/* Header Tabs */}
      <div className="flex items-center gap-5 sm:gap-8 border-b momi-border pb-3 overflow-x-auto max-w-full">
        <button
          onClick={() => setActiveTab('notifications')}
          className={`min-h-[40px] text-sm font-semibold transition-colors pb-1 border-b-2 whitespace-nowrap shrink-0 ${
            activeTab === 'notifications'
              ? 'momi-text border-[var(--momi-gold)]'
              : 'momi-muted border-transparent hover:opacity-90'
          }`}
        >
          Alerts ({notifications.filter(n => !n.read).length})
        </button>
        <button
          onClick={() => setActiveTab('dms')}
          className={`min-h-[40px] text-sm font-semibold transition-colors pb-1 border-b-2 whitespace-nowrap ${
            activeTab === 'dms'
              ? 'momi-text border-[var(--momi-gold)]'
              : 'momi-muted border-transparent hover:opacity-90'
          }`}
        >
          Direct Messages ({contacts.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 momi-muted text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin momi-gold" />
          <span>Syncing messages from Supabase...</span>
        </div>
      ) : activeTab === 'notifications' ? (
        <div className="space-y-5 max-w-3xl mx-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="momi-card rounded-2xl p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 flex items-center justify-center text-rose-400 shrink-0">
                <Heart className="w-5 h-5 fill-current" />
              </div>
              <div>
                <h4 className="font-semibold text-xs momi-text">Likes &amp; Saves</h4>
                <p className="text-[11px] momi-muted font-mono-tabular">{likesCount} unread</p>
              </div>
            </div>

            <div className="momi-card rounded-2xl p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 flex items-center justify-center text-sky-400 shrink-0">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-xs momi-text">Followers</h4>
                <p className="text-[11px] momi-muted font-mono-tabular">{followsCount} unread</p>
              </div>
            </div>

            <div className="momi-card rounded-2xl p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 flex items-center justify-center momi-gold shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-xs momi-text">System Notices</h4>
                <p className="text-[11px] momi-muted font-mono-tabular">{commentsCount} unread</p>
              </div>
            </div>
          </div>

          <div className="momi-card rounded-2xl p-5 space-y-3">
            <h4 className="text-[10px] font-semibold momi-gold uppercase tracking-[0.2em] mb-2">Dispatches &amp; Activity</h4>

            {notifications.length === 0 ? (
              <p className="text-xs momi-muted text-center py-8">
                No notifications yet. Deposit approvals and match alerts appear here automatically.
              </p>
            ) : (
              notifications.map(n => (
                <div
                  key={n.id}
                  onClick={() => !n.read && handleMarkRead(n.id)}
                  className={`flex items-center justify-between gap-2 p-3 sm:p-3.5 momi-surface-elevated rounded-xl cursor-pointer transition-colors min-w-0 ${
                    n.read ? 'opacity-70' : 'border-[var(--momi-gold)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {n.avatar ? (
                      <img src={n.avatar} alt={n.title} className="w-10 h-10 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-full momi-surface flex items-center justify-center momi-gold shrink-0">
                        <Bell className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h4 className="font-semibold text-xs momi-text truncate">{n.title}</h4>
                      <p className="text-[11px] momi-muted break-words">{n.description}</p>
                    </div>
                  </div>
                  <span className="text-[10px] momi-muted font-mono-tabular shrink-0">
                    {new Date(n.time).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-5xl mx-auto md:min-h-[65vh]">
          <div className="momi-card rounded-2xl p-4 overflow-y-auto space-y-2 max-h-56 md:max-h-none min-w-0">
            <h4 className="text-[10px] font-semibold momi-gold uppercase tracking-[0.2em] mb-3">Members</h4>
            {contacts.length === 0 ? (
              <p className="text-xs momi-muted text-center py-6">No other registered members yet.</p>
            ) : (
              contacts.map(u => (
                <div
                  key={u.id}
                  onClick={() => setSelectedChatUser(u)}
                  className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all min-w-0 ${
                    selectedChatUser?.id === u.id
                      ? 'momi-hero'
                      : 'momi-surface-elevated hover:border-[var(--momi-gold)]'
                  }`}
                >
                  <img src={u.avatar} alt={u.name} className="w-10 h-10 rounded-full object-cover shrink-0" />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-semibold text-xs truncate momi-text">{u.name}</h4>
                    <p className="text-[10px] momi-muted truncate font-mono-tabular">@{u.username}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="md:col-span-2 momi-card rounded-2xl flex flex-col overflow-hidden min-h-[380px] md:min-h-[65vh] min-w-0">
            {selectedChatUser ? (
              <>
                <div className="p-3.5 sm:p-4 border-b momi-border flex items-center gap-3 momi-surface-elevated min-w-0">
                  <img src={selectedChatUser.avatar} alt={selectedChatUser.name} className="w-10 h-10 rounded-full object-cover shrink-0" />
                  <div className="min-w-0 flex-1">
                    <h4 className="font-semibold text-xs momi-text truncate">{selectedChatUser.name}</h4>
                    <p className="text-[10px] momi-muted font-mono-tabular truncate">@{selectedChatUser.username}</p>
                  </div>
                </div>

                <div className="flex-1 p-3.5 sm:p-4 overflow-y-auto space-y-3">
                  {messages
                    .filter(
                      m =>
                        (m.senderId === currentUser.id && m.receiverId === selectedChatUser.id) ||
                        (m.senderId === selectedChatUser.id && m.receiverId === currentUser.id)
                    )
                    .map(m => {
                      const isMe = m.senderId === currentUser.id;
                      return (
                        <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[82%] sm:max-w-[75%] p-3 rounded-xl text-xs break-words ${
                              isMe ? 'momi-btn-primary' : 'momi-surface-elevated momi-text'
                            }`}
                          >
                            <p className="break-words">{m.text}</p>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {errorMsg && (
                  <div className="mx-3 mt-2 p-2.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleSendDm} className="p-3 border-t momi-border momi-surface-elevated flex items-center gap-2">
                  <input
                    type="text"
                    value={dmText}
                    onChange={e => setDmText(e.target.value)}
                    placeholder={`Message ${selectedChatUser.name}...`}
                    className="flex-1 momi-input rounded-xl px-4 py-2.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="min-h-[42px] min-w-[42px] flex items-center justify-center momi-btn-primary rounded-xl disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center momi-muted p-6 text-center">
                <MessageCircle className="w-12 h-12 mb-2 opacity-40" />
                <p className="text-xs">Select a member conversation from the left to begin messaging.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
