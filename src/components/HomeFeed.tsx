import React, { useState, useRef } from 'react';
import { Note, User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { PWAInstallButton } from './PWAInstallButton';
import { Heart, Search, Play, MapPin, Loader2, Sparkles, Plus } from 'lucide-react';

interface HomeFeedProps {
  notes: Note[];
  onSelectNote: (note: Note) => void;
  currentUser: User | null;
  onRefresh: () => Promise<void> | void;
  onRequireAuth?: () => void;
  onOpenCreate?: () => void;
}

export const HomeFeed: React.FC<HomeFeedProps> = ({
  notes,
  onSelectNote,
  currentUser,
  onRefresh,
  onRequireAuth,
  onOpenCreate,
}) => {
  const [subTab, setSubTab] = useState<'following' | 'explore' | 'nearby'>('explore');
  const [searchQuery, setSearchQuery] = useState('');
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);

  // Pull to refresh state
  const [isPulling, setIsPulling] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startY = useRef(0);

  const filteredNotes = notes.filter(n => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleLikeClick = async (e: React.MouseEvent, noteId: string) => {
    e.stopPropagation();
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    await supabaseService.toggleLikeNote(noteId);
    await onRefresh();
  };

  // Touch handlers for pull to refresh
  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY === 0) {
      startY.current = e.touches[0].clientY;
      setIsPulling(true);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isPulling) return;
    const currentY = e.touches[0].clientY;
    const distance = currentY - startY.current;
    if (distance > 0 && window.scrollY === 0) {
      setPullDistance(Math.min(distance * 0.5, 110));
    }
  };

  const handleTouchEnd = async () => {
    if (!isPulling) return;
    if (pullDistance > 55) {
      setIsRefreshing(true);
      await onRefresh();
      setIsRefreshing(false);
      setPullDistance(0);
      setIsPulling(false);
    } else {
      setPullDistance(0);
      setIsPulling(false);
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="w-full max-w-7xl mx-auto px-4 pb-24 pt-2 relative"
    >
      {/* Prominent Pull-to-Refresh Visual Spinner & Progress Indicator */}
      {(pullDistance > 0 || isRefreshing) && (
        <div
          style={{ height: `${isRefreshing ? 70 : Math.max(pullDistance, 20)}px` }}
          className="flex flex-col items-center justify-center overflow-hidden transition-all duration-300 bg-zinc-900/80 border border-zinc-800 rounded-2xl mb-4 shadow-lg backdrop-blur-md"
        >
          <div className="flex items-center gap-3 text-[#FF2442]">
            <div className="p-2 bg-[#FF2442]/10 rounded-full">
              <Loader2 className="w-6 h-6 animate-spin text-[#FF2442]" />
            </div>
            <div className="flex flex-col text-left">
              <span className="text-xs font-bold text-white">
                {isRefreshing ? 'Reloading Latest Feed...' : pullDistance > 55 ? 'Release to Reload Feed' : 'Pull down further to reload'}
              </span>
              <span className="text-[10px] text-zinc-400">
                {isRefreshing ? 'Syncing with Supabase...' : `${Math.round((pullDistance / 55) * 100)}% progress`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 1-Tap Install Button on Home Screen Top */}
      <div className="mb-4">
        <PWAInstallButton />
      </div>

      {/* Top Header Tabs & Search Bar */}
      <div className="flex items-center justify-between mb-4 gap-4">
        <div className="flex items-center gap-6">
          <button
            onClick={() => setSubTab('following')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${subTab === 'following' ? 'border-[#FF2442]' : 'border-transparent text-zinc-400 hover:opacity-80'}`}
          >
            Following
          </button>
          <button
            onClick={() => setSubTab('explore')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${subTab === 'explore' ? 'border-[#FF2442]' : 'border-transparent text-zinc-400 hover:opacity-80'}`}
          >
            Explore
          </button>
          <button
            onClick={() => setSubTab('nearby')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${subTab === 'nearby' ? 'border-[#FF2442]' : 'border-transparent text-zinc-400 hover:opacity-80'}`}
          >
            Nearby
          </button>
        </div>

        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search Momi notes & tags..."
            className="w-full bg-zinc-900/40 border border-zinc-800 rounded-full pl-10 pr-4 py-2 text-xs focus:outline-none focus:border-[#FF2442]"
          />
        </div>
      </div>

      {subTab === 'nearby' && (
        <div className="mb-4 p-3 bg-zinc-900/50 border border-zinc-800 rounded-2xl flex items-center gap-3 text-xs">
          <MapPin className="w-4 h-4 text-[#FF2442] shrink-0" />
          <span>Showing your saved notes synced from Supabase.</span>
        </div>
      )}

      {!currentUser ? (
        <div className="bg-zinc-900/70 border border-zinc-800 rounded-3xl p-10 text-center space-y-4">
          <Sparkles className="w-10 h-10 text-[#FF2442] mx-auto" />
          <h3 className="text-lg font-bold text-white">Sign in to view your MoMi Feed</h3>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            Row-Level Security is enabled on Supabase so your notes, wallet balance, messages, and transactions remain private to your account.
          </p>
          <button
            onClick={onRequireAuth}
            className="px-6 py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl shadow-lg shadow-[#FF2442]/30"
          >
            Sign In / Create Account
          </button>
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="bg-zinc-900/70 border border-zinc-800 rounded-3xl p-10 text-center space-y-4">
          <Sparkles className="w-10 h-10 text-amber-400 mx-auto" />
          <h3 className="text-lg font-bold text-white">No notes yet</h3>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            {searchQuery
              ? 'No notes matched your search query.'
              : 'Create your first note to see it stored live in your Supabase database.'}
          </p>
          {!searchQuery && onOpenCreate && (
            <button
              onClick={onOpenCreate}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl shadow-lg"
            >
              <Plus className="w-4 h-4" />
              Create Your First Note
            </button>
          )}
        </div>
      ) : (
        /* 2-Column Masonry Grid */
        <div className="grid grid-cols-2 gap-3 md:gap-4">
          {filteredNotes.map((note, index) => {
            const isTall = index % 3 === 0;
            const isVideo = Boolean(note.videoUrl);

            return (
              <div
                key={note.id}
                onClick={() => onSelectNote(note)}
                className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl overflow-hidden cursor-pointer hover:border-zinc-700 transition-all group flex flex-col shadow-sm"
              >
                <div className={`relative w-full ${isTall ? 'h-72 md:h-96' : 'h-48 md:h-64'} bg-black overflow-hidden`}>
                  {isVideo && playingVideoId === note.id ? (
                    <video
                      src={note.videoUrl}
                      autoPlay
                      controls
                      className="w-full h-full object-cover"
                      onEnded={() => setPlayingVideoId(null)}
                    />
                  ) : (
                    <>
                      <img
                        src={note.images?.[0] || 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80'}
                        alt={note.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        referrerPolicy="no-referrer"
                      />
                      {isVideo && (
                        <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                          <button
                            onClick={e => {
                              e.stopPropagation();
                              setPlayingVideoId(note.id);
                            }}
                            className="w-12 h-12 rounded-full bg-[#FF2442] text-white flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
                          >
                            <Play className="w-5 h-5 fill-white ml-0.5" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="p-3 flex flex-col justify-between flex-1">
                  <h4 className="font-bold text-xs md:text-sm line-clamp-2 mb-2 leading-snug">
                    {note.title}
                  </h4>

                  <div className="flex items-center justify-between pt-2 border-t border-zinc-800/60 mt-auto">
                    <div className="flex items-center gap-2">
                      <img src={note.author.avatar} alt={note.author.name} className="w-5 h-5 rounded-full object-cover" />
                      <span className="text-[11px] opacity-80 truncate max-w-[90px] md:max-w-[120px]">{note.author.name}</span>
                    </div>

                    <button
                      onClick={e => handleLikeClick(e, note.id)}
                      className="flex items-center gap-1 text-xs opacity-80 hover:text-[#FF2442] transition-colors"
                    >
                      <Heart className={`w-4 h-4 ${note.isLiked ? 'fill-[#FF2442] text-[#FF2442]' : ''}`} />
                      <span className="tabular-nums font-medium">{note.likes}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
