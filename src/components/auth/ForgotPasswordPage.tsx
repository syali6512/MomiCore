import React, { useState } from 'react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { AuthLayout, savePendingAuth } from './AuthLayout';
import { buildAuthRedirectUrl, peekAuthReturnPath, sanitizeInternalReturnPath } from '../../utils/authRedirect';
import { AlertCircle, Loader2, Mail } from 'lucide-react';

interface ForgotPasswordPageProps {
  onNavigate: (path: any) => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({ onNavigate }) => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured.');
      return;
    }

    setLoading(true);
    try {
      const returnPath = sanitizeInternalReturnPath(peekAuthReturnPath(), '/shorts');
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: buildAuthRedirectUrl(returnPath),
      });
      if (error) {
        setErrorMsg(error.message || 'Could not send reset code.');
        return;
      }

      savePendingAuth({
        email: cleanEmail,
        mode: 'recovery',
        returnPath,
        notice: 'We sent a 6-digit reset code to your email',
      });
      onNavigate('/verify');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send reset code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Forgot Password"
      subtitle="Enter your account email and we will send you a 6-digit reset code."
      onBack={() => onNavigate('/login')}
      backLabel="Sign In"
    >
      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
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

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[50px] py-3.5 rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] border border-[#f0cf7b]/50 hover:brightness-110 text-white font-bold text-sm tracking-wide flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 transition"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          <span>Send Reset Code</span>
        </button>
      </form>

      <div className="mt-6 text-center text-xs text-[#cbbba2]">
        Remembered your password?{' '}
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
