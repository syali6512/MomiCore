import React, { useState, useEffect } from 'react';
import { User, Note, Transaction } from '../types';
import { supabaseService } from '../services/supabaseService';
import { PWAInstallButton } from './PWAInstallButton';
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
      <div className="w-full max-w-3xl mx-auto px-4 pb-24 pt-6 text-white">
        <div className="mb-6">
          <PWAInstallButton />
        </div>
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-10 text-center space-y-4">
          <h3 className="text-lg font-bold">Sign in to view your Profile & Transactions</h3>
          <p className="text-xs text-zinc-400">Your profile, balance, notes, and transaction logs are stored privately in Supabase.</p>
          <button
            onClick={onRequireAuth}
            className="px-6 py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl"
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
      setSuccessMsg('Profile updated in Supabase!');
      setTimeout(() => setSuccessMsg(''), 2000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 pb-24 pt-2 text-white">
      <div className="mb-6">
        <PWAInstallButton />
      </div>

      {/* Profile Header Card */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 md:p-8 mb-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-[#FF2442]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row items-center gap-6 relative z-10">
          <img
            src={currentUser.avatar}
            alt={currentUser.name}
            className="w-24 h-24 md:w-32 md:h-32 rounded-full object-cover border-2 border-[#FF2442] shadow-xl"
          />

          <div className="flex-1 text-center md:text-left">
            <div className="flex flex-col md:flex-row md:items-center gap-3 mb-2">
              <h2 className="text-xl md:text-2xl font-black">{currentUser.name}</h2>
              <span className="text-xs px-3 py-1 bg-zinc-800 rounded-full text-zinc-300 w-fit mx-auto md:mx-0">
                @{currentUser.username} {currentUser.isAdmin && '• 🛡️ Admin'}
              </span>
            </div>

            <p className="text-xs text-zinc-300 max-w-md mb-4 leading-relaxed">{currentUser.bio}</p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 sm:gap-6 text-xs text-zinc-400 mb-4">
              <div>
                <strong className="text-white">{currentUser.followingCount}</strong> Following
              </div>
              <div>
                <strong className="text-white">{currentUser.followersCount}</strong> Followers
              </div>
              <div>
                <strong className="text-white">{currentUser.likesCount}</strong> Likes
              </div>
              <div className="bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-xl text-left">
                <span className="text-[10px] text-zinc-400 block uppercase font-medium">Balance</span>
                <strong className="text-amber-400 font-bold">Rs. {(currentUser.coins * 10).toLocaleString()} PKR</strong>
                <span className="text-[10px] text-zinc-400 ml-1">({currentUser.coins} Coins)</span>
              </div>
            </div>

            <button
              onClick={() => setIsEditing(true)}
              className="px-6 py-2.5 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold text-xs rounded-xl shadow-lg shadow-[#FF2442]/30 transition-all"
            >
              Edit Profile
            </button>
          </div>
        </div>
      </div>

      {successMsg && (
        <div className="mb-4 p-3 bg-emerald-500/20 border border-emerald-500/50 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Edit Profile Modal */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl">
            <h3 className="text-xl font-bold mb-4">Edit Profile</h3>

            {errorMsg && (
              <div className="mb-3 p-2.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-300 text-xs">
                <AlertCircle className="w-4 h-4" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Bio</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={e => setBio(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Avatar Image URL</label>
                <input
                  type="text"
                  value={avatar}
                  onChange={e => setAvatar(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="flex-1 py-3 bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-xs font-semibold rounded-xl shadow disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile Tabs (Notes / Saves / Likes / Transactions) */}
      <div className="flex items-center justify-center gap-4 sm:gap-8 mb-6 border-b border-zinc-800 pb-3 overflow-x-auto">
        <button
          onClick={() => setProfileTab('notes')}
          className={`text-xs sm:text-sm font-semibold pb-1 border-b-2 transition-colors whitespace-nowrap ${profileTab === 'notes' ? 'text-white border-[#FF2442]' : 'text-zinc-400 border-transparent hover:text-white'}`}
        >
          Notes ({myNotes.length})
        </button>
        <button
          onClick={() => setProfileTab('saves')}
          className={`text-xs sm:text-sm font-semibold pb-1 border-b-2 transition-colors whitespace-nowrap ${profileTab === 'saves' ? 'text-white border-[#FF2442]' : 'text-zinc-400 border-transparent hover:text-white'}`}
        >
          Saves ({savedNotes.length})
        </button>
        <button
          onClick={() => setProfileTab('likes')}
          className={`text-xs sm:text-sm font-semibold pb-1 border-b-2 transition-colors whitespace-nowrap ${profileTab === 'likes' ? 'text-white border-[#FF2442]' : 'text-zinc-400 border-transparent hover:text-white'}`}
        >
          Likes ({likedNotes.length})
        </button>
        <button
          onClick={() => setProfileTab('transactions')}
          className={`text-xs sm:text-sm font-semibold pb-1 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${profileTab === 'transactions' ? 'text-amber-400 border-amber-400 font-bold' : 'text-zinc-400 border-transparent hover:text-white'}`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Transactions ({userTransactions.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-zinc-400 text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF2442]" />
          <span>Loading from Supabase...</span>
        </div>
      ) : profileTab === 'transactions' ? (
        <div className="space-y-6">
          {/* Financial Overview Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <span className="text-[10px] uppercase font-bold text-zinc-400 flex items-center gap-1">
                <Coins className="w-3 h-3 text-amber-400" /> Current Wallet
              </span>
              <p className="text-base font-black text-amber-400 mt-1">Rs. {(currentUser.coins * 10).toLocaleString()} PKR</p>
              <p className="text-[10px] text-zinc-500">{currentUser.coins} Momi Coins</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <span className="text-[10px] uppercase font-bold text-zinc-400 flex items-center gap-1">
                <ArrowDownLeft className="w-3 h-3 text-emerald-400" /> Total Deposited
              </span>
              <p className="text-base font-black text-emerald-400 mt-1">+Rs. {totalDepositedPkr.toLocaleString()} PKR</p>
              <p className="text-[10px] text-zinc-500">Easypaisa Verified</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <span className="text-[10px] uppercase font-bold text-zinc-400 flex items-center gap-1">
                <Trophy className="w-3 h-3 text-amber-400" /> Game Winnings
              </span>
              <p className="text-base font-black text-amber-300 mt-1">+Rs. {totalWonPkr.toLocaleString()} PKR</p>
              <p className="text-[10px] text-zinc-500">Ludo Star & Skill Games</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <span className="text-[10px] uppercase font-bold text-zinc-400 flex items-center gap-1">
                <ArrowUpRight className="w-3 h-3 text-rose-400" /> Entry Fees Paid
              </span>
              <p className="text-base font-black text-rose-400 mt-1">-Rs. {totalFeesPkr.toLocaleString()} PKR</p>
              <p className="text-[10px] text-zinc-500">Ludo Star 20 Rs Rooms</p>
            </div>
          </div>

          {/* Transaction Filter Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            <span className="text-xs text-zinc-400 flex items-center gap-1 mr-1">
              <Filter className="w-3 h-3" /> Filter:
            </span>
            {[
              { id: 'all', label: `All (${userTransactions.length})` },
              { id: 'deposit', label: `Deposits (${userTransactions.filter(t => t.type === 'deposit').length})` },
              { id: 'game_win', label: `Winnings (${userTransactions.filter(t => t.type === 'game_win').length})` },
              { id: 'game_fee', label: `Match Fees (${userTransactions.filter(t => t.type === 'game_fee').length})` },
              { id: 'admin_grant', label: `Admin Grants (${userTransactions.filter(t => t.type === 'admin_grant').length})` },
              { id: 'market_purchase', label: `Purchases (${userTransactions.filter(t => t.type === 'market_purchase').length})` },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setTxFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  txFilter === f.id
                    ? 'bg-amber-400 text-zinc-950 shadow-md font-bold'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Transactions Feed */}
          {filteredTransactions.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-10 text-center">
              <History className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
              <h4 className="text-sm font-bold text-zinc-300">No transactions recorded yet</h4>
              <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
                Play the 20 Rs Ludo Star match or deposit credits via Easypaisa to see your balance changes live here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTransactions.map(tx => {
                const isPositive = tx.amountCoins > 0;
                return (
                  <div
                    key={tx.id}
                    className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 transition-all rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg"
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                          tx.type === 'deposit'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : tx.type === 'game_win'
                            ? 'bg-amber-500/20 text-amber-400'
                            : tx.type === 'game_fee'
                            ? 'bg-rose-500/20 text-rose-400'
                            : tx.type === 'admin_grant'
                            ? 'bg-purple-500/20 text-purple-400'
                            : 'bg-sky-500/20 text-sky-400'
                        }`}
                      >
                        {tx.type === 'deposit' && <ArrowDownLeft className="w-5 h-5" />}
                        {tx.type === 'game_win' && <Trophy className="w-5 h-5" />}
                        {tx.type === 'game_fee' && <Coins className="w-5 h-5" />}
                        {tx.type === 'admin_grant' && <Sparkles className="w-5 h-5" />}
                        {tx.type === 'market_purchase' && <ShoppingBag className="w-5 h-5" />}
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-xs text-white">{tx.description}</h4>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                              tx.status === 'completed'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                            }`}
                          >
                            {tx.status}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 mt-1 text-[11px] text-zinc-400">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-zinc-500" />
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

                    <div className="text-right sm:pl-4 sm:border-l sm:border-zinc-800">
                      <p className={`text-sm font-black tracking-tight ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isPositive ? '+' : ''}
                        Rs. {Math.abs(tx.amountPkr).toLocaleString()} PKR
                      </p>
                      <p className="text-[10px] text-zinc-500">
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
              className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden cursor-pointer group hover:border-zinc-700 transition-all flex flex-col"
            >
              <div className="relative h-48 bg-black">
                <img
                  src={note.images?.[0] || 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80'}
                  alt={note.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              </div>
              <div className="p-3">
                <h4 className="font-bold text-xs line-clamp-1 mb-1">{note.title}</h4>
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-[#FF2442] fill-[#FF2442]" /> {note.likes}
                  </span>
                  <span>{note.commentsCount} comments</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
