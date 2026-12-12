import React, { useState } from 'react';
import { User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { isSupabaseConfigured } from '../lib/supabase';
import { isWebAuthnSupported } from '../lib/webauthn';
import {
  X,
  Lock,
  User as UserIcon,
  Mail,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  Fingerprint,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: User) => void;
}

type AuthMode = 'signin' | 'signup' | 'forgot';
type SignInMethod = 'password' | 'passkey' | 'pin';

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onLoginSuccess }) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [signInMethod, setSignInMethod] = useState<SignInMethod>('password');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [signupPin, setSignupPin] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  if (!isOpen) return null;

  const webAuthnAvailable = isWebAuthnSupported();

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

  const handlePasskeySignIn = async () => {
    resetMessages();
    if (!isSupabaseConfigured) {
      setErrorMsg('MomiCore authentication service is not configured yet.');
      return;
    }
    setLoading(true);
    try {
      persistStaySignedIn();
      const user = await supabaseService.signInWithPasskey(identifier.trim() || email.trim() || undefined);
      onLoginSuccess(user);
      onClose();
    } catch (err: any) {
      console.error('Passkey sign-in error:', err);
      setErrorMsg(err?.message || 'Passkey sign-in failed. Make sure a passkey is registered in Settings.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!isSupabaseConfigured) {
      setErrorMsg('MomiCore authentication service is not configured yet.');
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

      if (mode === 'signup') {
        if (!email.trim() || !password || !username.trim()) {
          setErrorMsg('Please fill in your email, username, and password.');
          return;
        }
        if (signupPin.trim() && !/^\d{4,6}$/.test(signupPin.trim())) {
          setErrorMsg('Optional Quick PIN must be 4 to 6 numeric digits.');
          return;
        }
        const user = await supabaseService.signUp(
          email.trim(),
          password,
          username.trim(),
          name.trim() || username.trim()
        );
        if (signupPin.trim()) {
          try {
            await supabaseService.setUserPin(signupPin.trim());
          } catch {
            // Account created; PIN can be set later in Settings if email confirmation is required first
          }
        }
        onLoginSuccess(user);
        onClose();
        return;
      }

      // mode === 'signin'
      if (signInMethod === 'pin') {
        const acct = (identifier || email).trim();
        if (!acct) {
          setErrorMsg('Enter your email or username.');
          return;
        }
        if (!/^\d{4,6}$/.test(pin.trim())) {
          setErrorMsg('Enter your 4 to 6 digit Quick PIN.');
          return;
        }
        const user = await supabaseService.signInWithPin(acct, pin.trim());
        onLoginSuccess(user);
        onClose();
        return;
      }

      if (signInMethod === 'passkey') {
        await handlePasskeySignIn();
        return;
      }

      // Default password sign-in
      const user = await supabaseService.signIn(email.trim(), password);
      onLoginSuccess(user);
      onClose();
    } catch (err: any) {
      console.error('Auth error:', err);
      const msg = String(err?.message || '');
      if (/invalid login credentials/i.test(msg)) {
        setErrorMsg('Invalid email or password. If you just signed up, please check if your Supabase project requires email confirmation.');
      } else {
        setErrorMsg(msg || 'Authentication failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
      <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-7 shadow-2xl">
        <button
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Brand Header */}
        <div className="text-center mb-5">
          <div className="relative inline-block mx-auto mb-3">
            <img
              src="/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp"
              alt="MomiCore Logo"
              className="w-16 h-16 rounded-2xl object-cover border momi-border-strong shadow-xl"
              referrerPolicy="no-referrer"
            />
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/50 flex items-center justify-center">
              <Sparkles className="w-3 h-3 momi-gold" />
            </div>
          </div>

          <h2 className="font-display text-2xl font-bold tracking-wide momi-text">
            {mode === 'signup'
              ? 'Create MomiCore Account'
              : mode === 'forgot'
              ? 'Reset Password'
              : 'Welcome to MomiCore'}
          </h2>
          <p className="text-[10px] uppercase tracking-[0.24em] momi-gold mt-1 font-semibold">
            Create · Broadcast · Connect
          </p>
          <p className="text-xs momi-muted mt-1 max-w-xs mx-auto">
            {mode === 'signup'
              ? 'Enter your details below to create your account instantly.'
              : mode === 'forgot'
              ? 'Enter your registered email to receive password reset instructions.'
              : 'Sign in with password, biometric passkey, or your live Quick PIN.'}
          </p>
        </div>

        {/* Tab Switcher for Sign In / Sign Up */}
        {mode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl momi-surface-elevated border momi-border mb-4">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                resetMessages();
              }}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
                mode === 'signin' ? 'momi-btn-primary' : 'momi-muted hover:opacity-90'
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
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
                mode === 'signup' ? 'momi-btn-primary' : 'momi-muted hover:opacity-90'
              }`}
            >
              Instant Sign Up
            </button>
          </div>
        )}

        {/* Sign-In Method Selector: Password / Passkey / PIN */}
        {mode === 'signin' && (
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/35 border momi-border mb-4">
            <button
              type="button"
              onClick={() => {
                setSignInMethod('password');
                resetMessages();
              }}
              className={`min-h-[34px] rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all ${
                signInMethod === 'password' ? 'momi-surface-elevated momi-gold border momi-border-strong shadow-sm' : 'momi-muted hover:opacity-90'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Password</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSignInMethod('passkey');
                resetMessages();
              }}
              className={`min-h-[34px] rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all ${
                signInMethod === 'passkey' ? 'momi-surface-elevated momi-gold border momi-border-strong shadow-sm' : 'momi-muted hover:opacity-90'
              }`}
            >
              <Fingerprint className="w-3.5 h-3.5" />
              <span>Passkey</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSignInMethod('pin');
                resetMessages();
              }}
              className={`min-h-[34px] rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all ${
                signInMethod === 'pin' ? 'momi-surface-elevated momi-gold border momi-border-strong shadow-sm' : 'momi-muted hover:opacity-90'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>PIN</span>
            </button>
          </div>
        )}

        {/* Error / Info Alert Messages */}
        {errorMsg && (
          <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-start gap-2.5 text-red-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-start gap-2.5 text-emerald-400 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words leading-relaxed">{infoMsg}</span>
          </div>
        )}

        {/* Authentication Form */}
        {mode === 'signin' && signInMethod === 'passkey' ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl momi-surface-elevated border momi-border text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
                <Fingerprint className="w-6 h-6 text-emerald-400" />
              </div>
              <p className="text-xs font-semibold momi-text">Biometric / Security Key Sign In</p>
              <p className="text-[11px] momi-muted leading-relaxed">
                Use Face ID, Touch ID, Windows Hello, or your device passkey saved to MomiCore.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium momi-muted mb-1.5">
                Email or Username <span className="opacity-60">(optional)</span>
              </label>
              <div className="relative">
                <UserIcon className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                <input
                  type="text"
                  autoComplete="username webauthn"
                  value={identifier}
                  onChange={e => setIdentifier(e.target.value)}
                  placeholder="Leave blank for device picker or @username"
                  className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handlePasskeySignIn}
              disabled={loading || !webAuthnAvailable}
              className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold rounded-xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 text-xs tracking-wide shadow-lg"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
              <span>{webAuthnAvailable ? 'Verify & Sign In with Passkey' : 'Passkeys Unsupported on This Browser'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signin' && signInMethod === 'pin' ? (
              <>
                <div>
                  <label className="block text-xs font-medium momi-muted mb-1.5">Email or Username</label>
                  <div className="relative">
                    <UserIcon className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={e => setIdentifier(e.target.value)}
                      placeholder="you@example.com or creator_handle"
                      className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium momi-muted mb-1.5">4–6 Digit Quick PIN</label>
                  <div className="relative">
                    <KeyRound className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                    <input
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="\d{4,6}"
                      maxLength={6}
                      required
                      value={pin}
                      onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full momi-input rounded-xl pl-10 pr-10 py-2.5 text-sm tracking-[0.35em] font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin(v => !v)}
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-3 top-2.5 p-1 momi-muted hover:opacity-100"
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[10px] momi-muted mt-1.5">
                    Protected by live server-side verification &amp; 5-attempt lockout. Configure your PIN anytime in Settings.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium momi-muted mb-1.5">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                    <input
                      type="email"
                      required
                      autoComplete="email webauthn"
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
                      <label className="block text-xs font-medium momi-muted mb-1.5">Username</label>
                      <div className="relative">
                        <UserIcon className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                        <input
                          type="text"
                          required
                          value={username}
                          onChange={e => setUsername(e.target.value)}
                          placeholder="e.g. core_creator"
                          className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium momi-muted mb-1.5">Display Name</label>
                      <div className="relative">
                        <UserIcon className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={e => setName(e.target.value)}
                          placeholder="e.g. Bilal Khan"
                          className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
                        />
                      </div>
                    </div>
                  </>
                )}

                {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium momi-muted">Password</label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            resetMessages();
                          }}
                          className="text-[11px] momi-gold hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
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

                {mode === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium momi-muted mb-1.5">
                      Quick Sign-In PIN <span className="opacity-60">(optional, 4–6 digits)</span>
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={signupPin}
                        onChange={e => setSignupPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Optional 4–6 digit PIN"
                        className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-sm font-mono tracking-widest"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Stay Signed In Checkbox */}
            {mode !== 'forgot' && (
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={e => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border momi-border bg-black/40 text-[var(--momi-gold)] focus:ring-0 cursor-pointer"
                  />
                  <span className="text-xs momi-text font-medium flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 momi-gold" />
                    Stay signed in on this device
                  </span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold rounded-xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 text-xs tracking-wide shadow-lg"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : signInMethod === 'pin' && mode === 'signin' ? (
                <KeyRound className="w-4 h-4" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              <span>
                {mode === 'forgot'
                  ? 'Send Reset Link'
                  : mode === 'signup'
                  ? 'Create Account & Sign In'
                  : signInMethod === 'pin'
                  ? 'Sign In with PIN'
                  : 'Sign In'}
              </span>
            </button>
          </form>
        )}

        {/* Footer Links */}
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
              New to MomiCore?{' '}
              <button
                onClick={() => {
                  setMode('signup');
                  resetMessages();
                }}
                className="momi-gold font-semibold hover:underline"
              >
                Create Account Instantly
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
