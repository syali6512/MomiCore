import React, { useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { isOwnerEmail, supabaseService } from '../../services/supabaseService';
import {
  buildAuthRedirectUrl,
  consumeAuthReturnPath,
  isStandaloneEntryPath,
  peekAuthReturnPath,
  sanitizeInternalReturnPath,
} from '../../utils/authRedirect';
import { AuthLayout, clearPendingAuth, loadPendingAuth } from './AuthLayout';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  RotateCw,
} from 'lucide-react';

interface VerifyPageProps {
  onNavigate: (path: any) => void;
  onAuthSuccess?: (user: any) => void;
}

export const VerifyPage: React.FC<VerifyPageProps> = ({ onNavigate, onAuthSuccess }) => {
  const initialPending = loadPendingAuth();
  const [email, setEmail] = useState(initialPending?.email || '');
  const [mode, setMode] = useState<'signup' | 'recovery'>(initialPending?.mode || 'signup');
  const [fullName] = useState(initialPending?.fullName || '');
  const [pendingStudioName] = useState(initialPending?.studioName || '');
  const [pendingUsername] = useState(initialPending?.username || '');
  const [pendingReturnPath] = useState(
    sanitizeInternalReturnPath(
      initialPending?.returnPath || peekAuthReturnPath(),
      '/shorts'
    )
  );
  const [notice, setNotice] = useState(
    initialPending?.notice || 'We sent a 6-digit code to your email'
  );

  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [cooldown, setCooldown] = useState(60);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [verifiedMsg, setVerifiedMsg] = useState('');

  // Password reset step after recovery OTP succeeds
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramEmail = params.get('email');
    const paramMode = params.get('mode');
    if (paramEmail && !email) setEmail(paramEmail.trim().toLowerCase());
    if (paramMode === 'recovery') setMode('recovery');
  }, [email]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  const handleDigitChange = (idx: number, raw: string) => {
    const onlyDigits = raw.replace(/\D/g, '');
    if (!onlyDigits) {
      setDigits(prev => {
        const next = [...prev];
        next[idx] = '';
        return next;
      });
      return;
    }

    // Handle multi-character paste or autofill inside a single input
    if (onlyDigits.length > 1) {
      const chars = onlyDigits.slice(0, 6).split('');
      setDigits(prev => {
        const next = [...prev];
        chars.forEach((ch, offset) => {
          if (idx + offset < 6) next[idx + offset] = ch;
        });
        return next;
      });
      const focusIdx = Math.min(5, idx + chars.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits(prev => {
      const next = [...prev];
      next[idx] = onlyDigits;
      return next;
    });
    if (idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      setDigits(prev => {
        const next = [...prev];
        next[idx - 1] = '';
        return next;
      });
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    inputRefs.current[Math.min(5, pasted.length - 1)]?.focus();
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanEmail = email.trim().toLowerCase();
    const code = digits.join('');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (code.length !== 6) {
      setErrorMsg('Please enter the 6-digit code.');
      return;
    }
    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured.');
      return;
    }

    setVerifying(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: code,
        type: mode === 'recovery' ? 'recovery' : 'signup',
      });

      if (error || (!data.user && !data.session)) {
        setErrorMsg('Wrong code, try again');
        return;
      }

      if (mode === 'recovery') {
        setNotice('');
        setRecoveryVerified(true);
        return;
      }

      // Create / upsert row in public.profiles & public.studios with EMPTY DP and cover
      const userId = data.user?.id || data.session?.user?.id;
      if (userId) {
        const resolvedPersonName =
          fullName.trim() ||
          data.user?.user_metadata?.full_name ||
          data.user?.user_metadata?.name ||
          cleanEmail.split('@')[0];
        const resolvedStudioName =
          pendingStudioName.trim() ||
          data.user?.user_metadata?.studio_name ||
          data.user?.user_metadata?.display_name ||
          resolvedPersonName;
        const resolvedUsername = (
          pendingUsername.trim() ||
          data.user?.user_metadata?.username ||
          resolvedStudioName.toLowerCase().replace(/[^a-z0-9_]/g, '_') ||
          cleanEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '_')
        ).slice(0, 40);
        const ownerFlag = isOwnerEmail(cleanEmail);

        await supabase.from('profiles').upsert(
          {
            id: userId,
            email: cleanEmail,
            username: resolvedUsername,
            name: resolvedPersonName,
            avatar: '',
            banner_url: '',
            bio: '',
            is_admin: ownerFlag,
            is_verified: ownerFlag,
            is_confirmed: true,
            coins: ownerFlag ? 999999999 : 1000,
          },
          { onConflict: 'id' }
        );

        const { error: studioErr } = await supabase.from('studios').upsert(
          {
            user_id: userId,
            name: resolvedStudioName,
            username: resolvedUsername,
            avatar: '',
            cover_url: '',
            bio: '',
            is_verified: ownerFlag,
          },
          { onConflict: 'user_id' }
        );
        if (studioErr && /column|constraint|conflict/i.test(studioErr.message || '')) {
          await supabase
            .from('studios')
            .insert({
              user_id: userId,
              name: resolvedStudioName,
              handle: resolvedUsername,
              is_verified: ownerFlag,
            })
            .then(() => undefined, () => undefined);
        }
      }

      const profile = await supabaseService.getCurrentProfile().catch(() => null);
      if (profile && onAuthSuccess) {
        onAuthSuccess(profile);
      }

      const targetPath = sanitizeInternalReturnPath(
        consumeAuthReturnPath() || pendingReturnPath,
        '/shorts'
      );

      setVerifiedMsg(
        targetPath.startsWith('/messenger')
          ? 'Verified! Opening Momi Messenger...'
          : targetPath.startsWith('/lite')
          ? 'Verified! Opening MomiCore Lite...'
          : 'Account Verified!'
      );
      clearPendingAuth();

      window.setTimeout(() => {
        if (isStandaloneEntryPath(targetPath) && typeof window !== 'undefined') {
          window.location.replace(targetPath);
        } else {
          onNavigate(targetPath);
        }
      }, 700);
    } catch {
      setErrorMsg('Wrong code, try again');
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setErrorMsg('');
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter your email address first.');
      return;
    }

    setResending(true);
    try {
      const targetRedirect = buildAuthRedirectUrl(pendingReturnPath);
      if (mode === 'recovery') {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: targetRedirect,
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: cleanEmail,
          options: {
            emailRedirectTo: targetRedirect,
          },
        });
        if (error) throw error;
      }
      setNotice('We sent a 6-digit code to your email');
      setCooldown(60);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not resend code. Please wait and try again.');
    } finally {
      setResending(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (newPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (confirmNewPassword !== newPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setErrorMsg(error.message || 'Could not update password.');
        return;
      }
      setVerifiedMsg('Password updated!');
      clearPendingAuth();
      await supabase.auth.signOut().catch(() => {});
      window.setTimeout(() => {
        onNavigate('/login');
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update password.');
    } finally {
      setUpdatingPassword(false);
    }
  };

  return (
    <AuthLayout
      title={recoveryVerified ? 'Set New Password' : 'Verify Your Email'}
      subtitle={
        recoveryVerified
          ? `Create a new password for ${email || 'your account'}`
          : `Enter code sent to ${email || 'your email'}`
      }
      onBack={() => onNavigate('/login')}
      backLabel="Sign In"
    >
      {notice && !recoveryVerified && !verifiedMsg && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
          <span>{notice}</span>
        </div>
      )}

      {verifiedMsg && (
        <div className="mb-4 p-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-sm font-bold flex items-center justify-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-300" />
          <span>{verifiedMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {recoveryVerified ? (
        <form onSubmit={handleUpdatePassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">New Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-12 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword(p => !p)}
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1 top-0.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#cbbba2] hover:text-white"
              >
                {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Confirm New Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={e => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={updatingPassword}
            className="w-full min-h-[50px] py-3.5 rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] border border-[#f0cf7b]/50 hover:brightness-110 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 transition"
          >
            {updatingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>Save New Password</span>
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerify} className="space-y-5">
          {!initialPending?.email && (
            <div>
              <label className="block text-xs font-medium text-[#dfd2bc] mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-[#d99b52]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                />
              </div>
            </div>
          )}

          {/* 6 OTP Boxes */}
          <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={el => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                aria-label={`Verification digit ${idx + 1}`}
                value={digit}
                onChange={e => handleDigitChange(idx, e.target.value)}
                onKeyDown={e => handleDigitKeyDown(idx, e)}
                onPaste={handlePaste}
                className="w-full h-14 rounded-xl bg-black/45 border border-[#d99b52]/45 text-center text-xl font-bold font-mono text-[#f9eed4] focus:outline-none focus:border-[#f0cf7b] focus:ring-2 focus:ring-[#f0cf7b]/30"
              />
            ))}
          </div>

          <button
            type="submit"
            disabled={verifying || Boolean(verifiedMsg)}
            className="w-full min-h-[50px] py-3.5 rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] border border-[#f0cf7b]/50 hover:brightness-110 text-white font-bold text-sm tracking-wide flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 transition"
          >
            {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>Verify</span>
          </button>

          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={() => void handleResend()}
            className="w-full min-h-[48px] py-3 rounded-xl bg-black/40 hover:bg-black/60 border border-[#d99b52]/35 text-[#f0cf7b] font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {resending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCw className="w-4 h-4" />}
            <span>{cooldown > 0 ? `Resend Code (${cooldown}s)` : 'Resend Code'}</span>
          </button>
        </form>
      )}
    </AuthLayout>
  );
};
