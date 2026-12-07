import React, { useState, useEffect } from 'react';
import { User, Note, Transaction } from '../types';
import { supabaseService } from '../services/supabaseService';
import {
  Heart,
  CheckCircle2,
  History,
  ArrowDownLeft,
  ArrowUpRight,
  Trophy,
  Coins,
  Sparkles,
  ShoppingBag,
  Clock,
  Filter,
  Loader2,
  AlertCircle,
} from 'lucide-react';

interface ProfileViewProps {
  currentUser: User | null;
  onUpdateUser: (user: User) => void;
  onSelectNote: (note: Note) => void;
  onRequireAuth?: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  onUpdateUser,
  onSelectNote,
  onRequireAuth,
}) => {
  const [profileTab, setProfileTab] = useState<'notes' | 'saves' | 'likes' | 'transactions'>('notes');
  const [txFilter, setTxFilter] = useState<'all' | 'deposit' | 'game_win' | 'game_fee' | 'admin_grant' | 'market_purchase'>('all');
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(currentUser?.name || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [avatar, setAvatar] = useState(currentUser?.avatar || '');
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [userTransactions, setUserTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setName(currentUser?.name || '');
    setBio(currentUser?.bio || '');
    setAvatar(currentUser?.avatar || '');
  }, [currentUser]);

  useEffect(() => {
    const loadProfileData = async () => {
      if (!currentUser) {
        setAllNotes([]);
        setUserTransactions([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [notesData, txData] = await Promise.all([
          supabaseService.getNotes(),
          supabaseService.getTransactions(currentUser.id),
        ]);
        setAllNotes(notesData);
        setUserTransactions(txData);
      } finally {
        setLoading(false);
      }
    };
    loadProfileData();
  }, [currentUser?.id, profileTab]);

  if (!currentUser) {
    return (
      <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 pb-24 pt-6 overflow-x-clip">
        <div className="momi-hero rounded-2xl p-6 sm:p-10 text-center space-y-4">
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold">Member Sanctuary</p>
          <h3 className="font-display text-xl font-bold momi-text">Sign in to view Profile &amp; Financial Ledger</h3>
          <p className="text-xs momi-muted max-w-md mx-auto leading-relaxed">
            Your creator dossier, wallet balance, saved notes, and private transaction history are secured in Supabase.
          </p>
          <button
            onClick={onRequireAuth}
            className="min-h-[44px] px-6 py-3 momi-btn-primary text-xs font-semibold tracking-wide rounded-xl"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  const myNotes = allNotes.filter(n => n.userId === currentUser.id);
  const savedNotes = allNotes.filter(n => n.isSaved);
  const likedNotes = allNotes.filter(n => n.isLiked);

  const filteredTransactions = userTransactions.filter(tx => {
    if (txFilter === 'all') return true;
    return tx.type === txFilter;
  });

  const totalDepositedPkr = userTransactions
    .filter(t => t.type === 'deposit' && t.status === 'completed')
    .reduce((sum, t) => sum + Math.abs(t.amountPkr), 0);

  const totalWonPkr = userTransactions
    .filter(t => t.type === 'game_win' && t.status === 'completed')
    .reduce((sum, t) => sum + Math.abs(t.amountPkr), 0);

  const totalFeesPkr = userTransactions
    .filter(t => t.type === 'game_fee' && t.status === 'completed')
    .reduce((sum, t) => sum + Math.abs(t.amountPkr), 0);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    try {
      const updated = await supabaseService.updateProfile(currentUser.id, { name, bio, avatar });
      onUpdateUser(updated);
      setIsEditing(false);
      setSuccessMsg('Profile updated in Supabase.');
      setTimeout(() => setSuccessMsg(''), 2000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-3 sm:px-4 pb-24 pt-3 sm:pt-4 space-y-5 sm:space-y-6 overflow-x-clip">
      {/* Formal Profile Header Dossier */}
      <div className="momi-hero rounded-2xl p-6 md:p-8 relative overflow-hidden">
        <div className="flex flex-col md:flex-row items-center gap-6 relative z-10">
          <img
            src={currentUser.avatar}
            alt={currentUser.name}
            className="w-24 h-24 md:w-28 md:h-28 rounded-2xl object-cover border-2 momi-border-strong shadow-xl shrink-0"
          />

          <div className="flex-1 text-center md:text-left min-w-0">
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mb-1.5">
                <h2 className="font-display text-xl md:text-2xl font-bold tracking-wide momi-text">{currentUser.name}</h2>
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500/20 to-emerald-500/20 border border-amber-500/50 text-amber-300 text-[11px] font-bold shadow-sm">
                  <span className="w-3.5 h-3.5 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center text-[9px] font-black">✓</span>
                  <span>{currentUser.badgeTitle || (currentUser.isAdmin ? 'Platform Master' : currentUser.isVerified ? 'Verified Creator' : 'Momi Creator')}</span>
                </div>
              </div>
              <span className="text-xs momi-gold font-mono-tabular">
                @{currentUser.username}
              </span>

            <p className="text-xs momi-muted max-w-lg mb-4 leading-relaxed">{currentUser.bio}</p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-5 text-xs momi-muted mb-5">
              <div>
                <strong className="momi-text font-mono-tabular">{currentUser.followingCount}</strong> Following
              </div>
              <div>
                <strong className="momi-text font-mono-tabular">{currentUser.followersCount}</strong> Followers
              </div>
              <div>
                <strong className="momi-text font-mono-tabular">{currentUser.likesCount}</strong> Likes
              </div>
              <div className="momi-surface-elevated px-3.5 py-1.5 rounded-xl text-left border momi-border">
                <span className="text-[10px] momi-muted block uppercase tracking-[0.16em]">Treasury Balance</span>
                <strong className="momi-gold font-bold font-mono-tabular">
                  {currentUser.isAdmin ? '∞ Unlimited Credits' : `Rs. ${(currentUser.coins * 10).toLocaleString()} PKR`}
                </strong>
                <span className="text-[10px] momi-muted ml-1.5 font-mono-tabular">
                  {currentUser.isAdmin ? '(Owner Clearance)' : `(${currentUser.coins} Coins)`}
                </span>
              </div>
            </div>

            <button
              onClick={() => setIsEditing(true)}
              className="min-h-[42px] px-6 py-2.5 momi-btn-primary font-semibold text-xs tracking-wide rounded-xl transition-all"
            >
              Edit Profile
            </button>
          </div>
        </div>
      </div>

      {successMsg && (
        <div className="p-3.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Edit Profile Modal */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <h3 className="font-display text-xl font-bold mb-4 momi-text">Edit Member Profile</h3>

            {errorMsg && (
              <div className="mb-3 p-2.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Bio</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={e => setBio(e.target.value)}
                  className="w-full momi-input rounded-xl p-3 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Avatar Image URL</label>
                <input
                  type="text"
                  value={avatar}
                  onChange={e => setAvatar(e.target.value)}
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="flex-1 min-h-[44px] py-2.5 momi-btn-secondary text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[44px] py-2.5 momi-btn-primary text-xs font-semibold rounded-xl disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile Navigation Tabs */}
      <div className="grid grid-cols-4 sm:flex sm:items-center sm:justify-center gap-1 sm:gap-10 border-b momi-border pb-3">
        <button
          onClick={() => setProfileTab('notes')}
          className={`min-h-[40px] text-[11px] sm:text-sm font-semibold pb-1 border-b-2 transition-colors truncate px-1 ${
            profileTab === 'notes' ? 'momi-text border-[var(--momi-gold)]' : 'momi-muted border-transparent hover:opacity-90'
          }`}
        >
          Notes ({myNotes.length})
        </button>
        <button
          onClick={() => setProfileTab('saves')}
          className={`min-h-[40px] text-[11px] sm:text-sm font-semibold pb-1 border-b-2 transition-colors truncate px-1 ${
            profileTab === 'saves' ? 'momi-text border-[var(--momi-gold)]' : 'momi-muted border-transparent hover:opacity-90'
          }`}
        >
          Saves ({savedNotes.length})
        </button>
        <button
          onClick={() => setProfileTab('likes')}
          className={`min-h-[40px] text-[11px] sm:text-sm font-semibold pb-1 border-b-2 transition-colors truncate px-1 ${
            profileTab === 'likes' ? 'momi-text border-[var(--momi-gold)]' : 'momi-muted border-transparent hover:opacity-90'
          }`}
        >
          Likes ({likedNotes.length})
        </button>
        <button
          onClick={() => setProfileTab('transactions')}
          className={`min-h-[40px] text-[11px] sm:text-sm font-semibold pb-1 border-b-2 transition-colors flex items-center justify-center gap-1 truncate px-1 ${
            profileTab === 'transactions' ? 'momi-gold border-[var(--momi-gold)]' : 'momi-muted border-transparent hover:opacity-90'
          }`}
        >
          <History className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span className="truncate">Ledger ({userTransactions.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 momi-muted text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin momi-gold" />
          <span>Loading dossier from Supabase...</span>
        </div>
      ) : profileTab === 'transactions' ? (
        <div className="space-y-6">
          {/* Financial Overview Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
            <div className="momi-card rounded-2xl p-3 sm:p-4 min-w-0">
              <span className="text-[10px] uppercase tracking-[0.12em] momi-muted flex items-center gap-1">
                <Coins className="w-3.5 h-3.5 momi-gold shrink-0" /> <span className="truncate">Wallet</span>
              </span>
              <p className="text-sm sm:text-base font-bold momi-gold mt-1.5 font-mono-tabular break-words">Rs. {(currentUser.coins * 10).toLocaleString()} PKR</p>
              <p className="text-[10px] momi-muted font-mono-tabular">{currentUser.coins} Coins</p>
            </div>

            <div className="momi-card rounded-2xl p-3 sm:p-4 min-w-0">
              <span className="text-[10px] uppercase tracking-[0.12em] momi-muted flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> <span className="truncate">Deposited</span>
              </span>
              <p className="text-sm sm:text-base font-bold text-emerald-400 mt-1.5 font-mono-tabular break-words">+Rs. {totalDepositedPkr.toLocaleString()} PKR</p>
              <p className="text-[10px] momi-muted">Easypaisa</p>
            </div>

            <div className="momi-card rounded-2xl p-3 sm:p-4 min-w-0">
              <span className="text-[10px] uppercase tracking-[0.12em] momi-muted flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5 momi-gold shrink-0" /> <span className="truncate">Winnings</span>
              </span>
              <p className="text-sm sm:text-base font-bold momi-gold mt-1.5 font-mono-tabular break-words">+Rs. {totalWonPkr.toLocaleString()} PKR</p>
              <p className="text-[10px] momi-muted">Arena Matches</p>
            </div>

            <div className="momi-card rounded-2xl p-3 sm:p-4 min-w-0">
              <span className="text-[10px] uppercase tracking-[0.12em] momi-muted flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-400 shrink-0" /> <span className="truncate">Entry Fees</span>
              </span>
              <p className="text-sm sm:text-base font-bold text-rose-400 mt-1.5 font-mono-tabular break-words">-Rs. {totalFeesPkr.toLocaleString()} PKR</p>
              <p className="text-[10px] momi-muted">Paid Rooms</p>
            </div>
          </div>

          {/* Transaction Filter Controls */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            <span className="text-xs momi-muted flex items-center gap-1 mr-1 shrink-0">
              <Filter className="w-3.5 h-3.5" /> Filter:
            </span>
            {[
              { id: 'all', label: `All (${userTransactions.length})` },
              { id: 'deposit', label: `Deposits (${userTransactions.filter(t => t.type === 'deposit').length})` },
              { id: 'game_win', label: `Winnings (${userTransactions.filter(t => t.type === 'game_win').length})` },
              { id: 'game_fee', label: `Fees (${userTransactions.filter(t => t.type === 'game_fee').length})` },
              { id: 'admin_grant', label: `Grants (${userTransactions.filter(t => t.type === 'admin_grant').length})` },
              { id: 'market_purchase', label: `Purchases (${userTransactions.filter(t => t.type === 'market_purchase').length})` },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setTxFilter(f.id as any)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  txFilter === f.id ? 'momi-btn-primary' : 'momi-btn-secondary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Transactions Ledger */}
          {filteredTransactions.length === 0 ? (
            <div className="momi-card rounded-2xl p-10 text-center">
              <History className="w-10 h-10 momi-muted mx-auto mb-3 opacity-60" />
              <h4 className="text-sm font-semibold momi-text">No transactions recorded yet</h4>
              <p className="text-xs momi-muted mt-1 max-w-sm mx-auto">
                Enter a Ludo Star room or submit an Easypaisa deposit to view live ledger updates here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTransactions.map(tx => {
                const isPositive = tx.amountCoins > 0;
                return (
                  <div
                    key={tx.id}
                    className="momi-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          tx.type === 'deposit'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : tx.type === 'game_win'
                            ? 'bg-amber-500/15 text-amber-400'
                            : tx.type === 'game_fee'
                            ? 'bg-rose-500/15 text-rose-400'
                            : tx.type === 'admin_grant'
                            ? 'bg-purple-500/15 text-purple-400'
                            : 'bg-sky-500/15 text-sky-400'
                        }`}
                      >
                        {tx.type === 'deposit' && <ArrowDownLeft className="w-4 h-4" />}
                        {tx.type === 'game_win' && <Trophy className="w-4 h-4" />}
                        {tx.type === 'game_fee' && <Coins className="w-4 h-4" />}
                        {tx.type === 'admin_grant' && <Sparkles className="w-4 h-4" />}
                        {tx.type === 'market_purchase' && <ShoppingBag className="w-4 h-4" />}
                      </div>

                      <div>
                        <h4 className="font-semibold text-xs momi-text">{tx.description}</h4>
                        <div className="flex items-center gap-2 mt-1 text-[11px] momi-muted">
                          <span className="uppercase tracking-wider text-[10px] font-semibold momi-gold">
                            {tx.status}
                          </span>
                          <span>·</span>
                          <span className="flex items-center gap-1 font-mono-tabular">
                            <Clock className="w-3 h-3" />
                            {new Date(tx.createdAt).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right sm:pl-4 sm:border-l momi-border font-mono-tabular">
                      <p className={`text-sm font-bold ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isPositive ? '+' : ''}
                        Rs. {Math.abs(tx.amountPkr).toLocaleString()} PKR
                      </p>
                      <p className="text-[10px] momi-muted">
                        {isPositive ? '+' : ''}
                        {tx.amountCoins} Coins
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {(profileTab === 'notes' ? myNotes : profileTab === 'saves' ? savedNotes : likedNotes).map(note => (
            <div
              key={note.id}
              onClick={() => onSelectNote(note)}
              className="momi-card rounded-2xl overflow-hidden cursor-pointer group hover:border-[var(--momi-gold)] transition-all flex flex-col"
            >
              <div className="relative h-48 bg-black overflow-hidden">
                <img
                  src={note.images?.[0] || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg'}
                  alt={note.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                />
              </div>
              <div className="p-3.5">
                <h4 className="font-semibold text-xs line-clamp-1 mb-1.5 momi-text">{note.title}</h4>
                <div className="flex items-center justify-between text-[11px] momi-muted font-mono-tabular">
                  <span className="flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-[#e11d48] fill-[#e11d48]" /> {note.likes}
                  </span>
                  <span>{note.commentsCount} replies</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
