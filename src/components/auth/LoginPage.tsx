import React, { useState } from 'react';
import { User } from '../../types';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { supabaseService } from '../../services/supabaseService';
import { AuthLayout, savePendingAuth } from './AuthLayout';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';

interface LoginPageProps {
  onNavigate: (path: '/' | '/shorts' | '/signup' | '/verify' | '/login' | '/forgot-password') => void;
  onLoginSuccess: (user: User) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigate, onLoginSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || !password) {
      setErrorMsg('Wrong email or password');
      return;
    }

    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured.');
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('email not confirmed') || msg.includes('not verified')) {
          await supabase.auth.resend({ type: 'signup', email: cleanEmail }).catch(() => {});
          savePendingAuth({
            email: cleanEmail,
            mode: 'signup',
            notice: 'Please verify your email first. We sent a 6-digit code to your email.',
          });
          onNavigate('/verify');
          return;
        }
        setErrorMsg(
          msg.includes('invalid login credentials')
            ? 'Wrong email or password'
            : error.message || 'Sign in failed'
        );
        return;
      }

      const profile = await supabaseService.getCurrentProfile();
      if (data.user && !data.user.email_confirmed_at && !profile?.isConfirmed) {
        await supabase.auth.signOut().catch(() => {});
        await supabase.auth.resend({ type: 'signup', email: cleanEmail }).catch(() => {});
        savePendingAuth({
          email: cleanEmail,
          mode: 'signup',
          notice: 'Please verify your email first. We sent a 6-digit code to your email.',
        });
        onNavigate('/verify');
        return;
      }

      if (profile) {
        onLoginSuccess(profile);
      }
      onNavigate('/shorts');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Sign In"
      subtitle="Sign in to upload Shorts and manage your MomiCore creator profile."
      onBack={() => onNavigate('/shorts')}
      backLabel="Shorts"
    >
      {errorMsg && (
        <div className="mb-4 p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Email</label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@email.com"
              className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-medium text-[#dfd2bc]">Password</label>
            <button
              type="button"
              onClick={() => onNavigate('/forgot-password')}
              className="text-xs text-[#f0cf7b] hover:underline py-1"
            >
              Forgot Password?
            </button>
          </div>
          <div className="relative">
            <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-12 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
            />
            <button
              type="button"
              onClick={() => setShowPassword(p => !p)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-1 top-0.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#cbbba2] hover:text-white"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[50px] py-3.5 rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] border border-[#f0cf7b]/50 hover:brightness-110 text-white font-bold text-sm tracking-wide flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 transition"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          <span>Sign In</span>
        </button>
      </form>

      <div className="mt-6 text-center text-xs text-[#cbbba2]">
        Don&apos;t have account?{' '}
        <button
          type="button"
          onClick={() => onNavigate('/signup')}
          className="text-[#f0cf7b] font-semibold hover:underline min-h-[44px] px-1"
        >
          Sign Up
        </button>
      </div>
    </AuthLayout>
  );
};
