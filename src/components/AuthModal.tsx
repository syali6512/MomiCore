import React, { useState } from 'react';
import { User } from '../types';
import { supabaseService, isOwnerEmail } from '../services/supabaseService';
import { isSupabaseConfigured } from '../lib/supabase';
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
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onLoginSuccess }) => {
  const [mode, setMode] = useState<'signin' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  if (!isOpen) return null;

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

    if (!isOwnerEmail(email)) {
      setErrorMsg('Access restricted strictly to the MomiCore Founder & Owner account.');
      return;
    }

    if (!isSupabaseConfigured) {
      setErrorMsg('Authentication service is not configured yet.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'forgot') {
        await supabaseService.resetPassword(email.trim());
        setInfoMsg(`Password reset instructions sent to ${email.trim()}. Check your inbox.`);
        return;
      }

      persistStaySignedIn();
      const user = await supabaseService.signIn(email.trim(), password);
      onLoginSuccess(user);
      onClose();
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (/invalid login credentials/i.test(msg)) {
        setErrorMsg('Invalid owner email or password.');
      } else {
        setErrorMsg(msg || 'Sign-in failed. Please check your credentials.');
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
          className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-black/35 border border-white/15 flex items-center justify-center text-[#e5d8c2] hover:bg-white/10 transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center mb-5">
          <img
            src="/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp"
            alt="MomiCore Logo"
            className="w-16 h-16 rounded-2xl object-cover border border-[#e5c158]/60 shadow-xl mx-auto mb-3"
          />
          <h2 className="font-display text-2xl font-bold tracking-wide text-[#f9eed4]">
            {mode === 'forgot' ? 'Reset Owner Password' : 'Owner Studio Access'}
          </h2>
          <p className="text-xs text-[#cbbba2] mt-1">
            {mode === 'forgot'
              ? 'Enter your owner email to receive a password reset link.'
              : 'Sign in with your MomiCore owner account credentials.'}
          </p>
        </div>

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
                placeholder="owner@email.com"
                className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-[#dfd2bc]">Password</label>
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

          {mode !== 'forgot' && (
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
            <span>{mode === 'forgot' ? 'Send Reset Link' : 'Sign In'}</span>
          </button>
        </form>

        {mode === 'forgot' && (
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
