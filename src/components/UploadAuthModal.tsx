import React, { useEffect, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { supabaseService } from '../services/supabaseService';
import { MomiLogo } from './MomiLogo';
import {
  buildAuthRedirectUrl,
  getCurrentAppKey,
  getCurrentReturnPath,
  MomiAppKey,
  sanitizeInternalReturnPath,
  saveAuthReturnPath,
} from '../utils/authRedirect';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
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

export const UploadAuthModal: React.FC<UploadAuthModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  redirectAfterAuth,
  appContext,
  intent = 'upload',
}) => {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [awaitingCode, setAwaitingCode] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setEmail('');
      setCode('');
      setAwaitingCode(false);
      setErrorMsg('');
      setInfoMsg('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const resolvedApp: MomiAppKey = appContext || getCurrentAppKey();
  const isMessenger = resolvedApp === 'messenger' || intent === 'chat';
  const isLite = resolvedApp === 'lite' && !isMessenger;
  const appLabel = isMessenger ? 'Momi Messenger' : isLite ? 'MomiCore Lite' : 'MomiCore';
  const title = intent === 'upload' ? 'Sign In to Upload' : isMessenger ? 'Sign In to Momi Messenger' : 'Sign In to MomiCore';

  const getRedirectUrl = () => {
    const target = sanitizeInternalReturnPath(
      redirectAfterAuth || getCurrentReturnPath(),
      getCurrentReturnPath()
    );
    saveAuthReturnPath(target);
    return buildAuthRedirectUrl(target);
  };

  const finishWithProfile = async () => {
    const profile = await supabaseService.getCurrentProfile();
    if (!profile) {
      setErrorMsg('Your account is signed in, but its profile could not be loaded. Please refresh.');
      return;
    }

    const { data: studio } = await supabase
      .from('studios')
      .select('user_id')
      .eq('user_id', profile.id)
      .maybeSingle();

    if (!studio) {
      const handle = (profile.username || profile.email?.split('@')[0] || 'creator')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .slice(0, 32) || 'creator';
      const { error } = await supabase.from('studios').insert({
        user_id: profile.id,
        name: profile.name || handle,
        username: handle,
        avatar: '',
        cover_url: '',
        bio: '',
        is_verified: false,
      });
      if (error) console.warn('Could not create default studio:', error.message);
    }

    onLoginSuccess(profile);
    onClose();
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured.');
      return;
    }

    setEmailLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          emailRedirectTo: getRedirectUrl(),
          shouldCreateUser: true,
          data: { app_name: 'MomiCore' },
        },
      });
      if (error) throw error;
      setEmail(cleanEmail);
      setAwaitingCode(true);
      setInfoMsg(`A sign-in code or link has been sent to ${cleanEmail}. You will return to ${appLabel} after verification.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send the verification email.');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanToken = code.replace(/\s+/g, '');
    if (cleanToken.length !== 6) {
      setErrorMsg('Enter the 6-digit code from your email.');
      return;
    }
    setEmailLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: cleanToken,
        type: 'email',
      });
      if (error) throw error;
      await finishWithProfile();
    } catch (err: any) {
      setErrorMsg(err?.message || 'The code is invalid or has expired.');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setEmailLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: {
          emailRedirectTo: getRedirectUrl(),
          shouldCreateUser: true,
          data: { app_name: 'MomiCore' },
        },
      });
      if (error) throw error;
      setInfoMsg('A new verification email has been sent.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not resend the verification email.');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setErrorMsg('');
    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured.');
      return;
    }
    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: getRedirectUrl() },
      });
      if (error) throw error;
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not start Google sign-in.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-auth-title"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-sm momi-modal rounded-3xl p-6 shadow-2xl space-y-5 max-h-[92dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-3.5 right-3.5 w-9 h-9 rounded-xl momi-surface-elevated border momi-border flex items-center justify-center momi-muted hover:momi-text transition"
        >
          <X className="w-4 h-4" />
        </button>

        {awaitingCode && (
          <button
            type="button"
            onClick={() => {
              setAwaitingCode(false);
              setCode('');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className="absolute top-3.5 left-3.5 h-9 px-2.5 rounded-xl momi-surface-elevated border momi-border flex items-center gap-1 text-xs font-semibold momi-muted hover:momi-text transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        )}

        <div className="flex flex-col items-center text-center space-y-2 pt-2">
          <MomiLogo size={48} />
          <h2 id="upload-auth-title" className="font-display text-xl font-bold momi-text">
            {awaitingCode ? 'Verify Your Email' : title}
          </h2>
          <p className="text-xs momi-muted leading-relaxed">
            {awaitingCode
              ? `Enter the code sent to ${email}. You can also use the secure link in that email.`
              : `One Momi account works across MomiCore, Lite and Messenger. Continue with email verification or Google.`}
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
            <span className="leading-relaxed break-words">{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
            <span className="leading-relaxed break-words">{infoMsg}</span>
          </div>
        )}

        {!awaitingCode ? (
          <div className="space-y-3">
            <form onSubmit={handleSendEmail} className="space-y-3">
              <div className="relative">
                <Mail className="absolute left-3.5 top-3.5 w-4 h-4 momi-gold pointer-events-none" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="w-full min-h-[46px] rounded-xl momi-input pl-10 pr-3 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={emailLoading}
                className="w-full min-h-[48px] rounded-xl mc-btn-copper text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {emailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Continue with Email</span>
              </button>
            </form>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[#d89756]/30" />
              <span className="text-[11px] momi-muted">or</span>
              <div className="h-px flex-1 bg-[#d89756]/30" />
            </div>

            <button
              type="button"
              disabled={googleLoading}
              onClick={() => void handleGoogleOAuth()}
              className="w-full min-h-[48px] rounded-xl mc-btn-raised flex items-center justify-center gap-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span className="w-5 h-5 rounded-full bg-white text-blue-600 font-bold flex items-center justify-center">G</span>}
              <span>Continue with Google</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleVerifyEmail} className="space-y-3">
            <div className="relative">
              <KeyRound className="absolute left-3.5 top-3.5 w-4 h-4 momi-gold pointer-events-none" />
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit verification code"
                className="w-full min-h-[46px] rounded-xl momi-input pl-10 pr-3 text-sm tracking-widest font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={emailLoading || code.length !== 6}
              className="w-full min-h-[48px] rounded-xl mc-btn-copper text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {emailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Verify and Continue</span>
            </button>
            <button
              type="button"
              disabled={emailLoading}
              onClick={() => void handleResend()}
              className="w-full min-h-[40px] text-xs font-semibold momi-gold hover:underline disabled:opacity-50"
            >
              Resend verification email
            </button>
            <p className="text-[11px] momi-muted text-center flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 momi-gold" />
              Verification is required for both new and existing accounts.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
