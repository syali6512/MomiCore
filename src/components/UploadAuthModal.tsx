import React, { useEffect, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { supabaseService, isOwnerEmail } from '../services/supabaseService';
import { MomiLogo } from './MomiLogo';
import {
  MomiAppKey,
  buildAuthRedirectUrl,
  getCurrentAppKey,
  getCurrentReturnPath,
  sanitizeInternalReturnPath,
  saveAuthReturnPath,
} from '../utils/authRedirect';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';

export type AuthModalIntent = 'upload' | 'chat' | 'signin';

interface UploadAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: User) => void;
  redirectAfterAuth?: string;
  appContext?: MomiAppKey;
  intent?: AuthModalIntent;
}

type AuthView = 'choose' | 'email';

export const UploadAuthModal: React.FC<UploadAuthModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  redirectAfterAuth,
  appContext,
  intent = 'upload',
}) => {
  const [view, setView] = useState<AuthView>('choose');

  // Email / Gmail & Password sign-in / sign-up state
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [emailAddr, setEmailAddr] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailVerifyCode, setEmailVerifyCode] = useState('');
  const [emailAwaitingConfirm, setEmailAwaitingConfirm] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);

  // Google OAuth state
  const [googleOAuthLoading, setGoogleOAuthLoading] = useState(false);

  // Shared feedback
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setInfoMsg('');
  }, [isOpen]);

  if (!isOpen) return null;

  const resolvedApp: MomiAppKey = appContext || getCurrentAppKey();
  const isTrade = resolvedApp === 'trade';
  const isMessenger = !isTrade && (resolvedApp === 'messenger' || intent === 'chat');
  const isLite = !isTrade && resolvedApp === 'lite' && !isMessenger;
  const appLabel = isTrade
    ? 'Momi Trade'
    : isMessenger
    ? 'Momi Messenger'
    : isLite
    ? 'MomiCore Lite'
    : 'MomiCore';

  const actionButtonLabel = isTrade
    ? 'Continue to Momi Trade'
    : isMessenger
    ? 'Continue to Chat'
    : isLite
    ? 'Continue to Lite'
    : intent === 'upload'
    ? 'Login & Upload'
    : 'Sign In';

  const chooserTitle = isTrade
    ? 'Sign In to Momi Trade'
    : isMessenger
    ? 'Sign In to Momi Messenger'
    : isLite
    ? 'Sign In to MomiCore Lite'
    : intent === 'upload'
    ? 'Login to Upload'
    : 'Sign In to MomiCore';

  const chooserSubtitle = isTrade
    ? 'One Momi account works for buyers and sellers across all apps. You will stay right inside Momi Trade.'
    : isMessenger
    ? 'One Momi account works across MomiCore, Lite, Messenger & Trade. Sign in or create an account and stay right inside Messenger.'
    : isLite
    ? 'One Momi account works across all apps. You will stay right inside MomiCore Lite.'
    : intent === 'upload'
    ? 'Sign in or create your Momi account to upload. One account works across all apps.'
    : 'One Momi account works across MomiCore, Lite, Messenger & Trade.';

  const getSafeTargetPath = () => {
    const raw = redirectAfterAuth || getCurrentReturnPath();
    return sanitizeInternalReturnPath(raw, getCurrentReturnPath());
  };

  const persistTargetAndGetRedirectUrl = () => {
    const safePath = getSafeTargetPath();
    saveAuthReturnPath(safePath);
    return buildAuthRedirectUrl(safePath);
  };

  const resetFeedback = () => {
    setErrorMsg('');
    setInfoMsg('');
  };

  const resetAndClose = () => {
    resetFeedback();
    setView('choose');
    setEmailMode('signin');
    setEmailAwaitingConfirm(false);
    setEmailVerifyCode('');
    setPassword('');
    onClose();
  };

  const ensureProfileAndStudio = async (
    userId: string,
    email: string,
    displayName: string,
    handleSeed: string
  ) => {
    if (!isSupabaseConfigured || !userId) return;
    const cleanHandle =
      handleSeed
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || 'creator';
    const ownerFlag = isOwnerEmail(email);

    if (email) {
      await supabase
        .from('profiles')
        .upsert(
          {
            id: userId,
            email,
            username: cleanHandle,
            name: displayName || cleanHandle,
            is_admin: ownerFlag,
            is_verified: ownerFlag,
            is_confirmed: true,
          },
          { onConflict: 'id', ignoreDuplicates: true }
        )
        .then(() => undefined, () => undefined);
    }

    await supabase
      .from('studios')
      .upsert(
        {
          user_id: userId,
          name: displayName || cleanHandle,
          username: cleanHandle,
          avatar: '',
          cover_url: '',
          bio: '',
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      )
      .then(() => undefined, () => undefined);
  };

  const finishWithProfile = async () => {
    const profile = await supabaseService.getCurrentProfile();
    if (profile) {
      onLoginSuccess(profile);
      resetAndClose();
      return true;
    }
    setErrorMsg('Signed in, but could not load your profile. Please refresh.');
    return false;
  };

  const handleEmailPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const cleanEmail = emailAddr.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!password || (emailMode === 'signup' && password.length < 6)) {
      setErrorMsg(
        emailMode === 'signup'
          ? 'Password must be at least 6 characters.'
          : 'Please enter your password.'
      );
      return;
    }
    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured yet.');
      return;
    }

    setEmailLoading(true);
    try {
      const redirectUrl = persistTargetAndGetRedirectUrl();

      if (emailMode === 'signup') {
        const emailPrefix =
          cleanEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'member';
        const resolvedName = fullName.trim() || emailPrefix;
        const resolvedHandle =
          resolvedName
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 32) || emailPrefix;

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: redirectUrl,
            data: {
              display_name: resolvedName,
              full_name: resolvedName,
              name: resolvedName,
              studio_name: resolvedName,
              username: resolvedHandle,
            },
          },
        });

        if (error) {
          setErrorMsg(error.message || 'Could not create your account.');
          return;
        }

        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setEmailMode('signin');
          setErrorMsg('This email already has a Momi account. Please sign in with your password.');
          return;
        }

        if (data.session && data.user) {
          await ensureProfileAndStudio(data.user.id, cleanEmail, resolvedName, resolvedHandle);
          await finishWithProfile();
          return;
        }

        setEmailAwaitingConfirm(true);
        setInfoMsg(
          `Confirmation sent to ${cleanEmail}. Click the link in your email (it returns right back to ${appLabel}) or enter the 6-digit code below.`
        );
        return;
      }

      // Sign in with email & password
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('email not confirmed') || msg.includes('not verified')) {
          await supabase.auth
            .resend({
              type: 'signup',
              email: cleanEmail,
              options: { emailRedirectTo: redirectUrl },
            })
            .catch(() => {});
          setEmailAwaitingConfirm(true);
          setInfoMsg(
            `Please confirm ${cleanEmail} first. We re-sent the email — clicking the link brings you right back to ${appLabel}.`
          );
          return;
        }
        setErrorMsg(
          msg.includes('invalid login credentials')
            ? 'Incorrect email or password.'
            : error.message || 'Sign in failed.'
        );
        return;
      }

      await finishWithProfile();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication failed.');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleVerifySignupCode = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const cleanEmail = emailAddr.trim().toLowerCase();
    const cleanToken = emailVerifyCode.replace(/\s+/g, '');
    if (cleanToken.length < 6) {
      setErrorMsg('Enter the 6-digit confirmation code from your email.');
      return;
    }
    setEmailLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'signup',
      });
      if (error) {
        setErrorMsg(error.message || 'Invalid or expired confirmation code.');
        return;
      }
      if (data?.user) {
        const prefix = cleanEmail.split('@')[0] || 'member';
        const resolvedName = fullName.trim() || prefix;
        await ensureProfileAndStudio(data.user.id, cleanEmail, resolvedName, resolvedName);
      }
      await finishWithProfile();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not verify the code.');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleResendSignupConfirmation = async () => {
    resetFeedback();
    const cleanEmail = emailAddr.trim().toLowerCase();
    if (!cleanEmail) return;
    setEmailLoading(true);
    try {
      const redirectUrl = persistTargetAndGetRedirectUrl();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: { emailRedirectTo: redirectUrl },
      });
      if (error) {
        setErrorMsg(error.message || 'Could not resend confirmation email.');
        return;
      }
      setInfoMsg(`New confirmation sent to ${cleanEmail}. Check inbox or spam.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not resend confirmation email.');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleGoogleOAuth = async () => {
    resetFeedback();
    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured yet.');
      return;
    }
    setGoogleOAuthLoading(true);
    try {
      const targetUrl = persistTargetAndGetRedirectUrl();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: targetUrl,
        },
      });
      if (error) {
        setErrorMsg(
          error.message ||
            'Google sign-in is unavailable right now. Please try Gmail / Email instead.'
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not start Google sign-in.');
    } finally {
      setGoogleOAuthLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-auth-title"
      onClick={resetAndClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1E1B18]/55 backdrop-blur-sm p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-sm bg-[#FFFFFF] border border-[#E9DDD2] text-[#1E1B18] rounded-3xl p-6 shadow-[0_24px_60px_-16px_rgba(30,27,24,0.28)] space-y-5 max-h-[92dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={resetAndClose}
          aria-label="Close sign in dialog"
          className="absolute top-3.5 right-3.5 w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center text-[#1E1B18] transition"
        >
          <X className="w-4 h-4" />
        </button>

        {view !== 'choose' && (
          <button
            type="button"
            onClick={() => {
              resetFeedback();
              setEmailAwaitingConfirm(false);
              setView('choose');
            }}
            className="absolute top-3.5 left-3.5 h-9 px-2.5 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] flex items-center gap-1 text-xs font-semibold text-[#1E1B18] transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        )}

        <div className="flex flex-col items-center text-center space-y-2 pt-2">
          {isTrade ? (
            <div className="w-12 h-12 rounded-2xl overflow-hidden border border-[#E9DDD2] shadow-sm">
              <img
                src="/trade-pwa-192x192.png"
                alt="Momi Trade"
                className="w-full h-full object-cover"
              />
            </div>
          ) : isMessenger ? (
            <div className="w-12 h-12 rounded-2xl overflow-hidden border border-[#E9DDD2] shadow-sm">
              <img
                src="/messenger-pwa-192x192.png"
                alt="Momi Messenger"
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <MomiLogo size={48} />
          )}
          <span className="font-label text-[10px] font-semibold uppercase tracking-[0.14em] text-[#BA1D2F]">
            {appLabel} Access
          </span>
          <h2 id="upload-auth-title" className="font-display text-2xl font-bold text-[#1E1B18]">
            {view === 'choose'
              ? chooserTitle
              : emailAwaitingConfirm
              ? 'Confirm Your Email'
              : emailMode === 'signup'
              ? `Create Account · ${appLabel}`
              : `Sign In · ${appLabel}`}
          </h2>
          <p className="text-xs text-[#6E6259] leading-relaxed">
            {view === 'choose'
              ? chooserSubtitle
              : emailAwaitingConfirm
              ? `Click the confirmation link or enter the 6-digit code. You'll stay right inside ${appLabel}.`
              : `Use your single Momi account email & password across all apps.`}
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/25 text-[#7B0D1B] text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#BA1D2F]" />
            <span className="leading-relaxed break-words">{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span className="leading-relaxed break-words">{infoMsg}</span>
          </div>
        )}

        {view === 'choose' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                resetFeedback();
                setEmailMode('signup');
                setEmailAwaitingConfirm(false);
                setView('email');
              }}
              className="w-full min-h-[54px] px-4 py-3 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] flex items-center gap-3 text-left transition"
            >
              <span className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5 text-white" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">Gmail or Email</span>
                <span className="block text-[11px] text-white/85">Sign up or sign in with email &amp; password</span>
              </span>
            </button>

            <button
              type="button"
              disabled={googleOAuthLoading}
              onClick={() => void handleGoogleOAuth()}
              className="w-full min-h-[54px] px-4 py-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] active:shadow-[0_1px_0_#D6C3B1] flex items-center gap-3 text-left transition disabled:opacity-60"
            >
              <span className="w-9 h-9 rounded-xl bg-white border border-[#E9DDD2] flex items-center justify-center shrink-0 shadow-sm">
                {googleOAuthLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#BA1D2F]" />
                ) : (
                  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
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
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-[#1E1B18]">Continue with Google</span>
                <span className="block text-[11px] text-[#6E6259]">One-tap sign in with your Google account</span>
              </span>
            </button>

            <p className="font-label text-[10px] text-[#6E6259] text-center flex items-center justify-center gap-1.5 pt-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#9E6200] shrink-0" />
              <span>Single account synced across all Momi apps.</span>
            </p>
          </div>
        )}

        {view === 'email' && (
          <div className="space-y-4">
            {!emailAwaitingConfirm ? (
              <>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F6F1EC] border border-[#E9DDD2]">
                  <button
                    type="button"
                    onClick={() => {
                      resetFeedback();
                      setEmailMode('signin');
                    }}
                    className={`min-h-[36px] rounded-xl text-xs font-bold transition active:translate-y-[2px] ${
                      emailMode === 'signin'
                        ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                        : 'text-[#6E6259] hover:text-[#1E1B18]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetFeedback();
                      setEmailMode('signup');
                    }}
                    className={`min-h-[36px] rounded-xl text-xs font-bold transition active:translate-y-[2px] ${
                      emailMode === 'signup'
                        ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                        : 'text-[#6E6259] hover:text-[#1E1B18]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleEmailPasswordSubmit} className="space-y-3">
                  {emailMode === 'signup' && (
                    <div className="relative">
                      <UserIcon className="absolute left-3.5 top-3.5 w-4 h-4 text-[#BA1D2F] pointer-events-none" />
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={e => setFullName(e.target.value)}
                        placeholder="Your name"
                        className="w-full min-h-[44px] rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] pl-10 pr-3 text-sm text-[#1E1B18] placeholder:text-[#9A8D82] focus:outline-none focus:border-[#BA1D2F]"
                      />
                    </div>
                  )}

                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-[#BA1D2F] pointer-events-none" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={emailAddr}
                      onChange={e => setEmailAddr(e.target.value)}
                      placeholder="you@email.com"
                      className="w-full min-h-[44px] rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] pl-10 pr-3 text-sm text-[#1E1B18] placeholder:text-[#9A8D82] focus:outline-none focus:border-[#BA1D2F]"
                    />
                  </div>

                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-[#BA1D2F] pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder={emailMode === 'signup' ? 'Password (min 6 chars)' : 'Password'}
                      className="w-full min-h-[44px] rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] pl-10 pr-11 text-sm text-[#1E1B18] placeholder:text-[#9A8D82] focus:outline-none focus:border-[#BA1D2F]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(p => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-0.5 w-10 h-10 flex items-center justify-center text-[#6E6259] hover:text-[#1E1B18]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={emailLoading}
                    className="w-full min-h-[46px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition"
                  >
                    {emailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{emailMode === 'signup' ? `Sign Up & Stay in ${appLabel}` : actionButtonLabel}</span>
                  </button>
                </form>
              </>
            ) : (
              <form onSubmit={handleVerifySignupCode} className="space-y-3">
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-3.5 w-4 h-4 text-[#9E6200] pointer-events-none" />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={emailVerifyCode}
                    onChange={e => setEmailVerifyCode(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
                    placeholder="6-digit email code (optional if you click link)"
                    className="w-full min-h-[44px] rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] pl-10 pr-3 text-sm text-[#1E1B18] placeholder:text-[#9A8D82] tracking-widest font-mono-tabular focus:outline-none focus:border-[#BA1D2F]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={emailLoading || emailVerifyCode.length < 6}
                  className="w-full min-h-[46px] rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_4px_0_#9E6200] active:translate-y-[3px] active:shadow-[0_1px_0_#9E6200] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition"
                >
                  {emailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Verify &amp; {actionButtonLabel}</span>
                </button>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={emailLoading}
                    onClick={() => void handleResendSignupConfirmation()}
                    className="text-[11px] font-semibold text-[#BA1D2F] hover:underline disabled:opacity-50"
                  >
                    Resend email
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailAwaitingConfirm(false);
                      setEmailVerifyCode('');
                      setEmailMode('signin');
                      resetFeedback();
                    }}
                    className="text-[11px] text-[#6E6259] hover:text-[#1E1B18]"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
