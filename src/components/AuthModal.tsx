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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl text-white">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700 transition-colors"
        >
          <X className="w-5 h-5 text-zinc-400" />
        </button>

        <div className="text-center mb-6">
          <img
            src="/public/assets/aistudio/momi-icon_04bdd4b8.jpg"
            alt="MoMi Logo"
            className="w-16 h-16 rounded-2xl object-cover mx-auto mb-3 border border-amber-400/50 shadow-lg shadow-amber-500/20"
            referrerPolicy="no-referrer"
          />
          <h2 className="text-2xl font-bold tracking-tight">
            {isForgot ? 'Reset Password' : isSignup ? 'Join MoMi' : 'Welcome to MoMi'}
          </h2>
          <p className="text-xs text-amber-400/80 mt-1 font-medium">Powered by Momi studio</p>
          <p className="text-xs text-zinc-400 mt-0.5">
            {isForgot
              ? 'Enter your email to recover your account'
              : isSignup
              ? 'Create your MoMi Supabase account'
              : 'Sign in with your Supabase email & password'}
          </p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-start gap-2 text-red-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-start gap-2 text-emerald-300 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Email</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
              />
            </div>
          </div>

          {isSignup && !isForgot && (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Username</label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    placeholder="e.g. chloe_style"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Display Name</label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. Chloe"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
                  />
                </div>
              </div>
            </>
          )}

          {!isForgot && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Password</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
            </div>
          )}

          {!isForgot && (
            <div className="flex items-center justify-end text-xs text-zinc-400">
              <button
                type="button"
                onClick={() => {
                  setIsForgot(true);
                  setErrorMsg('');
                }}
                className="text-[#FF2442] hover:underline"
              >
                Forgot password?
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold rounded-xl shadow-lg shadow-[#FF2442]/20 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isForgot ? 'Send Reset Link' : isSignup ? 'Create Account' : 'Sign In'}</span>
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-zinc-400">
          {isForgot ? (
            <button
              onClick={() => {
                setIsForgot(false);
                setErrorMsg('');
              }}
              className="text-[#FF2442] font-medium hover:underline"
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
                className="text-[#FF2442] font-medium hover:underline"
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
                className="text-[#FF2442] font-medium hover:underline"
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
