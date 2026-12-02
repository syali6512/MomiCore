import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  X,
  Lock,
  User as UserIcon,
  Mail,
  AlertCircle,
  CheckCircle2,
  Loader2,
  KeyRound,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: User) => void;
}

type AuthMode = 'signin' | 'signup' | 'otp_signin' | 'verify_otp' | 'forgot' | 'verify_recovery';

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onLoginSuccess }) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [otpType, setOtpType] = useState<'signup' | 'email' | 'recovery'>('signup');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  if (!isOpen) return null;

  const resetMessages = () => {
    setErrorMsg('');
    setInfoMsg('');
  };

  const enterOtpScreen = (
    nextMode: 'verify_otp' | 'verify_recovery',
    nextOtpType: 'signup' | 'email' | 'recovery',
    message: string
  ) => {
    setOtpType(nextOtpType);
    setOtpCode('');
    setNewPassword('');
    setMode(nextMode);
    setResendCooldown(60);
    setErrorMsg('');
    setInfoMsg(message);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!isSupabaseConfigured) {
      setErrorMsg('MoMi authentication service is not configured yet.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'forgot') {
        await supabaseService.resetPassword(email);
        enterOtpScreen(
          'verify_recovery',
          'recovery',
          `MoMi sent a 6-digit verification code to ${email.trim()}. Enter the code and choose a new password.`
        );
        return;
      }

      if (mode === 'verify_recovery') {
        const user = await supabaseService.verifyRecoveryOtpAndUpdatePassword(email, otpCode, newPassword);
        onLoginSuccess(user);
        onClose();
        return;
      }

      if (mode === 'otp_signin') {
        await supabaseService.sendEmailOtp(email);
        enterOtpScreen(
          'verify_otp',
          'email',
          `MoMi sent a 6-digit verification code to ${email.trim()}. Enter it below to confirm & sign in.`
        );
        return;
      }

      if (mode === 'verify_otp') {
        const user = await supabaseService.verifyEmailOtp(
          email,
          otpCode,
          otpType === 'email' ? 'email' : 'signup'
        );
        onLoginSuccess(user);
        onClose();
        return;
      }

      if (mode === 'signup') {
        const result = await supabaseService.signUp(email, password, username, name);
        if (result.needsConfirmation) {
          enterOtpScreen(
            'verify_otp',
            'signup',
            `MoMi sent a 6-digit verification code to ${email.trim()}. Enter the code below to verify your account.`
          );
          return;
        }
        if (result.user) {
          onLoginSuccess(result.user);
          onClose();
        }
        return;
      }

      // Sign in with email & password
      try {
        const user = await supabaseService.signIn(email, password);
        onLoginSuccess(user);
        onClose();
      } catch (signInErr: any) {
        const msg = String(signInErr?.message || '');
        if (/email not confirmed/i.test(msg)) {
          try {
            await supabaseService.resendConfirmationOtp(email, 'signup');
          } catch {
            // Allow user to enter recently sent 6-digit code even if resend is cooling down
          }
          enterOtpScreen(
            'verify_otp',
            'signup',
            `Your MoMi account needs email verification. Enter the 6-digit code sent to ${email.trim()}.`
          );
          return;
        }
        throw signInErr;
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication failed. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resending || resendCooldown > 0 || !email.trim()) return;
    resetMessages();
    setResending(true);
    try {
      await supabaseService.resendConfirmationOtp(email, otpType);
      setResendCooldown(60);
      setInfoMsg(`A fresh 6-digit MoMi code has been sent to ${email.trim()}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not resend code right now. Please wait a moment.');
    } finally {
      setResending(false);
    }
  };

  const heading =
    mode === 'verify_otp'
      ? 'Verify 6-Digit Code'
      : mode === 'verify_recovery'
      ? 'Reset Your Password'
      : mode === 'forgot'
      ? 'Reset Access'
      : mode === 'signup'
      ? 'Join MoMi'
      : mode === 'otp_signin'
      ? '6-Digit Email Code'
      : 'Welcome to MoMi';

  const subtitle =
    mode === 'verify_otp'
      ? `Enter the 6-digit MoMi code sent to ${email.trim()}`
      : mode === 'verify_recovery'
      ? `Enter the 6-digit MoMi code sent to ${email.trim()}`
      : mode === 'forgot'
      ? 'Receive a 6-digit MoMi code to reset your password'
      : mode === 'signup'
      ? 'Create your MoMi account and verify with a 6-digit email code'
      : mode === 'otp_signin'
      ? 'Receive a 6-digit MoMi verification code in your inbox'
      : 'Sign in with your MoMi email & password';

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

        <div className="text-center mb-5">
          <img
            src="/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg"
            alt="MoMi Logo"
            className="w-16 h-16 rounded-2xl object-cover mx-auto mb-3 border momi-border-strong shadow-lg"
            referrerPolicy="no-referrer"
          />
          <h2 className="font-display text-2xl font-bold tracking-wide momi-text">{heading}</h2>
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold mt-1 font-semibold">MoMi</p>
          <p className="text-xs momi-muted mt-1 break-words">{subtitle}</p>
        </div>

        {(mode === 'signin' || mode === 'otp_signin') && (
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl momi-surface-elevated border momi-border mb-4">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                resetMessages();
              }}
              className={`min-h-[36px] rounded-lg text-xs font-semibold transition-all ${
                mode === 'signin' ? 'momi-btn-primary' : 'momi-muted hover:opacity-90'
              }`}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('otp_signin');
                resetMessages();
              }}
              className={`min-h-[36px] rounded-lg text-xs font-semibold transition-all ${
                mode === 'otp_signin' ? 'momi-btn-primary' : 'momi-muted hover:opacity-90'
              }`}
            >
              6-Digit Code
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-start gap-2 text-red-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-start gap-2 text-emerald-400 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'verify_otp' || mode === 'verify_recovery' ? (
            <>
              <div>
                <label className="block text-xs font-medium momi-muted mb-1.5">
                  6-Digit Verification Code
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-3.5 w-4 h-4 momi-gold" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    minLength={6}
                    maxLength={6}
                    pattern="\d{6}"
                    value={otpCode}
                    onChange={e => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full momi-input rounded-xl pl-10 pr-4 py-3 text-lg font-mono tracking-[0.42em] text-center"
                  />
                </div>
              </div>

              {mode === 'verify_recovery' && (
                <div>
                  <label className="block text-xs font-medium momi-muted mb-1">New Password</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  loading ||
                  otpCode.length !== 6 ||
                  (mode === 'verify_recovery' && newPassword.length < 6)
                }
                className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold rounded-xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 text-xs tracking-wide"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {mode === 'verify_recovery'
                    ? 'Verify Code & Update Password'
                    : 'Verify Code & Confirm Account'}
                </span>
              </button>

              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === 'verify_recovery' ? 'forgot' : 'signup');
                    resetMessages();
                  }}
                  className="momi-muted hover:opacity-90 flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Change Email</span>
                </button>

                <button
                  type="button"
                  disabled={resending || resendCooldown > 0}
                  onClick={handleResendOtp}
                  className="momi-gold font-semibold hover:underline disabled:opacity-50 disabled:no-underline flex items-center gap-1.5 font-mono-tabular"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                  <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Code'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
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

              {mode === 'signup' && (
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

              {(mode === 'signin' || mode === 'signup') && (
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

              {mode === 'signin' && (
                <div className="flex items-center justify-end text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      resetMessages();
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
                <span>
                  {mode === 'forgot'
                    ? 'Send 6-Digit Code'
                    : mode === 'otp_signin'
                    ? 'Send 6-Digit Code'
                    : mode === 'signup'
                    ? 'Create Account & Send 6-Digit Code'
                    : 'Sign In'}
                </span>
              </button>
            </>
          )}
        </form>

        {mode !== 'verify_otp' && mode !== 'verify_recovery' && (
          <div className="mt-6 text-center text-xs momi-muted">
            {mode === 'forgot' ? (
              <button
                onClick={() => {
                  setMode('signin');
                  resetMessages();
                }}
                className="momi-gold font-semibold hover:underline"
              >
                Back to Sign In
              </button>
            ) : mode === 'signup' ? (
              <p>
                Already have an account?{' '}
                <button
                  onClick={() => {
                    setMode('signin');
                    resetMessages();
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
                    setMode('signup');
                    resetMessages();
                  }}
                  className="momi-gold font-semibold hover:underline"
                >
                  Create Account
                </button>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
