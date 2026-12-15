import React from 'react';
import { ArrowLeft } from 'lucide-react';

export interface PendingAuthState {
  email: string;
  mode: 'signup' | 'recovery';
  fullName?: string;
  notice?: string;
}

const PENDING_AUTH_KEY = 'momicore_pending_auth';

export function savePendingAuth(state: PendingAuthState): void {
  try {
    window.sessionStorage.setItem(PENDING_AUTH_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage restriction
  }
}

export function loadPendingAuth(): PendingAuthState | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.email === 'string') {
      return {
        email: parsed.email,
        mode: parsed.mode === 'recovery' ? 'recovery' : 'signup',
        fullName: typeof parsed.fullName === 'string' ? parsed.fullName : undefined,
        notice: typeof parsed.notice === 'string' ? parsed.notice : undefined,
      };
    }
  } catch {
    // Ignore parse error
  }
  return null;
}

export function clearPendingAuth(): void {
  try {
    window.sessionStorage.removeItem(PENDING_AUTH_KEY);
  } catch {
    // Ignore
  }
}

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  onBack: () => void;
  backLabel?: string;
  children: React.ReactNode;
}

const MC_LOGO_SRC =
  '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp';

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  title,
  subtitle,
  onBack,
  backLabel = 'Back',
  children,
}) => {
  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col justify-between px-4 py-5 sm:py-8 text-[#faf5ea]"
      style={{ background: 'var(--momi-bg)' }}
    >
      {/* Top Bar */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-black/35 hover:bg-black/55 border border-[#d99b52]/30 text-xs font-semibold text-[#f9eed4] flex items-center gap-1.5 transition"
        >
          <ArrowLeft className="w-4 h-4 text-[#f0cf7b]" />
          <span>{backLabel}</span>
        </button>

        <span className="text-xs font-semibold tracking-wider uppercase text-[#d99b52]">
          MomiCore
        </span>
      </div>

      {/* Main Card */}
      <main className="w-full max-w-md mx-auto my-6 rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(42,8,19,0.92),rgba(10,38,30,0.94))] p-6 sm:p-8 shadow-2xl">
        <div className="text-center mb-6">
          <img
            src={MC_LOGO_SRC}
            alt="MomiCore"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-[#e5c158]/60 shadow-xl mx-auto mb-3"
          />
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#f9eed4]">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-[#cbbba2] mt-1.5 leading-relaxed">{subtitle}</p>
        </div>

        {children}
      </main>

      {/* Quiet Footer */}
      <footer className="w-full max-w-md mx-auto text-center text-[11px] text-[#cbbba2]/75 pb-2">
        MomiCore Creator Account
      </footer>
    </div>
  );
};
