import React, { useState } from 'react';
import { User } from '../types';
import { supabaseService, isOwnerEmail } from '../services/supabaseService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { MomiLogo } from './MomiLogo';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/55 backdrop-blur-sm p-3 sm:p-4">
      <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[#E9DDD2] bg-[#FFFFFF] p-6 sm:p-7 shadow-[0_24px_60px_-16px_rgba(30,27,24,0.28)] text-[#1E1B18]">
        <button
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 w-10 h-10 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center text-[#1E1B18] transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center mb-5 flex flex-col items-center">
          <div className="mb-3">
            <MomiLogo size={72} />
          </div>
          <p className="font-label text-[10px] font-semibold uppercase tracking-[0.14em] text-[#BA1D2F] mb-1">
            MomiCore Account
          </p>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#1E1B18]">
            {activeMode === 'forgot'
              ? 'Reset Password'
              : activeMode === 'signup'
              ? 'Create Your Studio'
              : allowPublicCreatorAuth
              ? 'Sign In to Upload'
              : 'Owner Studio Access'}
          </h2>
          <p className="text-xs text-[#6E6259] mt-1">
            {activeMode === 'forgot'
              ? 'Enter your email to receive a password reset link.'
              : customSubtitle ||
                (allowPublicCreatorAuth
                  ? 'Enter your Name and Studio name — your Studio starts fresh and ready.'
                  : 'Sign in with your MomiCore owner account credentials.')}
          </p>
        </div>

        {allowPublicCreatorAuth && activeMode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-1.5 p-1 mb-5 rounded-2xl bg-[#F6F1EC] border border-[#E9DDD2]">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                resetMessages();
              }}
              className={`min-h-[40px] rounded-xl text-xs font-bold transition active:translate-y-[2px] ${
                activeMode === 'signin'
                  ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                  : 'text-[#6E6259] hover:text-[#1E1B18]'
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
              className={`min-h-[40px] rounded-xl text-xs font-bold transition active:translate-y-[2px] ${
                activeMode === 'signup'
                  ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                  : 'text-[#6E6259] hover:text-[#1E1B18]'
              }`}
            >
              Create Studio
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 p-3 bg-[#BA1D2F]/8 border border-[#BA1D2F]/25 rounded-xl flex items-start gap-2.5 text-[#7B0D1B] text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#BA1D2F]" />
            <span className="break-words leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-emerald-900 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span className="break-words leading-relaxed">{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {activeMode === 'signup' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-label text-[10px] font-semibold uppercase tracking-[0.1em] text-[#6E6259] mb-1.5">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] px-3.5 py-2.5 text-sm text-[#1E1B18] placeholder:text-[#9A8D82] focus:outline-none focus:border-[#BA1D2F]"
                />
              </div>
              <div>
                <label className="block font-label text-[10px] font-semibold uppercase tracking-[0.1em] text-[#6E6259] mb-1.5">
                  Studio Name
                </label>
                <input
                  type="text"
                  required
                  value={studioName}
                  onChange={e => setStudioName(e.target.value)}
                  placeholder="Your Studio name"
                  className="w-full rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] px-3.5 py-2.5 text-sm text-[#1E1B18] placeholder:text-[#9A8D82] focus:outline-none focus:border-[#BA1D2F]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-label text-[10px] font-semibold uppercase tracking-[0.1em] text-[#6E6259] mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3 w-4 h-4 text-[#BA1D2F]" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={allowPublicCreatorAuth ? 'creator@email.com' : 'owner@email.com'}
                className="w-full rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] pl-10 pr-4 py-2.5 text-sm text-[#1E1B18] placeholder:text-[#9A8D82] focus:outline-none focus:border-[#BA1D2F]"
              />
            </div>
          </div>

          {activeMode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block font-label text-[10px] font-semibold uppercase tracking-[0.1em] text-[#6E6259]">
                  Password
                </label>
                {activeMode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      resetMessages();
                    }}
                    className="text-[11px] font-semibold text-[#BA1D2F] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-[#BA1D2F]" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] pl-10 pr-4 py-2.5 text-sm text-[#1E1B18] placeholder:text-[#9A8D82] focus:outline-none focus:border-[#BA1D2F]"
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
                className="w-4 h-4 rounded border border-[#D6C3B1] accent-[#BA1D2F] cursor-pointer"
              />
              <span className="text-xs text-[#6E6259] font-medium flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#9E6200]" />
                Stay signed in on this device
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] hover:brightness-105 font-bold flex items-center justify-center gap-2 text-xs tracking-wide disabled:opacity-50 transition"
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
              className="text-[#BA1D2F] font-semibold hover:underline"
            >
              Back to Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
