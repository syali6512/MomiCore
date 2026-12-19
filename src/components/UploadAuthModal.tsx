import React, { useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { supabaseService, isOwnerEmail } from '../services/supabaseService';
import { MomiLogo } from './MomiLogo';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  ShieldCheck,
  X,
} from 'lucide-react';

interface UploadAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: User) => void;
  redirectAfterAuth?: string;
}

const COUNTRY_CODES = [
  { code: '+92', label: 'PK +92' },
  { code: '+1', label: 'US +1' },
  { code: '+44', label: 'UK +44' },
  { code: '+91', label: 'IN +91' },
  { code: '+971', label: 'AE +971' },
  { code: '+966', label: 'SA +966' },
  { code: '+49', label: 'DE +49' },
  { code: '+33', label: 'FR +33' },
  { code: '+61', label: 'AU +61' },
  { code: '+90', label: 'TR +90' },
];

type AuthView = 'choose' | 'google' | 'whatsapp';

export const UploadAuthModal: React.FC<UploadAuthModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  redirectAfterAuth = '/shorts?openUpload=1',
}) => {
  const [view, setView] = useState<AuthView>('choose');

  // Gmail one-time password / Google login state
  const [gmail, setGmail] = useState('');
  const [gmailOtp, setGmailOtp] = useState('');
  const [gmailCodeSent, setGmailCodeSent] = useState(false);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [googleOAuthLoading, setGoogleOAuthLoading] = useState(false);

  // WhatsApp login state
  const [countryCode, setCountryCode] = useState('+92');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [waOtp, setWaOtp] = useState('');
  const [waCodeSent, setWaCodeSent] = useState(false);
  const [waMaskedPhone, setWaMaskedPhone] = useState('');
  const [waLoading, setWaLoading] = useState(false);

  // Shared feedback
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  if (!isOpen) return null;

  const resetFeedback = () => {
    setErrorMsg('');
    setInfoMsg('');
  };

  const resetAndClose = () => {
    resetFeedback();
    setView('choose');
    setGmailCodeSent(false);
    setWaCodeSent(false);
    setGmailOtp('');
    setWaOtp('');
    onClose();
  };

  const ensureStudioRow = async (userId: string, displayName: string, handleSeed: string) => {
    if (!isSupabaseConfigured || !userId) return;
    const cleanHandle =
      handleSeed
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || 'creator';
    await supabase
      .from('studios')
      .upsert(
        {
          user_id: userId,
          name: displayName || cleanHandle,
          username: cleanHandle,
          avatar: '',
          cover_url: '',
          bio: '',
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      )
      .then(() => undefined, () => undefined);
  };

  const handleGoogleOAuth = async () => {
    resetFeedback();
    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured yet.');
      return;
    }
    setGoogleOAuthLoading(true);
    try {
      const targetUrl =
        redirectAfterAuth.startsWith('http')
          ? redirectAfterAuth
          : `${window.location.origin}${redirectAfterAuth}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: targetUrl,
        },
      });
      if (error) {
        setErrorMsg(error.message || 'Google sign-in is unavailable right now. Try sending a login code to your Gmail below.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not start Google sign-in.');
    } finally {
      setGoogleOAuthLoading(false);
    }
  };

  const handleSendGmailPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const cleanEmail = gmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid Gmail address.');
      return;
    }
    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase Auth is not configured yet.');
      return;
    }

    setGmailLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}${redirectAfterAuth}`,
        },
      });
      if (error) {
        setErrorMsg(error.message || 'Could not send login password to Gmail.');
        return;
      }
      setGmailCodeSent(true);
      setInfoMsg(`One-time login password sent to ${cleanEmail}. Check your inbox (or spam folder) and enter the code below.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send login password to Gmail.');
    } finally {
      setGmailLoading(false);
    }
  };

  const handleVerifyGmailPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const cleanEmail = gmail.trim().toLowerCase();
    const cleanToken = gmailOtp.replace(/\s+/g, '');
    if (cleanToken.length < 6) {
      setErrorMsg('Enter the 6-digit login code sent to your Gmail.');
      return;
    }
    setGmailLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });
      if (error) {
        setErrorMsg(error.message || 'Invalid or expired code. Please try again.');
        return;
      }
      if (data?.user) {
        const prefix = cleanEmail.split('@')[0] || 'creator';
        const ownerFlag = isOwnerEmail(cleanEmail);
        await supabase
          .from('profiles')
          .upsert(
            {
              id: data.user.id,
              email: cleanEmail,
              username: prefix.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 32) || 'creator',
              name: prefix,
              is_admin: ownerFlag,
              is_verified: ownerFlag,
              is_confirmed: true,
            },
            { onConflict: 'id', ignoreDuplicates: true }
          )
          .then(() => undefined, () => undefined);
        await ensureStudioRow(data.user.id, prefix, prefix);
      }

      const profile = await supabaseService.getCurrentProfile();
      if (profile) {
        onLoginSuccess(profile);
        resetAndClose();
      } else {
        setErrorMsg('Signed in, but could not load your profile. Please refresh.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not verify the Gmail code.');
    } finally {
      setGmailLoading(false);
    }
  };

  const normalizeFullPhone = () => {
    const trimmed = phoneDigits.trim();
    if (trimmed.startsWith('+')) {
      return `+${trimmed.replace(/[^\d]/g, '')}`;
    }
    const digitsOnly = trimmed.replace(/[^\d]/g, '').replace(/^0+/, '');
    return `${countryCode}${digitsOnly}`;
  };

  const handleSendWhatsAppPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const fullPhone = normalizeFullPhone();
    if (!/^\+[1-9]\d{6,14}$/.test(fullPhone)) {
      setErrorMsg('Enter a valid WhatsApp number including country code (for example +92 3001234567).');
      return;
    }

    setWaLoading(true);
    try {
      const res = await fetch('/api/auth/whatsapp/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: fullPhone }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(
          payload?.error ||
            'Could not send password to WhatsApp right now. You can continue with Google/Gmail instead.'
        );
        return;
      }
      setWaMaskedPhone(payload?.maskedPhone || fullPhone);
      setWaCodeSent(true);
      setInfoMsg(`One-time password sent to WhatsApp (${payload?.maskedPhone || fullPhone}). Enter the 6-digit code below.`);
    } catch {
      setErrorMsg('Network error while contacting the WhatsApp login service.');
    } finally {
      setWaLoading(false);
    }
  };

  const handleVerifyWhatsAppPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const fullPhone = normalizeFullPhone();
    const cleanCode = waOtp.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit password sent to your WhatsApp.');
      return;
    }

    setWaLoading(true);
    try {
      const res = await fetch('/api/auth/whatsapp/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: fullPhone, code: cleanCode }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(payload?.error || 'Invalid or expired WhatsApp password.');
        return;
      }

      if (payload?.session?.access_token && payload?.session?.refresh_token && isSupabaseConfigured) {
        const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
          access_token: payload.session.access_token,
          refresh_token: payload.session.refresh_token,
        });
        if (sessionErr) {
          setErrorMsg(sessionErr.message || 'Could not start your authenticated session.');
          return;
        }
        if (sessionData?.user) {
          const fallbackName = `WA_${fullPhone.slice(-4)}`;
          await ensureStudioRow(sessionData.user.id, fallbackName, `wa_${fullPhone.slice(-6)}`);
        }
        const profile = await supabaseService.getCurrentProfile();
        if (profile) {
          onLoginSuccess(profile);
          resetAndClose();
          return;
        }
      }

      setErrorMsg(
        payload?.error ||
          'WhatsApp number verified, but full Supabase session setup is incomplete. Please try Google/Gmail sign-in or contact the admin.'
      );
    } catch {
      setErrorMsg('Network error while verifying WhatsApp password.');
    } finally {
      setWaLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-auth-title"
      onClick={resetAndClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-sm momi-modal rounded-3xl p-6 shadow-2xl space-y-5 max-h-[92dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={resetAndClose}
          aria-label="Close upload login"
          className="absolute top-3.5 right-3.5 w-9 h-9 rounded-xl momi-surface-elevated border momi-border flex items-center justify-center momi-muted hover:momi-text transition"
        >
          <X className="w-4 h-4" />
        </button>

        {view !== 'choose' && (
          <button
            type="button"
            onClick={() => {
              resetFeedback();
              setView('choose');
            }}
            className="absolute top-3.5 left-3.5 h-9 px-2.5 rounded-xl momi-surface-elevated border momi-border flex items-center gap-1 text-xs font-semibold momi-muted hover:momi-text transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        )}

        <div className="flex flex-col items-center text-center space-y-2 pt-2">
          <MomiLogo size={48} />
          <h2 id="upload-auth-title" className="font-display text-xl font-bold momi-text">
            {view === 'choose'
              ? 'Login to Upload'
              : view === 'google'
              ? 'Google / Gmail Login'
              : 'WhatsApp Number Login'}
          </h2>
          <p className="text-xs momi-muted leading-relaxed">
            {view === 'choose'
              ? 'Choose Google or WhatsApp Number. We send a one-time login password so you can upload right away.'
              : view === 'google'
              ? 'Sign in with Google or receive a one-time login password in your Gmail inbox.'
              : 'Enter your WhatsApp number to receive a 6-digit login password.'}
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
            <span className="leading-relaxed break-words">{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
            <span className="leading-relaxed break-words">{infoMsg}</span>
          </div>
        )}

        {view === 'choose' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                resetFeedback();
                setView('google');
              }}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl mc-btn-raised flex items-center gap-3 text-left transition active:scale-[0.98]"
            >
              <span className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0 shadow-sm">
                <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12Z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.7 7.6 6.9 10c.9-2.5 3.1-4.1 5.1-4.1 1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5c-3.7 0-6.8 2.1-8.3 5.1Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 21.5c2.5 0 4.6-.8 6.1-2.3l-2.9-2.4c-.8.6-1.8 1-3.2 1-2.5 0-4.6-1.7-5.4-4l-3.2 2.5c1.5 3 4.6 5.2 8.6 5.2Z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.4-2.3 3.1l2.9 2.4c1.7-1.6 3-4.1 3-7.8Z"
                  />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold momi-text">Continue with Google</span>
                <span className="block text-[11px] momi-muted">One-tap or send password to Gmail</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                resetFeedback();
                setView('whatsapp');
              }}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl mc-btn-raised flex items-center gap-3 text-left transition active:scale-[0.98]"
            >
              <span className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0 text-white shadow-sm">
                <MessageCircle className="w-5 h-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold momi-text">WhatsApp Number</span>
                <span className="block text-[11px] momi-muted">Send 6-digit password to WhatsApp</span>
              </span>
            </button>

            <p className="text-[11px] momi-muted text-center flex items-center justify-center gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 momi-gold shrink-0" />
              <span>Guests can continue browsing without login.</span>
            </p>
          </div>
        )}

        {view === 'google' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => void handleGoogleOAuth()}
              disabled={googleOAuthLoading}
              className="w-full min-h-[44px] rounded-xl mc-btn-copper text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
            >
              {googleOAuthLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path fill="currentColor" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12Z" />
                </svg>
              )}
              <span>Sign in directly with Google</span>
            </button>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[#d89756]/30" />
              <span className="text-[11px] momi-muted whitespace-nowrap">or send password to Gmail</span>
              <div className="h-px flex-1 bg-[#d89756]/30" />
            </div>

            {!gmailCodeSent ? (
              <form onSubmit={handleSendGmailPassword} className="space-y-3">
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3.5 w-4 h-4 momi-gold pointer-events-none" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={gmail}
                    onChange={e => setGmail(e.target.value)}
                    placeholder="yourname@gmail.com"
                    className="w-full min-h-[44px] rounded-xl momi-input pl-10 pr-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={gmailLoading}
                  className="w-full min-h-[42px] rounded-xl mc-btn-raised momi-gold text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {gmailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Send Password to Gmail</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyGmailPassword} className="space-y-3">
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-3.5 w-4 h-4 momi-gold pointer-events-none" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={gmailOtp}
                    onChange={e => setGmailOtp(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
                    placeholder="Enter 6-digit password"
                    className="w-full min-h-[44px] rounded-xl momi-input pl-10 pr-3 text-sm tracking-widest font-mono-tabular"
                  />
                </div>
                <button
                  type="submit"
                  disabled={gmailLoading}
                  className="w-full min-h-[44px] rounded-xl mc-btn-copper text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {gmailLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Login &amp; Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGmailCodeSent(false);
                    setGmailOtp('');
                    resetFeedback();
                  }}
                  className="w-full text-center text-[11px] momi-muted hover:momi-text"
                >
                  Use another Gmail or resend
                </button>
              </form>
            )}
          </div>
        )}

        {view === 'whatsapp' && (
          <div className="space-y-4">
            {!waCodeSent ? (
              <form onSubmit={handleSendWhatsAppPassword} className="space-y-3">
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Country code"
                    value={countryCode}
                    onChange={e => setCountryCode(e.target.value)}
                    className="min-h-[44px] rounded-xl momi-input px-2.5 text-xs font-semibold shrink-0"
                  >
                    {COUNTRY_CODES.map(c => (
                      <option key={c.code} value={c.code} className="bg-[#1b040a] text-white">
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={phoneDigits}
                    onChange={e => setPhoneDigits(e.target.value)}
                    placeholder="300 1234567"
                    className="flex-1 min-w-0 min-h-[44px] rounded-xl momi-input px-3 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={waLoading}
                  className="w-full min-h-[44px] rounded-xl mc-btn-copper text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                >
                  {waLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <MessageCircle className="w-4 h-4" />
                  )}
                  <span>Send Password to WhatsApp</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyWhatsAppPassword} className="space-y-3">
                <p className="text-[11px] momi-muted text-center">
                  Code sent to <strong className="momi-text">{waMaskedPhone}</strong>
                </p>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-3.5 w-4 h-4 momi-gold pointer-events-none" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={waOtp}
                    onChange={e => setWaOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit WhatsApp password"
                    className="w-full min-h-[44px] rounded-xl momi-input pl-10 pr-3 text-sm tracking-widest font-mono-tabular"
                  />
                </div>
                <button
                  type="submit"
                  disabled={waLoading}
                  className="w-full min-h-[44px] rounded-xl mc-btn-copper text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                >
                  {waLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Login &amp; Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWaCodeSent(false);
                    setWaOtp('');
                    resetFeedback();
                  }}
                  className="w-full text-center text-[11px] momi-muted hover:momi-text"
                >
                  Change number or resend password
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
