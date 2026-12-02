import React, { useState } from 'react';
import { User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { isSupabaseConfigured } from '../lib/supabase';
import { X, Lock, User as UserIcon, Mail, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: User) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onLoginSuccess }) => {
  const [isSignup, setIsSignup] = useState(false);
  const [isForgot, setIsForgot] = useState(false);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase is not configured yet. Paste your VITE_SUPABASE_PUBLISHABLE_KEY in .env first.');
      return;
    }

    setLoading(true);
    try {
      if (isForgot) {
        await supabaseService.resetPassword(email);
        setInfoMsg('Password reset link sent to your email.');
        setIsForgot(false);
        return;
      }

      if (isSignup) {
        const result = await supabaseService.signUp(email, password, username, name);
        if (result.needsConfirmation) {
          setInfoMsg('Account created! Check your email to confirm your account before signing in.');
          setIsSignup(false);
          return;
        }
        if (result.user) {
          onLoginSuccess(result.user);
          onClose();
        }
      } else {
        const user = await supabaseService.signIn(email, password);
        onLoginSuccess(user);
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
      <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
        <button
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center mb-6">
          <img
            src="/assets/aistudio/momi-icon_04bdd4b8.jpg"
            alt="MoMi Logo"
            className="w-16 h-16 rounded-2xl object-cover mx-auto mb-3 border momi-border-strong shadow-lg"
            referrerPolicy="no-referrer"
          />
          <h2 className="font-display text-2xl font-bold tracking-wide momi-text">
            {isForgot ? 'Reset Access' : isSignup ? 'Join MoMi' : 'Welcome to MoMi'}
          </h2>
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold mt-1 font-semibold">Momi Studio</p>
          <p className="text-xs momi-muted mt-1">
            {isForgot
              ? 'Enter your email to recover your credentials'
              : isSignup
              ? 'Create your MoMi Supabase member account'
              : 'Sign in with your Supabase email & password'}
          </p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-start gap-2 text-red-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-start gap-2 text-emerald-400 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium momi-muted mb-1">Email</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
              />
            </div>
          </div>

          {isSignup && !isForgot && (
            <>
              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Username</label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    placeholder="e.g. chloe_style"
                    className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium momi-muted mb-1">Display Name</label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. Chloe"
                    className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
              </div>
            </>
          )}

          {!isForgot && (
            <div>
              <label className="block text-xs font-medium momi-muted mb-1">Password</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {!isForgot && (
            <div className="flex items-center justify-end text-xs">
              <button
                type="button"
                onClick={() => {
                  setIsForgot(true);
                  setErrorMsg('');
                }}
                className="momi-gold hover:underline"
              >
                Forgot password?
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold rounded-xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 text-xs tracking-wide"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isForgot ? 'Send Reset Link' : isSignup ? 'Create Account' : 'Sign In'}</span>
          </button>
        </form>

        <div className="mt-6 text-center text-xs momi-muted">
          {isForgot ? (
            <button
              onClick={() => {
                setIsForgot(false);
                setErrorMsg('');
              }}
              className="momi-gold font-semibold hover:underline"
            >
              Back to Sign In
            </button>
          ) : isSignup ? (
            <p>
              Already have an account?{' '}
              <button
                onClick={() => {
                  setIsSignup(false);
                  setErrorMsg('');
                }}
                className="momi-gold font-semibold hover:underline"
              >
                Sign In
              </button>
            </p>
          ) : (
            <p>
              New to MoMi?{' '}
              <button
                onClick={() => {
                  setIsSignup(true);
                  setErrorMsg('');
                }}
                className="momi-gold font-semibold hover:underline"
              >
                Create Account
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
