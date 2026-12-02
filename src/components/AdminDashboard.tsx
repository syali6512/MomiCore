import React, { useState, useEffect } from 'react';
import { User, LongVideo, Transaction, EasypaisaDeposit } from '../types';
import { supabaseService } from '../services/supabaseService';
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
} from 'lucide-react';

interface AdminDashboardProps {
  currentUser: User | null;
  onRefresh: () => Promise<void> | void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ currentUser, onRefresh }) => {
  const [adminTab, setAdminTab] = useState<'audit_log' | 'deposits' | 'credits' | 'videos' | 'users'>('audit_log');
  const [longVideos, setLongVideos] = useState<LongVideo[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [deposits, setDeposits] = useState<EasypaisaDeposit[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  // Transaction filter & search
  const [auditFilter, setAuditFilter] = useState<'all' | 'deposit' | 'game_win' | 'game_fee' | 'admin_grant' | 'market_purchase'>('all');
  const [auditSearch, setAuditSearch] = useState('');

  // Credit Injector form
  const [targetUserId, setTargetUserId] = useState('');
  const [creditAmount, setCreditAmount] = useState(1000);

  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const refreshAll = async () => {
    if (!currentUser?.isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [vids, allUsers, deps, txs] = await Promise.all([
        supabaseService.getLongVideos(),
        supabaseService.getAllUsersAdmin(),
        supabaseService.getDeposits(),
        supabaseService.getTransactions(),
      ]);
      setLongVideos(vids);
      setUsers(allUsers);
      setDeposits(deps);
      setTransactions(txs);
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
      <div className="w-full max-w-3xl mx-auto px-4 pb-24 pt-6 text-white">
        <div className="bg-zinc-900 border border-red-500/40 rounded-3xl p-10 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
          <h3 className="text-lg font-bold">Admin Access Required</h3>
          <p className="text-xs text-zinc-400">
            This console is restricted to accounts with <code className="text-amber-300">is_admin = true</code> in Supabase.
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
      showSuccess('Easypaisa deposit approved and credits added to user wallet!');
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
      showSuccess(`Successfully added ${creditAmount} coins to ${targetUserId}!`);
      setTargetUserId('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to add credits.');
    }
  };

  const handleApproveVideo = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await supabaseService.updateLongVideoStatus(id, status);
      await refreshAll();
      showSuccess(`Long video ${status} successfully!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update video status.');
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

  const totalWinningsDisbursedPkr = transactions
    .filter(t => t.type === 'game_win' && t.status === 'completed')
    .reduce((sum, t) => sum + Math.abs(t.amountPkr), 0);

  const totalFeesCollectedPkr = transactions
    .filter(t => t.type === 'game_fee' && t.status === 'completed')
    .reduce((sum, t) => sum + Math.abs(t.amountPkr), 0);

  const totalAdminGrantsCoins = transactions
    .filter(t => t.type === 'admin_grant' && t.status === 'completed')
    .reduce((sum, t) => sum + Math.abs(t.amountCoins), 0);

  return (
    <div className="w-full max-w-7xl mx-auto px-4 pb-24 pt-2 text-white">
      {/* Header */}
      <div className="bg-gradient-to-r from-zinc-950 via-zinc-900 to-black border border-zinc-800 rounded-3xl p-6 mb-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#FF2442]/20 text-[#FF2442] text-xs font-semibold rounded-full mb-2">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>MoMi Secure Admin Console</span>
          </div>
          <h2 className="text-2xl font-black tracking-tight mb-1">Admin Dashboard & Platform Ledger</h2>
          <p className="text-xs text-zinc-400">
            Audit Supabase transactions, approve Easypaisa deposits, grant credits, and moderate users.
          </p>
        </div>

        <button
          onClick={refreshAll}
          className="px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-xs font-semibold rounded-xl flex items-center gap-2 border border-zinc-800"
        >
          <RefreshCw className="w-4 h-4" /> Refresh Data
        </button>
      </div>

      {successMsg && (
        <div className="mb-4 p-3 bg-emerald-500/20 border border-emerald-500/50 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
          <CheckCircle className="w-5 h-5" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-300 text-xs font-medium">
          <AlertCircle className="w-5 h-5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-3 mb-6 border-b border-zinc-800 pb-3 overflow-x-auto">
        <button
          onClick={() => setAdminTab('audit_log')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${adminTab === 'audit_log' ? 'bg-amber-400 text-zinc-950 shadow font-bold' : 'bg-zinc-900 text-zinc-400 hover:text-white'}`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Audit Log & Ledger ({transactions.length})</span>
        </button>
        <button
          onClick={() => setAdminTab('deposits')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${adminTab === 'deposits' ? 'bg-[#FF2442] text-white shadow' : 'bg-zinc-900 text-zinc-400 hover:text-white'}`}
        >
          Easypaisa Deposits ({deposits.filter(d => d.status === 'pending').length} Pending)
        </button>
        <button
          onClick={() => setAdminTab('credits')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${adminTab === 'credits' ? 'bg-[#FF2442] text-white shadow' : 'bg-zinc-900 text-zinc-400 hover:text-white'}`}
        >
          Add Unlimited Credits ⚡
        </button>
        <button
          onClick={() => setAdminTab('videos')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${adminTab === 'videos' ? 'bg-[#FF2442] text-white shadow' : 'bg-zinc-900 text-zinc-400 hover:text-white'}`}
        >
          Long Video Approvals ({longVideos.filter(v => v.status === 'pending').length})
        </button>
        <button
          onClick={() => setAdminTab('users')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${adminTab === 'users' ? 'bg-[#FF2442] text-white shadow' : 'bg-zinc-900 text-zinc-400 hover:text-white'}`}
        >
          Users & Roles ({users.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-400 text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF2442]" />
          <span>Loading platform ledger from Supabase...</span>
        </div>
      ) : (
        <>
          {/* Platform Transactions & Audit Log Tab */}
          {adminTab === 'audit_log' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-lg">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Deposits Approved</span>
                    <span className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl">
                      <ArrowDownLeft className="w-4 h-4" />
                    </span>
                  </div>
                  <p className="text-xl font-black text-emerald-400">Rs. {totalDepositsApprovedPkr.toLocaleString()} PKR</p>
                  <p className="text-[11px] text-zinc-500 mt-1">From user Easypaisa transfers</p>
                </div>

                <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-lg">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Game Winnings Disbursed</span>
                    <span className="p-2 bg-amber-500/20 text-amber-400 rounded-xl">
                      <Trophy className="w-4 h-4" />
                    </span>
                  </div>
                  <p className="text-xl font-black text-amber-400">Rs. {totalWinningsDisbursedPkr.toLocaleString()} PKR</p>
                  <p className="text-[11px] text-zinc-500 mt-1">Ludo Star highest earners & prizes</p>
                </div>

                <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-lg">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Match Entry Fees</span>
                    <span className="p-2 bg-rose-500/20 text-rose-400 rounded-xl">
                      <Coins className="w-4 h-4" />
                    </span>
                  </div>
                  <p className="text-xl font-black text-rose-400">Rs. {totalFeesCollectedPkr.toLocaleString()} PKR</p>
                  <p className="text-[11px] text-zinc-500 mt-1">Collected from 20 Rs Ludo matches</p>
                </div>

                <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-lg">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Admin Unlimited Grants</span>
                    <span className="p-2 bg-purple-500/20 text-purple-400 rounded-xl">
                      <Sparkles className="w-4 h-4" />
                    </span>
                  </div>
                  <p className="text-xl font-black text-purple-400">{totalAdminGrantsCoins.toLocaleString()} Coins</p>
                  <p className="text-[11px] text-zinc-500 mt-1">Rs. {(totalAdminGrantsCoins * 10).toLocaleString()} PKR treasury volume</p>
                </div>
              </div>

              {/* Search & Filter Controls */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={e => setAuditSearch(e.target.value)}
                    placeholder="Search user, ID, or description..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
                  {[
                    { id: 'all', label: `All (${transactions.length})` },
                    { id: 'deposit', label: `Deposits (${transactions.filter(t => t.type === 'deposit').length})` },
                    { id: 'game_win', label: `Winnings (${transactions.filter(t => t.type === 'game_win').length})` },
                    { id: 'game_fee', label: `Fees (${transactions.filter(t => t.type === 'game_fee').length})` },
                    { id: 'admin_grant', label: `Grants (${transactions.filter(t => t.type === 'admin_grant').length})` },
                    { id: 'market_purchase', label: `Market (${transactions.filter(t => t.type === 'market_purchase').length})` },
                  ].map(f => (
                    <button
                      key={f.id}
                      onClick={() => setAuditFilter(f.id as any)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                        auditFilter === f.id
                          ? 'bg-amber-400 text-zinc-950 font-bold shadow'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ledger List */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-3xl overflow-hidden shadow-xl">
                <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-white">Full Transaction Audit Ledger</h3>
                    <p className="text-xs text-zinc-400">Live records synced directly from Supabase PostgreSQL.</p>
                  </div>
                  <span className="text-xs text-zinc-400 font-mono">
                    Showing {filteredAuditTransactions.length} of {transactions.length}
                  </span>
                </div>

                {filteredAuditTransactions.length === 0 ? (
                  <div className="p-12 text-center text-zinc-500 text-xs">No transactions matched your search/filter.</div>
                ) : (
                  <div className="divide-y divide-zinc-800/80">
                    {filteredAuditTransactions.map(tx => {
                      const isPositive = tx.amountCoins > 0;
                      return (
                        <div key={tx.id} className="p-4 sm:p-5 hover:bg-zinc-800/30 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div className="flex items-start sm:items-center gap-3.5">
                            <div
                              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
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
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="text-xs font-bold text-white bg-zinc-800 px-2.5 py-0.5 rounded-lg">@{tx.username}</span>
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-zinc-800 text-zinc-300">
                                  {tx.type.replace('_', ' ')}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                    tx.status === 'completed' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                                  }`}
                                >
                                  {tx.status}
                                </span>
                              </div>

                              <p className="text-xs text-zinc-200 font-medium">{tx.description}</p>
                              <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {new Date(tx.createdAt).toLocaleString()}
                              </p>
                            </div>
                          </div>

                          <div className="text-right">
                            <p className={`text-base font-black ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isPositive ? '+' : ''}
                              Rs. {Math.abs(tx.amountPkr).toLocaleString()} PKR
                            </p>
                            <p className="text-[11px] text-zinc-400">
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

          {/* Easypaisa Deposits Tab */}
          {adminTab === 'deposits' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">Easypaisa Deposit Requests</h3>
              {deposits.length === 0 ? (
                <p className="text-xs text-zinc-500 py-8 text-center">No deposit requests yet.</p>
              ) : (
                <div className="space-y-3">
                  {deposits.map(dep => (
                    <div key={dep.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-emerald-500/20 rounded-xl flex items-center justify-center text-emerald-400 font-bold">₨</div>
                        <div>
                          <h4 className="font-bold text-sm">
                            {dep.name} (@{dep.username})
                          </h4>
                          <p className="text-xs text-amber-400 font-semibold">
                            Amount: Rs. {dep.amountPkr} PKR (TID: {dep.tid})
                          </p>
                          <p className="text-[10px] text-zinc-500">
                            Status: <span className={dep.status === 'pending' ? 'text-amber-400' : 'text-emerald-400'}>{dep.status}</span>
                          </p>
                        </div>
                      </div>

                      {dep.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleApproveDeposit(dep.id)}
                            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl shadow flex items-center gap-2"
                          >
                            <CheckCircle className="w-4 h-4" /> Approve & Credit
                          </button>
                          <button
                            onClick={() => handleRejectDeposit(dep.id)}
                            className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold rounded-xl shadow flex items-center gap-2"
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

          {/* Add Unlimited Credits Tab */}
          {adminTab === 'credits' && (
            <div className="max-w-md mx-auto bg-zinc-900 border border-amber-500/50 rounded-3xl p-6 shadow-2xl space-y-4">
              <div className="flex items-center gap-2 text-amber-400 mb-2">
                <Sparkles className="w-5 h-5" />
                <h3 className="text-lg font-bold text-white">Unlimited Credit Injector</h3>
              </div>
              <p className="text-xs text-zinc-400">Add any amount of coins/credits directly to any user ID or username in Supabase.</p>

              <form onSubmit={handleAddCreditsSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Username or User ID</label>
                  <input
                    type="text"
                    required
                    value={targetUserId}
                    onChange={e => setTargetUserId(e.target.value)}
                    placeholder="e.g. chloe_style"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Credits / Coins to Add</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={creditAmount}
                    onChange={e => setCreditAmount(Number(e.target.value))}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#FF2442]"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-emerald-950 font-bold text-xs rounded-xl shadow-lg"
                >
                  Add Unlimited Credits
                </button>
              </form>
            </div>
          )}

          {/* Long Videos Review Tab */}
          {adminTab === 'videos' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">Long Video Submissions</h3>
              {longVideos.length === 0 ? (
                <p className="text-xs text-zinc-500 py-8 text-center">No long videos uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {longVideos.map(vid => (
                    <div key={vid.id} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                              vid.status === 'pending' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/50' : 'bg-emerald-500/20 text-emerald-400'
                            }`}
                          >
                            {vid.status}
                          </span>
                        </div>
                        <h4 className="font-bold text-sm mb-1">{vid.title}</h4>
                        <p className="text-xs text-zinc-400 mb-4">{vid.description}</p>
                      </div>

                      {vid.status === 'pending' && (
                        <div className="flex gap-2 pt-3 border-t border-zinc-800">
                          <button
                            onClick={() => handleApproveVideo(vid.id, 'approved')}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1"
                          >
                            <CheckCircle className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            onClick={() => handleApproveVideo(vid.id, 'rejected')}
                            className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* User Moderation Tab */}
          {adminTab === 'users' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">Registered Supabase Accounts</h3>
              <div className="space-y-3">
                {users.map(u => (
                  <div key={u.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-zinc-900 border border-zinc-800 rounded-2xl">
                    <div className="flex items-center gap-3">
                      <img src={u.avatar} alt={u.name} className="w-10 h-10 rounded-full object-cover" />
                      <div>
                        <h4 className="font-bold text-xs">
                          {u.name} (@{u.username}) {u.isAdmin && '• 🛡️ Admin'}
                        </h4>
                        <p className="text-[10px] text-zinc-400">
                          Coins: {u.coins} (Rs. {(u.coins * 10).toLocaleString()} PKR) • Status: {u.isBanned ? '🔴 Banned' : '🟢 Active'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {u.id !== currentUser.id && (
                        <>
                          <button
                            onClick={() => handleToggleAdmin(u.id, !u.isAdmin)}
                            className="px-3 py-2 text-xs font-semibold rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                          >
                            {u.isAdmin ? 'Revoke Admin' : 'Make Admin'}
                          </button>
                          <button
                            onClick={() => handleBanUser(u.id, !u.isBanned)}
                            className={`px-4 py-2 text-xs font-semibold rounded-xl shadow transition-all ${u.isBanned ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}
                          >
                            {u.isBanned ? 'Unban User' : 'Ban User'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
