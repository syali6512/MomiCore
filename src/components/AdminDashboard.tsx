import React, { useState, useEffect } from 'react';
import { User, LongVideo, Transaction, EasypaisaDeposit, Note } from '../types';
import { supabaseService } from '../services/supabaseService';
import { FEATURES } from '../config/features';
import { SHOWCASE_PROFILES, ShowcasePersona } from '../data/showcaseProfiles';
import { VerifiedBadge } from './VerifiedBadge';
import { CountdownBanner } from './CountdownBanner';
import { LiveVisitorsWidget } from './LiveVisitorsWidget';
import { CreatorAnalyticsPanel } from './CreatorAnalyticsPanel';
import {
  ShieldAlert,
  CheckCircle,
  XCircle,
  RefreshCw,
  Sparkles,
  History,
  ArrowDownLeft,
  Trophy,
  Coins,
  Search,
  Clock,
  ShoppingBag,
  AlertCircle,
  Loader2,
  Send,
  Users,
  Pencil,
  X,
  BadgeCheck,
  Lock,
  Trash2,
  Timer,
  FileText,
  BarChart3,
} from 'lucide-react';

interface AdminDashboardProps {
  currentUser: User | null;
  onRefresh: () => Promise<void> | void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ currentUser, onRefresh }) => {
  const [adminTab, setAdminTab] = useState<'audit_log' | 'visitors' | 'analytics' | 'deposits' | 'credits' | 'videos' | 'notes' | 'countdown' | 'users' | 'showcase'>('audit_log');
  const [seedingAll, setSeedingAll] = useState(false);
  const [bulkInserting, setBulkInserting] = useState(false);
  const [longVideos, setLongVideos] = useState<LongVideo[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [deposits, setDeposits] = useState<EasypaisaDeposit[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteVideoId, setConfirmDeleteVideoId] = useState<string | null>(null);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  // Transaction filter & search
  const [auditFilter, setAuditFilter] = useState<'all' | 'deposit' | 'admin_grant' | 'market_purchase'>('all');
  const [auditSearch, setAuditSearch] = useState('');

  // Credit Injector form
  const [targetUserId, setTargetUserId] = useState('');
  const [creditAmount, setCreditAmount] = useState(1000);

  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'verified' | 'unverified'>('all');

  const [personas, setPersonas] = useState<ShowcasePersona[]>(() => {
    try {
      const saved = localStorage.getItem('momicore_showcase_overrides');
      if (saved) return JSON.parse(saved);
    } catch {}
    return SHOWCASE_PROFILES;
  });
  const [editingPersona, setEditingPersona] = useState<ShowcasePersona | null>(null);

  const handleSavePersona = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPersona) return;
    const updated = personas.map(p => p.id === editingPersona.id ? editingPersona : p);
    setPersonas(updated);
    try {
      localStorage.setItem('momicore_showcase_overrides', JSON.stringify(updated));
    } catch {}
    setEditingPersona(null);
    setSuccessMsg(`Successfully updated persona @${editingPersona.username}`);
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  const refreshAll = async () => {
    if (!currentUser?.isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [vids, allUsers, deps, txs, notesList] = await Promise.all([
        supabaseService.getLongVideos(),
        supabaseService.getAllUsersAdmin(),
        supabaseService.getDeposits(),
        supabaseService.getTransactions(),
        supabaseService.getNotes(),
      ]);
      setLongVideos(vids);
      setUsers(allUsers);
      setDeposits(deps);
      setTransactions(txs);
      setAllNotes(notesList);
      await onRefresh();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAll();
  }, [currentUser?.id, currentUser?.isAdmin]);

  if (!currentUser || !currentUser.isAdmin) {
    return (
      <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 pb-24 pt-6 overflow-x-clip">
        <div className="momi-hero rounded-2xl p-6 sm:p-10 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
          <h3 className="font-display text-lg font-bold momi-text">Executive Clearance Required</h3>
          <p className="text-xs momi-muted break-words">
            This console is restricted to accounts with <code className="momi-gold font-mono break-all">is_admin = true</code> in Supabase.
          </p>
        </div>
      </div>
    );
  }

  const showSuccess = (msg: string) => {
    setErrorMsg('');
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 2500);
  };

  const handleApproveDeposit = async (depId: string) => {
    try {
      await supabaseService.adminApproveDeposit(depId);
      await refreshAll();
      showSuccess('Easypaisa deposit approved and credits added to user wallet.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to approve deposit.');
    }
  };

  const handleRejectDeposit = async (depId: string) => {
    try {
      await supabaseService.adminRejectDeposit(depId);
      await refreshAll();
      showSuccess('Easypaisa deposit marked as rejected.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reject deposit.');
    }
  };

  const handleAddCreditsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserId.trim()) return;
    try {
      await supabaseService.adminAddUnlimitedCredits(targetUserId.trim(), Number(creditAmount));
      await refreshAll();
      showSuccess(`Successfully added ${creditAmount} coins to ${targetUserId}.`);
      setTargetUserId('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to add credits.');
    }
  };

  const handleApproveVideo = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await supabaseService.updateLongVideoStatus(id, status);
      await refreshAll();
      showSuccess(`Long video ${status} successfully.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update video status.');
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    setDeletingVideoId(videoId);
    try {
      await supabaseService.deleteLongVideo(videoId);
      setConfirmDeleteVideoId(null);
      await refreshAll();
      showSuccess('Long video deleted permanently.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete video.');
    } finally {
      setDeletingVideoId(null);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    setDeletingNoteId(noteId);
    try {
      await supabaseService.deleteNote(noteId);
      setConfirmDeleteNoteId(null);
      await refreshAll();
      showSuccess('Post deleted permanently.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete post.');
    } finally {
      setDeletingNoteId(null);
    }
  };

  const handleBanUser = async (userId: string, isBanned: boolean) => {
    try {
      await supabaseService.banUser(userId, isBanned);
      await refreshAll();
      showSuccess(isBanned ? 'User banned.' : 'User unbanned.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update user status.');
    }
  };

  const handleToggleAdmin = async (userId: string, isAdmin: boolean) => {
    try {
      await supabaseService.setAdminRole(userId, isAdmin);
      await refreshAll();
      showSuccess(isAdmin ? 'Admin role granted.' : 'Admin role revoked.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update role.');
    }
  };

  const handleToggleVerified = async (userId: string, isVerified: boolean, badgeTitle?: string) => {
    try {
      await supabaseService.setVerifiedStatus(userId, isVerified, badgeTitle);
      await refreshAll();
      showSuccess(
        isVerified
          ? 'Verified Creator Badge granted — Private Chat is now unlocked for this creator!'
          : 'Verified Creator Badge revoked — Private Chat access locked.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update verified badge status.');
    }
  };

  const handleTogglePersonaVerified = (personaId: string) => {
    const updated = personas.map(p =>
      p.id === personaId ? { ...p, isVerified: !(p.isVerified ?? true) } : p
    );
    setPersonas(updated);
    try {
      localStorage.setItem('momicore_showcase_overrides', JSON.stringify(updated));
    } catch {}
    showSuccess('Updated showcase persona Verified Badge status.');
  };

  const handleSeedSingle = async (persona: ShowcasePersona) => {
    try {
      await supabaseService.seedShowcaseNote(persona);
      await refreshAll();
      showSuccess(`Published showcase dispatch as @${persona.username} to feed!`);
    } catch (err: any) {
      setErrorMsg(err?.message || `Failed to seed note for @${persona.username}.`);
    }
  };

  const handleSeedAll = async () => {
    setSeedingAll(true);
    try {
      for (const p of personas) {
        await supabaseService.seedShowcaseNote(p);
      }
      await refreshAll();
      showSuccess(`Successfully published all ${personas.length} showcase creator dispatches to the feed!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed while seeding showcase profiles.');
    } finally {
      setSeedingAll(false);
    }
  };

  const handleBulkInsertProfiles = async () => {
    setBulkInserting(true);
    try {
      const count = await supabaseService.bulkInsertCuratedProfiles(personas);
      await refreshAll();
      showSuccess(`Successfully inserted ${count} curated creator profiles into Supabase database!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to bulk insert profiles.');
    } finally {
      setBulkInserting(false);
    }
  };

  const filteredAuditTransactions = transactions.filter(t => {
    const matchesFilter = auditFilter === 'all' || t.type === auditFilter;
    const q = auditSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (t.username || '').toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q) ||
      (t.id || '').toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  const totalDepositsApprovedPkr = transactions
    .filter(t => t.type === 'deposit' && t.status === 'completed')
    .reduce((sum, t) => sum + Math.abs(t.amountPkr), 0);



  const totalAdminGrantsCoins = transactions
    .filter(t => t.type === 'admin_grant' && t.status === 'completed')
    .reduce((sum, t) => sum + Math.abs(t.amountCoins), 0);

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 pb-24 pt-4 space-y-6 overflow-x-clip">
      {/* Header */}
      <div className="momi-hero rounded-2xl p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold flex items-center gap-2 mb-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>MomiCore Secure Administration</span>
          </p>
          <h2 className="font-display text-xl md:text-2xl font-bold tracking-wide momi-text mb-1 break-words">
            Platform Treasury &amp; Audit Ledger
          </h2>
          <p className="text-xs momi-muted">
            Audit Supabase transactions, verify Easypaisa deposits, issue credits, and moderate channels.
          </p>
        </div>

        <button
          onClick={refreshAll}
          className="min-h-[42px] px-4 py-2.5 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-4 h-4 momi-gold" /> Refresh Ledger
        </button>
      </div>

      {/* Platform Owner Master Controller Card */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-amber-500/20 border-2 border-amber-500/60 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-zinc-950 flex items-center justify-center font-bold text-xl shadow-lg shrink-0">
            👑
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-[10px] uppercase font-bold tracking-[0.2em] bg-amber-400/25 text-amber-300 border border-amber-400/40 px-2 py-0.5 rounded-md">
                Owner Clearance
              </span>
              <span className="text-xs font-mono momi-gold font-bold">
                {currentUser.email || 'syali6512@gmail.com'}
              </span>
            </div>
            <h3 className="font-display text-base font-bold momi-text">
              Platform Master Administrator &amp; Unlimited Wallet
            </h3>
            <p className="text-xs momi-muted mt-0.5">
              Current Treasury Balance:{' '}
              <strong className="text-amber-300 font-mono-tabular">
                {currentUser.coins >= 999999999 ? '∞ Unlimited' : `${currentUser.coins.toLocaleString()} Coins`}
              </strong>{' '}
              · Unlimited spending &amp; full creator bypass active.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={bulkInserting}
            onClick={handleBulkInsertProfiles}
            className="min-h-[42px] px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-zinc-950 font-bold text-xs rounded-xl shadow-lg flex items-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
          >
            {bulkInserting ? (
              <Loader2 className="w-4 h-4 animate-spin text-zinc-950" />
            ) : (
              <Users className="w-4 h-4 text-zinc-950" />
            )}
            <span>Bulk Insert 10 Profiles</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              try {
                await supabaseService.grantOwnerUnlimitedCredits(currentUser.username || 'syali6512');
                await refreshAll();
                showSuccess('Successfully refilled unlimited credits (999,999,999 Coins)!');
              } catch (err: any) {
                setErrorMsg(err?.message || 'Failed to refill credits.');
              }
            }}
            className="min-h-[42px] px-4 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg flex items-center gap-1.5 transition-transform active:scale-[0.98] whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-zinc-950" />
            <span>Refill Wallet (∞)</span>
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b momi-border pb-3 overflow-x-auto max-w-full">
        {[
          { id: 'audit_log', label: `Audit Ledger (${transactions.length})`, icon: History },
          { id: 'analytics', label: 'Creator Analytics', icon: BarChart3 },
          { id: 'visitors', label: 'Daily Visitors', icon: Users },
          { id: 'countdown', label: 'Countdown', icon: Timer },
          { id: 'notes', label: `Posts (${allNotes.length})`, icon: FileText },
          { id: 'videos', label: `Videos (${longVideos.length})` },
          { id: 'showcase', label: `Showcase (${personas.length})`, icon: Users },
          { id: 'deposits', label: `Deposits (${deposits.filter(d => d.status === 'pending').length})` },
          { id: 'credits', label: 'Grant Credits' },
          { id: 'users', label: `Accounts (${users.length})` },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setAdminTab(t.id as any)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              adminTab === t.id ? 'momi-btn-primary' : 'momi-btn-secondary'
            }`}
          >
            {t.icon && <t.icon className="w-3.5 h-3.5" />}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 momi-muted text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin momi-gold" />
          <span>Loading platform ledger from Supabase...</span>
        </div>
      ) : (
        <>
          {adminTab === 'analytics' && <CreatorAnalyticsPanel />}

          {adminTab === 'visitors' && (
            <div className="momi-hero rounded-2xl p-4 sm:p-6 border momi-border">
              <LiveVisitorsWidget variant="panel" />
            </div>
          )}

          {adminTab === 'audit_log' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="momi-card rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-semibold momi-muted uppercase tracking-[0.16em]">Deposits Approved</span>
                    <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="text-xl font-bold text-emerald-400 font-mono-tabular">
                    Rs. {totalDepositsApprovedPkr.toLocaleString()} PKR
                  </p>
                  <p className="text-[11px] momi-muted mt-1">Easypaisa verified volume</p>
                </div>

                {FEATURES.MARKET_ENABLED && (
                  <div className="momi-card rounded-2xl p-5">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-semibold momi-muted uppercase tracking-[0.16em]">Marketplace Volume</span>
                      <ShoppingBag className="w-4 h-4 text-sky-400" />
                    </div>
                    <p className="text-xl font-bold text-sky-400 font-mono-tabular">
                      Rs. {transactions.filter(t => t.type === 'market_purchase' && t.status === 'completed').reduce((s, t) => s + Math.abs(t.amountPkr), 0).toLocaleString()} PKR
                    </p>
                    <p className="text-[11px] momi-muted mt-1">Creator store sales</p>
                  </div>
                )}

                <div className="momi-card rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-semibold momi-muted uppercase tracking-[0.16em]">Executive Grants</span>
                    <Sparkles className="w-4 h-4 text-purple-400" />
                  </div>
                  <p className="text-xl font-bold text-purple-400 font-mono-tabular">
                    {totalAdminGrantsCoins.toLocaleString()} Coins
                  </p>
                  <p className="text-[11px] momi-muted mt-1 font-mono-tabular">
                    Rs. {(totalAdminGrantsCoins * 10).toLocaleString()} PKR value
                  </p>
                </div>
              </div>

              <div className="momi-card rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 momi-muted absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={e => setAuditSearch(e.target.value)}
                    placeholder="Search user, ID, or description..."
                    className="w-full momi-input rounded-xl pl-10 pr-4 py-2 text-xs"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
                  {[
                    { id: 'all', label: `All (${transactions.length})` },
                    { id: 'deposit', label: `Deposits (${transactions.filter(t => t.type === 'deposit').length})` },
                    { id: 'admin_grant', label: `Grants (${transactions.filter(t => t.type === 'admin_grant').length})` },
                    ...(FEATURES.MARKET_ENABLED
                      ? [{ id: 'market_purchase', label: `Market (${transactions.filter(t => t.type === 'market_purchase').length})` }]
                      : []),
                  ].map(f => (
                    <button
                      key={f.id}
                      onClick={() => setAuditFilter(f.id as any)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        auditFilter === f.id ? 'momi-btn-primary' : 'momi-btn-secondary'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="momi-card rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b momi-border flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold momi-text">Transaction Audit Ledger</h3>
                    <p className="text-xs momi-muted">Live records synchronized from Supabase PostgreSQL.</p>
                  </div>
                  <span className="text-xs momi-muted font-mono-tabular">
                    {filteredAuditTransactions.length} / {transactions.length}
                  </span>
                </div>

                {filteredAuditTransactions.length === 0 ? (
                  <div className="p-12 text-center momi-muted text-xs">No transactions matched your filter.</div>
                ) : (
                  <div className="divide-y momi-border">
                    {filteredAuditTransactions.map(tx => {
                      const isPositive = tx.amountCoins > 0;
                      return (
                        <div key={tx.id} className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 min-w-0">
                          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                tx.type === 'deposit'
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : tx.type === 'admin_grant'
                                  ? 'bg-purple-500/15 text-purple-400'
                                  : 'bg-sky-500/15 text-sky-400'
                              }`}
                            >
                              {tx.type === 'deposit' && <ArrowDownLeft className="w-4 h-4" />}
                              {tx.type === 'admin_grant' && <Sparkles className="w-4 h-4" />}
                              {tx.type === 'market_purchase' && <ShoppingBag className="w-4 h-4" />}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 mb-0.5 text-[11px]">
                                <span className="font-bold momi-text font-mono-tabular break-all">@{tx.username}</span>
                                <span className="momi-muted">·</span>
                                <span className="uppercase tracking-wider momi-muted">{tx.type.replace('_', ' ')}</span>
                                <span className="momi-muted">·</span>
                                <span className={`uppercase font-semibold ${tx.status === 'completed' ? 'text-emerald-400' : 'momi-gold'}`}>
                                  {tx.status}
                                </span>
                              </div>
                              <p className="text-xs momi-text font-medium break-words">{tx.description}</p>
                              <p className="text-[11px] momi-muted mt-0.5 flex items-center gap-1 font-mono-tabular">
                                <Clock className="w-3 h-3 shrink-0" />
                                {new Date(tx.createdAt).toLocaleString()}
                              </p>
                            </div>
                          </div>

                          <div className="text-left md:text-right font-mono-tabular shrink-0 pl-13 md:pl-0">
                            <p className={`text-base font-bold ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isPositive ? '+' : ''}
                              Rs. {Math.abs(tx.amountPkr).toLocaleString()} PKR
                            </p>
                            <p className="text-[11px] momi-muted">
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
            </div>
          )}

          {adminTab === 'deposits' && (
            <div className="space-y-4">
              <h3 className="text-[10px] font-semibold momi-gold uppercase tracking-[0.2em]">Easypaisa Deposit Requests</h3>
              {deposits.length === 0 ? (
                <p className="text-xs momi-muted py-8 text-center">No deposit requests yet.</p>
              ) : (
                <div className="space-y-3">
                  {deposits.map(dep => (
                    <div key={dep.id} className="momi-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-11 h-11 bg-emerald-500/15 rounded-xl flex items-center justify-center text-emerald-400 font-bold shrink-0">₨</div>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-semibold text-sm momi-text break-words">
                            {dep.name} <span className="momi-muted font-mono-tabular">(@{dep.username})</span>
                          </h4>
                          <p className="text-xs momi-gold font-semibold font-mono-tabular break-all">
                            Rs. {dep.amountPkr} PKR · TID: {dep.tid}
                          </p>
                          <p className="text-[10px] momi-muted uppercase tracking-wider mt-0.5">
                            Status: <span className={dep.status === 'pending' ? 'momi-gold' : 'text-emerald-400'}>{dep.status}</span>
                          </p>
                        </div>
                      </div>

                      {dep.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleApproveDeposit(dep.id)}
                            className="min-h-[40px] px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5"
                          >
                            <CheckCircle className="w-4 h-4" /> Approve
                          </button>
                          <button
                            onClick={() => handleRejectDeposit(dep.id)}
                            className="min-h-[40px] px-4 py-2 bg-red-700 hover:bg-red-600 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5"
                          >
                            <XCircle className="w-4 h-4" /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {adminTab === 'credits' && (
            <div className="max-w-md mx-auto momi-hero rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2 momi-gold mb-2">
                <Sparkles className="w-5 h-5" />
                <h3 className="font-display text-lg font-bold momi-text">Executive Credit Grant</h3>
              </div>
              <p className="text-xs momi-muted">Issue coins directly to any username or user ID in Supabase.</p>

              <form onSubmit={handleAddCreditsSubmit} className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium momi-muted">Username or User ID</label>
                    <button
                      type="button"
                      onClick={() => setTargetUserId(currentUser.username || 'syali6512')}
                      className="text-[11px] momi-gold hover:underline font-semibold"
                    >
                      Fill My Account (@{currentUser.username})
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={targetUserId}
                    onChange={e => setTargetUserId(e.target.value)}
                    placeholder="e.g. syali6512"
                    className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium momi-muted mb-1">Credits / Coins to Add</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={creditAmount}
                    onChange={e => setCreditAmount(Number(e.target.value))}
                    className="w-full momi-input rounded-xl px-4 py-2.5 text-xs font-mono-tabular"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {[
                      { label: '+10,000', amount: 10000 },
                      { label: '+100,000', amount: 100000 },
                      { label: '+1,000,000', amount: 1000000 },
                      { label: '∞ Max (999M)', amount: 999999999 },
                    ].map(p => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setCreditAmount(p.amount)}
                        className="px-2.5 py-1 momi-btn-secondary rounded-lg text-[10px] font-mono-tabular font-semibold"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[44px] py-3 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg transition-transform active:scale-[0.98]"
                >
                  Issue Credits Directly
                </button>
              </form>
            </div>
          )}

          {adminTab === 'countdown' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-[10px] font-semibold momi-gold uppercase tracking-[0.2em]">Live Platform Countdown</h3>
                <p className="text-xs momi-muted">
                  Set or change the exact ending date &amp; time below. All users see updates live on the Home Feed.
                </p>
              </div>
              <CountdownBanner currentUser={currentUser} />
            </div>
          )}

          {adminTab === 'notes' && (
            <div className="space-y-4">
              <h3 className="text-[10px] font-semibold momi-gold uppercase tracking-[0.2em]">Published Posts &amp; Text Notes</h3>
              {allNotes.length === 0 ? (
                <p className="text-xs momi-muted py-8 text-center">No posts found.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {allNotes.map(note => {
                    const isConfirming = confirmDeleteNoteId === note.id;
                    const isDeleting = deletingNoteId === note.id;
                    return (
                      <div key={note.id} className="momi-card rounded-2xl p-4 flex flex-col justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <img
                            src={note.images?.[0] || note.author.avatar}
                            alt={note.title}
                            className="w-14 h-14 rounded-xl object-cover shrink-0 border momi-border"
                          />
                          <div className="min-w-0 flex-1">
                            <h4 className="font-semibold text-sm momi-text truncate">{note.title}</h4>
                            <p className="text-[11px] momi-gold font-mono-tabular truncate">
                              @{note.author.username} · {new Date(note.createdAt).toLocaleDateString()}
                            </p>
                            <p className="text-xs momi-muted line-clamp-2 mt-1">{note.content}</p>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2.5 border-t momi-border">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteNote(note.id)}
                                className="min-h-[36px] px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1 disabled:opacity-50"
                              >
                                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                <span>Confirm Delete</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteNoteId(null)}
                                className="min-h-[36px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNoteId(note.id)}
                              className="min-h-[36px] px-3 py-1.5 bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 text-xs font-semibold rounded-xl flex items-center gap-1.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Post</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminTab === 'videos' && (
            <div className="space-y-4">
              <h3 className="text-[10px] font-semibold momi-gold uppercase tracking-[0.2em]">Long Video Submissions</h3>
              {longVideos.length === 0 ? (
                <p className="text-xs momi-muted py-8 text-center">No long videos uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {longVideos.map(vid => {
                    const isConfirming = confirmDeleteVideoId === vid.id;
                    const isDeleting = deletingVideoId === vid.id;
                    return (
                      <div key={vid.id} className="momi-card rounded-2xl p-5 flex flex-col justify-between">
                        <div>
                          <p className={`text-[10px] uppercase tracking-[0.18em] font-semibold mb-1.5 ${vid.status === 'pending' ? 'momi-gold' : vid.status === 'rejected' ? 'text-rose-400' : 'text-emerald-400'}`}>
                            {vid.status}
                          </p>
                          <h4 className="font-semibold text-sm mb-1 momi-text">{vid.title}</h4>
                          <p className="text-xs momi-muted mb-4">{vid.description}</p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t momi-border">
                          {vid.status === 'pending' ? (
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleApproveVideo(vid.id, 'approved')}
                                className="min-h-[38px] px-4 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold rounded-xl flex items-center gap-1"
                              >
                                <CheckCircle className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApproveVideo(vid.id, 'rejected')}
                                className="min-h-[38px] px-4 py-1.5 bg-red-700 hover:bg-red-600 text-white text-xs font-semibold rounded-xl flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] momi-muted font-mono-tabular">@{vid.author.username}</span>
                          )}

                          {isConfirming ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteVideo(vid.id)}
                                className="min-h-[36px] px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1 disabled:opacity-50"
                              >
                                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                <span>Confirm Delete</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteVideoId(null)}
                                className="min-h-[36px] px-3 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteVideoId(vid.id)}
                              className="min-h-[36px] px-3 py-1.5 bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 text-xs font-semibold rounded-xl flex items-center gap-1.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Video</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminTab === 'users' && (
            <div className="space-y-5">
              {/* Verification Control Summary */}
              <div className="momi-hero rounded-2xl p-4 sm:p-5 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <BadgeCheck className="w-4 h-4 text-amber-400" />
                    <span className="text-[10px] font-bold uppercase tracking-[0.2em] momi-gold">
                      Owner Verification Authority
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold momi-text">
                    Creator Verified Badges &amp; Private Chat Access
                  </h3>
                  <p className="text-xs momi-muted mt-0.5">
                    Only accounts you grant the <strong className="text-amber-300">Verified Badge</strong> can access Private Creator Chat.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 text-xs font-mono-tabular shrink-0">
                  <div className="momi-card px-3 py-2 rounded-xl border momi-border text-center">
                    <p className="text-[10px] momi-muted uppercase">Verified</p>
                    <p className="text-sm font-bold text-amber-300">
                      {users.filter(u => u.isVerified || u.isAdmin).length}
                    </p>
                  </div>
                  <div className="momi-card px-3 py-2 rounded-xl border momi-border text-center">
                    <p className="text-[10px] momi-muted uppercase">Locked</p>
                    <p className="text-sm font-bold momi-muted">
                      {users.filter(u => !u.isVerified && !u.isAdmin).length}
                    </p>
                  </div>
                </div>
              </div>

              {/* Filter & Search Accounts */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-4 h-4 momi-muted absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={e => setUserSearch(e.target.value)}
                    placeholder="Search creator name or @username..."
                    className="w-full momi-input rounded-xl pl-10 pr-4 py-2 text-xs"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                  {[
                    { id: 'all', label: `All (${users.length})` },
                    { id: 'verified', label: `Verified (${users.filter(u => u.isVerified || u.isAdmin).length})` },
                    { id: 'unverified', label: `Unverified (${users.filter(u => !u.isVerified && !u.isAdmin).length})` },
                  ].map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setUserFilter(tab.id as any)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
                        userFilter === tab.id ? 'momi-btn-primary' : 'momi-btn-secondary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {users
                  .filter(u => {
                    const isVer = Boolean(u.isVerified || u.isAdmin);
                    if (userFilter === 'verified' && !isVer) return false;
                    if (userFilter === 'unverified' && isVer) return false;
                    const q = userSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      u.name.toLowerCase().includes(q) ||
                      u.username.toLowerCase().includes(q) ||
                      (u.email || '').toLowerCase().includes(q)
                    );
                  })
                  .map(u => {
                    const isVer = Boolean(u.isVerified || u.isAdmin);
                    return (
                      <div key={u.id} className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 momi-card rounded-2xl min-w-0">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <img src={u.avatar} alt={u.name} className="w-11 h-11 rounded-full object-cover shrink-0 border momi-border-strong" />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h4 className="font-semibold text-xs sm:text-sm momi-text break-words">
                                {u.name} <span className="momi-muted font-mono-tabular">(@{u.username})</span>
                              </h4>
                              {isVer ? (
                                <VerifiedBadge isVerified={u.isVerified} isAdmin={u.isAdmin} badgeTitle={u.badgeTitle} mode="pill" />
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border momi-border text-[10px] momi-muted">
                                  <Lock className="w-3 h-3" /> Chat Locked
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] momi-muted font-mono-tabular break-words mt-1">
                              Coins: {u.coins >= 999999999 ? '∞ Unlimited' : u.coins.toLocaleString()} · {u.isBanned ? 'Suspended' : 'Active'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {u.id !== currentUser.id && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleVerified(
                                    u.id,
                                    !u.isVerified,
                                    !u.isVerified ? 'Verified Creator' : undefined
                                  )
                                }
                                className={`min-h-[38px] px-3.5 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors ${
                                  u.isVerified
                                    ? 'momi-btn-secondary text-amber-300 border-amber-500/40'
                                    : 'bg-gradient-to-r from-amber-400 to-amber-500 text-zinc-950 font-bold shadow-md'
                                }`}
                              >
                                <BadgeCheck className="w-3.5 h-3.5" />
                                <span>{u.isVerified ? 'Revoke Verified Badge' : 'Grant Verified Badge'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleToggleAdmin(u.id, !u.isAdmin)}
                                className="min-h-[38px] px-3 py-2 text-xs font-semibold rounded-xl momi-btn-secondary"
                              >
                                {u.isAdmin ? 'Revoke Admin' : 'Make Admin'}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleBanUser(u.id, !u.isBanned)}
                                className={`min-h-[38px] px-4 py-2 text-xs font-semibold rounded-xl ${
                                  u.isBanned ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'
                                }`}
                              >
                                {u.isBanned ? 'Restore' : 'Suspend'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {adminTab === 'showcase' && (
            <div className="space-y-5">
              {/* Showcase Master Seeding Banner */}
              <div className="momi-hero rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-amber-500/40">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] uppercase font-bold tracking-[0.2em] bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded-md">
                      Starter Creator Suite
                    </span>
                    <span className="text-xs momi-muted font-mono-tabular">8 Handcrafted Personas</span>
                  </div>
                  <h3 className="font-display text-lg font-bold momi-text">
                    Control &amp; Post From Starter Showcase Profiles
                  </h3>
                  <p className="text-xs momi-muted mt-1 max-w-xl">
                    These 8 curated creator identities span luxury fashion, desk setups, culinary arts, quiet luxury, and cinema broadcasting. Seed them into the live feed with 1 click or use them anytime in the Compose modal.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={bulkInserting}
                    onClick={handleBulkInsertProfiles}
                    className="min-h-[44px] px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-zinc-950 font-bold text-xs rounded-xl shadow-lg flex items-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50"
                  >
                    {bulkInserting ? (
                      <Loader2 className="w-4 h-4 animate-spin text-zinc-950" />
                    ) : (
                      <Users className="w-4 h-4 text-zinc-950" />
                    )}
                    <span>Bulk Insert 10 Profiles</span>
                  </button>

                  <button
                    type="button"
                    disabled={seedingAll}
                    onClick={handleSeedAll}
                    className="min-h-[44px] px-4 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg flex items-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50"
                  >
                    {seedingAll ? (
                      <Loader2 className="w-4 h-4 animate-spin text-zinc-950" />
                    ) : (
                      <Send className="w-4 h-4 text-zinc-950" />
                    )}
                    <span>Seed All Personas to Feed</span>
                  </button>
                </div>
              </div>

              {/* Grid of Showcase Profiles */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {personas.map(persona => (
                  <div
                    key={persona.id}
                    className="momi-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between border momi-border hover:border-amber-500/40 transition-colors"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={persona.avatar}
                            alt={persona.name}
                            className="w-12 h-12 rounded-xl object-cover border momi-border-strong shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <h4 className="font-bold text-sm momi-text truncate">{persona.name}</h4>
                              <VerifiedBadge isVerified={persona.isVerified ?? true} badgeTitle={persona.badgeTitle} mode="icon" />
                            </div>
                            <p className="text-xs momi-gold font-mono-tabular truncate">@{persona.username}</p>
                            <p className="text-[10px] momi-muted truncate">{persona.role}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePersonaVerified(persona.id)}
                            className={`w-8 h-8 rounded-xl momi-btn-secondary flex items-center justify-center transition-transform hover:scale-105 ${
                              (persona.isVerified ?? true) ? 'text-amber-400 border-amber-500/40' : 'momi-muted'
                            }`}
                            title={(persona.isVerified ?? true) ? 'Revoke Verified Badge' : 'Grant Verified Badge'}
                          >
                            <BadgeCheck className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPersona({ ...persona })}
                            className="w-8 h-8 rounded-xl momi-btn-secondary flex items-center justify-center text-amber-400 hover:scale-105 transition-transform"
                            title="Edit Persona"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-[10px] uppercase tracking-wider bg-white/5 border momi-border px-2.5 py-1 rounded-lg momi-muted whitespace-nowrap">
                            {persona.category}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs momi-muted mb-3 leading-relaxed">{persona.bio}</p>

                      <div className="p-3 momi-surface-elevated rounded-xl mb-4 border momi-border">
                        <div className="flex items-center gap-2 mb-1.5">
                          <img
                            src={persona.defaultCover}
                            alt="Cover"
                            className="w-9 h-9 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold momi-text truncate">{persona.sampleTitle}</p>
                            <p className="text-[10px] momi-gold truncate font-mono-tabular">
                              {persona.defaultTags.join(' ')}
                            </p>
                          </div>
                        </div>
                        <p className="text-[11px] momi-muted line-clamp-2 leading-tight">
                          {persona.sampleContent}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t momi-border flex items-center justify-between gap-2">
                      <span className="text-[10px] momi-muted font-medium">Ready to post</span>
                      <button
                        type="button"
                        onClick={() => handleSeedSingle(persona)}
                        className="min-h-[38px] px-3.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-sm"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Publish Note to Feed</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Edit Showcase Persona Modal */}
          {editingPersona && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
              <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold momi-text">Edit Showcase Persona</h3>
                  <button
                    onClick={() => setEditingPersona(null)}
                    className="w-8 h-8 rounded-xl momi-btn-secondary flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSavePersona} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs momi-muted mb-1">Display Name</label>
                      <input
                        type="text"
                        required
                        value={editingPersona.name}
                        onChange={e => setEditingPersona({ ...editingPersona, name: e.target.value })}
                        className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs momi-muted mb-1">Username (@)</label>
                      <input
                        type="text"
                        required
                        value={editingPersona.username}
                        onChange={e => setEditingPersona({ ...editingPersona, username: e.target.value })}
                        className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs momi-muted mb-1">Role / Title</label>
                      <input
                        type="text"
                        required
                        value={editingPersona.role}
                        onChange={e => setEditingPersona({ ...editingPersona, role: e.target.value })}
                        className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs momi-muted mb-1">Category</label>
                      <input
                        type="text"
                        required
                        value={editingPersona.category}
                        onChange={e => setEditingPersona({ ...editingPersona, category: e.target.value })}
                        className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs momi-muted mb-1">Avatar Image URL</label>
                    <input
                      type="url"
                      required
                      value={editingPersona.avatar}
                      onChange={e => setEditingPersona({ ...editingPersona, avatar: e.target.value })}
                      className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs momi-muted mb-1">Bio</label>
                    <textarea
                      rows={2}
                      value={editingPersona.bio}
                      onChange={e => setEditingPersona({ ...editingPersona, bio: e.target.value })}
                      className="w-full momi-input rounded-xl px-4 py-2.5 text-xs resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs momi-muted mb-1">Sample Note Title</label>
                    <input
                      type="text"
                      required
                      value={editingPersona.sampleTitle}
                      onChange={e => setEditingPersona({ ...editingPersona, sampleTitle: e.target.value })}
                      className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs momi-muted mb-1">Sample Note Content</label>
                    <textarea
                      rows={3}
                      value={editingPersona.sampleContent}
                      onChange={e => setEditingPersona({ ...editingPersona, sampleContent: e.target.value })}
                      className="w-full momi-input rounded-xl px-4 py-2.5 text-xs resize-none"
                    />
                  </div>

                  <div className="flex items-center justify-between p-3 momi-surface-elevated rounded-xl border momi-border">
                    <div className="flex items-center gap-2">
                      <BadgeCheck className="w-4 h-4 text-amber-400" />
                      <div>
                        <p className="text-xs font-semibold momi-text">Verified Creator Badge</p>
                        <p className="text-[10px] momi-muted">Display official verified seal on this creator&apos;s notes</p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={editingPersona.isVerified ?? true}
                      onChange={e => setEditingPersona({ ...editingPersona, isVerified: e.target.checked })}
                      className="w-4 h-4 accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingPersona(null)}
                      className="min-h-[40px] px-4 py-2 momi-btn-secondary text-xs rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[40px] px-5 py-2 momi-btn-primary text-xs font-semibold rounded-xl"
                    >
                      Save Persona Changes
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
