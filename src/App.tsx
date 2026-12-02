import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { User, Note, Product } from './types';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { supabaseService } from './services/supabaseService';
import { HomeFeed } from './components/HomeFeed';
import { AuthModal } from './components/AuthModal';
import { Drawer } from './components/Drawer';
import { NoteDetailModal } from './components/NoteDetailModal';
import { CreateNoteModal } from './components/CreateNoteModal';

const MarketView = lazy(() => import('./components/MarketView').then(m => ({ default: m.MarketView })));
const GamesHub = lazy(() => import('./components/GamesHub').then(m => ({ default: m.GamesHub })));
const MessagesView = lazy(() => import('./components/MessagesView').then(m => ({ default: m.MessagesView })));
const ProfileView = lazy(() => import('./components/ProfileView').then(m => ({ default: m.ProfileView })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const SettingsView = lazy(() => import('./components/SettingsView').then(m => ({ default: m.SettingsView })));
const VideosChannelsView = lazy(() => import('./components/VideosChannelsView').then(m => ({ default: m.VideosChannelsView })));
import {
  Menu,
  Home as HomeIcon,
  ShoppingBag,
  Plus,
  Gamepad2,
  MessageCircle,
  User as UserIcon,
  Coins,
  Sun,
  Moon,
  Sparkles,
  Gem,
  AlertTriangle,
  LogIn,
  Tv,
} from 'lucide-react';

type ThemeMode = 'dark' | 'light' | 'emerald' | 'emerald_maroon';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentView, setCurrentView] = useState<'home' | 'market' | 'videos' | 'games' | 'messages' | 'profile' | 'admin' | 'settings' | string>('home');
  const [notes, setNotes] = useState<Note[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState<boolean>(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');

  // Modals
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);

  const loadProducts = useCallback(async () => {
    if (!isSupabaseConfigured) {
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
      setCurrentUser(null);
      setNotes([]);
      return;
    }
    try {
      const profile = await supabaseService.getCurrentProfile();
      setCurrentUser(profile);
      if (profile) {
        const latestNotes = await supabaseService.getNotes();
        setNotes(latestNotes);
      } else {
        setNotes([]);
      }
    } catch (err) {
      console.error('Refresh error:', err);
    }
  }, [loadProducts]);

  useEffect(() => {
    loadProducts();
    if (!isSupabaseConfigured) return;

    supabase.auth
      .getSession()
      .then(() => handleRefresh())
      .catch(err => console.error('Session error:', err));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        handleRefresh();
      } else {
        setCurrentUser(null);
        setNotes([]);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [handleRefresh, loadProducts]);

  const cycleTheme = () => {
    if (theme === 'dark') setTheme('light');
    else if (theme === 'light') setTheme('emerald');
    else if (theme === 'emerald') setTheme('emerald_maroon');
    else setTheme('dark');
  };

  const getThemeClasses = () => {
    if (theme === 'light') return 'bg-gradient-to-br from-zinc-100 via-zinc-200 to-zinc-300 text-zinc-900';
    if (theme === 'emerald') return 'bg-gradient-to-br from-[#022c22] via-[#064e3b] to-[#111827] text-emerald-100';
    if (theme === 'emerald_maroon') return 'bg-gradient-to-br from-[#450a0a] via-[#064e3b] to-[#18181b] text-amber-100';
    return 'bg-gradient-to-br from-black via-zinc-950 to-zinc-900 text-white';
  };

  const getHeaderClasses = () => {
    if (theme === 'light') return 'bg-white/90 border-zinc-200 text-zinc-900';
    if (theme === 'emerald') return 'bg-[#064e3b]/90 border-emerald-700/50 text-emerald-100 shadow-lg shadow-amber-500/5';
    if (theme === 'emerald_maroon') return 'bg-[#450a0a]/85 border-amber-600/40 text-amber-100 shadow-lg shadow-amber-500/10';
    return 'bg-black/90 border-zinc-900 text-white';
  };

  const getNavClasses = () => {
    if (theme === 'light') return 'bg-white/95 border-zinc-200 text-zinc-600';
    if (theme === 'emerald') return 'bg-[#042f2e]/95 border-emerald-700/50 text-emerald-300 shadow-xl';
    if (theme === 'emerald_maroon') return 'bg-[#3f0f0f]/95 border-amber-600/40 text-amber-200 shadow-xl';
    return 'bg-black/95 border-zinc-900 text-zinc-400';
  };

  const handleLogout = async () => {
    try {
      await supabaseService.signOut();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setCurrentUser(null);
      setNotes([]);
      setCurrentView('home');
      setIsAuthOpen(true);
    }
  };

  return (
    <div className={`min-h-screen flex flex-col font-sans selection:bg-[#FF2442] selection:text-white transition-colors duration-300 relative overflow-x-hidden ${getThemeClasses()}`}>
      {theme === 'emerald' && (
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-96 bg-gradient-to-r from-emerald-500/10 via-amber-500/15 to-emerald-600/10 rounded-full blur-3xl pointer-events-none" />
      )}
      {theme === 'emerald_maroon' && (
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-96 bg-gradient-to-r from-rose-600/15 via-amber-500/20 to-emerald-600/15 rounded-full blur-3xl pointer-events-none" />
      )}

      {/* Top Navigation Bar */}
      <header className={`sticky top-0 z-40 backdrop-blur-md border-b px-4 py-2.5 flex items-center justify-between transition-colors ${getHeaderClasses()}`}>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsDrawerOpen(true)}
            className={`p-2 rounded-full transition-colors ${theme === 'light' ? 'hover:bg-zinc-100 text-zinc-800' : theme === 'emerald' ? 'hover:bg-emerald-900/60 text-emerald-200' : theme === 'emerald_maroon' ? 'hover:bg-red-950/60 text-amber-200' : 'hover:bg-zinc-900 text-white'}`}
          >
            <Menu className="w-6 h-6" />
          </button>

          <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => setCurrentView('home')}>
            <img
              src="/assets/aistudio/momi-icon_04bdd4b8.jpg"
              alt="MoMi Logo"
              className="w-10 h-10 rounded-xl object-cover border border-amber-400/50 shadow-md shadow-amber-500/20"
              referrerPolicy="no-referrer"
            />
            <div className="flex flex-col">
              <span className={`font-black text-base tracking-tight leading-tight ${theme === 'emerald' ? 'bg-gradient-to-r from-emerald-200 via-amber-300 to-emerald-200 bg-clip-text text-transparent' : theme === 'emerald_maroon' ? 'bg-gradient-to-r from-rose-200 via-amber-300 to-emerald-200 bg-clip-text text-transparent' : ''}`}>
                MoMi
              </span>
              <span className="text-[9px] text-amber-400/90 font-medium tracking-wide">Powered by Momi studio</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={cycleTheme}
            title={`Current Theme: ${theme.toUpperCase()}. Click to switch.`}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-full border text-xs font-semibold transition-colors ${
              theme === 'light'
                ? 'bg-zinc-100 border-zinc-300 text-zinc-700 hover:bg-zinc-200'
                : theme === 'emerald'
                ? 'bg-gradient-to-r from-emerald-900 to-[#064e3b] border-amber-500/50 text-amber-300 hover:border-amber-400 shadow-md shadow-amber-500/10'
                : theme === 'emerald_maroon'
                ? 'bg-gradient-to-r from-[#581c87] via-[#7f1d1d] to-[#064e3b] border-amber-400/60 text-amber-200 hover:border-amber-300 shadow-md shadow-amber-500/20'
                : 'bg-zinc-900 border-zinc-800 text-amber-400 hover:bg-zinc-800'
            }`}
          >
            {theme === 'light' ? <Sun className="w-3.5 h-3.5" /> : theme === 'emerald' ? <Sparkles className="w-3.5 h-3.5 text-amber-400" /> : theme === 'emerald_maroon' ? <Gem className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5" />}
            <span className="capitalize hidden sm:inline">{theme === 'emerald' ? 'Emerald & Gold' : theme === 'emerald_maroon' ? 'Emerald & Maroon' : theme}</span>
          </button>

          {currentUser ? (
            <>
              <div className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 border rounded-full text-xs font-semibold ${theme === 'light' ? 'bg-white border-zinc-200 text-amber-600 shadow-sm' : theme === 'emerald' ? 'bg-emerald-900/80 border-amber-500/40 text-amber-300 shadow-inner' : theme === 'emerald_maroon' ? 'bg-red-950/80 border-amber-500/40 text-amber-300' : 'bg-zinc-900 border-zinc-800 text-amber-400'}`}>
                <Coins className="w-4 h-4 text-amber-400" />
                <span>{currentUser.coins}</span>
              </div>

              <button
                onClick={() => setCurrentView('profile')}
                className={`w-9 h-9 rounded-full overflow-hidden border ${theme === 'emerald' || theme === 'emerald_maroon' ? 'border-amber-400 ring-2 ring-amber-400/30' : 'border-[#FF2442]'}`}
              >
                <img src={currentUser.avatar} alt={currentUser.name} className="w-full h-full object-cover" />
              </button>
            </>
          ) : (
            <button
              onClick={() => setIsAuthOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-full shadow"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </header>

      {/* Supabase Key Missing Banner */}
      {!isSupabaseConfigured && (
        <div className="max-w-7xl mx-auto w-full px-4 pt-3 relative z-10">
          <div className="bg-amber-500/15 border border-amber-500/40 text-amber-200 rounded-2xl p-3 flex items-center gap-3 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Paste your <code className="font-mono text-amber-300">VITE_SUPABASE_PUBLISHABLE_KEY</code> in <code className="font-mono text-amber-300">.env</code> and run <code className="font-mono text-amber-300">supabase_schema.sql</code> in Supabase SQL Editor to enable sign-in and live queries.
            </span>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 relative z-10">
        <Suspense
          fallback={
            <div className="flex items-center justify-center py-20 text-xs text-zinc-400">
              Loading MoMi view...
            </div>
          }
        >
          {currentView === 'home' && (
            <HomeFeed
              notes={notes}
              products={products}
              productsLoading={productsLoading}
              productsError={productsError}
              onSelectNote={note => setSelectedNote(note)}
              currentUser={currentUser}
              onRefresh={handleRefresh}
              onRequireAuth={() => setIsAuthOpen(true)}
              onOpenCreate={() => setIsCreateOpen(true)}
              onNavigateMarket={() => setCurrentView('market')}
            />
          )}

          {currentView === 'market' && (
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
            />
          )}

          {currentView === 'games' && (
            <GamesHub
              currentUser={currentUser}
              onUpdateUser={u => setCurrentUser(u)}
              onRequireAuth={() => setIsAuthOpen(true)}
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
            />
          )}

          {currentView === 'admin' && (
            <AdminDashboard
              currentUser={currentUser}
              onRefresh={handleRefresh}
            />
          )}

          {currentView === 'settings' && (
            <SettingsView currentUser={currentUser} />
          )}
        </Suspense>
      </main>

      {/* Bottom Navigation Bar */}
      <nav className={`fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md border-t grid grid-cols-7 items-center h-16 pb-safe transition-colors ${getNavClasses()}`}>
        <button
          onClick={() => setCurrentView('home')}
          className={`flex flex-col items-center justify-center transition-colors ${currentView === 'home' ? (theme === 'emerald' || theme === 'emerald_maroon' ? 'text-amber-400 font-bold' : 'text-[#FF2442]') : 'opacity-70 hover:opacity-100'}`}
        >
          <HomeIcon className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium">Home</span>
        </button>

        <button
          onClick={() => setCurrentView('market')}
          className={`flex flex-col items-center justify-center transition-colors ${currentView === 'market' ? (theme === 'emerald' || theme === 'emerald_maroon' ? 'text-amber-400 font-bold' : 'text-[#FF2442]') : 'opacity-70 hover:opacity-100'}`}
        >
          <ShoppingBag className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium">Market</span>
        </button>

        <button
          onClick={() => setCurrentView('videos')}
          className={`flex flex-col items-center justify-center transition-colors ${currentView === 'videos' ? (theme === 'emerald' || theme === 'emerald_maroon' ? 'text-amber-400 font-bold' : 'text-[#FF2442]') : 'opacity-70 hover:opacity-100'}`}
        >
          <Tv className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium">Videos</span>
        </button>

        <div className="flex items-center justify-center">
          <button
            onClick={() => {
              if (!currentUser) setIsAuthOpen(true);
              else setIsCreateOpen(true);
            }}
            className={`w-11 h-11 rounded-2xl text-white flex items-center justify-center shadow-lg hover:scale-105 transition-all ${theme === 'emerald' || theme === 'emerald_maroon' ? 'bg-gradient-to-br from-amber-400 to-amber-600 text-emerald-950 shadow-amber-500/40 font-bold' : 'bg-[#FF2442] shadow-[#FF2442]/40'}`}
          >
            <Plus className="w-6 h-6 stroke-[3]" />
          </button>
        </div>

        <button
          onClick={() => setCurrentView('games')}
          className={`flex flex-col items-center justify-center transition-colors ${currentView === 'games' ? (theme === 'emerald' || theme === 'emerald_maroon' ? 'text-amber-400 font-bold' : 'text-[#FF2442]') : 'opacity-70 hover:opacity-100'}`}
        >
          <Gamepad2 className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium">Games</span>
        </button>

        <button
          onClick={() => setCurrentView('messages')}
          className={`flex flex-col items-center justify-center transition-colors ${currentView === 'messages' ? (theme === 'emerald' || theme === 'emerald_maroon' ? 'text-amber-400 font-bold' : 'text-[#FF2442]') : 'opacity-70 hover:opacity-100'}`}
        >
          <MessageCircle className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium">Chat</span>
        </button>

        <button
          onClick={() => setCurrentView('profile')}
          className={`flex flex-col items-center justify-center transition-colors ${currentView === 'profile' ? (theme === 'emerald' || theme === 'emerald_maroon' ? 'text-amber-400 font-bold' : 'text-[#FF2442]') : 'opacity-70 hover:opacity-100'}`}
        >
          <UserIcon className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium">Me</span>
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

      <Drawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        currentUser={currentUser}
        onNavigate={view => {
          if (view === 'wallet' || view === 'cart' || view === 'orders') {
            setCurrentView('market');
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
        onClose={() => setIsCreateOpen(false)}
        currentUser={currentUser}
        onNoteCreated={handleRefresh}
      />
    </div>
  );
}
