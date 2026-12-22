import React, { useState } from 'react';
import { User } from '../../types';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { supabaseService, isOwnerEmail } from '../../services/supabaseService';
import { MomiLogo } from '../MomiLogo';
import { savePendingAuth } from './AuthLayout';
import { MomiThemeMode } from '../../lib/theme';
import { ThemeMenuButton } from '../ThemeMenuButton';
import {
  buildAuthRedirectUrl,
  consumeAuthReturnPath,
  isStandaloneEntryPath,
  peekAuthReturnPath,
  sanitizeInternalReturnPath,
  saveAuthReturnPath,
} from '../../utils/authRedirect';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Loader2,
  Mail,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';

interface AuthScreenProps {
  initialTab?: 'signin' | 'signup';
  themeMode: MomiThemeMode;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  onNavigate: (
    path: '/' | '/explore' | '/shorts' | '/profile' | '/signup' | '/verify' | '/login' | '/forgot-password' | '/january-13'
  ) => void;
  onAuthSuccess: (user: User) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialTab = 'signup',
  themeMode,
  onSelectTheme,
  onCycleTheme,
  onNavigate,
  onAuthSuccess,
}) => {
  const [tab, setTab] = useState<'signin' | 'signup'>(initialTab);
  const [creatorName, setCreatorName] = useState('');
  const [studioName, setStudioName] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (tab === 'signup' && (!creatorName.trim() || !studioName.trim())) {
      setErrorMsg('Please enter your name and studio name.');
      return;
    }
    if (!isSupabaseConfigured) {
      setErrorMsg('MomiCore sign-in is not configured yet.');
      return;
    }
    setLoading(true);
    try {
      const queryReturn = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('returnTo') : null;
      const resolvedReturnPath = sanitizeInternalReturnPath(
        queryReturn || peekAuthReturnPath(), tab === 'signup' ? '/profile' : '/shorts'
      );
      const emailPrefix = cleanEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'creator';
      const resolvedPersonName = creatorName.trim() || emailPrefix;
      const resolvedStudioName = studioName.trim() || resolvedPersonName;
      const resolvedHandle = resolvedStudioName.toLowerCase()
        .replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || emailPrefix;
      saveAuthReturnPath(resolvedReturnPath);
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: tab === 'signup',
          emailRedirectTo: buildAuthRedirectUrl(resolvedReturnPath),
          data: tab === 'signup' ? {
            display_name: resolvedStudioName,
            full_name: resolvedPersonName,
            name: resolvedPersonName,
            studio_name: resolvedStudioName,
            username: resolvedHandle,
            avatar: '',
            banner_url: '',
          } : undefined,
        },
      });
      if (error) {
        const message = String(error.message || '');
        setErrorMsg(/user not found|signups not allowed/i.test(message)
          ? 'We could not find an account for this email. Choose Sign Up to create one.'
          : message || 'Could not send your sign-in code.');
        return;
      }
      savePendingAuth({
        email: cleanEmail,
        mode: 'signup',
        fullName: tab === 'signup' ? resolvedPersonName : undefined,
        studioName: tab === 'signup' ? resolvedStudioName : undefined,
        username: tab === 'signup' ? resolvedHandle : undefined,
        returnPath: resolvedReturnPath,
        notice: 'We sent a 6-digit sign-in code to your email. Enter it below to continue.',
      });
      onNavigate('/verify');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send your email code.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleContinue = async () => {
    setErrorMsg('');
    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured.');
      return;
    }
    setGoogleLoading(true);
    try {
      const queryReturn =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('returnTo')
          : null;
      const returnPath = sanitizeInternalReturnPath(
        queryReturn || peekAuthReturnPath(),
        '/shorts'
      );
      saveAuthReturnPath(returnPath);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: buildAuthRedirectUrl(returnPath),
        },
      });
      if (error) {
        setErrorMsg(error.message || 'Google sign-in is not available right now.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not start Google sign-in.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full momi-shell flex flex-col justify-between px-4 py-4 sm:py-6">
      {/* Compact Header */}
      <header className="w-full max-w-md mx-auto flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="mc-btn-raised min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5 momi-gold" />
          <span>Home</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('/january-13')}
            className="mc-btn-raised min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5 momi-gold" />
            <span>Jan 13</span>
          </button>

          <ThemeMenuButton
            themeMode={themeMode}
            onSelectTheme={onSelectTheme}
            onCycleTheme={onCycleTheme}
            size="sm"
          />
        </div>
      </header>

      {/* Main Single-Screen Studio Auth Container */}
      <main className="w-full max-w-sm mx-auto my-auto py-3">
        <div className="flex flex-col items-center text-center mb-5">
          <MomiLogo size={68} className="mb-3" />
          <h1 className="font-display text-3xl font-bold tracking-tight momi-gold">
            Welcome to MomiCore
          </h1>
          <p className="text-sm font-medium momi-text mt-1 opacity-90">
            Join MomiCore
          </p>
          <div className="w-24 h-px bg-gradient-to-r from-transparent via-[#d89756]/60 to-transparent mt-3" />
        </div>

        {/* Sign In / Sign Up Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Account mode"
          className="grid grid-cols-2 p-1 rounded-full momi-surface border border-[#d89756]/45 mb-4"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'signin'}
            onClick={() => {
              setTab('signin');
              setErrorMsg('');
            }}
            className={`min-h-[40px] rounded-full text-xs font-bold transition whitespace-nowrap ${
              tab === 'signin'
                ? 'mc-btn-copper'
                : 'momi-muted hover:momi-text'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'signup'}
            onClick={() => {
              setTab('signup');
              setErrorMsg('');
            }}
            className={`min-h-[40px] rounded-full text-xs font-bold transition whitespace-nowrap ${
              tab === 'signup'
                ? 'mc-btn-copper'
                : 'momi-muted hover:momi-text'
            }`}
          >
            Sign Up
          </button>
        </div>

        {errorMsg && (
          <div className="mb-3.5 p-3 rounded-xl bg-rose-950/85 border border-rose-400/50 text-rose-100 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-2.5">
          {tab === 'signup' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <UserIcon className="absolute left-3 top-3.5 w-3.5 h-3.5 momi-gold pointer-events-none" />
                <input
                  type="text"
                  required
                  autoComplete="name"
                  aria-label="Name"
                  value={creatorName}
                  onChange={e => setCreatorName(e.target.value)}
                  placeholder="Your Name"
                  className="w-full min-h-[44px] rounded-xl momi-input pl-8 pr-3 py-2 text-xs sm:text-sm"
                />
              </div>
              <div className="relative">
                <Sparkles className="absolute left-3 top-3.5 w-3.5 h-3.5 momi-gold pointer-events-none" />
                <input
                  type="text"
                  required
                  autoComplete="organization"
                  aria-label="Studio Name"
                  value={studioName}
                  onChange={e => setStudioName(e.target.value)}
                  placeholder="Studio Name"
                  className="w-full min-h-[44px] rounded-xl momi-input pl-8 pr-3 py-2 text-xs sm:text-sm"
                />
              </div>
            </div>
          )}

          <div className="relative">
            <Mail className="absolute left-3.5 top-3.5 w-4 h-4 momi-gold pointer-events-none" />
            <input
              type="email"
              required
              autoComplete="email"
              aria-label="Email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Email"
              className="w-full min-h-[44px] rounded-xl momi-input pl-10 pr-4 py-2 text-sm"
            />
          </div>

          <button
              type="button"
              onClick={() => setShowPassword(p => !p)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-1 top-0.5 min-w-[44px] min-h-[44px] flex items-center justify-center momi-muted hover:momi-text"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate('/forgot-password')}
              className="text-xs font-medium momi-gold hover:underline py-0.5"
            >
              Forgot Password?
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-2.5 rounded-full mc-btn-copper text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>{tab === 'signup' ? 'Create Account' : 'Sign In'}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        <div className="flex items-center gap-3 my-4">
          <div className="h-px flex-1 bg-[#d89756]/30" />
          <span className="text-[11px] momi-muted whitespace-nowrap">or continue with</span>
          <div className="h-px flex-1 bg-[#d89756]/30" />
        </div>

        <button
          type="button"
          onClick={() => void handleGoogleContinue()}
          disabled={googleLoading}
          className="w-full min-h-[44px] py-2.5 rounded-full mc-btn-raised text-xs sm:text-sm font-semibold flex items-center justify-center gap-2.5 disabled:opacity-50"
        >
          {googleLoading ? (
            <Loader2 className="w-4 h-4 animate-spin momi-gold" />
          ) : (
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12Z"
              />
              <path
                fill="#34A853"
                d="M3.7 7.6 6.9 10c.9-2.5 3.1-4.1 5.1-4.1 1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5c-3.7 0-6.8 2.1-8.3 5.1Z"
              />
              <path
                fill="#FBBC05"
                d="M12 21.5c2.5 0 4.6-.8 6.1-2.3l-2.9-2.4c-.8.6-1.8 1-3.2 1-2.5 0-4.6-1.7-5.4-4l-3.2 2.5c1.5 3 4.6 5.2 8.6 5.2Z"
              />
              <path
                fill="#4285F4"
                d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.4-2.3 3.1l2.9 2.4c1.7-1.6 3-4.1 3-7.8Z"
              />
            </svg>
          )}
          <span>Continue with Google</span>
        </button>

        <div className="mt-4 text-center text-xs momi-muted">
          {tab === 'signup' ? (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setTab('signin');
                  setErrorMsg('');
                }}
                className="font-bold momi-gold hover:underline py-1"
              >
                Sign In
              </button>
            </>
          ) : (
            <>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setTab('signup');
                  setErrorMsg('');
                }}
                className="font-bold momi-gold hover:underline py-1"
              >
                Sign Up
              </button>
            </>
          )}
        </div>
      </main>

      <footer className="w-full max-w-md mx-auto text-center text-[10px] tracking-[0.22em] uppercase momi-muted opacity-80">
        A creative space for everyone
      </footer>
    </div>
  );
};
