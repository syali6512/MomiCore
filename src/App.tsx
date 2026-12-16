import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { User } from './types';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { initAutoUpdate, applyAppUpdate, AppUpdateInfo } from './lib/autoUpdate';
import { useRealtimeVisitors } from './lib/visitorTracker';
import { supabaseService, isOwnerEmail } from './services/supabaseService';
import { LandingPageView } from './components/LandingPageView';
import { OwnerDashboardView } from './components/OwnerDashboardView';
import { AdminSlidesPage } from './components/AdminSlidesPage';
import { ShortsView } from './components/ShortsView';
import { BottomNavBar } from './components/BottomNavBar';
import { SignupPage } from './components/auth/SignupPage';
import { VerifyPage } from './components/auth/VerifyPage';
import { LoginPage } from './components/auth/LoginPage';
import { ForgotPasswordPage } from './components/auth/ForgotPasswordPage';
import { AuthModal } from './components/AuthModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { Download, X as CloseIcon } from 'lucide-react';

const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));

function checkIsOwner(user: User | null): boolean {
  if (!user || user.isBanned) return false;
  return Boolean(
    user.isOwner ||
      isOwnerEmail(user.email) ||
      String(user.username || '').trim().toLowerCase() === 'syali6512'
  );
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(() => supabaseService.getLocallyStoredUser());
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [ownerMode, setOwnerMode] = useState<'dashboard' | 'visitor_preview' | 'legacy_studio'>('dashboard');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isResetPasswordOpen, setIsResetPasswordOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [openUploadNonce, setOpenUploadNonce] = useState(0);
  const [openProfileNonce, setOpenProfileNonce] = useState(0);
  const [closeProfileNonce, setCloseProfileNonce] = useState(0);
  const [shortsProfileOpen, setShortsProfileOpen] = useState(false);

  const isOwner = checkIsOwner(currentUser);
  const isAdminSlidesRoute = pathname === '/admin/slides' || pathname.startsWith('/admin/slides/');
  const isShortsRoute = pathname === '/shorts' || pathname.startsWith('/shorts/');
  const isSignupRoute = pathname === '/signup' || pathname.startsWith('/signup/');
  const isVerifyRoute = pathname === '/verify' || pathname.startsWith('/verify/');
  const isLoginRoute = pathname === '/login' || pathname.startsWith('/login/');
  const isForgotRoute = pathname === '/forgot-password' || pathname.startsWith('/forgot-password/');
  const isAuthRoute = isSignupRoute || isVerifyRoute || isLoginRoute || isForgotRoute;
  useRealtimeVisitors(isShortsRoute ? 'shorts' : isAuthRoute ? 'auth' : isOwner || isAdminSlidesRoute ? 'admin' : 'home');

  const navigateTo = useCallback(
    (nextPath: '/' | '/shorts' | '/signup' | '/verify' | '/login' | '/forgot-password' | '/admin/slides') => {
      if (typeof window === 'undefined') return;
      if (window.location.pathname === nextPath) { return; }
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      setPathname(nextPath);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    []
  );

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'crimson_jade');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', '#1d050c');

    const params = new URLSearchParams(window.location.search);
    if (params.has('owner') || window.location.hash.includes('owner')) {
      setIsAuthOpen(true);
    }
  }, []);

  const handleRefreshProfile = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const profile = await supabaseService.getCurrentProfile();
      setCurrentUser(profile);
    } catch {
      // Ignore silent refresh errors
    }
  }, []);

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
      if (hash.includes('type=recovery') || search.includes('type=recovery')) {
        setIsResetPasswordOpen(true);
      } else {
        supabase.auth.getSession().then(({ data }) => {
          if (data.session?.user) {
            void handleRefreshProfile();
          }
        });
      }
    }

    supabase.auth
      .getSession()
      .then(() => handleRefreshProfile())
      .catch(() => {});

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && !window.location.pathname.startsWith('/verify')) {
        setIsResetPasswordOpen(true);
      }
      if (event === 'SIGNED_OUT') {
        supabaseService.clearLocallyStoredUser();
        setCurrentUser(null);
      } else if (session?.user && !window.location.pathname.startsWith('/verify')) {
        void handleRefreshProfile();
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [handleRefreshProfile]);

  useEffect(() => {
    const stopAutoUpdate = initAutoUpdate(info => setAvailableUpdate(info));
    return () => {
      stopAutoUpdate();
    };
  }, []);

  const handleLogout = async () => {
    await supabaseService.signOut();
    setCurrentUser(null);
    setOwnerMode('dashboard');
  };

  return (
    <div className="min-h-[100dvh] flex flex-col momi-theme-root antialiased">
      {/* Optional App Update Notification */}
      {availableUpdate && !updateDismissed && (
        <div className="bg-[#2a0813] border-b border-[#d99b52]/30 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 z-50">
          <span className="text-[#f7e7c4] font-medium">
            MomiCore v{availableUpdate.version} Update Available
          </span>
          <div className="flex items-center gap-2">
            {availableUpdate.isWebUpdate ? (
              <button
                type="button"
                onClick={() => void applyAppUpdate(availableUpdate.buildId)}
                className="px-3 py-1 rounded-lg bg-[#d99b52] text-[#1d050c] font-bold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Update</span>
              </button>
            ) : (
              <a
                href={availableUpdate.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 rounded-lg bg-[#d99b52] text-[#1d050c] font-bold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Update</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label="Dismiss update"
              className="p-1 text-[#cbbba2] hover:text-white"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Auth Routes OR Public /shorts Screen OR Owner / Countdown Landing Routing */}
      {isSignupRoute ? (
        <SignupPage onNavigate={navigateTo} />
      ) : isVerifyRoute ? (
        <VerifyPage onNavigate={navigateTo} />
      ) : isLoginRoute ? (
        <LoginPage
          onNavigate={navigateTo}
          onLoginSuccess={user => {
            setCurrentUser(user);
            if (checkIsOwner(user)) {
              setOwnerMode('dashboard');
            }
            void handleRefreshProfile();
          }}
        />
      ) : isForgotRoute ? (
        <ForgotPasswordPage onNavigate={navigateTo} />
      ) : isShortsRoute ? (
        <ShortsView
          currentUser={currentUser}
          onRequireAuth={() => navigateTo('/login')}
          onBackToLanding={() => {
            setShortsProfileOpen(false);
            navigateTo('/');
          }}
          onUpdateUser={updated => setCurrentUser(updated)}
          openUploadNonce={openUploadNonce}
          openProfileNonce={openProfileNonce}
          closeProfileNonce={closeProfileNonce}
          onProfileVisibilityChange={setShortsProfileOpen}
        />
      ) : isAdminSlidesRoute ? (
        <AdminSlidesPage
          currentUser={currentUser}
          isOwner={isOwner}
          onOpenAuth={() => setIsAuthOpen(true)}
          onBackDashboard={() => {
            setOwnerMode('dashboard');
            navigateTo('/');
          }}
          onViewHome={() => {
            if (isOwner) setOwnerMode('visitor_preview');
            navigateTo('/');
          }}
        />
      ) : isOwner ? (
        ownerMode === 'visitor_preview' ? (
          <LandingPageView
            currentUser={currentUser}
            onOpenAuth={() => setIsAuthOpen(true)}
            onLogout={handleLogout}
            onOpenShorts={() => navigateTo('/shorts')}
            isOwnerPreview={true}
            onExitOwnerPreview={() => setOwnerMode('dashboard')}
          />
        ) : ownerMode === 'legacy_studio' ? (
          <div className="min-h-[100dvh] bg-[#0e0a10] text-[#f5f2eb]">
            <div className="border-b border-[#d99b52]/25 px-4 py-3 flex items-center justify-between bg-[#1a060e]">
              <span className="font-display font-bold text-sm text-[#f0cf7b]">
                MomiCore Full Platform Studio
              </span>
              <button
                type="button"
                onClick={() => setOwnerMode('dashboard')}
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] text-white text-xs font-bold"
              >
                Back to Owner Upload Dashboard
              </button>
            </div>
            <Suspense
              fallback={
                <div className="py-20 text-center text-xs text-[#cbbba2]">Loading Full Studio...</div>
              }
            >
              <AdminDashboard currentUser={currentUser} onRefresh={handleRefreshProfile} />
            </Suspense>
          </div>
        ) : (
          <OwnerDashboardView
            currentUser={currentUser!}
            onPreviewVisitorPage={() => setOwnerMode('visitor_preview')}
            onOpenAdminSlides={() => navigateTo('/admin/slides')}
            onOpenLegacyStudio={() => setOwnerMode('legacy_studio')}
            onLogout={handleLogout}
          />
        )
      ) : (
        <LandingPageView
          currentUser={currentUser}
          onOpenAuth={() => setIsAuthOpen(true)}
          onLogout={handleLogout}
          onOpenShorts={() => navigateTo('/shorts')}
        />
      )}

      {/* Bottom 4-Icon Navigation Bar on Home & Shorts */}
      {(isShortsRoute || (!isAuthRoute && !isAdminSlidesRoute && (!isOwner || ownerMode === 'visitor_preview'))) && (
        <BottomNavBar
          activeTab={
            isShortsRoute
              ? shortsProfileOpen
                ? 'profile'
                : 'shorts'
              : 'home'
          }
          currentUser={currentUser}
          onGoHome={() => {
            setShortsProfileOpen(false);
            navigateTo('/');
          }}
          onGoShorts={() => {
            setShortsProfileOpen(false);
            setCloseProfileNonce(n => n + 1);
            navigateTo('/shorts');
          }}
          onUpload={() => {
            if (!currentUser) {
              navigateTo('/login');
              return;
            }
            navigateTo('/shorts');
            setOpenUploadNonce(n => n + 1);
          }}
          onOpenProfile={() => {
            if (!currentUser) {
              navigateTo('/login');
              return;
            }
            navigateTo('/shorts');
            setOpenProfileNonce(n => n + 1);
          }}
        />
      )}

      {/* Owner / Account Sign-In Modals */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        allowPublicCreatorAuth={isShortsRoute}
        onLoginSuccess={user => {
          setCurrentUser(user);
          if (checkIsOwner(user)) {
            setOwnerMode('dashboard');
          }
          void handleRefreshProfile();
        }}
      />

      <ResetPasswordModal
        isOpen={isResetPasswordOpen}
        onSuccess={user => {
          setIsResetPasswordOpen(false);
          setCurrentUser(user);
          if (checkIsOwner(user)) {
            setOwnerMode('dashboard');
          }
          void handleRefreshProfile();
          window.history.replaceState({}, document.title, window.location.pathname);
        }}
      />

      {/* Automatic Mobile PWA Install Prompt */}
      <PWAInstallPrompt />
    </div>
  );
}
