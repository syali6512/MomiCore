import React, { useState, useEffect } from 'react';
import { Note, User, NoteComment } from '../types';
import { supabaseService } from '../services/supabaseService';
import { X, Heart, Bookmark, MessageCircle, Send, Share2, Check, Loader2, AlertCircle } from 'lucide-react';

interface NoteDetailModalProps {
  note: Note | null;
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onRefresh?: () => Promise<void> | void;
}

export const NoteDetailModal: React.FC<NoteDetailModalProps> = ({ note, isOpen, onClose, currentUser, onRefresh }) => {
  const [currentNote, setCurrentNote] = useState<Note | null>(note);
  const [commentText, setCommentText] = useState('');
  const [copied, setCopied] = useState(false);
  const [comments, setComments] = useState<NoteComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [commentError, setCommentError] = useState('');

  useEffect(() => {
    setCurrentNote(note);
    if (isOpen && note) {
      setLoadingComments(true);
      supabaseService
        .getNoteComments(note.id)
        .then(setComments)
        .finally(() => setLoadingComments(false));
    } else {
      setComments([]);
    }
  }, [isOpen, note]);

  if (!isOpen || !currentNote) return null;

  const handleLike = async () => {
    if (!currentUser) return;
    const res = await supabaseService.toggleLikeNote(currentNote.id);
    if (res) {
      setCurrentNote({ ...currentNote, isLiked: res.isLiked, likes: res.likes });
      await onRefresh?.();
    }
  };

  const handleSave = async () => {
    if (!currentUser) return;
    const res = await supabaseService.toggleSaveNote(currentNote.id);
    if (res) {
      setCurrentNote({ ...currentNote, isSaved: res.isSaved, saves: res.saves });
      await onRefresh?.();
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareData = {
      title: currentNote.title,
      text: currentNote.content,
      url: shareUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in iframe fallback
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !currentUser || submittingComment) return;
    setSubmittingComment(true);
    setCommentError('');
    try {
      const created = await supabaseService.addNoteComment(currentNote.id, commentText.trim());
      setComments(prev => [created, ...prev]);
      setCurrentNote({ ...currentNote, commentsCount: currentNote.commentsCount + 1 });
      setCommentText('');
      await onRefresh?.();
    } catch (err: any) {
      setCommentError(err?.message || 'Could not post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-0 md:p-6">
      <div className="relative w-full max-w-5xl h-full md:h-[88vh] bg-zinc-950 border border-zinc-800 rounded-none md:rounded-3xl flex flex-col md:flex-row overflow-hidden shadow-2xl text-white">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center hover:bg-black/80 transition-colors"
        >
          <X className="w-5 h-5 text-white" />
        </button>

        {/* Left: Media Gallery */}
        <div className="w-full md:w-3/5 bg-black flex items-center justify-center relative overflow-hidden group">
          {currentNote.images && currentNote.images.length > 0 ? (
            <img
              src={currentNote.images[0]}
              alt={currentNote.title}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : currentNote.videoUrl ? (
            <video src={currentNote.videoUrl} controls autoPlay className="w-full h-full object-contain" />
          ) : (
            <div className="w-full h-full bg-zinc-900 flex items-center justify-center text-zinc-500">No Media</div>
          )}
        </div>

        {/* Right: Info & Comments */}
        <div className="w-full md:w-2/5 flex flex-col bg-zinc-950 border-t md:border-t-0 md:border-l border-zinc-800 h-full">
          {/* Author Header */}
          <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img src={currentNote.author.avatar} alt={currentNote.author.name} className="w-10 h-10 rounded-full object-cover border border-[#FF2442]" />
              <div>
                <h4 className="font-bold text-sm">{currentNote.author.name}</h4>
                <p className="text-xs text-zinc-400">@{currentNote.author.username}</p>
              </div>
            </div>
          </div>

          {/* Title & Content */}
          <div className="p-4 border-b border-zinc-800 space-y-2 overflow-y-auto max-h-48">
            <h3 className="font-bold text-base leading-snug">{currentNote.title}</h3>
            <p className="text-sm text-zinc-300 leading-relaxed">{currentNote.content}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {currentNote.tags?.map((tag, idx) => (
                <span key={idx} className="text-xs text-[#FF2442] font-medium">{tag}</span>
              ))}
            </div>
            <p className="text-[10px] text-zinc-500 pt-1">Stored on Supabase • MoMi</p>
          </div>

          {/* Comments List */}
          <div className="flex-1 p-4 overflow-y-auto space-y-4">
            <h5 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Comments ({comments.length})</h5>
            {loadingComments ? (
              <div className="flex items-center justify-center py-6 text-zinc-500 text-xs gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading comments...
              </div>
            ) : comments.length === 0 ? (
              <p className="text-xs text-zinc-500 py-4 text-center">No comments yet. Be the first to leave one!</p>
            ) : (
              comments.map(c => (
                <div key={c.id} className="flex items-start gap-3">
                  <img src={c.avatar} alt={c.name} className="w-8 h-8 rounded-full object-cover shrink-0" />
                  <div className="flex-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zinc-200">{c.name}</span>
                      <span className="text-[10px] text-zinc-500">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-zinc-300 mt-1">{c.text}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Action Bar & Comment Input */}
          <div className="p-4 border-t border-zinc-800 bg-zinc-900/50 space-y-3">
            <div className="flex items-center justify-between px-2 relative">
              <button
                onClick={handleLike}
                className="flex items-center gap-1.5 text-sm font-semibold hover:text-[#FF2442] transition-colors"
              >
                <Heart className={`w-5 h-5 ${currentNote.isLiked ? 'fill-[#FF2442] text-[#FF2442]' : 'text-zinc-300'}`} />
                <span>{currentNote.likes}</span>
              </button>

              <button
                onClick={handleSave}
                className="flex items-center gap-1.5 text-sm font-semibold hover:text-amber-400 transition-colors"
              >
                <Bookmark className={`w-5 h-5 ${currentNote.isSaved ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'}`} />
                <span>{currentNote.saves}</span>
              </button>

              <button className="flex items-center gap-1.5 text-sm font-semibold text-zinc-300">
                <MessageCircle className="w-5 h-5" />
                <span>{comments.length}</span>
              </button>

              <button
                onClick={handleShare}
                className="p-2 hover:bg-zinc-800 rounded-full text-zinc-300 hover:text-white transition-colors flex items-center gap-1 relative"
                title="Share Note"
              >
                {copied ? <Check className="w-5 h-5 text-emerald-400" /> : <Share2 className="w-5 h-5" />}
                {copied && (
                  <span className="absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-emerald-600 text-white text-[10px] rounded-md shadow whitespace-nowrap">
                    Link Copied!
                  </span>
                )}
              </button>
            </div>

            {commentError && (
              <div className="p-2.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{commentError}</span>
              </div>
            )}

            {currentUser && (
              <form onSubmit={handleAddComment} className="flex items-center gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={e => setCommentText(e.target.value)}
                  placeholder="Leave a friendly comment..."
                  className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
                <button
                  type="submit"
                  disabled={submittingComment}
                  className="p-2.5 bg-[#FF2442] hover:bg-[#e01d3a] text-white rounded-xl shadow transition-all disabled:opacity-50"
                >
                  {submittingComment ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
