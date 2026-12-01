import React, { useState } from 'react';
import { User, LongVideo, Note, Transaction } from '../types';
import { pbService, EasypaisaDeposit } from '../services/pocketbase';
import { ShieldAlert, CheckCircle, XCircle, Trash2, UserX, UserCheck, Users, Play, RefreshCw, CreditCard, Sparkles, History, ArrowDownLeft, ArrowUpRight, Trophy, Coins, Search, Wallet, Clock, Filter, ShoppingBag } from 'lucide-react';

interface AdminDashboardProps {
  currentUser: User;
  onSwitchAccount: (user: User) => void;
  onRefresh: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ currentUser, onSwitchAccount, onRefresh }) => {
  const [adminTab, setAdminTab] = useState<'deposits' | 'credits' | 'audit_log' | 'videos' | 'accounts' | 'users' | 'notes'>('deposits');
  const [longVideos, setLongVideos] = useState<LongVideo[]>(pbService.getLongVideos());
  const [notes, setNotes] = useState<Note[]>(pbService.getNotes());
  const [users, setUsers] = useState<User[]>(pbService.getUsers());
  const [adminManaged, setAdminManaged] = useState<User[]>(pbService.getAdminAccounts());
  const [deposits, setDeposits] = useState<EasypaisaDeposit[]>(pbService.getDeposits());
  const [transactions, setTransactions] = useState<Transaction[]>(pbService.getTransactions());
  
  // Transaction filter & search
  const [auditFilter, setAuditFilter] = useState<'all' | 'deposit' | 'game_win' | 'game_fee' | 'admin_grant' | 'market_purchase'>('all');
  const [auditSearch, setAuditSearch] = useState('');

  // Credit Injector form
  const [targetUserId, setTargetUserId] = useState('');
  const [creditAmount, setCreditAmount] = useState(1000);

  const [successMsg, setSuccessMsg] = useState('');

  const refreshAll = () => {
    setLongVideos(pbService.getLongVideos());
    setNotes(pbService.getNotes());
    setUsers(pbService.getUsers());
    setAdminManaged(pbService.getAdminAccounts());
    setDeposits(pbService.getDeposits());
    setTransactions(pbService.getTransactions());
    onRefresh();
  };

  const handleApproveDeposit = (depId: string) => {
    pbService.adminApproveDeposit(depId);
    refreshAll();
    setSuccessMsg('Easypaisa deposit approved and credits added to user wallet!');
    setTimeout(() => setSuccessMsg(''), 2500);
  };

  const handleAddCreditsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserId.trim()) return;
    pbService.adminAddUnlimitedCredits(targetUserId.trim(), Number(creditAmount));
    refreshAll();
    setSuccessMsg(`Successfully added ${creditAmount} coins to user account!`);
    setTimeout(() => setSuccessMsg(''), 2500);
    setTargetUserId('');
  };

  const handleApproveVideo = (id: string, status: 'approved' | 'rejected') => {
    pbService.updateLongVideoStatus(id, status);
    refreshAll();
    setSuccessMsg(`Long video ${status} successfully!`);
    setTimeout(() => setSuccessMsg(''), 2000);
  };

  const handleDeleteNote = (id: string) => {
    if (confirm('Are you sure you want to delete this note?')) {
      pbService.deleteNote(id);
      refreshAll();
    }
  };

  const handleBanUser = (userId: string, isBanned: boolean) => {
    pbService.banUser(userId, isBanned);
    refreshAll();
  };

  const handleUpdateAdminAccount = (acc: User) => {
    pbService.updateAdminAccount(acc);
    refreshAll();
    setSuccessMsg(`Updated managed account @${acc.username}`);
    setTimeout(() => setSuccessMsg(''), 2000);
  };

  // Filtered transactions for audit log
  const filteredAuditTransactions = transactions.filter(t => {
    const matchesFilter = auditFilter === 'all' || t.type === auditFilter;
    const matchesSearch =
      !auditSearch.trim() ||
      t.username.toLowerCase().includes(auditSearch.toLowerCase()) ||
      t.description.toLowerCase().includes(auditSearch.toLowerCase()) ||
      t.id.toLowerCase().includes(auditSearch.toLowerCase());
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
          <p className="text-xs text-zinc-400">Audit transactions, track deposits and game payouts, add unlimited credits, and manage platform moderation.</p>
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
          onClick={() => setAdminTab('accounts')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${adminTab === 'accounts' ? 'bg-[#FF2442] text-white shadow' : 'bg-zinc-900 text-zinc-400 hover:text-white'}`}
        >
          10 Admin Accounts ({adminManaged.length})
        </button>
        <button
          onClick={() => setAdminTab('users')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${adminTab === 'users' ? 'bg-[#FF2442] text-white shadow' : 'bg-zinc-900 text-zinc-400 hover:text-white'}`}
        >
          User Moderation
        </button>
      </div>

      {/* Platform Transactions & Audit Log Tab */}
      {adminTab === 'audit_log' && (
        <div className="space-y-6">
          {/* 4 Financial Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Deposits Approved</span>
                <span className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl"><ArrowDownLeft className="w-4 h-4" /></span>
              </div>
              <p className="text-xl font-black text-emerald-400">Rs. {totalDepositsApprovedPkr.toLocaleString()} PKR</p>
              <p className="text-[11px] text-zinc-500 mt-1">From user Easypaisa transfers</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Game Winnings Disbursed</span>
                <span className="p-2 bg-amber-500/20 text-amber-400 rounded-xl"><Trophy className="w-4 h-4" /></span>
              </div>
              <p className="text-xl font-black text-amber-400">Rs. {totalWinningsDisbursedPkr.toLocaleString()} PKR</p>
              <p className="text-[11px] text-zinc-500 mt-1">Ludo Star highest earners & prizes</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Match Entry Fees</span>
                <span className="p-2 bg-rose-500/20 text-rose-400 rounded-xl"><Coins className="w-4 h-4" /></span>
              </div>
              <p className="text-xl font-black text-rose-400">Rs. {totalFeesCollectedPkr.toLocaleString()} PKR</p>
              <p className="text-[11px] text-zinc-500 mt-1">Collected from 20 Rs Ludo matches</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Admin Unlimited Grants</span>
                <span className="p-2 bg-purple-500/20 text-purple-400 rounded-xl"><Sparkles className="w-4 h-4" /></span>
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
              {auditSearch && (
                <button
                  onClick={() => setAuditSearch('')}
                  className="absolute right-3 top-2.5 text-zinc-500 hover:text-white text-xs"
                >
                  ✕
                </button>
              )}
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

          {/* Ledger Table / List */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Full Transaction Audit Ledger</h3>
                <p className="text-xs text-zinc-400">Complete immutable record of all balance changes, game results, and topups across MoMi.</p>
              </div>
              <span className="text-xs text-zinc-400 font-mono">Showing {filteredAuditTransactions.length} of {transactions.length}</span>
            </div>

            {filteredAuditTransactions.length === 0 ? (
              <div className="p-12 text-center text-zinc-500 text-xs">
                No transactions matched your search/filter.
              </div>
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
                            <span className="font-mono text-zinc-400 text-xs font-semibold">{tx.id}</span>
                            <span className="text-xs font-bold text-white bg-zinc-800 px-2.5 py-0.5 rounded-lg">
                              @{tx.username}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                tx.type === 'deposit'
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                  : tx.type === 'game_win'
                                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                  : tx.type === 'game_fee'
                                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                  : tx.type === 'admin_grant'
                                  ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                                  : 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
                              }`}
                            >
                              {tx.type.replace('_', ' ')}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                tx.status === 'completed'
                                  ? 'bg-emerald-500/20 text-emerald-400'
                                  : 'bg-amber-500/20 text-amber-400'
                              }`}
                            >
                              {tx.status}
                            </span>
                          </div>

                          <p className="text-xs text-zinc-200 font-medium">{tx.description}</p>
                          <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(tx.createdAt).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between md:justify-end gap-4 pl-12 md:pl-0">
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

                        {tx.status === 'pending' && (
                          <button
                            onClick={() => {
                              const dep = deposits.find(d => d.userId === tx.userId && d.status === 'pending');
                              if (dep) {
                                handleApproveDeposit(dep.id);
                              } else {
                                tx.status = 'completed';
                                refreshAll();
                              }
                            }}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1 shadow"
                          >
                            <CheckCircle className="w-3.5 h-3.5" /> Approve
                          </button>
                        )}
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
          <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">Easypaisa Deposit Requests (Transfer to Admin Account)</h3>
          
          <div className="space-y-3">
            {deposits.map(dep => (
              <div key={dep.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-emerald-500/20 rounded-xl flex items-center justify-center text-emerald-400 font-bold">
                    ₨
                  </div>
                  <div>
                    <h4 className="font-bold text-sm">{dep.name} (@{dep.username})</h4>
                    <p className="text-xs text-amber-400 font-semibold">Amount: Rs. {dep.amountPkr} PKR (TID: {dep.tid})</p>
                    <p className="text-[10px] text-zinc-500">Status: <span className={dep.status === 'pending' ? 'text-amber-400' : 'text-emerald-400'}>{dep.status}</span></p>
                  </div>
                </div>

                {dep.status === 'pending' && (
                  <button
                    onClick={() => handleApproveDeposit(dep.id)}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl shadow flex items-center gap-2"
                  >
                    <CheckCircle className="w-4 h-4" /> Approve & Credit Wallet
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Unlimited Credits Tab */}
      {adminTab === 'credits' && (
        <div className="max-w-md mx-auto bg-zinc-900 border border-amber-500/50 rounded-3xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-2 text-amber-400 mb-2">
            <Sparkles className="w-5 h-5" />
            <h3 className="text-lg font-bold text-white">Unlimited Credit Injector</h3>
          </div>
          <p className="text-xs text-zinc-400">Add any amount of coins/credits directly to any user ID or username instantly.</p>

          <form onSubmit={handleAddCreditsSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Username or User ID</label>
              <input
                type="text"
                required
                value={targetUserId}
                onChange={e => setTargetUserId(e.target.value)}
                placeholder="e.g. chloe_style or momi_admin"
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
          <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">Pending Long Videos</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {longVideos.map(vid => (
              <div key={vid.id} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${vid.status === 'pending' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/50' : 'bg-emerald-500/20 text-emerald-400'}`}>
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
        </div>
      )}

      {/* 10 Admin Accounts Tab */}
      {adminTab === 'accounts' && (
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">10 Admin-Managed Brand Accounts</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {adminManaged.map(acc => (
              <div key={acc.id} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-3">
                    <img src={acc.avatar} alt={acc.name} className="w-12 h-12 rounded-full object-cover border border-[#FF2442]" />
                    <div>
                      <h4 className="font-bold text-sm truncate">{acc.name}</h4>
                      <p className="text-xs text-zinc-400">@{acc.username}</p>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => onSwitchAccount(acc)}
                  className="w-full py-2 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-semibold rounded-xl shadow transition-all mt-4"
                >
                  Switch & Post As This Account
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* User Moderation Tab */}
      {adminTab === 'users' && (
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">User Accounts Moderation</h3>
          <div className="space-y-3">
            {users.map(u => (
              <div key={u.id} className="flex items-center justify-between p-4 bg-zinc-900 border border-zinc-800 rounded-2xl">
                <div className="flex items-center gap-3">
                  <img src={u.avatar} alt={u.name} className="w-10 h-10 rounded-full object-cover" />
                  <div>
                    <h4 className="font-bold text-xs">{u.name} (@{u.username})</h4>
                    <p className="text-[10px] text-zinc-400">Coins: {u.coins} • Status: {u.isBanned ? '🔴 Banned' : '🟢 Active'}</p>
                  </div>
                </div>

                <button
                  onClick={() => handleBanUser(u.id, !u.isBanned)}
                  className={`px-4 py-2 text-xs font-semibold rounded-xl shadow transition-all ${u.isBanned ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}
                >
                  {u.isBanned ? 'Unban User' : 'Ban User'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
