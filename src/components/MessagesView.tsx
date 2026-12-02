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
      <div className="w-full max-w-3xl mx-auto px-4 pb-24 pt-6 text-white">
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-10 text-center space-y-4">
          <MessageCircle className="w-10 h-10 text-[#FF2442] mx-auto" />
          <h3 className="text-lg font-bold">Sign in to access Messages & Notifications</h3>
          <p className="text-xs text-zinc-400">Your direct messages and notifications are protected by Supabase Row-Level Security.</p>
          <button
            onClick={onRequireAuth}
            className="px-6 py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl"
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
    <div className="w-full max-w-7xl mx-auto px-4 pb-24 pt-2 text-white">
      {/* Header Tabs */}
      <div className="flex items-center justify-between mb-6 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-6">
          <button
            onClick={() => setActiveTab('notifications')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${activeTab === 'notifications' ? 'text-white border-[#FF2442]' : 'text-zinc-400 border-transparent hover:text-white'}`}
          >
            Notifications ({notifications.filter(n => !n.read).length})
          </button>
          <button
            onClick={() => setActiveTab('dms')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${activeTab === 'dms' ? 'text-white border-[#FF2442]' : 'text-zinc-400 border-transparent hover:text-white'}`}
          >
            Direct Messages ({contacts.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-400 text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF2442]" />
          <span>Syncing messages from Supabase...</span>
        </div>
      ) : activeTab === 'notifications' ? (
        <div className="space-y-4 max-w-3xl mx-auto">
          {/* Notification Categories */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FF2442]/20 flex items-center justify-center text-[#FF2442]">
                <Heart className="w-5 h-5 fill-[#FF2442]" />
              </div>
              <div>
                <h4 className="font-bold text-xs">Likes & Saves</h4>
                <p className="text-[10px] text-zinc-400">{likesCount} unread</p>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center text-blue-400">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-xs">Followers</h4>
                <p className="text-[10px] text-zinc-400">{followsCount} unread</p>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-400">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-xs">System & Alerts</h4>
                <p className="text-[10px] text-zinc-400">{commentsCount} unread</p>
              </div>
            </div>
          </div>

          {/* Real Activity List */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Your Notifications</h4>

            {notifications.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-8">
                No notifications yet. Deposit approvals and activity alerts will appear here automatically.
              </p>
            ) : (
              notifications.map(n => (
                <div
                  key={n.id}
                  onClick={() => !n.read && handleMarkRead(n.id)}
                  className={`flex items-center justify-between p-3 bg-zinc-950 border rounded-2xl cursor-pointer transition-colors ${
                    n.read ? 'border-zinc-800 opacity-75' : 'border-[#FF2442]/40'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {n.avatar ? (
                      <img src={n.avatar} alt={n.title} className="w-10 h-10 rounded-full object-cover" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#FF2442]/20 text-[#FF2442] flex items-center justify-center">
                        <Bell className="w-4 h-4" />
                      </div>
                    )}
                    <div>
                      <h4 className="font-bold text-xs">{n.title}</h4>
                      <p className="text-[10px] text-zinc-400">{n.description}</p>
                    </div>
                  </div>
                  <span className="text-[10px] text-zinc-500">{new Date(n.time).toLocaleDateString()}</span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-5xl mx-auto h-[65vh]">
          {/* User List */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-4 overflow-y-auto space-y-2">
            <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">Chats</h4>
            {contacts.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-6">No other registered users yet.</p>
            ) : (
              contacts.map(u => (
                <div
                  key={u.id}
                  onClick={() => setSelectedChatUser(u)}
                  className={`flex items-center gap-3 p-3 rounded-2xl cursor-pointer transition-all ${
                    selectedChatUser?.id === u.id
                      ? 'bg-[#FF2442]/20 border border-[#FF2442]/50'
                      : 'bg-zinc-950 border border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <img src={u.avatar} alt={u.name} className="w-11 h-11 rounded-full object-cover" />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-xs truncate">{u.name}</h4>
                    <p className="text-[10px] text-zinc-400 truncate">@{u.username}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Active Chat Window */}
          <div className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-3xl flex flex-col overflow-hidden">
            {selectedChatUser ? (
              <>
                <div className="p-4 border-b border-zinc-800 flex items-center gap-3 bg-zinc-950">
                  <img src={selectedChatUser.avatar} alt={selectedChatUser.name} className="w-10 h-10 rounded-full object-cover" />
                  <div>
                    <h4 className="font-bold text-xs">{selectedChatUser.name}</h4>
                    <p className="text-[10px] text-zinc-400">@{selectedChatUser.username}</p>
                  </div>
                </div>

                <div className="flex-1 p-4 overflow-y-auto space-y-3">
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
                          <div className={`max-w-[70%] p-3 rounded-2xl text-xs ${isMe ? 'bg-[#FF2442] text-white' : 'bg-zinc-800 text-zinc-200'}`}>
                            <p>{m.text}</p>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {errorMsg && (
                  <div className="mx-3 mt-2 p-2.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-300 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleSendDm} className="p-3 border-t border-zinc-800 bg-zinc-950 flex items-center gap-2">
                  <input
                    type="text"
                    value={dmText}
                    onChange={e => setDmText(e.target.value)}
                    placeholder={`Message ${selectedChatUser.name}...`}
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="p-2.5 bg-[#FF2442] hover:bg-[#e01d3a] text-white rounded-xl shadow disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 p-6 text-center">
                <MessageCircle className="w-12 h-12 mb-2 text-zinc-700" />
                <p className="text-xs">Select a chat conversation from the left to start messaging.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
