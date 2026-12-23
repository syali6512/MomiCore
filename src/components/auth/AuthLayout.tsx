import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { MomiLogo } from '../MomiLogo';

export interface PendingAuthState {
  email: string;
  mode: 'signup' | 'signin' | 'recovery';
  fullName?: string;
  studioName?: string;
  username?: string;
  notice?: string;
  returnPath?: string;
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
        mode: parsed.mode === 'recovery' ? 'recovery' : parsed.mode === 'signin' ? 'signin' : 'signup',
        fullName: typeof parsed.fullName === 'string' ? parsed.fullName : undefined,
        studioName: typeof parsed.studioName === 'string' ? parsed.studioName : undefined,
        username: typeof parsed.username === 'string' ? parsed.username : undefined,
        notice: typeof parsed.notice === 'string' ? parsed.notice : undefined,
        returnPath: typeof parsed.returnPath === 'string' ? parsed.returnPath : undefined,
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

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  title,
  subtitle,
  onBack,
  backLabel = 'Back',
  children,
}) => {
  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col justify-between px-4 py-5 sm:py-8 momi-shell"
    >
      {/* Top Bar */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="mc-btn-raised min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 momi-gold" />
          <span>{backLabel}</span>
        </button>

        <span className="text-xs font-semibold tracking-wider uppercase momi-gold">
          MomiCore
        </span>
      </div>

      {/* Main Card */}
      <main className="w-full max-w-md mx-auto my-6 rounded-3xl momi-card p-6 sm:p-8">
        <div className="text-center mb-6 flex flex-col items-center">
          <MomiLogo size={64} className="mb-3" />
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide momi-gold">
            {title}
          </h1>
          <p className="text-xs sm:text-sm momi-muted mt-1.5 leading-relaxed">{subtitle}</p>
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
