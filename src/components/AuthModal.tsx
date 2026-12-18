import React, { useState } from 'react';
import { User } from '../types';
import { supabaseService, isOwnerEmail } from '../services/supabaseService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  X,
  Lock,
  Mail,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: User) => void;
  allowPublicCreatorAuth?: boolean;
  customSubtitle?: string;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  allowPublicCreatorAuth = false,
  customSubtitle,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [name, setName] = useState('');
  const [studioName, setStudioName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  if (!isOpen) return null;

  const activeMode = !allowPublicCreatorAuth && mode === 'signup' ? 'signin' : mode;

  const resetMessages = () => {
    setErrorMsg('');
    setInfoMsg('');
  };

  const persistStaySignedIn = () => {
    try {
      window.localStorage.setItem('momicore_stay_signed_in', rememberMe ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!allowPublicCreatorAuth && !isOwnerEmail(email)) {
      setErrorMsg('Access restricted strictly to the MomiCore Founder & Owner account.');
      return;
    }

    if (!isSupabaseConfigured && !allowPublicCreatorAuth) {
      setErrorMsg('Authentication service is not configured yet.');
      return;
    }

    setLoading(true);
    try {
      if (activeMode === 'forgot') {
        await supabaseService.resetPassword(email.trim());
        setInfoMsg(`Password reset instructions sent to ${email.trim()}. Check your inbox.`);
        return;
      }

      persistStaySignedIn();

      if (activeMode === 'signup') {
        const cleanPersonName = name.trim() || email.split('@')[0] || 'Creator';
        const cleanStudioName = studioName.trim() || cleanPersonName;
        const cleanUser =
          cleanStudioName
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 32) ||
          cleanPersonName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
        const createdUser = await supabaseService.signUp(
          email.trim(),
          password,
          cleanUser,
          cleanPersonName
        );
        if (isSupabaseConfigured && createdUser?.id) {
          await supabase
            .from('studios')
            .upsert(
              {
                user_id: createdUser.id,
                name: cleanStudioName,
                username: cleanUser,
                avatar: '',
                cover_url: '',
                bio: '',
              },
              { onConflict: 'user_id' }
            )
            .then(() => undefined, () => undefined);

          const { data: sessionData } = await supabase.auth.getSession();
          if (!sessionData?.session?.access_token) {
            setInfoMsg('Studio created! Check your email to confirm, then Sign In.');
            setMode('signin');
            return;
          }
        }
        onLoginSuccess(createdUser);
        onClose();
        return;
      }

      const user = await supabaseService.signIn(email.trim(), password);
      onLoginSuccess(user);
      onClose();
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (/invalid login credentials/i.test(msg)) {
        setErrorMsg(
          allowPublicCreatorAuth
            ? 'Invalid email or password. Try again or create an account.'
            : 'Invalid owner email or password.'
        );
      } else {
        setErrorMsg(msg || 'Authentication failed. Please check your details.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
      <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[#d99b52]/50 bg-[linear-gradient(155deg,#2a0813,#0a261e)] p-6 sm:p-7 shadow-2xl text-[#faf5ea]">
        <button
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 w-10 h-10 rounded-xl bg-black/35 border border-white/15 flex items-center justify-center text-[#e5d8c2] hover:bg-white/10 transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center mb-5 flex flex-col items-center">
          <div className="mb-3">
            <svg width="64" height="64" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="MomiCore Logo">
              <defs>
                <linearGradient id="am_bg" x1="20" y1="0" x2="100" y2="120" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#720f28" />
                  <stop offset="40%" stopColor="#460818" />
                  <stop offset="64%" stopColor="#083d2e" />
                  <stop offset="100%" stopColor="#04251c" />
                </linearGradient>
                <linearGradient id="am_gold" x1="22" y1="18" x2="98" y2="100" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#fae0b5" />
                  <stop offset="50%" stopColor="#d89756" />
                  <stop offset="100%" stopColor="#f0bd80" />
                </linearGradient>
              </defs>
              <rect x="3" y="3" width="114" height="114" rx="26" fill="url(#am_bg)" stroke="url(#am_gold)" strokeWidth="2.5" />
              <text x="60" y="74" textAnchor="middle" fill="url(#am_gold)" fontFamily="Cinzel, Georgia, serif" fontWeight="800" fontSize="50" letterSpacing="-1.5">MC</text>
              <path d="M18 93 C40 79, 58 84, 72 91 C84 97, 94 97, 103 88 C92 94, 81 92, 68 85 C53 77, 36 77, 18 93 Z" fill="url(#am_gold)" />
            </svg>
          </div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-[#f9eed4]">
            {activeMode === 'forgot'
              ? 'Reset Password'
              : activeMode === 'signup'
              ? 'Create Your Studio'
              : allowPublicCreatorAuth
              ? 'Sign In to Upload'
              : 'Owner Studio Access'}
          </h2>
          <p className="text-xs text-[#cbbba2] mt-1">
            {activeMode === 'forgot'
              ? 'Enter your email to receive a password reset link.'
              : customSubtitle ||
                (allowPublicCreatorAuth
                  ? 'Enter your Name and Studio name — your Studio starts fresh and ready.'
                  : 'Sign in with your MomiCore owner account credentials.')}
          </p>
        </div>

        {allowPublicCreatorAuth && activeMode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-1.5 p-1 mb-5 rounded-xl bg-black/40 border border-[#d99b52]/25">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                resetMessages();
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition ${
                activeMode === 'signin'
                  ? 'bg-gradient-to-r from-[#8b1738] to-[#c98b40] text-white shadow'
                  : 'text-[#cbbba2] hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                resetMessages();
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition ${
                activeMode === 'signup'
                  ? 'bg-gradient-to-r from-[#8b1738] to-[#c98b40] text-white shadow'
                  : 'text-[#cbbba2] hover:text-white'
              }`}
            >
              Create Studio
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 p-3 bg-rose-500/15 border border-rose-400/40 rounded-xl flex items-start gap-2.5 text-rose-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-400/40 rounded-xl flex items-start gap-2.5 text-emerald-300 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words leading-relaxed">{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {activeMode === 'signup' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Studio Name</label>
                <input
                  type="text"
                  required
                  value={studioName}
                  onChange={e => setStudioName(e.target.value)}
                  placeholder="Your Studio name"
                  className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3 w-4 h-4 text-[#d99b52]" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={allowPublicCreatorAuth ? 'creator@email.com' : 'owner@email.com'}
                className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
              />
            </div>
          </div>

          {activeMode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-[#dfd2bc]">Password</label>
                {activeMode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      resetMessages();
                    }}
                    className="text-[11px] text-[#f0cf7b] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-[#d99b52]" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                />
              </div>
            </div>
          )}

          {activeMode !== 'forgot' && (
            <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={e => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border border-white/20 bg-black/40 accent-[#d99b52] cursor-pointer"
              />
              <span className="text-xs text-[#dfd2bc] font-medium flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#f0cf7b]" />
                Stay signed in on this device
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-3 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white font-bold flex items-center justify-center gap-2 text-xs tracking-wide shadow-lg disabled:opacity-50 transition"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            <span>
              {activeMode === 'forgot'
                ? 'Send Reset Link'
                : activeMode === 'signup'
                ? 'Create Studio'
                : 'Sign In'}
            </span>
          </button>
        </form>

        {activeMode === 'forgot' && (
          <div className="mt-5 text-center text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                resetMessages();
              }}
              className="text-[#f0cf7b] font-semibold hover:underline"
            >
              Back to Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
