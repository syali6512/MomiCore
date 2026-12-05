import React, { useState } from 'react';
import { User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { Lock, AlertCircle, CheckCircle2, Loader2, Sparkles } from 'lucide-react';

interface ResetPasswordModalProps {
  isOpen: boolean;
  onSuccess: (user: User) => void;
}

export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({ isOpen, onSuccess }) => {
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen) return null;

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (newPassword.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);
    try {
      const user = await supabaseService.updatePasswordDirectly(newPassword);
      setSuccessMsg('Password updated successfully! Signing you in...');
      setTimeout(() => {
        onSuccess(user);
      }, 1000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update password. Please request a new recovery link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4">
      <div className="relative w-full max-w-md momi-modal rounded-2xl p-6 sm:p-7 shadow-2xl">
        <div className="text-center mb-6">
          <div className="relative inline-block mx-auto mb-3">
            <img
              src="/assets/aistudio/momiroot_custom_logo.jpg"
              alt="MomiCore Logo"
              className="w-16 h-16 rounded-2xl object-cover border momi-border-strong shadow-xl"
              referrerPolicy="no-referrer"
            />
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/50 flex items-center justify-center">
              <Sparkles className="w-3 h-3 momi-gold" />
            </div>
          </div>
          <h2 className="font-display text-2xl font-bold tracking-wide momi-text">Set New Password</h2>
          <p className="text-[10px] uppercase tracking-[0.24em] momi-gold mt-1 font-semibold">MomiCore Security</p>
          <p className="text-xs momi-muted mt-1">Enter your new secure password below.</p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-start gap-2.5 text-red-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-start gap-2.5 text-emerald-400 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words leading-relaxed">{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleUpdatePassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium momi-muted mb-1.5">New Password</label>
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

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold rounded-xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 text-xs tracking-wide shadow-lg"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Save Password &amp; Enter Home</span>
          </button>
        </form>
      </div>
    </div>
  );
};
