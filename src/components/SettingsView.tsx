import React, { useState, useEffect, useCallback } from 'react';
import { User, SecurityStatus } from '../types';
import { PWAInstallButton, isInstalledOrNativeApp } from './PWAInstallButton';
import { supabaseService } from '../services/supabaseService';
import { APP_BUILD_ID, APP_BUILD_VERSION, forceCheckAndApplyUpdate } from '../lib/autoUpdate';
import { getDefaultDeviceLabel, isWebAuthnSupported } from '../lib/webauthn';
import {
  Settings as SettingsIcon,
  Smartphone,
  Globe,
  DollarSign,
  Fingerprint,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  ShieldCheck,
  Plus,
} from 'lucide-react';

interface SettingsViewProps {
  currentUser: User | null;
  onRequireAuth?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ currentUser, onRequireAuth }) => {
  const runningAsApp = isInstalledOrNativeApp();
  const webAuthnAvailable = isWebAuthnSupported();

  // PWA update state
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusMsg, setUpdateStatusMsg] = useState('');

  // Passkey & PIN live security state
  const [security, setSecurity] = useState<SecurityStatus>({ hasPin: false, passkeys: [] });
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityMsg, setSecurityMsg] = useState('');
  const [securityErr, setSecurityErr] = useState('');

  // PIN form state
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Passkey form state
  const [deviceLabel, setDeviceLabel] = useState(() => getDefaultDeviceLabel());
  const [registeringPasskey, setRegisteringPasskey] = useState(false);

  const loadSecurity = useCallback(async () => {
    if (!currentUser) {
      setSecurity({ hasPin: false, passkeys: [] });
      return;
    }
    setSecurityLoading(true);
    try {
      const status = await supabaseService.getSecurityStatus();
      setSecurity(status);
    } finally {
      setSecurityLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    void loadSecurity();
  }, [loadSecurity]);

  const handleCheckForUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateStatusMsg('');
    try {
      const res = await forceCheckAndApplyUpdate();
      setUpdateStatusMsg(res.message);
    } catch (err: any) {
      setUpdateStatusMsg(err?.message || 'Could not check for updates right now.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityMsg('');
    setSecurityErr('');

    if (!/^\d{4,6}$/.test(newPin)) {
      setSecurityErr('PIN must be 4 to 6 numeric digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setSecurityErr('PIN entries do not match.');
      return;
    }

    setSavingPin(true);
    try {
      await supabaseService.setUserPin(newPin);
      setNewPin('');
      setConfirmPin('');
      setSecurityMsg('Quick PIN saved live. You can now sign in with your PIN on any device.');
      await loadSecurity();
    } catch (err: any) {
      setSecurityErr(err?.message || 'Could not save Quick PIN.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleRemovePin = async () => {
    setSecurityMsg('');
    setSecurityErr('');
    setSavingPin(true);
    try {
      await supabaseService.removeUserPin();
      setSecurityMsg('Quick PIN removed.');
      await loadSecurity();
    } catch (err: any) {
      setSecurityErr(err?.message || 'Could not remove Quick PIN.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleRegisterPasskey = async () => {
    setSecurityMsg('');
    setSecurityErr('');
    setRegisteringPasskey(true);
    try {
      const created = await supabaseService.registerPasskey(deviceLabel);
      setSecurityMsg(`Passkey "${created.deviceLabel}" registered live! You can now sign in with biometrics.`);
      await loadSecurity();
    } catch (err: any) {
      setSecurityErr(err?.message || 'Passkey registration failed.');
    } finally {
      setRegisteringPasskey(false);
    }
  };

  const handleDeletePasskey = async (passkeyId: string) => {
    setSecurityMsg('');
    setSecurityErr('');
    try {
      await supabaseService.removePasskey(passkeyId);
      setSecurityMsg('Passkey removed from your account.');
      await loadSecurity();
    } catch (err: any) {
      setSecurityErr(err?.message || 'Failed to delete passkey.');
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-4 pb-24 pt-4 space-y-6 overflow-x-clip">
      <div className="momi-hero rounded-2xl p-5 sm:p-6 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold mb-1">Studio Configuration</p>
          <h2 className="font-display text-xl md:text-2xl font-bold tracking-wide">MomiCore Settings</h2>
        </div>
        <div className="w-11 h-11 rounded-xl momi-surface-elevated flex items-center justify-center shrink-0">
          <SettingsIcon className="w-5 h-5 momi-gold" />
        </div>
      </div>

      {/* Live Passkey & Quick PIN Security */}
      <div className="momi-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="font-semibold text-sm">Passkey &amp; Quick PIN Sign-In</h3>
              <p className="text-xs momi-muted break-words">
                Protect your account with biometric WebAuthn passkeys (Face ID / Touch ID / Windows Hello) or a live server-verified 4–6 digit PIN.
              </p>
            </div>
          </div>
          {securityLoading && <Loader2 className="w-4 h-4 animate-spin momi-gold shrink-0" />}
        </div>

        {securityErr && (
          <div className="p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-start gap-2.5 text-red-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{securityErr}</span>
          </div>
        )}

        {securityMsg && (
          <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-start gap-2.5 text-emerald-400 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{securityMsg}</span>
          </div>
        )}

        {!currentUser ? (
          <div className="p-4 momi-surface-elevated rounded-xl flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs momi-muted">Sign in to register a biometric passkey or configure your Quick PIN.</p>
            {onRequireAuth && (
              <button
                type="button"
                onClick={onRequireAuth}
                className="min-h-[38px] px-4 py-2 momi-btn-primary text-xs font-semibold rounded-xl"
              >
                Sign In
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Passkey Registration Card */}
            <div className="p-4 momi-surface-elevated rounded-xl border momi-border space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Fingerprint className="w-4 h-4 text-emerald-400" />
                  <h4 className="text-xs font-semibold momi-text">Biometric Passkeys</h4>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/5 momi-gold">
                  {security.passkeys.length} Active
                </span>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  value={deviceLabel}
                  onChange={e => setDeviceLabel(e.target.value)}
                  maxLength={40}
                  placeholder="Device label (e.g. iPhone Face ID)"
                  className="w-full momi-input rounded-xl px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={handleRegisterPasskey}
                  disabled={registeringPasskey || !webAuthnAvailable}
                  className="w-full min-h-[40px] py-2 px-3 momi-btn-primary text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {registeringPasskey ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {webAuthnAvailable ? 'Register Passkey on This Device' : 'Passkeys Unavailable Here'}
                  </span>
                </button>
              </div>

              {security.passkeys.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t momi-border">
                  {security.passkeys.map(pk => (
                    <div
                      key={pk.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-black/30 border momi-border text-[11px]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold momi-text truncate">{pk.deviceLabel}</p>
                        <p className="text-[10px] momi-muted truncate">
                          Added {new Date(pk.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePasskey(pk.id)}
                        aria-label={`Remove ${pk.deviceLabel}`}
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick PIN Card */}
            <form onSubmit={handleSavePin} className="p-4 momi-surface-elevated rounded-xl border momi-border space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 momi-gold" />
                  <h4 className="text-xs font-semibold momi-text">4–6 Digit Quick PIN</h4>
                </div>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                    security.hasPin ? 'bg-emerald-500/15 text-emerald-400' : 'bg-white/5 momi-muted'
                  }`}
                >
                  {security.hasPin ? 'Configured' : 'Not Set'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={e => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={security.hasPin ? 'New PIN (4–6)' : 'Enter PIN (4–6)'}
                  className="w-full momi-input rounded-xl px-3 py-2 text-xs font-mono tracking-widest"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={confirmPin}
                  onChange={e => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Confirm PIN"
                  className="w-full momi-input rounded-xl px-3 py-2 text-xs font-mono tracking-widest"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={savingPin || !newPin || !confirmPin}
                  className="flex-1 min-h-[40px] py-2 px-3 momi-btn-primary text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {savingPin ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                  <span>{security.hasPin ? 'Update PIN' : 'Save Live PIN'}</span>
                </button>
                {security.hasPin && (
                  <button
                    type="button"
                    onClick={handleRemovePin}
                    disabled={savingPin}
                    className="min-h-[40px] px-3 py-2 momi-btn-secondary text-red-400 text-xs font-semibold rounded-xl"
                  >
                    Remove
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </div>

      {/* PWA Phone Installation */}
      <div className="momi-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <Smartphone className="w-5 h-5 momi-gold shrink-0" />
          <div className="min-w-0">
            <h3 className="font-semibold text-sm">Install MomiCore on Mobile Phone</h3>
            <p className="text-xs momi-muted">
              Add MomiCore to your phone home screen for an instant, standalone full-screen web app experience.
            </p>
          </div>
        </div>
        <PWAInstallButton />
      </div>

      {/* Web App Status & Live App Updates */}
      <div className="momi-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-3 min-w-0">
            <Globe className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="font-semibold text-sm">Progressive Web Application (PWA)</h3>
              <p className="text-xs momi-muted break-words">
                Installed apps auto-check for new MomiCore releases on every launch and focus.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCheckForUpdates}
            disabled={checkingUpdate}
            className="min-h-[38px] px-3.5 py-2 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 momi-gold ${checkingUpdate ? 'animate-spin' : ''}`} />
            <span>{checkingUpdate ? 'Checking...' : 'Check for Updates'}</span>
          </button>
        </div>

        {updateStatusMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{updateStatusMsg}</span>
          </div>
        )}

        <div className="p-4 momi-surface-elevated rounded-xl space-y-2 text-xs min-w-0">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-xs">App Display Mode</span>
            <span className="text-emerald-400 font-mono text-[11px] font-semibold">
              {runningAsApp ? 'Standalone App' : 'Browser Mode'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-semibold text-xs">Installed Build</span>
            <span className="momi-gold font-mono text-[11px] font-semibold">
              v{APP_BUILD_VERSION} ({APP_BUILD_ID.slice(-6)})
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-semibold text-xs">Currency &amp; Ledger</span>
            <span className="momi-gold font-mono text-[11px] font-semibold">Pakistani Rupee (PKR)</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-semibold text-xs">Live Traffic Engine</span>
            <span className="momi-muted font-mono text-[11px]">Real-time Supabase Data</span>
          </div>
        </div>
      </div>

      {/* Monetization & PKR Credits */}
      <div className="momi-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <DollarSign className="w-5 h-5 momi-gold shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h3 className="font-semibold text-sm">Creator Monetization &amp; Perks</h3>
            <p className="text-xs momi-muted break-words">
              Earn coins through video engagement, receive Super Thanks tips on notes, and verify Easypaisa topups.
            </p>
          </div>
        </div>
      </div>

      {/* Account Settings */}
      <div className="momi-card rounded-2xl p-6 space-y-4">
        <h3 className="font-semibold text-[11px] momi-muted uppercase tracking-[0.2em]">Account &amp; Clearance</h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3.5 momi-surface-elevated rounded-xl">
            <span className="text-xs font-medium">Username</span>
            <span className="text-xs momi-muted font-mono-tabular">
              {currentUser ? `@${currentUser.username}` : 'Guest Session'}
            </span>
          </div>
          <div className="flex items-center justify-between p-3.5 momi-surface-elevated rounded-xl">
            <span className="text-xs font-medium">Clearance Role</span>
            <span className="text-xs momi-gold font-semibold">
              {currentUser ? (currentUser.isAdmin ? 'Administrator' : 'Creator') : 'Guest'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
