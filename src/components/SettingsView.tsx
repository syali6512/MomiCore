import React from 'react';
import { User } from '../types';
import { PWAInstallButton, isInstalledOrNativeApp } from './PWAInstallButton';
import { Settings as SettingsIcon, Smartphone, PackageCheck, Terminal } from 'lucide-react';

interface SettingsViewProps {
  currentUser: User | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ currentUser }) => {
  const runningAsApp = isInstalledOrNativeApp();

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-4 pb-24 pt-4 space-y-6 overflow-x-clip">
      <div className="momi-hero rounded-2xl p-5 sm:p-6 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold mb-1">Studio Configuration</p>
          <h2 className="font-display text-xl md:text-2xl font-bold tracking-wide">MoMi App Settings</h2>
        </div>
        <div className="w-11 h-11 rounded-xl momi-surface-elevated flex items-center justify-center shrink-0">
          <SettingsIcon className="w-5 h-5 momi-gold" />
        </div>
      </div>

      {/* Show Web Install card only when running inside mobile Safari/Chrome web (never inside Android APK) */}
      {!runningAsApp && (
        <div className="momi-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 momi-gold shrink-0" />
            <div className="min-w-0">
              <h3 className="font-semibold text-sm">Web Home Screen Shortcut</h3>
              <p className="text-xs momi-muted">Optional quick launch when browsing MoMi in a mobile web browser.</p>
            </div>
          </div>
          <PWAInstallButton />
        </div>
      )}

      {/* Android APK & Play Store AAB Build Pipeline */}
      <div className="momi-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <PackageCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h3 className="font-semibold text-sm">Android APK &amp; Google Play Store (.aab) Distribution</h3>
            <p className="text-xs momi-muted break-words">
              Packaged with <code className="momi-gold font-mono break-all">capacitor.config.json</code> and{' '}
              <code className="momi-gold font-mono break-all">.github/workflows/android-apk.yml</code> for release builds.
            </p>
          </div>
        </div>

        <div className="p-4 momi-surface-elevated rounded-xl space-y-2 text-xs min-w-0">
          <div className="flex items-center gap-2 font-semibold">
            <Terminal className="w-4 h-4 momi-gold shrink-0" />
            <span>Play Store Release Pipeline</span>
          </div>
          <p className="momi-muted leading-relaxed break-words">
            1. Configure <code className="momi-gold font-mono break-all">VITE_SUPABASE_URL</code> &amp;{' '}
            <code className="momi-gold font-mono break-all">VITE_SUPABASE_PUBLISHABLE_KEY</code> in GitHub Repository Secrets.<br />
            2. Add signing secrets (<code className="momi-gold font-mono break-all">ANDROID_KEYSTORE_BASE64</code>,{' '}
            <code className="momi-gold font-mono break-all">ANDROID_KEYSTORE_PASSWORD</code>,{' '}
            <code className="momi-gold font-mono break-all">ANDROID_KEY_ALIAS</code>,{' '}
            <code className="momi-gold font-mono break-all">ANDROID_KEY_PASSWORD</code>) for Play Console publishing.<br />
            3. Download <code className="text-emerald-400 font-mono break-all">MoMi-Android-Debug-APK</code> or{' '}
            <code className="text-emerald-400 font-mono break-all">MoMi-PlayStore-AAB</code> from GitHub Actions.<br />
            4. For Monetag ad monetization, add <code className="momi-gold font-mono break-all">VITE_MONETAG_VERIFICATION</code>,{' '}
            <code className="momi-gold font-mono break-all">VITE_MONETAG_ZONE_ID</code>,{' '}
            <code className="momi-gold font-mono break-all">VITE_MONETAG_SCRIPT_URL</code>, and optional{' '}
            <code className="momi-gold font-mono break-all">VITE_MONETAG_DIRECT_LINK</code> in <code className="momi-gold font-mono break-all">.env</code> or GitHub Secrets.
          </p>
        </div>
      </div>

      {/* Account Settings */}
      <div className="momi-card rounded-2xl p-6 space-y-4">
        <h3 className="font-semibold text-[11px] momi-muted uppercase tracking-[0.2em]">Account &amp; Credentials</h3>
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
