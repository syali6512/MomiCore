import React, { useCallback, useEffect, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { supabaseService } from '../services/supabaseService';
import { MomiThemeMode, formatThemeModeLabel } from '../lib/theme';
import { MomiLogo } from './MomiLogo';
import { VerifiedBadge } from './VerifiedBadge';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import {
  AlertCircle,
  Award,
  Bookmark,
  Calendar,
  Camera,
  CheckCircle2,
  Film,
  Heart,
  Loader2,
  LogOut,
  MonitorPlay,
  ShieldCheck,
  SlidersHorizontal,
  SunMoon,
  X,
} from 'lucide-react';

interface StudioPostTile {
  id: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  thumbnailUrl?: string;
  caption: string;
  category: string;
  durationSeconds: number;
  likesCount: number;
}

interface StudioProfileViewProps {
  currentUser: User | null;
  isOwner: boolean;
  themeMode: MomiThemeMode;
  onSelectTheme: (mode: MomiThemeMode) => void;
  onOpenAuth: () => void;
  onOpenShorts: () => void;
  onOpenJanuary13: () => void;
  onOpenOwnerDashboard: () => void;
  onUpdateUser: (user: User) => void;
  onLogout: () => Promise<void> | void;
}

export const StudioProfileView: React.FC<StudioProfileViewProps> = ({
  currentUser,
  isOwner,
  themeMode,
  onSelectTheme,
  onOpenAuth,
  onOpenShorts,
  onOpenJanuary13,
  onOpenOwnerDashboard,
  onUpdateUser,
  onLogout,
}) => {
  const [tab, setTab] = useState<'shorts' | 'landscape' | 'saved'>('shorts');
  const [posts, setPosts] = useState<StudioPostTile[]>([]);
  const [loading, setLoading] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(currentUser?.name || '');
  const [editBio, setEditBio] = useState(currentUser?.bio || '');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState(currentUser?.avatar || '');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    setEditName(currentUser?.name || '');
    setEditBio(currentUser?.bio || '');
    setAvatarPreview(currentUser?.avatar || '');
  }, [currentUser]);

  const loadMyStudioPosts = useCallback(async () => {
    if (!currentUser || !isSupabaseConfigured) {
      setPosts([]);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('posts')
        .select('id, media_type, media_url, thumbnail_url, caption, category, duration_seconds, likes_count')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        setPosts(
          data.map((r: any) => ({
            id: String(r.id),
            mediaType: r.media_type === 'video' ? 'video' : 'image',
            mediaUrl: String(r.media_url || ''),
            thumbnailUrl: r.thumbnail_url ? String(r.thumbnail_url) : undefined,
            caption: String(r.caption || ''),
            category: String(r.category || 'General'),
            durationSeconds: Number(r.duration_seconds || 0),
            likesCount: Number(r.likes_count || 0),
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadMyStudioPosts();
  }, [loadMyStudioPosts]);

  const showToast = (text: string) => {
    setToastMsg(text);
    window.setTimeout(() => setToastMsg(prev => (prev === text ? null : prev)), 3000);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSaving(true);
    setEditError('');
    try {
      let nextAvatar = currentUser.avatar;
      if (avatarFile && isSupabaseConfigured) {
        const ext = avatarFile.name.split('.').pop() || 'jpg';
        const filePath = `uploads/avatar_${currentUser.id}_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from('shorts').upload(filePath, avatarFile, {
          upsert: true,
          contentType: avatarFile.type || 'image/jpeg',
        });
        if (upErr) throw new Error(upErr.message);
        const { data: pubData } = supabase.storage.from('shorts').getPublicUrl(filePath);
        if (pubData?.publicUrl) nextAvatar = pubData.publicUrl;
      }

      const updated = await supabaseService.updateProfile(currentUser.id, {
        name: editName.trim() || currentUser.name,
        bio: editBio.trim(),
        avatar: nextAvatar,
      });
      onUpdateUser(updated);
      setIsEditing(false);
      setAvatarFile(null);
      showToast('Studio profile saved!');
    } catch (err: any) {
      setEditError(err?.message || 'Could not save Studio changes.');
    } finally {
      setSaving(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="min-h-[100dvh] w-full momi-shell pb-24 flex flex-col justify-between px-4 py-6">
        <div className="max-w-md mx-auto w-full flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MomiLogo size={32} />
            <span className="font-display text-base font-bold momi-gold">Studio</span>
          </div>
          <div className="flex items-center gap-1.5">
            {(['momi', 'dark', 'light'] as MomiThemeMode[]).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => onSelectTheme(mode)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold ${
                  themeMode === mode ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                }`}
              >
                {formatThemeModeLabel(mode)}
              </button>
            ))}
          </div>
        </div>

        <main className="max-w-sm mx-auto w-full my-auto momi-hero rounded-3xl p-6 text-center space-y-4">
          <MomiLogo size={60} className="mx-auto" />
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold momi-gold">Your Studio</h1>
            <p className="text-xs momi-muted leading-relaxed">
              Sign in or create your Studio to publish 9:16 Shorts, Landscape films, and unlock First 100 Pioneer Verified status.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full min-h-[44px] rounded-full mc-btn-copper text-sm font-bold"
          >
            Sign In / Create Studio
          </button>
          <button
            type="button"
            onClick={onOpenJanuary13}
            className="w-full min-h-[40px] rounded-full mc-btn-raised text-xs font-semibold momi-gold flex items-center justify-center gap-1.5"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>First 100 Pioneers · Jan 13, 2027</span>
          </button>
        </main>

        <div className="h-8" />
      </div>
    );
  }

  const videoUploadsCount = posts.filter(p => p.mediaType === 'video').length;
  const pioneerTarget = 5;
  const pioneerProgress = Math.min(pioneerTarget, videoUploadsCount);
  const shortPosts = posts.filter(
    p => p.durationSeconds < 120 && !p.category.toLowerCase().startsWith('landscape')
  );
  const landscapePosts = posts.filter(
    p => p.durationSeconds >= 120 || p.category.toLowerCase().startsWith('landscape')
  );
  const displayedPosts = tab === 'landscape' ? landscapePosts : shortPosts;

  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-24">
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#1b080d]/95 border border-[#d89756]/60 text-[#fbf4e8] text-xs font-semibold shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b px-3 sm:px-4 py-2.5">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MomiLogo size={30} />
            <span className="font-display text-base font-bold momi-gold truncate">
              @{currentUser.username}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenJanuary13}
              className="mc-btn-copper h-8 px-2.5 rounded-full text-[11px] font-bold flex items-center gap-1"
            >
              <Calendar className="w-3 h-3" />
              <span>Jan 13</span>
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              aria-label="Sign Out"
              className="mc-btn-raised h-8 px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5 momi-gold" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-3 sm:px-4 pt-3 space-y-4">
        {/* Studio Cover & Identity Card */}
        <section className="momi-card rounded-2xl overflow-hidden">
          <div className="relative h-24 bg-black overflow-hidden">
            <img
              src={sanitizeMediaSrc(currentUser.bannerUrl, '/media/posters/poster_cinema_horizon.jpg')}
              alt={currentUser.name}
              className="w-full h-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
          </div>

          <div className="px-4 pb-4 -mt-9 relative z-10 space-y-3">
            <div className="flex items-end justify-between gap-3">
              <img
                src={sanitizeMediaSrc(
                  currentUser.avatar?.includes('momiroot_custom_logo')
                    ? ''
                    : currentUser.avatar,
                  '/media/posters/poster_cinema_horizon.jpg'
                )}
                alt={currentUser.name}
                className="w-18 h-18 rounded-full object-cover border-2 border-[#d89756] bg-black shadow-xl"
              />
              <button
                type="button"
                onClick={() => {
                  setEditError('');
                  setIsEditing(true);
                }}
                className="mc-btn-raised h-9 px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 momi-gold" />
                <span>Edit Studio</span>
              </button>
            </div>

            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="font-display text-lg font-bold momi-text">{currentUser.name}</h1>
                <VerifiedBadge
                  isVerified={currentUser.isVerified}
                  isAdmin={currentUser.isAdmin}
                  mode="icon"
                />
                {(currentUser.isVerified || pioneerProgress >= 5) && (
                  <span className="px-2 py-0.5 rounded-full border border-[#d89756]/75 bg-[#2f0613]/85 text-[10px] font-bold uppercase tracking-wider text-[#eeb97a]">
                    BADGE
                  </span>
                )}
              </div>
              <p className="text-xs momi-muted mt-0.5">
                @{currentUser.username} · {posts.length} Studio Posts
              </p>
              {currentUser.bio && (
                <p className="text-xs momi-text opacity-90 mt-1.5 leading-relaxed">
                  {currentUser.bio}
                </p>
              )}
            </div>

            {/* Theme Mode Switcher (Light / Dark / Momi) */}
            <div className="pt-2 border-t momi-border flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold momi-muted flex items-center gap-1.5">
                <SunMoon className="w-3.5 h-3.5 momi-gold" />
                <span>Theme Mode</span>
              </span>
              <div className="flex items-center gap-1.5">
                {(['momi', 'dark', 'light'] as MomiThemeMode[]).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSelectTheme(mode)}
                    className={`min-h-[30px] px-3 rounded-full text-[11px] font-bold ${
                      themeMode === mode ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                    }`}
                  >
                    {formatThemeModeLabel(mode)}
                  </button>
                ))}
              </div>
            </div>

            {/* Owner Console Button (for Platform Owner) */}
            {isOwner && (
              <button
                type="button"
                onClick={onOpenOwnerDashboard}
                className="w-full min-h-[40px] rounded-xl mc-btn-copper text-xs font-bold flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Open Owner Studio Dashboard</span>
              </button>
            )}
          </div>
        </section>

        {/* Pioneer 5-Video Verification Tracker Card */}
        <section className="momi-hero rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 momi-gold" />
              <h2 className="font-display text-xs sm:text-sm font-bold momi-gold uppercase tracking-wider">
                First 100 Pioneers Status
              </h2>
            </div>
            <span className="text-xs font-mono-tabular font-bold momi-gold">
              {pioneerProgress} / {pioneerTarget} Videos
            </span>
          </div>
          <div className="h-2 rounded-full bg-black/45 border border-[#d89756]/35 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#c88644] to-[#eab97c] transition-all duration-300"
              style={{ width: `${(pioneerProgress / pioneerTarget) * 100}%` }}
            />
          </div>
          <p className="text-[11px] momi-text opacity-90">
            Upload 5 videos (Shorts 9:16 / long) to unlock{' '}
            <span className="mc-copper-glow">&ldquo;Verified&rdquo;</span> +{' '}
            <span className="mc-copper-glow">&ldquo;BADGE&rdquo;</span> +{' '}
            <span className="mc-copper-glow">&ldquo;EXTRA 25%&rdquo;</span> Revenue.
          </p>
        </section>

        {/* Studio Content Tabs */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTab('shorts')}
            className={`min-h-[38px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
              tab === 'shorts' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Shorts ({shortPosts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('landscape')}
            className={`min-h-[38px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
              tab === 'landscape' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            <MonitorPlay className="w-3.5 h-3.5" />
            <span>Landscape ({landscapePosts.length})</span>
          </button>
        </div>

        {/* Posts Grid */}
        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs momi-muted">
            <Loader2 className="w-5 h-5 animate-spin momi-gold" />
            <span>Loading Studio uploads...</span>
          </div>
        ) : displayedPosts.length === 0 ? (
          <div className="momi-card rounded-2xl p-8 text-center space-y-3">
            <Bookmark className="w-8 h-8 momi-gold mx-auto opacity-80" />
            <p className="text-xs momi-muted">
              No {tab === 'landscape' ? 'Landscape 16:9' : '9:16 Short'} uploads in your Studio yet.
            </p>
            <button
              type="button"
              onClick={onOpenShorts}
              className="mc-btn-copper px-5 py-2 rounded-full text-xs font-bold"
            >
              Upload Now
            </button>
          </div>
        ) : (
          <div className={`grid ${tab === 'landscape' ? 'grid-cols-1 gap-3' : 'grid-cols-3 gap-1.5'}`}>
            {displayedPosts.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={onOpenShorts}
                className={`relative ${
                  tab === 'landscape' ? 'aspect-video rounded-2xl' : 'aspect-[3/4] rounded-xl'
                } overflow-hidden bg-black border border-[#d89756]/30 group`}
              >
                <img
                  src={sanitizeMediaSrc(
                    item.mediaType === 'image' ? item.mediaUrl : item.thumbnailUrl,
                    '/media/posters/poster_cinema_horizon.jpg'
                  )}
                  alt={item.caption || 'Studio upload'}
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                <span className="absolute bottom-1.5 left-2 text-[10px] font-bold text-white flex items-center gap-1">
                  <Heart className="w-3 h-3 fill-white" />
                  <span>{item.likesCount}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Edit Studio Modal */}
      {isEditing && (
        <div
          onClick={() => setIsEditing(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm momi-modal rounded-3xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold momi-gold">Edit Studio</h3>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                aria-label="Close edit"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-950/85 border border-rose-400/50 text-rose-100 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="flex items-center gap-3">
                <label className="relative w-16 h-16 rounded-full overflow-hidden border-2 border-[#d89756] cursor-pointer shrink-0">
                  <img
                    src={sanitizeMediaSrc(avatarPreview, '/media/posters/poster_cinema_horizon.jpg')}
                    alt="Studio avatar"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                    <Camera className="w-4 h-4 text-white" />
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setAvatarFile(f);
                      setAvatarPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
                <span className="text-xs momi-muted">Tap photo to update Studio portrait</span>
              </div>

              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Studio Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl momi-input px-3.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Bio</label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={e => setEditBio(e.target.value)}
                  className="w-full rounded-xl momi-input px-3.5 py-2.5 text-sm resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] rounded-full mc-btn-copper text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Save Studio</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
