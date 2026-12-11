import React, { useState, useEffect } from 'react';
import { Note, User, NoteComment } from '../types';
import { supabaseService } from '../services/supabaseService';
import { MomiWatermarkOverlay } from './WatermarkedMedia';
import { VerifiedBadge } from './VerifiedBadge';
import { X, Heart, Bookmark, MessageCircle, Send, Share2, Check, Loader2, AlertCircle, Trash2, CheckCircle2 } from 'lucide-react';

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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setCurrentNote(note);
    setConfirmDelete(false);
    setStatusNotice(null);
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

  const canDelete = Boolean(
    currentUser &&
      (currentUser.isAdmin ||
        currentUser.id === currentNote.userId ||
        currentNote.id.startsWith('local_') ||
        currentNote.id.startsWith('starter_'))
  );

  const handleDeletePost = async () => {
    setDeleting(true);
    setStatusNotice(null);
    try {
      await supabaseService.deleteNote(currentNote.id);
      await onRefresh?.();
      onClose();
    } catch (err: any) {
      setStatusNotice({ type: 'error', text: err?.message || 'Could not delete post.' });
      setDeleting(false);
    }
  };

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
      <div className="relative w-full max-w-5xl h-[100dvh] md:h-[88dvh] momi-modal rounded-none md:rounded-2xl flex flex-col md:flex-row overflow-hidden">
        <button
          onClick={onClose}
          aria-label="Close detail view"
          className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 w-10 h-10 rounded-xl bg-black/65 backdrop-blur-md flex items-center justify-center hover:bg-black/85 text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Left: Media Gallery (Auto Watermarked) */}
        <div className="w-full h-52 sm:h-72 md:h-full md:w-3/5 bg-black flex items-center justify-center relative overflow-hidden shrink-0">
          {currentNote.images && currentNote.images.length > 0 ? (
            <>
              <img
                src={currentNote.images[0]}
                alt={currentNote.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              <MomiWatermarkOverlay variant="media" />
            </>
          ) : currentNote.videoUrl ? (
            <>
              <video src={currentNote.videoUrl} controls autoPlay className="w-full h-full object-contain" />
              <MomiWatermarkOverlay variant="video" />
            </>
          ) : (
            <div className="w-full h-full bg-zinc-950 flex items-center justify-center momi-muted">No Media</div>
          )}
        </div>

        {/* Right: Info & Comments */}
        <div className="w-full md:w-2/5 flex-1 min-h-0 flex flex-col border-t md:border-t-0 md:border-l momi-border md:h-full">
          <div className="p-3.5 sm:p-4 border-b momi-border flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <img src={currentNote.author.avatar} alt={currentNote.author.name} className="w-10 h-10 rounded-full object-cover border momi-border-strong shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <h4 className="font-semibold text-sm momi-text truncate">{currentNote.author.name}</h4>
                  <VerifiedBadge isVerified={currentNote.author.isVerified ?? true} mode="icon" />
                </div>
                <p className="text-xs momi-muted font-mono-tabular truncate">@{currentNote.author.username}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canDelete && (
                confirmDelete ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDeletePost}
                      className="min-h-[34px] px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold rounded-xl flex items-center gap-1 disabled:opacity-50"
                    >
                      {deleting && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>Confirm Delete</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[34px] px-2.5 py-1 momi-btn-secondary text-[11px] font-semibold rounded-xl"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    title="Delete Post"
                    className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )
              )}

              {currentUser && currentUser.id !== currentNote.userId && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await supabaseService.tipCreator(currentNote.userId, 100);
                      setStatusNotice({ type: 'success', text: 'Super Thanks Tip of Rs. 1,000 PKR sent!' });
                      setTimeout(() => setStatusNotice(null), 3000);
                      await onRefresh?.();
                    } catch (err: any) {
                      setStatusNotice({ type: 'error', text: err?.message || 'Could not send tip.' });
                    }
                  }}
                  className="min-h-[36px] px-3 py-1.5 momi-btn-primary text-[11px] font-semibold rounded-xl shrink-0 whitespace-nowrap"
                >
                  Tip 1,000 PKR
                </button>
              )}
            </div>
          </div>

          {statusNotice && (
            <div
              className={`mx-3.5 mt-3 p-2.5 rounded-xl flex items-center gap-2 text-xs font-medium border ${
                statusNotice.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                  : 'bg-red-500/15 border-red-500/40 text-red-400'
              }`}
            >
              {statusNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusNotice.text}</span>
            </div>
          )}

          <div className="p-3.5 sm:p-4 border-b momi-border space-y-2 overflow-y-auto max-h-40 md:max-h-48 shrink-0">
            <h3 className="font-display font-bold text-base leading-snug momi-text break-words">{currentNote.title}</h3>
            <p className="text-xs momi-muted leading-relaxed break-words">{currentNote.content}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {currentNote.tags?.map((tag, idx) => (
                <span key={idx} className="text-xs momi-gold font-medium break-all">{tag}</span>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 p-3.5 sm:p-4 overflow-y-auto space-y-4">
            <h5 className="text-[10px] font-semibold momi-gold uppercase tracking-[0.2em]">Replies ({comments.length})</h5>
            {loadingComments ? (
              <div className="flex items-center justify-center py-6 momi-muted text-xs gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading replies...
              </div>
            ) : comments.length === 0 ? (
              <p className="text-xs momi-muted py-4 text-center">No replies yet. Start the discussion below.</p>
            ) : (
              comments.map(c => (
                <div key={c.id} className="flex items-start gap-3 min-w-0">
                  <img src={c.avatar} alt={c.name} className="w-8 h-8 rounded-full object-cover shrink-0" />
                  <div className="flex-1 min-w-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold momi-text truncate">{c.name}</span>
                      <span className="text-[10px] momi-muted font-mono-tabular shrink-0">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="momi-muted mt-1 break-words">{c.text}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-4 border-t momi-border momi-surface-elevated space-y-3">
            <div className="flex items-center justify-between px-2 relative">
              <button
                onClick={handleLike}
                className="flex items-center gap-1.5 text-sm font-semibold momi-text hover:opacity-80 transition-opacity"
              >
                <Heart className={`w-5 h-5 ${currentNote.isLiked ? 'fill-[#e11d48] text-[#e11d48]' : ''}`} />
                <span className="font-mono-tabular">{currentNote.likes}</span>
              </button>

              <button
                onClick={handleSave}
                className="flex items-center gap-1.5 text-sm font-semibold momi-text hover:opacity-80 transition-opacity"
              >
                <Bookmark className={`w-5 h-5 ${currentNote.isSaved ? 'fill-amber-400 text-amber-400' : ''}`} />
                <span className="font-mono-tabular">{currentNote.saves}</span>
              </button>

              <button className="flex items-center gap-1.5 text-sm font-semibold momi-muted">
                <MessageCircle className="w-5 h-5" />
                <span className="font-mono-tabular">{comments.length}</span>
              </button>

              <button
                onClick={handleShare}
                className="p-2 rounded-xl momi-btn-secondary flex items-center gap-1 relative"
                title="Share Note"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
                {copied && (
                  <span className="absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-emerald-700 text-white text-[10px] rounded shadow whitespace-nowrap">
                    Copied
                  </span>
                )}
              </button>
            </div>

            {commentError && (
              <div className="p-2.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs">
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
                  placeholder="Write a reply..."
                  className="flex-1 momi-input rounded-xl px-4 py-2.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={submittingComment}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center momi-btn-primary rounded-xl disabled:opacity-50"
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
