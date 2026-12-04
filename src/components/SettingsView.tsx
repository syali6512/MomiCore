import React from 'react';
import { User } from '../types';
import { PWAInstallButton, isInstalledOrNativeApp } from './PWAInstallButton';
import { Settings as SettingsIcon, Smartphone, Globe, DollarSign } from 'lucide-react';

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
          <h2 className="font-display text-xl md:text-2xl font-bold tracking-wide">Momi Root Settings</h2>
        </div>
        <div className="w-11 h-11 rounded-xl momi-surface-elevated flex items-center justify-center shrink-0">
          <SettingsIcon className="w-5 h-5 momi-gold" />
        </div>
      </div>

      {/* PWA Phone Installation */}
      <div className="momi-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <Smartphone className="w-5 h-5 momi-gold shrink-0" />
          <div className="min-w-0">
            <h3 className="font-semibold text-sm">Install Momi Root on Mobile Phone</h3>
            <p className="text-xs momi-muted">
              Add Momi Root to your phone home screen for an instant, standalone full-screen web app experience.
            </p>
          </div>
        </div>
        <PWAInstallButton />
      </div>

      {/* Web App Status & Direct Access */}
      <div className="momi-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Globe className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h3 className="font-semibold text-sm">Progressive Web Application (PWA)</h3>
            <p className="text-xs momi-muted break-words">
              Momi Root runs directly in any modern mobile or desktop browser with offline asset caching and home screen install capability.
            </p>
          </div>
        </div>

        <div className="p-4 momi-surface-elevated rounded-xl space-y-2 text-xs min-w-0">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-xs">App Display Mode</span>
            <span className="text-emerald-400 font-mono text-[11px] font-semibold">
              {runningAsApp ? 'Standalone App' : 'Browser Mode'}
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
