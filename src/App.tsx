import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { User } from './types';
import { FEATURES } from './config/features';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { initAutoUpdate, applyAppUpdate, AppUpdateInfo } from './lib/autoUpdate';
import {
  MomiThemeMode,
  applyThemeMode,
  getInitialThemeMode,
  nextThemeMode,
  saveThemeOption,
} from './lib/theme';
import { useRealtimeVisitors } from './lib/visitorTracker';
import { supabaseService, isOwnerEmail } from './services/supabaseService';
import { MainHomeView } from './components/MainHomeView';
import { ExploreStudiosView } from './components/ExploreStudiosView';
import { ShortsView } from './components/ShortsView';
import { StudioProfileView, StudioTargetInfo } from './components/StudioProfileView';
import { January13Page } from './components/January13Page';
import { OwnerDashboardView } from './components/OwnerDashboardView';
import { AdminSlidesPage } from './components/AdminSlidesPage';
import { PrivateAnimeView } from './components/PrivateAnimeView';
import { NotificationsView } from './components/NotificationsView';
import { MusicView } from './components/music/MusicView';
import { BottomMusicPlayer } from './components/music/BottomMusicPlayer';
import type { AudiusTrack } from './services/audiusApi';
import { BottomNavBar, BottomNavTab } from './components/BottomNavBar';
import { AuthScreen } from './components/auth/AuthScreen';
import { VerifyPage } from './components/auth/VerifyPage';
import { ForgotPasswordPage } from './components/auth/ForgotPasswordPage';
import { AuthModal } from './components/AuthModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { GuestModeModal } from './components/GuestModeModal';
import { UploadAuthModal, AuthModalIntent } from './components/UploadAuthModal';
import {
  MomiAppKey,
  consumeAuthReturnPath,
  getCurrentAppKey,
  getCurrentReturnPath,
  hasSupabaseAuthCallbackParams,
  isStandaloneEntryPath,
  peekAuthReturnPath,
  sanitizeInternalReturnPath,
  saveAuthReturnPath,
} from './utils/authRedirect';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { OfflineIndicator } from './components/OfflineIndicator';
import { CreatorJoinToast } from './components/CreatorJoinToast';
import { RefreshCw, X as CloseIcon, Lock, Sparkles } from 'lucide-react';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard }))
);
const MomiCoreLiteView = lazy(() =>
  import('./components/MomiCoreLiteView').then(m => ({ default: m.MomiCoreLiteView }))
);
const MomiMessengerView = lazy(() =>
  import('./components/MomiMessengerView').then(m => ({ default: m.MomiMessengerView }))
);
const MarketView = lazy(() =>
  import('./components/MarketView').then(m => ({ default: m.MarketView }))
);
const MomiCoreAssistant = lazy(() =>
  import('./components/assistant/MomiCoreAssistant').then(m => ({ default: m.MomiCoreAssistant }))
);
const EbooksView = lazy(() =>
  import('./components/EbooksView').then(m => ({ default: m.EbooksView }))
);
const MomiSphereView = lazy(() =>
  import('./components/MomiSphereView').then(m => ({ default: m.MomiSphereView }))
);
const LiveStreamsView = lazy(() =>
  import('./components/live/LiveStreamsView').then(m => ({ default: m.LiveStreamsView }))
);
const ChatHeadsDock = lazy(() =>
  import('./components/messenger/ChatHeadsDock').then(m => ({ default: m.ChatHeadsDock }))
);
const ReferralDashboard = lazy(() =>
  import('./components/ReferralDashboard').then(m => ({ default: m.ReferralDashboard }))
);
const PioneersConstellationView = lazy(() =>
  import('./components/pioneers/PioneersConstellationView').then(m => ({
    default: m.PioneersConstellationView,
  }))
);

export type AppRoute =
  | '/'
  | '/explore'
  | '/shorts'
  | '/chat'
  | '/messenger'
  | '/studio'
  | '/profile'
  | '/lite'
  | '/lite/shorts'
  | '/lite/images'
  | '/lite/studio'
  | '/signup'
  | '/login'
  | '/verify'
  | '/forgot-password'
  | '/january-13'
  | '/anime'
  | '/market'
  | '/ebooks'
  | '/books'
  | '/music'
  | '/sphere'
  | '/momisphere'
  | '/live'
  | '/pioneers'
  | '/referrals'
  | '/notifications'
  | '/assistant'
  | '/admin'
  | '/admin/slides';

function checkIsOwner(user: User | null): boolean {
  if (!user || user.isBanned) return false;
  return Boolean(
    user.isOwner ||
      user.isAdmin ||
      isOwnerEmail(user.email) ||
      String(user.username || '').trim().toLowerCase() === 'syali6512'
  );
}

function getInitialStartupPathname(): string {
  if (typeof window === 'undefined') return '/shorts';
  const rawPath = window.location.pathname || '/';
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  const hasHomeOrAuthDeepLink =
    params.has('openUpload') ||
    params.has('post') ||
    params.has('vibe') ||
    params.has('studio') ||
    params.has('u') ||
    params.has('owner') ||
    params.has('returnTo') ||
    hasSupabaseAuthCallbackParams() ||
    hash.includes('owner') ||
    hash.includes('type=recovery') ||
    hash.includes('access_token=') ||
    search.includes('type=recovery') ||
    search.includes('access_token=');

  if (rawPath === '/' && !hasHomeOrAuthDeepLink) {
    return '/shorts';
  }
  return rawPath;
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(() =>
    supabaseService.getLocallyStoredUser()
  );
  const [pathname, setPathname] = useState<string>(() => getInitialStartupPathname());
  const [themeMode, setThemeMode] = useState<MomiThemeMode>(() => getInitialThemeMode());
  const [exploreQuery, setExploreQuery] = useState('');
  const [ownerMode, setOwnerMode] = useState<'none' | 'dashboard' | 'legacy_studio'>('none');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isUploadAuthOpen, setIsUploadAuthOpen] = useState(false);
  const [pendingUploadAfterAuth, setPendingUploadAfterAuth] = useState<
    'shorts' | 'home' | 'messenger' | 'chat' | 'lite' | 'stay' | null
  >(null);
  const [uploadAuthIntent, setUploadAuthIntent] = useState<AuthModalIntent>('upload');
  const [uploadAuthAppContext, setUploadAuthAppContext] = useState<MomiAppKey>('core');
  const [deferredOpenUpload, setDeferredOpenUpload] = useState<'shorts' | 'home' | null>(null);
  const [uploadRedirectTarget, setUploadRedirectTarget] = useState('/shorts?openUpload=1');
  const [isResetPasswordOpen, setIsResetPasswordOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  const [homeCreateNonce, setHomeCreateNonce] = useState(0);
  const [openUploadNonce, setOpenUploadNonce] = useState(0);
  const [closeProfileNonce, setCloseProfileNonce] = useState(0);
  const [shortsProfileOpen, setShortsProfileOpen] = useState(false);
  const [viewedStudioTarget, setViewedStudioTarget] = useState<StudioTargetInfo | null>(null);
  const [studioReturnPath, setStudioReturnPath] = useState<'/' | '/explore'>('/');
  const [initialShortId, setInitialShortId] = useState<string | null>(null);
  const [initialPostId, setInitialPostId] = useState<string | null>(null);
  const [initialVibeId, setInitialVibeId] = useState<string | null>(null);
  const [chatPeerId, setChatPeerId] = useState<string | null>(null);
  const [liveInitialRoomId, setLiveInitialRoomId] = useState<string | null>(null);
  const [liveAutoHost, setLiveAutoHost] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [hasSupabaseAuthSession, setHasSupabaseAuthSession] = useState(false);

  // Persistent Audius Music Player state (stays alive across route changes)
  const [musicQueue, setMusicQueue] = useState<AudiusTrack[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(-1);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);

  const currentMusicTrack =
    currentTrackIndex >= 0 && currentTrackIndex < musicQueue.length
      ? musicQueue[currentTrackIndex]
      : null;

  const isOwner = checkIsOwner(currentUser);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const isAdminAuthVerified = Boolean(
    isOwner && (!isSupabaseConfigured || hasSupabaseAuthSession)
  );

  const isAdminSlidesRoute = pathname === '/admin/slides' || pathname.startsWith('/admin/slides/');
  const isAdminRoute = !isAdminSlidesRoute && (pathname === '/admin' || pathname.startsWith('/admin/'));
  const isLiteRoute = pathname === '/lite' || pathname.startsWith('/lite/');
  const liteTab: 'shorts' | 'images' | 'studio' = pathname.startsWith('/lite/images')
    ? 'images'
    : pathname.startsWith('/lite/studio')
    ? 'studio'
    : 'shorts';
  const isAnimeRoute = pathname === '/anime' || pathname.startsWith('/anime/');
  const isMarketRoute = pathname === '/market' || pathname.startsWith('/market/');
  const isEbooksRoute =
    pathname === '/ebooks' ||
    pathname.startsWith('/ebooks/') ||
    pathname === '/books' ||
    pathname.startsWith('/books/');
  const isMusicRoute = pathname === '/music' || pathname.startsWith('/music/');
  const isSphereRoute =
    pathname === '/sphere' ||
    pathname.startsWith('/sphere/') ||
    pathname === '/momisphere' ||
    pathname.startsWith('/momisphere/');
  const isLiveRoute = pathname === '/live' || pathname.startsWith('/live/');
  const isPioneersRoute = pathname === '/pioneers' || pathname.startsWith('/pioneers/');
  const isReferralsRoute = pathname === '/referrals' || pathname.startsWith('/referrals/');
  const isNotificationsRoute =
    pathname === '/notifications' || pathname.startsWith('/notifications/');
  const isAssistantRoute = pathname === '/assistant' || pathname.startsWith('/assistant/');
  const isShortsRoute = pathname === '/shorts' || pathname.startsWith('/shorts/');
  const isChatRoute = pathname === '/chat' || pathname.startsWith('/chat/');
  const isMessengerRoute = pathname === '/messenger' || pathname.startsWith('/messenger/');
  const isExploreRoute = pathname === '/explore' || pathname.startsWith('/explore/');
  const isStudioRoute = pathname === '/studio' || pathname.startsWith('/studio/');
  const isProfileRoute = pathname === '/profile' || pathname.startsWith('/profile/');
  const isJanuary13Route =
    pathname === '/january-13' ||
    pathname.startsWith('/january-13/') ||
    pathname === '/launch' ||
    pathname === '/pioneer';
  const isSignupRoute = pathname === '/signup' || pathname.startsWith('/signup/');
  const isVerifyRoute = pathname === '/verify' || pathname.startsWith('/verify/');
  const isLoginRoute = pathname === '/login' || pathname.startsWith('/login/');
  const isForgotRoute = pathname === '/forgot-password' || pathname.startsWith('/forgot-password/');
  const isAuthRoute = isSignupRoute || isVerifyRoute || isLoginRoute || isForgotRoute;

  useRealtimeVisitors(
    isShortsRoute
      ? 'shorts'
      : isMarketRoute
      ? 'market'
      : isAuthRoute
      ? 'auth'
      : isOwner || isAdminRoute || isAdminSlidesRoute
      ? 'admin'
      : 'home'
  );

  const navigateTo = useCallback((nextPath: AppRoute | string) => {
    if (typeof window === 'undefined') return;
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    const cleanPath = nextPath.split('?')[0] || '/';
    setHomeCreateNonce(0);
    setOpenUploadNonce(0);
    setPathname(cleanPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenLive = useCallback(
    (roomId?: string, startHost = false) => {
      setLiveInitialRoomId(roomId || null);
      setLiveAutoHost(Boolean(startHost));
      if (roomId) {
        navigateTo(`/live?room=${encodeURIComponent(roomId)}`);
      } else if (startHost) {
        navigateTo('/live?host=1');
      } else {
        navigateTo('/live');
      }
    },
    [navigateTo]
  );

  useEffect(() => {
    applyThemeMode(themeMode);
  }, [themeMode]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const manifestEl = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const appleTitleEl = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    const appleIconEl = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    const iconEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (isLiteRoute) {
      document.title = 'MomiCore Lite — Shorts, Images & Studio';
      if (manifestEl) manifestEl.href = '/lite-manifest.webmanifest';
      if (appleTitleEl) appleTitleEl.content = 'Momi Lite';
      if (appleIconEl) appleIconEl.href = '/lite-apple-touch-icon.png';
      if (iconEl) iconEl.href = '/lite-favicon.png';
    } else if (isMessengerRoute) {
      document.title = 'Momi Messenger — Fast 1-to-1 Chat';
      if (manifestEl) manifestEl.href = '/messenger-manifest.webmanifest';
      if (appleTitleEl) appleTitleEl.content = 'Momi Chat';
      if (appleIconEl) appleIconEl.href = '/messenger-apple-touch-icon.png';
      if (iconEl) iconEl.href = '/messenger-favicon.png';
    } else {
      document.title = 'MomiCore — Studios, Shorts & Original Media';
      if (manifestEl) manifestEl.href = '/manifest.webmanifest';
      if (appleTitleEl) appleTitleEl.content = 'MomiCore';
      if (appleIconEl) appleIconEl.href = '/apple-touch-icon.png';
      if (iconEl) iconEl.href = '/favicon.ico';
    }
  }, [isLiteRoute, isMessengerRoute]);

  const applyUrlDeepLinks = useCallback(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('owner') || window.location.hash.includes('owner')) {
      setIsAuthOpen(true);
    }
    const shortParam = params.get('short')?.trim();
    if (shortParam) {
      setInitialShortId(shortParam);
      if (window.location.pathname !== '/shorts') {
        setPathname('/shorts');
      }
      return;
    }
    const openUploadParam = params.get('openUpload');
    if (openUploadParam === '1') {
      const target = window.location.pathname === '/' ? 'home' : 'shorts';
      setDeferredOpenUpload(target);
      params.delete('openUpload');
      const nextSearch = params.toString();
      const cleaned = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', cleaned);
    }
    const postParam = params.get('post')?.trim();
    if (postParam) {
      setInitialPostId(postParam);
    }
    const vibeParam = params.get('vibe')?.trim();
    if (vibeParam) {
      setInitialVibeId(vibeParam);
    }
    const toParam = params.get('to')?.trim();
    if (
      toParam &&
      (window.location.pathname.startsWith('/chat') ||
        window.location.pathname.startsWith('/messenger'))
    ) {
      setChatPeerId(toParam);
    }
    const roomParam = params.get('room')?.trim();
    if (roomParam && window.location.pathname.startsWith('/live')) {
      setLiveInitialRoomId(roomParam);
      setLiveAutoHost(false);
    } else if (params.get('host') === '1' && window.location.pathname.startsWith('/live')) {
      setLiveInitialRoomId(null);
      setLiveAutoHost(true);
    }
    const studioParam = (params.get('studio') || params.get('u'))?.trim();
    if (studioParam && window.location.pathname.startsWith('/studio')) {
      setViewedStudioTarget({
        id: studioParam,
        username: studioParam.replace(/^@+/, ''),
        name: studioParam.replace(/^@+/, ''),
        avatar: '',
      });
    } else if (params.get('studio')?.trim()) {
      const cleanStudio = params.get('studio')!.trim().replace(/^@+/, '');
      setViewedStudioTarget({
        id: cleanStudio,
        username: cleanStudio,
        name: cleanStudio,
        avatar: '',
      });
      setPathname('/studio');
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname || '/');
      applyUrlDeepLinks();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [applyUrlDeepLinks]);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.location.pathname === '/' &&
      !window.location.search &&
      !window.location.hash
    ) {
      window.history.replaceState({}, '', '/shorts');
      setPathname('/shorts');
    }
    applyUrlDeepLinks();
  }, [applyUrlDeepLinks]);

  // Redirect hidden feature routes (/ebooks, /books, /anime, /music, /chat, /messenger) cleanly to /shorts
  useEffect(() => {
    const blocked =
      (!FEATURES.MOMISPHERE_ENABLED && isSphereRoute) ||
      (!FEATURES.MOMISPHERE_ENABLED && !FEATURES.EBOOKS_ENABLED && isEbooksRoute) ||
      (!FEATURES.ANIME_ENABLED && isAnimeRoute) ||
      (!FEATURES.MOMISPHERE_ENABLED && !FEATURES.MUSIC_ENABLED && isMusicRoute) ||
      (!FEATURES.MESSENGER_ENABLED && (isChatRoute || isMessengerRoute));
    if (blocked && typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/shorts');
      setPathname('/shorts');
    }
  }, [isSphereRoute, isEbooksRoute, isAnimeRoute, isMusicRoute, isChatRoute, isMessengerRoute]);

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

    const hasAuthCallback =
      hasSupabaseAuthCallbackParams() ||
      hash.includes('type=recovery') ||
      hash.includes('access_token=') ||
      search.includes('type=recovery') ||
      search.includes('access_token=') ||
      fullUrl.includes('type=recovery');

    const redirectBackIfNeeded = () => {
      if (typeof window === 'undefined') return;
      const queryReturn = new URLSearchParams(window.location.search).get('returnTo');
      const savedReturn = queryReturn
        ? sanitizeInternalReturnPath(queryReturn, '/shorts')
        : consumeAuthReturnPath();
      if (!savedReturn) return;

      const currentClean = window.location.pathname || '/';
      const savedClean = savedReturn.split('?')[0] || '/';
      // If Supabase fell back to the root Main App after confirming an email link
      // that originated inside Momi Messenger (/messenger/, /chat) or Momi Lite (/lite/*),
      // immediately send the verified user straight back to that exact app.
      if (currentClean !== savedClean) {
        if (isStandaloneEntryPath(savedReturn)) {
          window.location.replace(savedReturn);
          return;
        }
        if (currentClean === '/' || currentClean === '/shorts') {
          window.history.replaceState({}, '', savedReturn);
          setPathname(savedClean);
          applyUrlDeepLinks();
        }
      }
    };

    if (hasAuthCallback) {
      if (hash.includes('type=recovery') || search.includes('type=recovery')) {
        setIsResetPasswordOpen(true);
      } else {
        supabase.auth.getSession().then(({ data }) => {
          if (data.session?.user) {
            setHasSupabaseAuthSession(true);
            void handleRefreshProfile().finally(() => {
              redirectBackIfNeeded();
            });
          }
        });
      }
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        const hasSession = Boolean(data?.session?.user);
        setHasSupabaseAuthSession(hasSession);
        if (hasSession && !hasAuthCallback) {
          // If the user is already inside the originating app after redirect, clear stale return path
          const pending = peekAuthReturnPath();
          if (pending && (window.location.pathname || '/') === (pending.split('?')[0] || '/')) {
            consumeAuthReturnPath();
          }
        }
        return handleRefreshProfile();
      })
      .catch(() => {
        setHasSupabaseAuthSession(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setHasSupabaseAuthSession(Boolean(session?.user));
      if (event === 'PASSWORD_RECOVERY' && !window.location.pathname.startsWith('/verify')) {
        setIsResetPasswordOpen(true);
      }
      if (event === 'SIGNED_OUT') {
        supabaseService.clearLocallyStoredUser();
        setCurrentUser(null);
        setOwnerMode('none');
      } else if (session?.user && !window.location.pathname.startsWith('/verify')) {
        void handleRefreshProfile();
        if (event === 'SIGNED_IN' && hasAuthCallback) {
          redirectBackIfNeeded();
        }
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [handleRefreshProfile, applyUrlDeepLinks]);

  useEffect(() => {
    const stopAutoUpdate = initAutoUpdate(info => setAvailableUpdate(info));
    return () => {
      stopAutoUpdate();
    };
  }, []);

  // Lightweight unread count sync for BottomNavBar Chat badge (only when Messenger enabled)
  useEffect(() => {
    if (!FEATURES.MESSENGER_ENABLED || !currentUser?.id || !isSupabaseConfigured) {
      setUnreadChatCount(0);
      return;
    }
    let cancelled = false;
    const refreshUnread = async () => {
      try {
        const { fetchMyMessages } = await import('./services/messengerService');
        const all = await fetchMyMessages(currentUser.id);
        if (cancelled) return;
        const count = all.filter(
          m => m.receiverId === currentUser.id && !m.seenAt
        ).length;
        setUnreadChatCount(count);
      } catch {
        // Ignore silent badge refresh errors
      }
    };
    void refreshUnread();
    const channel = supabase
      .channel(`momi-badge:${currentUser.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        payload => {
          const row = (payload.new || payload.old) as any;
          if (!row) return;
          if (String(row.receiver_id || '') === currentUser.id) {
            void refreshUnread();
          }
        }
      )
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  // Unified Notifications unread badge count sync
  useEffect(() => {
    if (!currentUser?.id || !isSupabaseConfigured) {
      setUnreadNotificationsCount(0);
      return;
    }
    let cancelled = false;
    const refreshNotifs = async () => {
      try {
        const { fetchUnifiedNotifications } = await import('./services/notificationsService');
        const list = await fetchUnifiedNotifications(currentUser);
        if (cancelled) return;
        setUnreadNotificationsCount(list.filter(n => n.unread).length);
      } catch {
        // Ignore silent badge refresh errors
      }
    };
    void refreshNotifs();
    const onRead = () => setUnreadNotificationsCount(0);
    window.addEventListener('momi-notifications-read', onRead);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshNotifs();
    }, 60000);
    return () => {
      cancelled = true;
      window.removeEventListener('momi-notifications-read', onRead);
      window.clearInterval(interval);
    };
  }, [currentUser]);

  const handleSelectTheme = useCallback((mode: MomiThemeMode) => {
    setThemeMode(saveThemeOption(mode));
  }, []);

  const handleCycleTheme = useCallback(() => {
    setThemeMode(prev => saveThemeOption(nextThemeMode(prev)));
  }, []);

  const handleConsumeCreateNonce = useCallback(() => {
    setHomeCreateNonce(0);
  }, []);

  useEffect(() => {
    if (!deferredOpenUpload || !currentUser) return;
    if (deferredOpenUpload === 'home') {
      setHomeCreateNonce(n => n + 1);
    } else {
      setOpenUploadNonce(n => n + 1);
    }
    setDeferredOpenUpload(null);
  }, [deferredOpenUpload, currentUser]);

  const openUploadAuth = useCallback(
    (
      target: 'shorts' | 'home' | 'messenger' | 'chat' | 'lite' | 'stay' = 'shorts',
      intent: AuthModalIntent = target === 'messenger' || target === 'chat'
        ? 'chat'
        : target === 'lite' || target === 'stay'
        ? 'signin'
        : 'upload'
    ) => {
      const currentApp = getCurrentAppKey();
      const resolvedApp: MomiAppKey =
        target === 'messenger'
          ? 'messenger'
          : target === 'lite'
          ? 'lite'
          : currentApp;

      let redirectPath = getCurrentReturnPath();
      if (intent === 'upload' && target === 'home') {
        redirectPath = '/?openUpload=1';
      } else if (intent === 'upload' && target === 'shorts') {
        redirectPath = '/shorts?openUpload=1';
      } else if (target === 'messenger') {
        redirectPath = '/messenger/';
      } else if (target === 'chat') {
        redirectPath =
          typeof window !== 'undefined' && window.location.pathname.startsWith('/chat')
            ? `${window.location.pathname}${window.location.search || ''}`
            : '/chat';
      } else if (target === 'lite') {
        redirectPath =
          typeof window !== 'undefined' && window.location.pathname.startsWith('/lite')
            ? `${window.location.pathname}${window.location.search || ''}`
            : '/lite/';
      }

      const safeRedirect = saveAuthReturnPath(redirectPath);
      setPendingUploadAfterAuth(target);
      setUploadAuthIntent(intent);
      setUploadAuthAppContext(resolvedApp);
      setUploadRedirectTarget(safeRedirect);
      setIsUploadAuthOpen(true);
    },
    []
  );

  const handleLogout = async () => {
    await supabaseService.signOut();
    setCurrentUser(null);
    setOwnerMode('none');
  };

  const handleOpenStudioPage = useCallback(
    (studio: StudioTargetInfo, from: '/' | '/explore' = '/') => {
      setViewedStudioTarget(studio);
      setStudioReturnPath(from);
      navigateTo('/studio');
    },
    [navigateTo]
  );

  const handlePlayMusicTrack = useCallback(
    (track: AudiusTrack, playlist: AudiusTrack[]) => {
      if (currentMusicTrack?.id === track.id) {
        setIsMusicPlaying(prev => !prev);
        return;
      }
      const nextQueue = playlist.length > 0 ? playlist : [track];
      const foundIdx = nextQueue.findIndex(t => t.id === track.id);
      setMusicQueue(nextQueue);
      setCurrentTrackIndex(foundIdx >= 0 ? foundIdx : 0);
      setIsMusicPlaying(true);
    },
    [currentMusicTrack?.id]
  );

  const handleToggleMusicPlayPause = useCallback(() => {
    if (!currentMusicTrack) return;
    setIsMusicPlaying(prev => !prev);
  }, [currentMusicTrack]);

  const handleNextMusicTrack = useCallback(() => {
    if (musicQueue.length === 0) return;
    setCurrentTrackIndex(prev => (prev + 1) % musicQueue.length);
    setIsMusicPlaying(true);
  }, [musicQueue.length]);

  const handlePrevMusicTrack = useCallback(() => {
    if (musicQueue.length === 0) return;
    setCurrentTrackIndex(prev => (prev - 1 + musicQueue.length) % musicQueue.length);
    setIsMusicPlaying(true);
  }, [musicQueue.length]);

  const handleCloseMusicPlayer = useCallback(() => {
    setIsMusicPlaying(false);
    setCurrentTrackIndex(-1);
  }, []);

  const activeBottomTab: BottomNavTab = isShortsRoute
    ? shortsProfileOpen
      ? 'profile'
      : 'shorts'
    : (isSphereRoute || (FEATURES.MOMISPHERE_ENABLED && (isEbooksRoute || isMusicRoute)))
    ? 'sphere'
    : isEbooksRoute && FEATURES.EBOOKS_ENABLED
    ? 'ebooks'
    : isChatRoute && FEATURES.MESSENGER_ENABLED
    ? 'chat'
    : isMusicRoute && FEATURES.MUSIC_ENABLED
    ? 'music'
    : isAnimeRoute && FEATURES.ANIME_ENABLED
    ? 'anime'
    : isExploreRoute || (isStudioRoute && studioReturnPath === '/explore')
    ? 'explore'
    : isProfileRoute
    ? 'profile'
    : 'home';

  const sphereInitialTab: 'ebooks' | 'audiobooks' | 'music' = (() => {
    if (isMusicRoute) return 'music';
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'music' || t === 'audiobooks' || t === 'ebooks') return t;
    }
    return 'ebooks';
  })();

  const showBottomNav =
    !isLiteRoute &&
    !isMessengerRoute &&
    !isLiveRoute &&
    !isPioneersRoute &&
    !isAuthRoute &&
    !isAssistantRoute &&
    !isJanuary13Route &&
    !isAdminRoute &&
    !isAdminSlidesRoute &&
    !(isOwner && ownerMode !== 'none');

  const suppressInstallBanner =
    isLiteRoute ||
    isMessengerRoute ||
    isLiveRoute ||
    isPioneersRoute ||
    isAuthRoute ||
    isAssistantRoute ||
    isAdminRoute ||
    isAdminSlidesRoute ||
    isShortsRoute ||
    isChatRoute;

  return (
    <div className="min-h-[100dvh] flex flex-col momi-shell antialiased">
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-[90] flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/45 bg-amber-950/95 px-4 py-2.5 text-xs text-amber-100"
        >
          <span>
            Google Maps demo key quota reached or authorization failed.{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline hover:text-white"
            >
              Learn how to switch to your own API key
            </a>
            .
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            aria-label="Dismiss Google Maps notice"
            className="rounded-md p-1 text-amber-200 hover:bg-amber-900 hover:text-white"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {isAdminAuthVerified &&
        !isAssistantRoute &&
        !isAuthRoute &&
        !isAdminRoute &&
        !isAdminSlidesRoute &&
        !isPioneersRoute && (
        <button
          type="button"
          onClick={() => navigateTo('/assistant')}
          aria-label="Open MomiCore AI"
          className={`fixed right-4 z-[60] flex min-h-[44px] items-center gap-2 rounded-full border border-[#eeb97a]/55 bg-gradient-to-r from-[#4b091a] to-[#07513a] px-4 py-2.5 text-xs font-bold text-[#fff4df] shadow-2xl shadow-black/40 transition hover:brightness-110 ${showBottomNav ? 'bottom-24' : 'bottom-5'}`}
        >
          <Sparkles className="h-4 w-4 text-[#eeb97a]" />
          <span>MomiCore AI</span>
        </button>
      )}
      {/* Web App Update Notification */}
      {availableUpdate && !updateDismissed && (
        <div className="bg-[#2a0813] border-b border-[#d89756]/35 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 z-50">
          <span className="text-[#f7e7c4] font-medium">
            MomiCore v{availableUpdate.version} Update Ready
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void applyAppUpdate(availableUpdate.buildId)}
              className="mc-btn-copper px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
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

      {/* 4 Core Pages + Auth / Explore / Profile / Owner Console */}
      {isAssistantRoute ? (
        isAdminAuthVerified ? (
          <Suspense fallback={<div className="min-h-[100dvh] momi-shell flex items-center justify-center text-xs momi-gold">Loading MomiCore AI...</div>}>
            <MomiCoreAssistant onBack={() => navigateTo('/shorts')} />
          </Suspense>
        ) : (
          <div className="min-h-[100dvh] momi-shell flex items-center justify-center p-6">
            <div className="max-w-md w-full rounded-3xl border border-[#d89756]/35 bg-[#19050b]/95 p-7 text-center space-y-4 shadow-2xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#eeb97a]/40 bg-[#470819]/60 text-[#eeb97a]">
                <Lock className="h-5 w-5" />
              </div>
              <h1 className="text-lg font-bold text-[#fff4df]" style={{ fontFamily: 'Cinzel, serif' }}>
                Admin Access Required
              </h1>
              <p className="text-xs leading-relaxed text-[#cbbba2]">
                MomiCore AI and lab tools are currently restricted to the verified admin account. Public feeds, Ebooks, Marketplace, and Momi Lite remain open.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navigateTo('/shorts')}
                  className="mc-btn-copper min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold"
                >
                  Back to Shorts
                </button>
                {!currentUser && (
                  <button
                    type="button"
                    onClick={() => navigateTo('/login')}
                    className="momi-btn-secondary min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    Sign In
                  </button>
                )}
              </div>
            </div>
          </div>
        )
      ) : isSignupRoute || isLoginRoute ? (
        <AuthScreen
          initialTab={isSignupRoute ? 'signup' : 'signin'}
          themeMode={themeMode}
          onSelectTheme={handleSelectTheme}
          onCycleTheme={handleCycleTheme}
          onNavigate={navigateTo}
          onAuthSuccess={user => {
            setCurrentUser(user);
            void handleRefreshProfile();
          }}
        />
      ) : isVerifyRoute ? (
        <VerifyPage
          onNavigate={navigateTo}
          onAuthSuccess={user => {
            setCurrentUser(user);
            void handleRefreshProfile();
          }}
        />
      ) : isForgotRoute ? (
        <ForgotPasswordPage onNavigate={navigateTo} />
      ) : isReferralsRoute ? (
        currentUser ? (
          <Suspense fallback={<div className="min-h-[100dvh] flex items-center justify-center">Loading referrals…</div>}>
            <ReferralDashboard currentUser={currentUser} onBack={() => navigateTo('/profile')} />
          </Suspense>
        ) : (
          <AuthScreen
            initialTab="signin"
            themeMode={themeMode}
            onCycleTheme={handleCycleTheme}
            onSelectTheme={handleSelectTheme}
            onNavigate={navigateTo}
            onAuthSuccess={user => { setCurrentUser(user); void handleRefreshProfile(); }}
          />
        )
      ) : isPioneersRoute ? (
        <Suspense
          fallback={
            <div className="min-h-[100dvh] bg-[#020A07] flex items-center justify-center text-xs font-label uppercase tracking-[0.22em] text-[#D4AF5A]">
              Aligning constellation…
            </div>
          }
        >
          <PioneersConstellationView
            isOwner={isOwner}
            onBack={() => navigateTo('/')}
          />
        </Suspense>
      ) : isJanuary13Route ? (
        <January13Page
          currentUser={currentUser}
          themeMode={themeMode}
          onSelectTheme={handleSelectTheme}
          onCycleTheme={handleCycleTheme}
          onBackHome={() => navigateTo('/')}
          onOpenAuth={() => {
            saveAuthReturnPath('/january-13');
            navigateTo('/signup');
          }}
          onOpenShorts={() => navigateTo('/shorts')}
        />
      ) : isLiteRoute ? (
        <Suspense
          fallback={
            <div className="min-h-[100dvh] momi-shell flex items-center justify-center text-xs momi-gold">
              Loading MomiCore Lite...
            </div>
          }
        >
          <MomiCoreLiteView
            currentUser={currentUser}
            initialTab={liteTab}
            onTabChange={nextTab => navigateTo(`/lite/${nextTab}` as AppRoute)}
            onRequireAuth={() => openUploadAuth('lite', 'signin')}
            onOpenFullApp={() => {
              if (typeof window !== 'undefined') window.location.assign('/shorts');
              else navigateTo('/shorts');
            }}
            onLogout={handleLogout}
          />
        </Suspense>
      ) : isShortsRoute ? (
        <ShortsView
          currentUser={currentUser}
          initialShortId={initialShortId}
          unreadNotificationsCount={unreadNotificationsCount}
          onClearInitialShortId={() => setInitialShortId(null)}
          onRequireAuth={() => openUploadAuth('shorts')}
          onBackToLanding={() => {
            setShortsProfileOpen(false);
            navigateTo('/');
          }}
          onSearchTag={tag => {
            setExploreQuery(tag);
            navigateTo('/explore');
          }}
          onOpenNotifications={() => navigateTo('/notifications')}
          onUpdateUser={updated => setCurrentUser(updated)}
          openUploadNonce={openUploadNonce}
          closeProfileNonce={closeProfileNonce}
          onProfileVisibilityChange={setShortsProfileOpen}
        />
      ) : FEATURES.MESSENGER_ENABLED && (isChatRoute || isMessengerRoute) ? (
        <Suspense
          fallback={
            <div className="min-h-[100dvh] momi-shell flex items-center justify-center text-xs momi-gold">
              Loading Momi Messenger...
            </div>
          }
        >
          <MomiMessengerView
            currentUser={currentUser}
            hasAuthSession={hasSupabaseAuthSession}
            initialPeerUserId={chatPeerId}
            isStandalone={isMessengerRoute}
            onClearInitialPeer={() => setChatPeerId(null)}
            onRequireAuth={() =>
              openUploadAuth(isMessengerRoute ? 'messenger' : 'chat', 'chat')
            }
            onLogout={handleLogout}
            onOpenShort={shortId => {
              if (isMessengerRoute && typeof window !== 'undefined') {
                window.location.assign(`/shorts?short=${encodeURIComponent(shortId)}`);
                return;
              }
              setInitialShortId(shortId);
              navigateTo('/shorts');
            }}
            onOpenStandaloneApp={() => {
              if (typeof window !== 'undefined') {
                window.location.assign('/messenger/');
              } else {
                navigateTo('/messenger');
              }
            }}
            onOpenMainApp={() => {
              if (typeof window !== 'undefined') {
                window.location.assign('/shorts');
              } else {
                navigateTo('/shorts');
              }
            }}
            onUnreadChange={setUnreadChatCount}
          />
        </Suspense>
      ) : isExploreRoute ? (
        <ExploreStudiosView
          currentUser={currentUser}
          initialQuery={exploreQuery}
          themeMode={themeMode}
          unreadNotificationsCount={unreadNotificationsCount}
          onSelectTheme={handleSelectTheme}
          onCycleTheme={handleCycleTheme}
          onOpenShorts={shortId => {
            setInitialShortId(shortId || null);
            navigateTo('/shorts');
          }}
          onOpenStudio={studio => handleOpenStudioPage(studio, '/explore')}
          onOpenAnime={FEATURES.ANIME_ENABLED && isAdminAuthVerified ? () => navigateTo('/anime') : undefined}
          onOpenMarket={() => navigateTo('/market')}
          onOpenEbooks={
            FEATURES.MOMISPHERE_ENABLED
              ? () => navigateTo('/sphere?tab=ebooks')
              : FEATURES.EBOOKS_ENABLED
              ? () => navigateTo('/ebooks')
              : undefined
          }
          onOpenMusic={() => {
            if (FEATURES.MOMISPHERE_ENABLED) navigateTo('/sphere?tab=music');
            else if (FEATURES.MUSIC_ENABLED) navigateTo('/music');
          }}
          onOpenJanuary13={() => navigateTo('/january-13')}
          onOpenNotifications={() => navigateTo('/notifications')}
          onOpenAuth={() => openUploadAuth('stay', 'signin')}
          onOpenLive={handleOpenLive}
        />
      ) : isNotificationsRoute ? (
        <NotificationsView
          currentUser={currentUser}
          onBack={() => navigateTo('/shorts')}
          onRequireAuth={() => openUploadAuth('stay', 'signin')}
          onOpenShort={shortId => {
            setInitialShortId(shortId);
            navigateTo('/shorts');
          }}
          onOpenStudio={studioIdOrHandle => {
            handleOpenStudioPage(
              {
                id: studioIdOrHandle,
                username: studioIdOrHandle.replace(/^@+/, ''),
                name: studioIdOrHandle.replace(/^@+/, ''),
                avatar: '',
              },
              '/explore'
            );
          }}
          onOpenChat={peerUserId => {
            setChatPeerId(peerUserId);
            navigateTo('/chat');
          }}
          onOpenProfile={() => {
            setViewedStudioTarget(null);
            navigateTo('/profile');
          }}
          onUnreadCountChange={setUnreadNotificationsCount}
        />
      ) : isMarketRoute ? (
        <Suspense
          fallback={
            <div className="min-h-[100dvh] momi-shell flex items-center justify-center text-xs momi-gold">
              Loading Marketplace...
            </div>
          }
        >
          <MarketView
            currentUser={currentUser}
            onUpdateUser={updated => setCurrentUser(updated)}
            onRequireAuth={() => openUploadAuth('stay', 'signin')}
            onBack={() => navigateTo('/')}
          />
        </Suspense>
      ) : isLiveRoute ? (
        <Suspense
          fallback={
            <div className="min-h-[100dvh] momi-shell flex items-center justify-center text-xs font-label momi-muted">
              Loading Live Streams...
            </div>
          }
        >
          <LiveStreamsView
            key={liveInitialRoomId || (liveAutoHost ? 'host' : 'lobby')}
            currentUser={currentUser}
            initialRoomId={liveInitialRoomId}
            autoOpenHost={liveAutoHost}
            themeMode={themeMode}
            onSelectTheme={handleSelectTheme}
            onCycleTheme={handleCycleTheme}
            onOpenAuth={() => openUploadAuth('stay', 'signin')}
            onBackHome={() => {
              setLiveAutoHost(false);
              setLiveInitialRoomId(null);
              navigateTo('/');
            }}
          />
        </Suspense>
      ) : FEATURES.MOMISPHERE_ENABLED && (isSphereRoute || isEbooksRoute || isMusicRoute) ? (
        <Suspense
          fallback={
            <div className="min-h-[100dvh] momi-shell flex items-center justify-center text-xs font-label momi-muted">
              Loading MomiSphere...
            </div>
          }
        >
          <MomiSphereView
            currentUser={currentUser}
            initialTab={sphereInitialTab}
            themeMode={themeMode}
            onSelectTheme={handleSelectTheme}
            onCycleTheme={handleCycleTheme}
            currentTrack={currentMusicTrack}
            isPlaying={isMusicPlaying}
            onPlayTrack={handlePlayMusicTrack}
            onBackHome={() => navigateTo('/')}
          />
        </Suspense>
      ) : isEbooksRoute && FEATURES.EBOOKS_ENABLED ? (
        <Suspense
          fallback={
            <div className="min-h-[100dvh] momi-shell flex items-center justify-center text-xs momi-gold">
              Loading Ebooks...
            </div>
          }
        >
          <EbooksView
            currentUser={currentUser}
            onBackHome={() => navigateTo('/')}
          />
        </Suspense>
      ) : isMusicRoute && FEATURES.MUSIC_ENABLED ? (
        <MusicView
          currentTrack={currentMusicTrack}
          isPlaying={isMusicPlaying}
          themeMode={themeMode}
          onSelectTheme={handleSelectTheme}
          onCycleTheme={handleCycleTheme}
          onPlayTrack={handlePlayMusicTrack}
          onBackHome={() => {
            setOwnerMode('none');
            navigateTo('/');
          }}
        />
      ) : isAnimeRoute && FEATURES.ANIME_ENABLED && isAdminAuthVerified ? (
        <PrivateAnimeView
          currentUser={currentUser}
          isAdminVerified={isAdminAuthVerified}
          themeMode={themeMode}
          onSelectTheme={handleSelectTheme}
          onCycleTheme={handleCycleTheme}
          onOpenMusic={() => navigateTo('/music')}
          onBackHome={() => {
            setOwnerMode('none');
            navigateTo('/');
          }}
          onBackAdmin={() => {
            setOwnerMode('dashboard');
            navigateTo('/admin');
          }}
        />
      ) : isAnimeRoute && FEATURES.ANIME_ENABLED ? (
        <div className="min-h-[100dvh] w-full momi-shell flex items-center justify-center p-4">
          <div className="max-w-sm w-full momi-card rounded-3xl p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#4b091a] border border-[#d89756]/60 flex items-center justify-center text-[#eeb97a] shadow-lg">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold momi-gold">Page Unavailable</h1>
              <p className="text-xs momi-muted leading-relaxed">
                This page is only visible to the MomiCore Admin Account.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="w-full min-h-[42px] rounded-full mc-btn-copper text-xs font-bold"
            >
              Return Home
            </button>
          </div>
        </div>
      ) : isProfileRoute || isStudioRoute ? (
        <StudioProfileView
          currentUser={currentUser}
          viewedStudio={isStudioRoute ? viewedStudioTarget : null}
          isOwner={isOwner}
          themeMode={themeMode}
          onSelectTheme={handleSelectTheme}
          onOpenAuth={() => navigateTo('/signup')}
          onOpenShorts={() => navigateTo('/shorts')}
          onOpenJanuary13={() => navigateTo('/january-13')}
          onOpenOwnerDashboard={() => {
            setOwnerMode('dashboard');
            navigateTo('/admin');
          }}
          onOpenPrivateAnime={
            FEATURES.ANIME_ENABLED && isAdminAuthVerified
              ? () => {
                  setOwnerMode('none');
                  navigateTo('/anime');
                }
              : undefined
          }
          onOpenMarket={() => {
            setOwnerMode('none');
            navigateTo('/market');
          }}
          onOpenEbooks={
            FEATURES.EBOOKS_ENABLED
              ? () => {
                  setOwnerMode('none');
                  navigateTo('/ebooks');
                }
              : undefined
          }
          onOpenMusic={
            FEATURES.MUSIC_ENABLED
              ? () => {
                  setOwnerMode('none');
                  navigateTo('/music');
                }
              : undefined
          }
          onOpenLite={() => {
            setOwnerMode('none');
            if (typeof window !== 'undefined') window.location.assign('/lite/');
            else navigateTo('/lite');
          }}
          onMessageStudio={
            FEATURES.MESSENGER_ENABLED
              ? peerUserId => {
                  setChatPeerId(peerUserId);
                  navigateTo('/chat');
                }
              : undefined
          }
          onOpenNotifications={() => navigateTo('/notifications')}
          unreadNotificationsCount={unreadNotificationsCount}
          onBack={
            isStudioRoute
              ? () => {
                  setViewedStudioTarget(null);
                  navigateTo(studioReturnPath);
                }
              : undefined
          }
          onUpdateUser={updated => setCurrentUser(updated)}
          onLogout={handleLogout}
        />
      ) : isAdminSlidesRoute ? (
        <AdminSlidesPage
          currentUser={currentUser}
          isOwner={isOwner}
          onOpenAuth={() => setIsAuthOpen(true)}
          onBackDashboard={() => {
            setOwnerMode('dashboard');
            navigateTo('/admin');
          }}
          onViewHome={() => {
            setOwnerMode('none');
            navigateTo('/');
          }}
        />
      ) : isAdminRoute && !isOwner ? (
        <div className="min-h-[100dvh] w-full momi-shell flex items-center justify-center p-4">
          <div className="max-w-sm w-full momi-card rounded-3xl p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#4b091a] border border-[#d89756]/60 flex items-center justify-center text-[#eeb97a] shadow-lg">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold momi-gold">Admin Account Only</h1>
              <p className="text-xs momi-muted leading-relaxed">
                Admin Control is restricted strictly to the MomiCore Admin Account.
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => navigateTo('/login')}
                className="w-full min-h-[42px] rounded-full mc-btn-copper text-xs font-bold"
              >
                Admin Sign In
              </button>
              <button
                type="button"
                onClick={() => navigateTo('/')}
                className="w-full min-h-[40px] rounded-full mc-btn-raised text-xs font-semibold momi-gold"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      ) : isOwner && ownerMode === 'legacy_studio' ? (
        <div className="min-h-[100dvh] bg-[#0e0a10] text-[#f5f2eb]">
          <div className="border-b border-[#d89756]/30 px-4 py-3 flex items-center justify-between bg-[#1a060e]">
            <span className="font-display font-bold text-sm text-[#f0cf7b]">
              MomiCore Full Platform Studio
            </span>
            <button
              type="button"
              onClick={() => setOwnerMode('dashboard')}
              className="mc-btn-copper px-3.5 py-1.5 rounded-full text-xs font-bold"
            >
              Back to Admin Control
            </button>
          </div>
          <Suspense
            fallback={
              <div className="py-20 text-center text-xs text-[#cbbba2]">Loading Studio...</div>
            }
          >
            <AdminDashboard currentUser={currentUser} onRefresh={handleRefreshProfile} />
          </Suspense>
        </div>
      ) : isOwner && (isAdminRoute || ownerMode === 'dashboard') ? (
        <OwnerDashboardView
          currentUser={currentUser!}
          onPreviewVisitorPage={() => {
            setOwnerMode('none');
            navigateTo('/');
          }}
          onOpenAdminSlides={() => navigateTo('/admin/slides')}
          onOpenPioneers={() => navigateTo('/pioneers')}
          onOpenPrivateAnime={
            FEATURES.ANIME_ENABLED && isAdminAuthVerified
              ? () => {
                  setOwnerMode('none');
                  navigateTo('/anime');
                }
              : undefined
          }
          onOpenLegacyStudio={() => setOwnerMode('legacy_studio')}
          onLogout={async () => {
            await handleLogout();
            navigateTo('/');
          }}
        />
      ) : (
        <MainHomeView
          currentUser={currentUser}
          isOwner={isOwner}
          isAdminVerified={isAdminAuthVerified}
          themeMode={themeMode}
          onSelectTheme={handleSelectTheme}
          onCycleTheme={handleCycleTheme}
          onOpenAuth={() => openUploadAuth('home')}
          onOpenShorts={shortId => {
            setInitialShortId(shortId || null);
            navigateTo('/shorts');
          }}
          onOpenExplore={q => {
            setExploreQuery(q || '');
            navigateTo('/explore');
          }}
          onOpenStudio={studio => handleOpenStudioPage(studio, '/')}
          onOpenAnime={FEATURES.ANIME_ENABLED && isAdminAuthVerified ? () => navigateTo('/anime') : undefined}
          onOpenMarket={() => navigateTo('/market')}
          onOpenEbooks={
            FEATURES.MOMISPHERE_ENABLED
              ? () => navigateTo('/sphere?tab=ebooks')
              : FEATURES.EBOOKS_ENABLED
              ? () => navigateTo('/ebooks')
              : undefined
          }
          onOpenMomiSphere={FEATURES.MOMISPHERE_ENABLED ? () => navigateTo('/sphere') : undefined}
          onOpenMessenger={FEATURES.MESSENGER_ENABLED ? () => navigateTo('/chat') : undefined}
          onOpenLive={handleOpenLive}
          unreadChatCount={unreadChatCount}
          onOpenMusic={() => {
            if (FEATURES.MOMISPHERE_ENABLED) navigateTo('/sphere?tab=music');
            else if (FEATURES.MUSIC_ENABLED) navigateTo('/music');
          }}
          currentMusicTrack={FEATURES.MUSIC_ENABLED ? currentMusicTrack : null}
          isMusicPlaying={FEATURES.MUSIC_ENABLED ? isMusicPlaying : false}
          onPlayMusicTrack={FEATURES.MUSIC_ENABLED ? handlePlayMusicTrack : undefined}
          onOpenJanuary13={() => navigateTo('/january-13')}
          onOpenPioneers={() => navigateTo('/pioneers')}
          onOpenProfile={() => {
            setViewedStudioTarget(null);
            navigateTo('/profile');
          }}
          onOpenOwnerDashboard={() => {
            setOwnerMode('dashboard');
            navigateTo('/admin');
          }}
          onRefreshProfile={() => void handleRefreshProfile()}
          openCreateNonce={homeCreateNonce}
          onConsumeCreateNonce={handleConsumeCreateNonce}
          initialPostId={initialPostId}
          onClearInitialPostId={() => setInitialPostId(null)}
          initialVibeId={initialVibeId}
          onClearInitialVibeId={() => setInitialVibeId(null)}
        />
      )}

      {/* Persistent Bottom Music Player (hidden when MUSIC_ENABLED is false) */}
      {FEATURES.MUSIC_ENABLED && !isLiteRoute && !isMessengerRoute && !isLiveRoute && !isPioneersRoute && (
        <BottomMusicPlayer
          track={currentMusicTrack}
          isPlaying={isMusicPlaying}
          hasPrev={musicQueue.length > 1}
          hasNext={musicQueue.length > 1}
          aboveBottomNav={showBottomNav}
          onTogglePlayPause={handleToggleMusicPlayPause}
          onPrev={handlePrevMusicTrack}
          onNext={handleNextMusicTrack}
          onOpenMusicPage={() =>
            navigateTo(FEATURES.MOMISPHERE_ENABLED ? '/sphere?tab=music' : '/music')
          }
          onClose={handleCloseMusicPlayer}
        />
      )}

      {/* Compact Pill Floating Chat Heads (draggable & edge-snapping) */}
      {FEATURES.MESSENGER_ENABLED && currentUser && (
        <Suspense fallback={null}>
          <ChatHeadsDock
            currentUser={currentUser}
            hidden={
              isMessengerRoute ||
              isChatRoute ||
              isLiveRoute ||
              isPioneersRoute ||
              isLiteRoute ||
              isAuthRoute ||
              isAdminRoute ||
              isAdminSlidesRoute ||
              isAssistantRoute
            }
            aboveBottomNav={showBottomNav}
            onOpenFullChat={peerId => {
              setChatPeerId(peerId || null);
              navigateTo('/chat');
            }}
          />
        </Suspense>
      )}

      {/* Fixed 6-Tab Bottom Navigation Bar */}
      {showBottomNav && (
        <BottomNavBar
          activeTab={activeBottomTab}
          currentUser={currentUser}
          unreadChatCount={unreadChatCount}
          onGoHome={() => {
            setShortsProfileOpen(false);
            setCloseProfileNonce(n => n + 1);
            navigateTo('/');
          }}
          onGoExplore={() => {
            setShortsProfileOpen(false);
            setCloseProfileNonce(n => n + 1);
            navigateTo('/explore');
          }}
          onCreate={() => {
            if (!currentUser) {
              openUploadAuth(isShortsRoute ? 'shorts' : 'home');
              return;
            }
            if (isShortsRoute) {
              setOpenUploadNonce(n => n + 1);
            } else {
              navigateTo('/');
              setHomeCreateNonce(n => n + 1);
            }
          }}
          onGoShorts={() => {
            setShortsProfileOpen(false);
            setCloseProfileNonce(n => n + 1);
            navigateTo('/shorts');
          }}
          onGoMomiSphere={
            FEATURES.MOMISPHERE_ENABLED
              ? () => {
                  setShortsProfileOpen(false);
                  setCloseProfileNonce(n => n + 1);
                  navigateTo('/sphere');
                }
              : undefined
          }
          onGoEbooks={() => {
            setShortsProfileOpen(false);
            setCloseProfileNonce(n => n + 1);
            navigateTo(FEATURES.MOMISPHERE_ENABLED ? '/sphere?tab=ebooks' : '/ebooks');
          }}
          onGoChat={() => {
            if (!FEATURES.MESSENGER_ENABLED) return;
            setShortsProfileOpen(false);
            setCloseProfileNonce(n => n + 1);
            navigateTo('/chat');
          }}
          onOpenProfile={() => {
            setShortsProfileOpen(false);
            setCloseProfileNonce(n => n + 1);
            setViewedStudioTarget(null);
            navigateTo('/profile');
          }}
        />
      )}

      {/* Closable Guest Mode Welcome Pop-up */}
      <GuestModeModal
        isAuthenticated={Boolean(currentUser)}
        suppressed={
          isMessengerRoute ||
          isLiteRoute ||
          isPioneersRoute ||
          isAuthRoute ||
          isAdminRoute ||
          isAdminSlidesRoute ||
          isUploadAuthOpen ||
          isAuthOpen
        }
        onOpenSignIn={() => openUploadAuth('stay', 'signin')}
      />

      {/* Unified Account Sign-In / Sign-Up Chooser (Gmail/Email & Google) */}
      <UploadAuthModal
        isOpen={isUploadAuthOpen}
        onClose={() => {
          setIsUploadAuthOpen(false);
          setPendingUploadAfterAuth(null);
        }}
        redirectAfterAuth={uploadRedirectTarget}
        appContext={uploadAuthAppContext}
        intent={uploadAuthIntent}
        onLoginSuccess={user => {
          consumeAuthReturnPath();
          setCurrentUser(user);
          void handleRefreshProfile();
          if (uploadAuthIntent === 'upload' && pendingUploadAfterAuth === 'home') {
            navigateTo('/');
            setHomeCreateNonce(n => n + 1);
          } else if (uploadAuthIntent === 'upload' && pendingUploadAfterAuth === 'shorts') {
            navigateTo('/shorts');
            setOpenUploadNonce(n => n + 1);
          }
          setPendingUploadAfterAuth(null);
        }}
      />

      {/* Owner / Account Sign-In Modals */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        allowPublicCreatorAuth={true}
        onLoginSuccess={user => {
          setCurrentUser(user);
          void handleRefreshProfile();
        }}
      />

      <ResetPasswordModal
        isOpen={isResetPasswordOpen}
        onSuccess={user => {
          setIsResetPasswordOpen(false);
          setCurrentUser(user);
          void handleRefreshProfile();
          window.history.replaceState({}, document.title, window.location.pathname);
        }}
      />

      {/* Public creator-join social proof: only verified, non-admin creator profiles */}
      <CreatorJoinToast
        suppressed={
          isPioneersRoute ||
          isAdminRoute ||
          isAdminSlidesRoute ||
          (isOwner && ownerMode !== 'none')
        }
      />

      {/* Mobile Offline / Back-Online Indicator */}
      <OfflineIndicator
        aboveBottomNav={showBottomNav}
        aboveMusicPlayer={Boolean(currentMusicTrack)}
      />

      {/* Mobile PWA Install Prompt */}
      <PWAInstallPrompt
        aboveBottomNav={showBottomNav}
        aboveMusicPlayer={Boolean(currentMusicTrack)}
        suppressed={suppressInstallBanner}
      />
    </div>
  );
}
