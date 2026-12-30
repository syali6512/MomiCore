import React, { useState, useEffect } from 'react';
import { User, Note, Transaction } from '../types';
import { supabaseService } from '../services/supabaseService';
import { FEATURES } from '../config/features';
import { VerifiedBadge } from './VerifiedBadge';
import { MomiWatermarkOverlay } from './WatermarkedMedia';
import { LiveVisitorsWidget } from './LiveVisitorsWidget';
import { applyMomiCoreWatermarkToImageFile } from '../utils/watermark';
import { sanitizeMediaSrc } from '../utils/safeUrl';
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
  BarChart3,
  TrendingUp,
  ShieldCheck,
  Zap,
  ImagePlus,
  Camera,
  Lock,
  Trash2,
  Tv,
  ChevronRight,
  SlidersHorizontal,
  Music2,
} from 'lucide-react';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

interface ProfileViewProps {
  currentUser: User | null;
  onUpdateUser: (user: User) => void;
  onSelectNote: (note: Note) => void;
  onRequireAuth?: () => void;
  onRefresh?: () => Promise<void> | void;
  onNavigateView?: (view: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  onUpdateUser,
  onSelectNote,
  onRequireAuth,
  onRefresh,
  onNavigateView,
}) => {
  const [profileTab, setProfileTab] = useState<'notes' | 'saves' | 'likes' | 'transactions' | 'analytics'>('notes');
  const [txFilter, setTxFilter] = useState<'all' | 'deposit' | 'admin_grant' | 'market_purchase'>('all');
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(currentUser?.name || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [avatar, setAvatar] = useState(currentUser?.avatar || '');
  const [bannerUrl, setBannerUrl] = useState(
    currentUser?.bannerUrl || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg'
  );
  const [processingUpload, setProcessingUpload] = useState<'avatar' | 'banner' | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [userTransactions, setUserTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  useEffect(() => {
    setName(currentUser?.name || '');
    setBio(currentUser?.bio || '');
    setAvatar(currentUser?.avatar || '');
    setBannerUrl(currentUser?.bannerUrl || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg');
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

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'avatar' | 'banner',
    saveImmediately = false
  ) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    setProcessingUpload(target);
    setErrorMsg('');
    try {
      const watermarkedDataUrl = await applyMomiCoreWatermarkToImageFile(file, target);
      let finalUrl = watermarkedDataUrl;

      // Upload to permanent Storage / Express media endpoint to avoid huge base64 DB/localStorage payloads
      try {
        const blobRes = await fetch(watermarkedDataUrl);
        const blob = await blobRes.blob();
        const contentType = blob.type || 'image/jpeg';
        const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
        const { supabase, isSupabaseConfigured } = await import('../lib/supabase');

        let uploaded = '';
        if (isSupabaseConfigured) {
          const filePath = `uploads/${target}_${currentUser.id}_${Date.now()}.${ext}`;
          const { error: upErr } = await supabase.storage
            .from('shorts')
            .upload(filePath, blob, { upsert: true, contentType });
          if (!upErr) {
            const { data: pubData } = supabase.storage.from('shorts').getPublicUrl(filePath);
            if (pubData?.publicUrl) uploaded = pubData.publicUrl;
          }
        }
        if (!uploaded && isSupabaseConfigured) {
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData?.session?.access_token;
          if (token) {
            const upRes = await fetch('/api/shorts/upload-media', {
              method: 'POST',
              headers: { 'Content-Type': contentType, Authorization: `Bearer ${token}` },
              body: blob,
            });
            const upJson = await upRes.json().catch(() => null);
            if (upRes.ok && upJson?.mediaUrl) uploaded = String(upJson.mediaUrl);
          }
        }
        if (uploaded) finalUrl = uploaded;
      } catch {
        // Fall back to watermarked data URL
      }

      if (target === 'avatar') {
        setAvatar(finalUrl);
      } else {
        setBannerUrl(finalUrl);
      }
      if (saveImmediately) {
        const updated = await supabaseService.updateProfile(currentUser.id, {
          name: currentUser.name,
          bio: currentUser.bio,
          avatar: target === 'avatar' ? finalUrl : currentUser.avatar,
          bannerUrl: target === 'banner' ? finalUrl : currentUser.bannerUrl,
        });
        onUpdateUser(updated);
        await onRefresh?.();
        setSuccessMsg(
          `${target === 'avatar' ? 'Studio Profile Image' : 'Studio Art'} updated & synced live.`
        );
      } else {
        setSuccessMsg(`${target === 'avatar' ? 'DP' : 'Studio Art'} uploaded — tap Save to apply.`);
      }
      setTimeout(() => setSuccessMsg(''), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to process image.');
    } finally {
      setProcessingUpload(null);
      e.target.value = '';
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    setDeletingNoteId(noteId);
    setErrorMsg('');
    try {
      await supabaseService.deleteNote(noteId);
      setAllNotes(prev => prev.filter(n => n.id !== noteId));
      setConfirmDeleteNoteId(null);
      await onRefresh?.();
      setSuccessMsg('Post deleted successfully.');
      setTimeout(() => setSuccessMsg(''), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete post.');
    } finally {
      setDeletingNoteId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    try {
      const updated = await supabaseService.updateProfile(currentUser.id, {
        name,
        bio,
        avatar,
        bannerUrl,
      });
      onUpdateUser(updated);
      setIsEditing(false);
      setSuccessMsg('Studio Art, DP & Creator Dossier saved.');
      setTimeout(() => setSuccessMsg(''), 2200);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleBuyCoinPackage = async (coinsAmount: number, pricePkr: number, packageName: string) => {
    try {
      await supabaseService.adminAddUnlimitedCredits(currentUser.username, coinsAmount);
      const updated = { ...currentUser, coins: currentUser.coins + coinsAmount };
      onUpdateUser(updated);
      setSuccessMsg(`Successfully acquired ${packageName}! +${coinsAmount.toLocaleString()} Coins added to wallet.`);
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to purchase package.');
    }
  };

  const handleInfiniteRefill = async () => {
    try {
      await supabaseService.grantOwnerUnlimitedCredits(currentUser.username);
      const updated = { ...currentUser, coins: 999999999, isAdmin: true, isOwner: true };
      onUpdateUser(updated);
      setSuccessMsg('Master Clearance Activated: ∞ Unlimited Coins added!');
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to refill coins.');
    }
  };

  // Sample analytics data for Recharts
  const analyticsData = [
    { day: 'Mon', views: 1250, followers: 420, revenue: 1400 },
    { day: 'Tue', views: 1900, followers: 455, revenue: 2600 },
    { day: 'Wed', views: 2450, followers: 490, revenue: 2100 },
    { day: 'Thu', views: 3200, followers: 540, revenue: 4800 },
    { day: 'Fri', views: 4800, followers: 630, revenue: 7200 },
    { day: 'Sat', views: 6500, followers: 750, revenue: 10500 },
    { day: 'Sun', views: 8400, followers: 920, revenue: 15600 },
  ];

  // Recent / History shelf items (my notes + saved + liked, fallback to recent feed)
  const historyNotes = React.useMemo(() => {
    const seen = new Set<string>();
    const combined: Note[] = [];
    for (const item of [...myNotes, ...savedNotes, ...likedNotes, ...allNotes]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
      if (combined.length >= 10) break;
    }
    return combined;
  }, [myNotes, savedNotes, likedNotes, allNotes]);

  return (
    <div className="w-full max-w-5xl mx-auto px-3 sm:px-4 pb-24 pt-2 sm:pt-3 space-y-5 overflow-x-clip">
      {/* Clean YouTube-Style "Me" Channel Header with Compact Channel Art & DP */}
      <section className="momi-hero rounded-2xl overflow-hidden border momi-border">
        <div className="relative h-28 sm:h-40 w-full bg-black overflow-hidden">
          <img
            src={sanitizeMediaSrc(currentUser.bannerUrl, '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg')}
            alt={`${currentUser.name} Channel Art`}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
          <MomiWatermarkOverlay variant="banner" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
          <label className="absolute top-2.5 right-2.5 z-20 min-h-[32px] px-2.5 py-1 rounded-xl bg-black/75 hover:bg-black/90 border border-white/20 text-[11px] font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer">
            {processingUpload === 'banner' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>Art</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={e => handleUploadImage(e, 'banner', true)}
            />
          </label>
        </div>

        <div className="px-4 sm:px-6 pb-4 -mt-9 sm:-mt-11 relative z-20 space-y-3.5">
          <div className="flex items-end gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <img
                src={sanitizeMediaSrc(currentUser.avatar, '/media/posters/poster_cinema_horizon.jpg')}
                alt={currentUser.name}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover ring-4 ring-[#09090d] border momi-border-strong shadow-xl bg-black"
              />
              <label
                title="Change Studio Profile Image (DP)"
                className="absolute bottom-0 right-0 w-7 h-7 sm:w-8 sm:h-8 rounded-full momi-btn-primary flex items-center justify-center shadow-lg border-2 border-[#09090d] cursor-pointer hover:scale-105 transition-transform"
              >
                {processingUpload === 'avatar' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => handleUploadImage(e, 'avatar', true)}
                />
              </label>
            </div>

            <div className="min-w-0 flex-1 pb-0.5 space-y-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-bold momi-text truncate">
                  {currentUser.name}
                </h2>
                {currentUser.isVerified || currentUser.isAdmin ? (
                  <VerifiedBadge
                    isVerified={currentUser.isVerified}
                    isAdmin={currentUser.isAdmin}
                    badgeTitle={currentUser.badgeTitle}
                    mode="icon"
                  />
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] momi-muted shrink-0">
                    <Lock className="w-3 h-3" />
                    <span>Unverified</span>
                  </span>
                )}
              </div>

              <p className="text-xs momi-muted font-mono-tabular truncate">
                <span className="momi-gold">@{currentUser.username}</span>
                <span> · </span>
                <span>
                  {currentUser.isAdmin
                    ? '∞ Unlimited'
                    : `Rs. ${(currentUser.coins * 10).toLocaleString()} PKR`}
                </span>
                <span> · </span>
                <span>{myNotes.length} Posts</span>
              </p>

              {currentUser.bio && (
                <p className="text-xs momi-muted line-clamp-1">{currentUser.bio}</p>
              )}
            </div>
          </div>

          {/* Horizontal Action Chips (View Studio · Edit · Creator Kit · Admin) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="min-h-[38px] px-4 py-1.5 momi-btn-secondary text-xs font-semibold rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 momi-gold" />
              <span>Edit Studio</span>
            </button>

            {onNavigateView && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateView('videos')}
                  className="min-h-[38px] px-4 py-1.5 momi-btn-secondary text-xs font-semibold rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Tv className="w-3.5 h-3.5 momi-gold" />
                  <span>View Studios</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateView('library')}
                  className="min-h-[38px] px-4 py-1.5 momi-btn-secondary text-xs font-semibold rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Music2 className="w-3.5 h-3.5 momi-gold" />
                  <span>Creator Kit</span>
                </button>
              </>
            )}

            {currentUser.isAdmin && (
              <>
                {onNavigateView && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('admin')}
                    className="min-h-[38px] px-4 py-1.5 momi-btn-secondary text-xs font-semibold rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Admin Studio</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleInfiniteRefill}
                  className="min-h-[38px] px-4 py-1.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-bold text-xs rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Zap className="w-3.5 h-3.5 text-zinc-950 fill-zinc-950" />
                  <span>Refill ∞ Coins</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Quick History / Recent Posts Carousel (YouTube "History >" Inspired Shelf) */}
      {historyNotes.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="font-display text-sm sm:text-base font-bold momi-text flex items-center gap-1">
              <span>History</span>
              <ChevronRight className="w-4 h-4 momi-muted" />
            </h3>
            <button
              type="button"
              onClick={() => setProfileTab('notes')}
              className="text-xs font-semibold momi-gold hover:underline"
            >
              View all
            </button>
          </div>

          <div className="flex items-start gap-3 overflow-x-auto pb-1">
            {historyNotes.map(item => (
              <button
                key={`history-${item.id}`}
                type="button"
                onClick={() => onSelectNote(item)}
                className="w-40 sm:w-44 shrink-0 text-left group space-y-1.5"
              >
                <div className="relative aspect-video rounded-xl overflow-hidden bg-black border momi-border group-hover:border-[var(--momi-gold)] transition-colors">
                  <img
                    src={item.images?.[0] || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg'}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    referrerPolicy="no-referrer"
                  />
                  <MomiWatermarkOverlay variant="compact" />
                </div>
                <p className="text-xs font-semibold momi-text line-clamp-2 leading-snug">
                  {item.title}
                </p>
                <p className="text-[11px] momi-muted truncate">{item.author.name}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-400 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Edit Profile Modal with Channel Art & DP Upload */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-base font-bold momi-text">Edit Studio Art, DP &amp; Dossier</h3>
            <p className="text-[11px] momi-muted">
              Uploaded Studio Art &amp; DP images are automatically stamped with the MomiCore watermark.
            </p>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {/* Studio Art Upload & Preview */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold momi-muted">Studio Art (Banner)</label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    {processingUpload === 'banner' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5" />
                    )}
                    <span>Upload Banner Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => handleUploadImage(e, 'banner')}
                    />
                  </label>
                </div>
                <div className="relative h-24 w-full rounded-xl overflow-hidden border momi-border mb-2 bg-black">
                  <img src={bannerUrl} alt="Studio Art Preview" className="w-full h-full object-cover" />
                  <MomiWatermarkOverlay variant="compact" />
                </div>
                <input
                  type="text"
                  value={bannerUrl}
                  onChange={e => setBannerUrl(e.target.value)}
                  placeholder="Or paste Studio Art image URL..."
                  className="w-full momi-input rounded-xl px-4 py-2 text-xs"
                />
              </div>

              {/* DP Upload & Preview */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold momi-muted">DP (Display Picture)</label>
                  <label className="text-[11px] font-semibold momi-gold hover:underline cursor-pointer flex items-center gap-1">
                    {processingUpload === 'avatar' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>Upload DP Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => handleUploadImage(e, 'avatar')}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={avatar}
                    alt="DP Preview"
                    className="w-14 h-14 rounded-xl object-cover border momi-border-strong shrink-0"
                  />
                  <input
                    type="text"
                    required
                    value={avatar}
                    onChange={e => setAvatar(e.target.value)}
                    placeholder="Or paste DP image URL..."
                    className="flex-1 momi-input rounded-xl px-4 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs momi-muted mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs momi-muted mb-1">Biography</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={e => setBio(e.target.value)}
                  className="w-full momi-input rounded-xl px-4 py-2.5 text-xs resize-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="min-h-[40px] px-4 py-2 momi-btn-secondary text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || processingUpload !== null}
                  className="min-h-[40px] px-5 py-2 momi-btn-primary text-xs font-semibold rounded-xl"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Library Section Tabs (Clean Scrollable Segmented Bar) */}
      <div className="space-y-2.5">
        <h3 className="font-display text-sm sm:text-base font-bold momi-text px-0.5">
          Library
        </h3>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setProfileTab('notes')}
            className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              profileTab === 'notes' ? 'momi-btn-primary' : 'momi-btn-secondary'
            }`}
          >
            My Notes ({myNotes.length})
          </button>
          <button
            type="button"
            onClick={() => setProfileTab('saves')}
            className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              profileTab === 'saves' ? 'momi-btn-primary' : 'momi-btn-secondary'
            }`}
          >
            Saved ({savedNotes.length})
          </button>
          <button
            type="button"
            onClick={() => setProfileTab('likes')}
            className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              profileTab === 'likes' ? 'momi-btn-primary' : 'momi-btn-secondary'
            }`}
          >
            Liked ({likedNotes.length})
          </button>
          <button
            type="button"
            onClick={() => setProfileTab('transactions')}
            className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
              profileTab === 'transactions' ? 'momi-btn-primary' : 'momi-btn-secondary'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Ledger</span>
          </button>
          <button
            type="button"
            onClick={() => setProfileTab('analytics')}
            className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
              profileTab === 'analytics' ? 'momi-btn-primary' : 'momi-btn-secondary'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Analytics &amp; Coins</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 momi-muted text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin momi-gold" />
          <span>Loading dossier from Supabase...</span>
        </div>
      ) : profileTab === 'analytics' ? (
        <div className="space-y-6">
          {/* Real-Time Daily Visitors Panel */}
          <LiveVisitorsWidget variant="panel" />

          {/* Creator Analytics Dashboard */}
          <div className={`grid grid-cols-1 ${FEATURES.MARKET_ENABLED ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
            <div className="momi-card rounded-2xl p-5 border momi-border">
              <span className="text-[10px] uppercase tracking-wider momi-muted flex items-center gap-1 mb-1">
                <BarChart3 className="w-3.5 h-3.5 momi-gold" /> Total Note Views
              </span>
              <p className="text-2xl font-bold momi-gold font-mono-tabular">24,580</p>
              <p className="text-[11px] text-emerald-400 mt-1 font-mono-tabular">+18.4% this week</p>
            </div>
            <div className="momi-card rounded-2xl p-5 border momi-border">
              <span className="text-[10px] uppercase tracking-wider momi-muted flex items-center gap-1 mb-1">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> Follower Growth
              </span>
              <p className="text-2xl font-bold text-emerald-400 font-mono-tabular">920 Total</p>
              <p className="text-[11px] text-emerald-400 mt-1 font-mono-tabular">+120 new followers</p>
            </div>
            {FEATURES.MARKET_ENABLED && (
              <div className="momi-card rounded-2xl p-5 border momi-border">
                <span className="text-[10px] uppercase tracking-wider momi-muted flex items-center gap-1 mb-1">
                  <ShoppingBag className="w-3.5 h-3.5 text-sky-400" /> Sales Revenue
                </span>
                <p className="text-2xl font-bold text-sky-400 font-mono-tabular">Rs. 38,600 PKR</p>
                <p className="text-[11px] text-sky-400 mt-1 font-mono-tabular">Atelier store sales</p>
              </div>
            )}
          </div>

          {/* Interactive Charts with Recharts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="momi-card rounded-2xl p-5 border momi-border">
              <h4 className="font-display text-sm font-bold momi-text mb-4 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 momi-gold" /> Note Views &amp; Engagement Trend
              </h4>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analyticsData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                    <XAxis dataKey="day" stroke="#a1a1aa" fontSize={11} />
                    <YAxis stroke="#a1a1aa" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: 12, fontSize: 12 }} />
                    <Area type="monotone" dataKey="views" stroke="#fbbf24" fill="#fbbf24" fillOpacity={0.2} name="Views" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {FEATURES.MARKET_ENABLED ? (
              <div className="momi-card rounded-2xl p-5 border momi-border">
                <h4 className="font-display text-sm font-bold momi-text mb-4 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" /> Product Sales Revenue (PKR)
                </h4>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analyticsData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                      <XAxis dataKey="day" stroke="#a1a1aa" fontSize={11} />
                      <YAxis stroke="#a1a1aa" fontSize={11} />
                      <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: 12, fontSize: 12 }} />
                      <Bar dataKey="revenue" fill="#34d399" radius={[6, 6, 0, 0]} name="Revenue (PKR)" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              <div className="momi-card rounded-2xl p-5 border momi-border">
                <h4 className="font-display text-sm font-bold momi-text mb-4 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" /> Follower Growth Trend
                </h4>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analyticsData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                      <XAxis dataKey="day" stroke="#a1a1aa" fontSize={11} />
                      <YAxis stroke="#a1a1aa" fontSize={11} />
                      <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: 12, fontSize: 12 }} />
                      <Bar dataKey="followers" fill="#34d399" radius={[6, 6, 0, 0]} name="Followers" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>

          {/* Coin Packages & Perks Store */}
          <div className="momi-hero rounded-2xl p-6 border momi-border space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] momi-gold font-semibold">In-Game Currency &amp; Perks</p>
                <h3 className="font-display text-lg font-bold momi-text">MomiCore Coin Packages &amp; Verified Benefits</h3>
              </div>
              <Coins className="w-8 h-8 momi-gold shrink-0" />
            </div>
            <p className="text-xs momi-muted">
              Acquire coin packages to fund your creator studio, unlock priority reach, and activate VIP benefits instantly.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="momi-card rounded-2xl p-5 border momi-border flex flex-col justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-amber-400 bg-amber-400/10 px-2.5 py-1 rounded-md">Starter Creator Pack</span>
                  <p className="text-xl font-bold momi-gold mt-3 font-mono-tabular">1,000 Coins</p>
                  <p className="text-xs font-bold text-emerald-400 mt-1 font-mono-tabular">Rs. 10,000 PKR</p>
                  <ul className="text-xs momi-muted space-y-2 mt-4">
                    <li className="flex items-center gap-2"><ShieldCheck className="w-3.5 h-3.5 momi-gold shrink-0" /> Verified Creator Badge</li>
                    <li className="flex items-center gap-2"><Sparkles className="w-3.5 h-3.5 momi-gold shrink-0" /> Priority Video Reach</li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => handleBuyCoinPackage(1000, 10000, 'Starter Creator Pack')}
                  className="w-full mt-5 min-h-[40px] momi-btn-primary text-xs font-semibold rounded-xl"
                >
                  Acquire Pack
                </button>
              </div>

              <div className="momi-card rounded-2xl p-5 border-2 border-amber-500/50 flex flex-col justify-between relative shadow-xl">
                <span className="absolute -top-3 right-4 bg-amber-400 text-zinc-950 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full shadow">Most Popular</span>
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-purple-400 bg-purple-400/10 px-2.5 py-1 rounded-md">Pro Mogul Pack</span>
                  <p className="text-xl font-bold momi-gold mt-3 font-mono-tabular">10,000 Coins</p>
                  <p className="text-xs font-bold text-emerald-400 mt-1 font-mono-tabular">Rs. 100,000 PKR</p>
                  <ul className="text-xs momi-muted space-y-2 mt-4">
                    <li className="flex items-center gap-2"><ShieldCheck className="w-3.5 h-3.5 momi-gold shrink-0" /> VIP Cinema Broadcasts</li>
                    <li className="flex items-center gap-2"><Zap className="w-3.5 h-3.5 momi-gold shrink-0" /> Infinite Monetization Perks</li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => handleBuyCoinPackage(10000, 100000, 'Pro Mogul Pack')}
                  className="w-full mt-5 min-h-[40px] momi-btn-primary text-xs font-semibold rounded-xl"
                >
                  Acquire Pack
                </button>
              </div>

              <div className="momi-card rounded-2xl p-5 border momi-border flex flex-col justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-400 bg-emerald-400/10 px-2.5 py-1 rounded-md">Ultimate Empire Pack</span>
                  <p className="text-xl font-bold momi-gold mt-3 font-mono-tabular">50,000 Coins</p>
                  <p className="text-xs font-bold text-emerald-400 mt-1 font-mono-tabular">Rs. 500,000 PKR</p>
                  <ul className="text-xs momi-muted space-y-2 mt-4">
                    <li className="flex items-center gap-2"><ShieldCheck className="w-3.5 h-3.5 momi-gold shrink-0" /> Master Owner Clearance</li>
                    <li className="flex items-center gap-2"><Sparkles className="w-3.5 h-3.5 momi-gold shrink-0" /> All VIP Platform Perks</li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => handleBuyCoinPackage(50000, 500000, 'Ultimate Empire Pack')}
                  className="w-full mt-5 min-h-[40px] momi-btn-primary text-xs font-semibold rounded-xl"
                >
                  Acquire Pack
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : profileTab === 'transactions' ? (
        <div className="space-y-6">
          {/* Financial Overview Cards */}
          <div className={`grid grid-cols-2 ${FEATURES.MARKET_ENABLED ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-2.5 sm:gap-3.5`}>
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
                <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" /> <span className="truncate">Grants</span>
              </span>
              <p className="text-sm sm:text-base font-bold text-purple-400 mt-1.5 font-mono-tabular break-words">
                +Rs. {userTransactions.filter(t => t.type === 'admin_grant' && t.status === 'completed').reduce((s, t) => s + Math.abs(t.amountPkr), 0).toLocaleString()} PKR
              </p>
              <p className="text-[10px] momi-muted">Admin Additions</p>
            </div>

            {FEATURES.MARKET_ENABLED && (
              <div className="momi-card rounded-2xl p-3 sm:p-4 min-w-0">
                <span className="text-[10px] uppercase tracking-[0.12em] momi-muted flex items-center gap-1">
                  <ShoppingBag className="w-3.5 h-3.5 text-sky-400 shrink-0" /> <span className="truncate">Purchases</span>
                </span>
                <p className="text-sm sm:text-base font-bold text-sky-400 mt-1.5 font-mono-tabular break-words">
                  -Rs. {userTransactions.filter(t => t.type === 'market_purchase' && t.status === 'completed').reduce((s, t) => s + Math.abs(t.amountPkr), 0).toLocaleString()} PKR
                </p>
                <p className="text-[10px] momi-muted">Creator Store</p>
              </div>
            )}
          </div>

          {/* Transaction Filter Controls */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            <span className="text-xs momi-muted flex items-center gap-1 mr-1 shrink-0">
              <Filter className="w-3.5 h-3.5" /> Filter:
            </span>
            {[
              { id: 'all', label: `All (${userTransactions.length})` },
              { id: 'deposit', label: `Deposits (${userTransactions.filter(t => t.type === 'deposit').length})` },
              { id: 'admin_grant', label: `Grants (${userTransactions.filter(t => t.type === 'admin_grant').length})` },
              ...(FEATURES.MARKET_ENABLED
                ? [{ id: 'market_purchase', label: `Purchases (${userTransactions.filter(t => t.type === 'market_purchase').length})` }]
                : []),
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
                {FEATURES.MARKET_ENABLED
                  ? 'Submit an Easypaisa deposit or make a marketplace purchase to view live ledger updates here.'
                  : 'Submit an Easypaisa deposit or review your credit grants to view live ledger updates here.'}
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
                            : tx.type === 'admin_grant'
                            ? 'bg-purple-500/15 text-purple-400'
                            : 'bg-sky-500/15 text-sky-400'
                        }`}
                      >
                        {tx.type === 'deposit' && <ArrowDownLeft className="w-4 h-4" />}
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
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right sm:pl-4 sm:border-l momi-border font-mono-tabular">
                      <p className={`text-xs sm:text-sm font-bold ${isPositive ? 'text-emerald-400' : 'text-sky-400'}`}>
                        {isPositive ? '+' : ''}{tx.amountCoins.toLocaleString()} Coins
                      </p>
                      <p className="text-[11px] momi-muted">
                        Rs. {tx.amountPkr.toLocaleString()} PKR
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-display text-base font-bold momi-text">
              {profileTab === 'notes' ? 'Published Notes' : profileTab === 'saves' ? 'Saved Dossiers' : 'Liked Notes'} ({
                profileTab === 'notes' ? myNotes.length : profileTab === 'saves' ? savedNotes.length : likedNotes.length
              })
            </h3>
          </div>

          {(profileTab === 'notes' ? myNotes : profileTab === 'saves' ? savedNotes : likedNotes).length === 0 ? (
            <div className="momi-card rounded-2xl p-12 text-center momi-muted text-xs">
              No notes found in this section.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(profileTab === 'notes' ? myNotes : profileTab === 'saves' ? savedNotes : likedNotes).map(note => {
                const canDelete =
                  currentUser.isAdmin || currentUser.id === note.userId || note.id.startsWith('local_');
                const isConfirming = confirmDeleteNoteId === note.id;
                const isDeleting = deletingNoteId === note.id;

                return (
                  <div
                    key={note.id}
                    onClick={() => onSelectNote(note)}
                    className="momi-card rounded-2xl p-4 cursor-pointer hover:border-[var(--momi-gold)] transition-all flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="relative w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-black">
                        <img
                          src={note.images?.[0] || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg'}
                          alt={note.title}
                          className="w-full h-full object-cover"
                        />
                        <MomiWatermarkOverlay variant="compact" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-semibold text-xs momi-text truncate mb-1">{note.title}</h4>
                        <p className="text-[11px] momi-muted line-clamp-2 leading-tight">{note.content}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t momi-border text-[11px] momi-muted font-mono-tabular">
                      <span>{new Date(note.createdAt).toLocaleDateString()}</span>
                      <div className="flex items-center gap-2">
                        <span className="flex items-center gap-1 text-rose-400">
                          <Heart className="w-3.5 h-3.5 fill-current" /> {note.likes}
                        </span>

                        {canDelete && (
                          isConfirming ? (
                            <div
                              onClick={e => e.stopPropagation()}
                              className="flex items-center gap-1"
                            >
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteNote(note.id)}
                                className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[10px] font-semibold flex items-center gap-1 disabled:opacity-50"
                              >
                                {isDeleting && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>Delete</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteNoteId(null)}
                                className="px-2 py-1 rounded-lg momi-btn-secondary text-[10px] font-semibold"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title="Delete post"
                              onClick={e => {
                                e.stopPropagation();
                                setConfirmDeleteNoteId(note.id);
                              }}
                              className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
