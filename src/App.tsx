import React, { useState, useEffect, useCallback, lazy, Suspense, useRef } from 'react';
import { User, Note, Product, LongVideo } from './types';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { initAutoUpdate, applyAppUpdate, AppUpdateInfo } from './lib/autoUpdate';
import { useRealtimeVisitors } from './lib/visitorTracker';
import { supabaseService } from './services/supabaseService';
import { FEATURES } from './config/features';
import { HomeFeed } from './components/HomeFeed';
import { AuthModal } from './components/AuthModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { Drawer } from './components/Drawer';
import { NoteDetailModal } from './components/NoteDetailModal';
import { CreateNoteModal } from './components/CreateNoteModal';

const MarketView = lazy(() => import('./components/MarketView').then(m => ({ default: m.MarketView })));
const MessagesView = lazy(() => import('./components/MessagesView').then(m => ({ default: m.MessagesView })));
const ProfileView = lazy(() => import('./components/ProfileView').then(m => ({ default: m.ProfileView })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const SettingsView = lazy(() => import('./components/SettingsView').then(m => ({ default: m.SettingsView })));
const VideosChannelsView = lazy(() => import('./components/VideosChannelsView').then(m => ({ default: m.VideosChannelsView })));
const RoyaltyFreeLibraryView = lazy(() =>
  import('./components/RoyaltyFreeLibraryView').then(m => ({ default: m.RoyaltyFreeLibraryView }))
);
const NotificationsView = lazy(() =>
  import('./components/NotificationsView').then(m => ({ default: m.NotificationsView }))
);

import {
  Menu,
  Home as HomeIcon,
  ShoppingBag,
  Plus,
  MessageCircle,
  User as UserIcon,
  AlertTriangle,
  LogIn,
  Tv,
  Palette,
  Check,
  Download,
  X as CloseIcon,
  Lock,
  Bell,
  Search,
} from 'lucide-react';

export type ThemeMode = 'obsidian' | 'crimson_jade' | 'aurelian_emerald' | 'astral_nocturne' | 'ivory_marble';

interface ThemeOption {
  id: ThemeMode;
  name: string;
  subtitle: string;
  swatch: string;
  metaColor: string;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'crimson_jade',
    name: 'Crimson & Jade',
    subtitle: 'Crimson accents & dark jade base',
    swatch: 'linear-gradient(135deg, #FF2442 0%, #0D3B2C 100%)',
    metaColor: '#07070B',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Velvet',
    subtitle: 'Deep charcoal & rose gold',
    swatch: 'linear-gradient(135deg, #111115 0%, #D4AF37 100%)',
    metaColor: '#0B0B0E',
  },
  {
    id: 'aurelian_emerald',
    name: 'Aurelian Emerald',
    subtitle: 'Emerald dark & metallic gold',
    swatch: 'linear-gradient(135deg, #064E3B 0%, #F59E0B 100%)',
    metaColor: '#051A14',
  },
  {
    id: 'astral_nocturne',
    name: 'Astral Nocturne',
    subtitle: 'Midnight indigo & cyber violet',
    swatch: 'linear-gradient(135deg, #1E1B4B 0%, #8B5CF6 100%)',
    metaColor: '#090818',
  },
  {
    id: 'ivory_marble',
    name: 'Ivory Marble',
    subtitle: 'Clean alabaster & dark slate',
    swatch: 'linear-gradient(135deg, #F8FAFC 0%, #334155 100%)',
    metaColor: '#F1F5F9',
  },
];

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'crimson_jade';
  try {
    const saved = window.localStorage.getItem('momi_theme') as ThemeMode;
    if (saved && THEME_OPTIONS.some(t => t.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors in locked WebViews
  }
  return 'crimson_jade';
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(() => supabaseService.getLocallyStoredUser());
  const [currentView, setCurrentView] = useState<'home' | 'market' | 'videos' | 'messages' | 'profile' | 'admin' | 'settings' | 'notifications' | 'library' | string>('home');
  const [notes, setNotes] = useState<Note[]>([]);
  const [longVideos, setLongVideos] = useState<LongVideo[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState<boolean>(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const [isHeaderSearchOpen, setIsHeaderSearchOpen] = useState(false);
  const [headerSearchQuery, setHeaderSearchQuery] = useState('');
  const themeMenuRef = useRef<HTMLDivElement>(null);

  // Modals & Auto-Update
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isResetPasswordOpen, setIsResetPasswordOpen] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createPrefill, setCreatePrefill] = useState<{
    tab?: 'note' | 'long_video' | 'drafts';
    videoUrl?: string;
    title?: string;
    content?: string;
  }>({});
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  useRealtimeVisitors(currentView);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const activeTheme = THEME_OPTIONS.find(t => t.id === theme);
    if (activeTheme) {
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', activeTheme.metaColor);
    }
    try {
      window.localStorage.setItem('momi_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setIsThemeMenuOpen(false);
      }
    };
    if (isThemeMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isThemeMenuOpen]);

  const loadProducts = useCallback(async () => {
    if (!FEATURES.MARKET_ENABLED || !isSupabaseConfigured) {
      setProducts([]);
      setProductsLoading(false);
      setProductsError(null);
      return;
    }
    setProductsLoading(true);
    setProductsError(null);
    try {
      const latestProducts = await supabaseService.getProducts();
      setProducts(latestProducts);
    } catch (err: any) {
      setProductsError(err?.message || 'Could not load products from Supabase.');
      setProducts([]);
    } finally {
      setProductsLoading(false);
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    await loadProducts();
    if (!isSupabaseConfigured) {
      return;
    }
    try {
      const [profile, latestVideos] = await Promise.all([
        supabaseService.getCurrentProfile(),
        supabaseService.getLongVideos().catch(() => [] as LongVideo[]),
      ]);
      setLongVideos(latestVideos);
      if (profile) {
        setCurrentUser(profile);
        const latestNotes = await supabaseService.getNotes();
        setNotes(latestNotes);
      }
    } catch (err) {
      console.error('Refresh error:', err);
    }
  }, [loadProducts]);

  // Check for Supabase Magic Link / Password Recovery hash or query parameters on mount
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const hash = window.location.hash;
    const search = window.location.search;
    const fullUrl = window.location.href;

    if (
      hash.includes('type=recovery') ||
      hash.includes('access_token=') ||
      search.includes('type=recovery') ||
      search.includes('access_token=') ||
      fullUrl.includes('type=recovery')
    ) {
      // If it's a recovery link, open the direct reset password modal
      if (hash.includes('type=recovery') || search.includes('type=recovery')) {
        setIsResetPasswordOpen(true);
      } else {
        // Magic link login or token session exchange
        supabase.auth.getSession().then(({ data }) => {
          if (data.session?.user) {
            handleRefresh();
            setCurrentView('home');
          }
        });
      }
    }

    supabase.auth
      .getSession()
      .then(() => handleRefresh())
      .catch(err => console.error('Session error:', err));

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsResetPasswordOpen(true);
      }
      if (event === 'SIGNED_OUT') {
        supabaseService.clearLocallyStoredUser();
        setCurrentUser(null);
        setNotes([]);
      } else if (session?.user) {
        handleRefresh();
      }
    });

    const triggerAutoSync = () => {
      handleRefresh();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerAutoSync();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', triggerAutoSync);

    return () => {
      listener.subscription.unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', triggerAutoSync);
    };
  }, [handleRefresh]);

  useEffect(() => {
    const stopAutoUpdate = initAutoUpdate(info => setAvailableUpdate(info));
    loadProducts();
    return () => {
      stopAutoUpdate();
    };
  }, [loadProducts]);

  // Live Supabase Realtime auto-sync for feed notes, market products, and user wallet balance
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        handleRefresh();
      }, 600);
    };

    const channel = supabase.channel('momicore-live-sync');
    if (FEATURES.MARKET_ENABLED) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, scheduleRefresh);
    }
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, scheduleRefresh);

    if (currentUser?.id) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${currentUser.id}` },
        scheduleRefresh
      );
    }

    channel.subscribe();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      supabase.removeChannel(channel);
    };
  }, [currentUser?.id, handleRefresh]);

  const handleLogout = async () => {
    await supabaseService.signOut();
    setCurrentUser(null);
    setNotes([]);
    setCurrentView('home');
  };

  const activeThemeMeta = THEME_OPTIONS.find(t => t.id === theme) || THEME_OPTIONS[0];

  return (
    <div className="min-h-[100dvh] flex flex-col momi-theme-root text-[#f4f1ea] font-sans antialiased selection:bg-[var(--momi-gold)] selection:text-black">
      {/* Clean Single-Row Top Bar (Mobile-First, YouTube-Inspired Hierarchy) */}
      <header className="sticky top-0 z-40 w-full backdrop-blur-2xl border-b momi-border px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/5 flex items-center justify-center shrink-0 transition-colors momi-text"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setCurrentView('home');
              setIsHeaderSearchOpen(false);
              setHeaderSearchQuery('');
            }}
            className="flex items-center gap-2 text-left min-w-0"
          >
            <img
              src="/assets/aistudio/momiroot_custom_logo.jpg"
              alt="MomiCore"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border momi-border-strong shrink-0"
              referrerPolicy="no-referrer"
            />
            <span className="font-display font-bold text-base sm:text-lg tracking-tight momi-text whitespace-nowrap truncate">
              MomiCore
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Notifications Bell */}
          <button
            type="button"
            onClick={() => setCurrentView(currentView === 'notifications' ? 'home' : 'notifications')}
            aria-label="Open notifications"
            className={`relative min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors ${
              currentView === 'notifications' ? 'bg-white/10 momi-gold' : 'hover:bg-white/5 momi-text'
            }`}
          >
            <Bell className="w-5 h-5" />
            {(longVideos.length > 0 || notes.length > 0) && currentView !== 'notifications' && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF2442] text-white text-[9px] font-bold flex items-center justify-center leading-none">
                {Math.min(9, longVideos.length + notes.length)}+
              </span>
            )}
          </button>

          {/* Search Toggle */}
          <button
            type="button"
            onClick={() => setIsHeaderSearchOpen(v => !v)}
            aria-label="Search MomiCore"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors ${
              isHeaderSearchOpen ? 'bg-white/10 momi-gold' : 'hover:bg-white/5 momi-text'
            }`}
          >
            {isHeaderSearchOpen ? <CloseIcon className="w-5 h-5" /> : <Search className="w-5 h-5" />}
          </button>

          {/* Compact Theme Switcher */}
          <div className="relative" ref={themeMenuRef}>
            <button
              type="button"
              onClick={() => setIsThemeMenuOpen(v => !v)}
              title={`Theme: ${activeThemeMeta.name}`}
              aria-label="Select theme"
              className="min-h-[40px] px-2 sm:px-2.5 rounded-xl hover:bg-white/5 flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <span
                className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                style={{ background: activeThemeMeta.swatch }}
              />
              <Palette className="w-4 h-4 momi-gold sm:hidden" />
              <span className="hidden md:inline text-xs momi-muted">{activeThemeMeta.name}</span>
            </button>

            {isThemeMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] momi-modal rounded-2xl p-3 z-50 space-y-1.5">
                <div className="px-2 py-1.5 border-b momi-border flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[0.2em] momi-gold font-bold">
                    Studio Themes
                  </span>
                  <span className="text-[10px] momi-muted">5 Presets</span>
                </div>
                {THEME_OPTIONS.map(opt => {
                  const selected = opt.id === theme;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTheme(opt.id);
                        setIsThemeMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-xl text-left transition-all ${
                        selected
                          ? 'momi-surface-elevated border momi-border-strong'
                          : 'hover:bg-white/5 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-7 h-7 rounded-lg border border-white/25 shadow-inner shrink-0"
                          style={{ background: opt.swatch }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold momi-text truncate">{opt.name}</p>
                          <p className="text-[10px] momi-muted truncate">{opt.subtitle}</p>
                        </div>
                      </div>
                      {selected && <Check className="w-4 h-4 momi-gold shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {currentUser ? (
            <button
              type="button"
              onClick={() => setCurrentView('profile')}
              aria-label="Open Me & Library"
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border transition-all shrink-0 ml-0.5 ${
                currentView === 'profile' ? 'border-[var(--momi-gold)] ring-2 ring-amber-400/30' : 'momi-border-strong'
              }`}
            >
              <img src={currentUser.avatar} alt={currentUser.name} className="w-full h-full object-cover" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsAuthOpen(true)}
              className="min-h-[36px] flex items-center gap-1.5 px-3 py-1.5 momi-btn-primary text-xs font-semibold rounded-full whitespace-nowrap shrink-0 ml-0.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </header>

      {/* Expandable Inline Search Strip */}
      {isHeaderSearchOpen && (
        <div className="sticky top-14 z-30 w-full backdrop-blur-xl border-b momi-border px-3 sm:px-5 py-2 bg-black/75">
          <div className="max-w-3xl mx-auto relative flex items-center gap-2">
            <Search className="w-4 h-4 momi-muted absolute left-3.5" />
            <input
              type="text"
              value={headerSearchQuery}
              onChange={e => setHeaderSearchQuery(e.target.value)}
              placeholder="Search videos, creator notes, stock audio, or tags..."
              className="w-full momi-input rounded-full pl-10 pr-9 py-2 text-xs"
              autoFocus
            />
            {headerSearchQuery && (
              <button
                type="button"
                onClick={() => setHeaderSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 w-6 h-6 rounded-full flex items-center justify-center momi-muted hover:momi-text"
              >
                <CloseIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Supabase Key Missing Banner */}
      {!isSupabaseConfigured && (
        <div className="max-w-7xl mx-auto w-full px-4 pt-3 relative z-10">
          <div className="bg-amber-500/15 border border-amber-500/40 rounded-xl p-3 flex items-center gap-3 text-xs momi-text">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Paste your <code className="font-mono momi-gold">VITE_SUPABASE_PUBLISHABLE_KEY</code> in{' '}
              <code className="font-mono momi-gold">.env</code> and run{' '}
              <code className="font-mono momi-gold">supabase_schema.sql</code> in Supabase SQL Editor to enable sign-in and live queries.
            </span>
          </div>
        </div>
      )}

      {/* Optional PWA / Store Update Available Banner */}
      {availableUpdate && !updateDismissed && (
        <div className="max-w-7xl mx-auto w-full px-3 sm:px-4 pt-3 relative z-10">
          <div className="momi-hero rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <Download className="w-4 h-4 momi-gold shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold momi-text">
                  MomiCore v{availableUpdate.version} Update Available
                </p>
                {availableUpdate.notes && (
                  <p className="text-[11px] momi-muted truncate">{availableUpdate.notes}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {availableUpdate.isWebUpdate ? (
                <button
                  type="button"
                  onClick={() => void applyAppUpdate(availableUpdate.buildId)}
                  className="min-h-[34px] px-3.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Update Now</span>
                </button>
              ) : (
                <a
                  href={availableUpdate.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-3.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Update Now</span>
                </a>
              )}
              <button
                type="button"
                aria-label="Dismiss update banner"
                onClick={() => setUpdateDismissed(true)}
                className="w-8 h-8 rounded-lg momi-btn-secondary flex items-center justify-center"
              >
                <CloseIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-full min-w-0 relative z-10">
        <Suspense
          fallback={
            <div className="flex items-center justify-center py-20 text-xs momi-muted tracking-wide">
              Preparing MomiCore...
            </div>
          }
        >
          {currentView === 'home' && (
            <HomeFeed
              notes={notes}
              products={products}
              productsLoading={productsLoading}
              productsError={productsError}
              externalSearchQuery={headerSearchQuery}
              onSelectNote={note => setSelectedNote(note)}
              currentUser={currentUser}
              onRefresh={handleRefresh}
              onRequireAuth={() => setIsAuthOpen(true)}
              onOpenCreate={() => setIsCreateOpen(true)}
              onOpenVideos={() => setCurrentView('videos')}
              onOpenLibrary={() => setCurrentView('library')}
              onNavigateMarket={FEATURES.MARKET_ENABLED ? () => setCurrentView('market') : undefined}
            />
          )}

          {FEATURES.MARKET_ENABLED && currentView === 'market' && (
            <MarketView
              currentUser={currentUser}
              onUpdateUser={u => setCurrentUser(u)}
              onRequireAuth={() => setIsAuthOpen(true)}
            />
          )}

          {currentView === 'videos' && (
            <VideosChannelsView
              currentUser={currentUser}
              onRequireAuth={() => setIsAuthOpen(true)}
              externalSearchQuery={headerSearchQuery}
            />
          )}

          {currentView === 'library' && (
            <RoyaltyFreeLibraryView
              currentUser={currentUser}
              onRequireAuth={() => setIsAuthOpen(true)}
              externalSearchQuery={headerSearchQuery}
              onUseMediaInCreate={(item, resolvedUrl) => {
                if (!currentUser) {
                  setIsAuthOpen(true);
                  return;
                }
                setCreatePrefill({
                  tab: item.mediaType === 'video' ? 'long_video' : 'note',
                  videoUrl: item.mediaType === 'video' ? resolvedUrl : undefined,
                  title: item.title,
                  content:
                    item.mediaType === 'audio'
                      ? `Featuring No-Copyright Audio Track: ${item.title} (${item.license})`
                      : `${item.license} · ${item.category}`,
                });
                setIsCreateOpen(true);
              }}
            />
          )}

          {currentView === 'notifications' && (
            <NotificationsView
              currentUser={currentUser}
              notes={notes}
              longVideos={longVideos}
              onBack={() => setCurrentView('home')}
              onSelectNote={note => setSelectedNote(note)}
              onOpenVideos={() => setCurrentView('videos')}
              onOpenLibrary={() => setCurrentView('library')}
            />
          )}

          {currentView === 'messages' && (
            <MessagesView
              currentUser={currentUser}
              onRequireAuth={() => setIsAuthOpen(true)}
            />
          )}

          {currentView === 'profile' && (
            <ProfileView
              currentUser={currentUser}
              onUpdateUser={u => setCurrentUser(u)}
              onSelectNote={note => setSelectedNote(note)}
              onRequireAuth={() => setIsAuthOpen(true)}
              onRefresh={handleRefresh}
              onNavigateView={view => setCurrentView(view)}
            />
          )}

          {currentView === 'admin' && (
            <AdminDashboard
              currentUser={currentUser}
              onRefresh={handleRefresh}
            />
          )}

          {currentView === 'settings' && (
            <SettingsView currentUser={currentUser} onRequireAuth={() => setIsAuthOpen(true)} />
          )}
        </Suspense>
      </main>

      {/* Bottom Navigation Bar */}
      <nav
        className={`fixed bottom-0 left-0 right-0 z-40 w-full backdrop-blur-xl border-t grid ${
          FEATURES.MARKET_ENABLED ? 'grid-cols-6' : 'grid-cols-5'
        } items-center h-auto min-h-[4rem] pt-1 pb-[calc(env(safe-area-inset-bottom,0px)+0.35rem)] transition-colors momi-nav`}
      >
        <button
          onClick={() => setCurrentView('home')}
          className={`min-h-[44px] min-w-0 px-0.5 flex flex-col items-center justify-center transition-colors ${
            currentView === 'home' ? 'momi-gold font-semibold' : 'opacity-70 hover:opacity-100'
          }`}
        >
          <HomeIcon className="w-[18px] h-[18px] mb-0.5" />
          <span className="text-[10px] tracking-tight truncate max-w-full">Home</span>
        </button>

        {FEATURES.MARKET_ENABLED && (
          <button
            onClick={() => setCurrentView('market')}
            className={`min-h-[44px] min-w-0 px-0.5 flex flex-col items-center justify-center transition-colors ${
              currentView === 'market' ? 'momi-gold font-semibold' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <ShoppingBag className="w-[18px] h-[18px] mb-0.5" />
            <span className="text-[10px] tracking-tight truncate max-w-full">Market</span>
          </button>
        )}

        <button
          onClick={() => setCurrentView('videos')}
          className={`min-h-[44px] min-w-0 px-0.5 flex flex-col items-center justify-center transition-colors ${
            currentView === 'videos' ? 'momi-gold font-semibold' : 'opacity-70 hover:opacity-100'
          }`}
        >
          <Tv className="w-[18px] h-[18px] mb-0.5" />
          <span className="text-[10px] tracking-tight truncate max-w-full">Videos</span>
        </button>

        <div className="flex items-center justify-center min-w-0">
          <button
            onClick={() => {
              if (!currentUser) setIsAuthOpen(true);
              else setIsCreateOpen(true);
            }}
            aria-label="Create note or upload video"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl momi-btn-primary flex items-center justify-center hover:scale-105 active:scale-95 transition-all shrink-0"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>

        <button
          onClick={() => setCurrentView('messages')}
          className={`min-h-[44px] min-w-0 px-0.5 flex flex-col items-center justify-center transition-colors relative ${
            currentView === 'messages' ? 'momi-gold font-semibold' : 'opacity-70 hover:opacity-100'
          }`}
        >
          <div className="relative">
            <MessageCircle className="w-[18px] h-[18px] mb-0.5" />
            {currentUser && !currentUser.isVerified && !currentUser.isAdmin && (
              <Lock className="w-2.5 h-2.5 text-amber-400 absolute -top-1 -right-1.5" />
            )}
          </div>
          <span className="text-[10px] tracking-tight truncate max-w-full">Chat</span>
        </button>

        <button
          onClick={() => setCurrentView('profile')}
          className={`min-h-[44px] min-w-0 px-0.5 flex flex-col items-center justify-center transition-colors ${
            currentView === 'profile' ? 'momi-gold font-semibold' : 'opacity-70 hover:opacity-100'
          }`}
        >
          <UserIcon className="w-[18px] h-[18px] mb-0.5" />
          <span className="text-[10px] tracking-tight truncate max-w-full">Me</span>
        </button>
      </nav>

      {/* Modals */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onLoginSuccess={user => {
          setCurrentUser(user);
          handleRefresh();
        }}
      />

      <ResetPasswordModal
        isOpen={isResetPasswordOpen}
        onSuccess={user => {
          setIsResetPasswordOpen(false);
          setCurrentUser(user);
          handleRefresh();
          setCurrentView('home');
          window.history.replaceState({}, document.title, window.location.pathname);
        }}
      />

      <Drawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        currentUser={currentUser}
        onNavigate={view => {
          if (view === 'wallet' || view === 'cart' || view === 'orders') {
            setCurrentView(FEATURES.MARKET_ENABLED ? 'market' : 'profile');
          } else if (view === 'history' || view === 'drafts') {
            setCurrentView('profile');
          } else if (view === 'creator_center' || view === 'videos') {
            setCurrentView('videos');
          } else if (view === 'add_friends') {
            setCurrentView('messages');
          } else if (view === 'guidelines' || view === 'scan' || view === 'help') {
            setCurrentView('settings');
          } else {
            setCurrentView(view);
          }
        }}
        onLogout={handleLogout}
        onOpenAuth={() => setIsAuthOpen(true)}
      />

      <NoteDetailModal
        note={selectedNote}
        isOpen={Boolean(selectedNote)}
        onClose={() => setSelectedNote(null)}
        currentUser={currentUser}
        onRefresh={handleRefresh}
      />

      <CreateNoteModal
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          setCreatePrefill({});
        }}
        currentUser={currentUser}
        onNoteCreated={handleRefresh}
        initialTab={createPrefill.tab}
        initialVideoUrl={createPrefill.videoUrl}
        initialTitle={createPrefill.title}
        initialContent={createPrefill.content}
      />
    </div>
  );
}
