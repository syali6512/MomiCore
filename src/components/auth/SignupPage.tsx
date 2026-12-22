import React, { useState } from 'react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { AuthLayout, savePendingAuth } from './AuthLayout';
import {
  buildAuthRedirectUrl,
  peekAuthReturnPath,
  sanitizeInternalReturnPath,
  saveAuthReturnPath,
} from '../../utils/authRedirect';
import { Eye, EyeOff, Loader2, Mail, Lock, User as UserIcon, AlertCircle } from 'lucide-react';

interface SignupPageProps {
  onNavigate: (path: '/' | '/shorts' | '/signup' | '/verify' | '/login' | '/forgot-password') => void;
}

export const SignupPage: React.FC<SignupPageProps> = ({ onNavigate }) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const nextErrors: typeof fieldErrors = {};

    if (!cleanName) {
      nextErrors.fullName = 'Full name is required.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (!isSupabaseConfigured) {
      setFormError('Supabase Auth is not configured.');
      return;
    }

    setLoading(true);
    try {
      const cleanUsername =
        cleanName.toLowerCase().replace(/[^a-z0-9_]/g, '_') ||
        cleanEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '_');

      const queryReturn =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('returnTo')
          : null;
      const returnPath = sanitizeInternalReturnPath(
        queryReturn || peekAuthReturnPath(),
        '/shorts'
      );
      saveAuthReturnPath(returnPath);

      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: buildAuthRedirectUrl(returnPath),
          data: {
            display_name: cleanName,
            full_name: cleanName,
            name: cleanName,
            username: cleanUsername,
          },
        },
      });

      if (error) {
        setFormError(error.message || 'Could not create account.');
        return;
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setFieldErrors({ email: 'This email is already registered. Please sign in.' });
        return;
      }

      savePendingAuth({
        email: cleanEmail,
        mode: 'signup',
        fullName: cleanName,
        returnPath,
        notice: 'We sent a 6-digit code to your email',
      });

      onNavigate('/verify');
    } catch (err: any) {
      setFormError(err?.message || 'Sign up failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create Account"
      subtitle="Join MomiCore and verify your email with a 6-digit code."
      onBack={() => onNavigate('/shorts')}
      backLabel="Shorts"
    >
      {formError && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Full Name</label>
          <div className="relative">
            <UserIcon className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
            <input
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              placeholder="Your full name"
              className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
            />
          </div>
          {fieldErrors.fullName && (
            <p className="text-xs text-rose-400 mt-1">{fieldErrors.fullName}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Email</label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@email.com"
              className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
            />
          </div>
          {fieldErrors.email && (
            <p className="text-xs text-rose-400 mt-1">{fieldErrors.email}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Password</label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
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
          {fieldErrors.password && (
            <p className="text-xs text-rose-400 mt-1">{fieldErrors.password}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Confirm Password</label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
            <input
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-12 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
            />
            <button
              type="button"
              onClick={() => setShowConfirm(p => !p)}
              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute right-1 top-0.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#cbbba2] hover:text-white"
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {fieldErrors.confirmPassword && (
            <p className="text-xs text-rose-400 mt-1">{fieldErrors.confirmPassword}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[50px] py-3.5 rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] border border-[#f0cf7b]/50 hover:brightness-110 text-white font-bold text-sm tracking-wide flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 transition"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          <span>Create Account</span>
        </button>
      </form>

      <div className="mt-6 text-center text-xs text-[#cbbba2]">
        Already have an account?{' '}
        <button
          type="button"
          onClick={() => onNavigate('/login')}
          className="text-[#f0cf7b] font-semibold hover:underline min-h-[44px] px-1"
        >
          Sign In
        </button>
      </div>
    </AuthLayout>
  );
};
