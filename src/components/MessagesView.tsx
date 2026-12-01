import React, { useState } from 'react';
import { User, Message } from '../types';
import { pbService } from '../services/pocketbase';
import { Heart, UserPlus, MessageCircle, Send, Sparkles, Bell } from 'lucide-react';

interface MessagesViewProps {
  currentUser: User;
}

export const MessagesView: React.FC<MessagesViewProps> = ({ currentUser }) => {
  const [activeTab, setActiveTab] = useState<'notifications' | 'dms'>('notifications');
  const [selectedChatUser, setSelectedChatUser] = useState<User | null>(null);
  const [dmText, setDmText] = useState('');
  const [messages, setMessages] = useState<Message[]>(pbService.getMessages());

  const users = pbService.getUsers().filter(u => u.id !== currentUser.id);

  const handleSendDm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dmText.trim() || !selectedChatUser) return;
    pbService.sendMessage(selectedChatUser.id, dmText.trim());
    setMessages([...pbService.getMessages()]);
    setDmText('');
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 pb-24 pt-2 text-white">
      
      {/* Header Tabs */}
      <div className="flex items-center justify-between mb-6 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-6">
          <button
            onClick={() => setActiveTab('notifications')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${activeTab === 'notifications' ? 'text-white border-[#FF2442]' : 'text-zinc-400 border-transparent hover:text-white'}`}
          >
            Notifications
          </button>
          <button
            onClick={() => setActiveTab('dms')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${activeTab === 'dms' ? 'text-white border-[#FF2442]' : 'text-zinc-400 border-transparent hover:text-white'}`}
          >
            Direct Messages (DMs)
          </button>
        </div>
      </div>

      {activeTab === 'notifications' && (
        <div className="space-y-4 max-w-3xl mx-auto">
          {/* Quick Notification Categories */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center gap-3 cursor-pointer hover:border-[#FF2442] transition-all">
              <div className="w-10 h-10 rounded-xl bg-[#FF2442]/20 flex items-center justify-center text-[#FF2442]">
                <Heart className="w-5 h-5 fill-[#FF2442]" />
              </div>
              <div>
                <h4 className="font-bold text-xs">Likes & Saves</h4>
                <p className="text-[10px] text-zinc-400">34 new today</p>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center gap-3 cursor-pointer hover:border-[#FF2442] transition-all">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center text-blue-400">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-xs">New Followers</h4>
                <p className="text-[10px] text-zinc-400">12 new today</p>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center gap-3 cursor-pointer hover:border-[#FF2442] transition-all">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-400">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-xs">Comments & @</h4>
                <p className="text-[10px] text-zinc-400">8 new today</p>
              </div>
            </div>
          </div>

          {/* Activity List */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Recent Activity</h4>
            
            <div className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-800 rounded-2xl">
              <div className="flex items-center gap-3">
                <img src="https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80" alt="Chloe" className="w-10 h-10 rounded-full object-cover" />
                <div>
                  <h4 className="font-bold text-xs">Chloe 🖤 liked your note</h4>
                  <p className="text-[10px] text-zinc-400">Dark Aesthetic Outfit Inspiration</p>
                </div>
              </div>
              <span className="text-[10px] text-zinc-500">10m ago</span>
            </div>

            <div className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-800 rounded-2xl">
              <div className="flex items-center gap-3">
                <img src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80" alt="Neo" className="w-10 h-10 rounded-full object-cover" />
                <div>
                  <h4 className="font-bold text-xs">Neo / Cyberpunk started following you</h4>
                  <p className="text-[10px] text-zinc-400">Developer & Tech Enthusiast</p>
                </div>
              </div>
              <span className="text-[10px] text-zinc-500">2h ago</span>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'dms' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-5xl mx-auto h-[65vh]">
          
          {/* User List */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-4 overflow-y-auto space-y-2">
            <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">Chats</h4>
            {users.map(u => (
              <div
                key={u.id}
                onClick={() => setSelectedChatUser(u)}
                className={`flex items-center gap-3 p-3 rounded-2xl cursor-pointer transition-all ${selectedChatUser?.id === u.id ? 'bg-[#FF2442]/20 border border-[#FF2442]/50' : 'bg-zinc-950 border border-zinc-800 hover:border-zinc-700'}`}
              >
                <img src={u.avatar} alt={u.name} className="w-11 h-11 rounded-full object-cover" />
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-xs truncate">{u.name}</h4>
                  <p className="text-[10px] text-zinc-400 truncate">@{u.username}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Active Chat Window */}
          <div className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-3xl flex flex-col overflow-hidden">
            {selectedChatUser ? (
              <>
                <div className="p-4 border-b border-zinc-800 flex items-center gap-3 bg-zinc-950">
                  <img src={selectedChatUser.avatar} alt={selectedChatUser.name} className="w-10 h-10 rounded-full object-cover" />
                  <div>
                    <h4 className="font-bold text-xs">{selectedChatUser.name}</h4>
                    <p className="text-[10px] text-zinc-400">Online on Momi</p>
                  </div>
                </div>

                <div className="flex-1 p-4 overflow-y-auto space-y-3">
                  {messages
                    .filter(m => (m.senderId === currentUser.id && m.receiverId === selectedChatUser.id) || (m.senderId === selectedChatUser.id && m.receiverId === currentUser.id))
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

                <form onSubmit={handleSendDm} className="p-3 border-t border-zinc-800 bg-zinc-950 flex items-center gap-2">
                  <input
                    type="text"
                    value={dmText}
                    onChange={e => setDmText(e.target.value)}
                    placeholder={`Message ${selectedChatUser.name}...`}
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                  />
                  <button type="submit" className="p-2.5 bg-[#FF2442] hover:bg-[#e01d3a] text-white rounded-xl shadow">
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
