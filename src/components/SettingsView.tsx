import React from 'react';
import { User } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { Settings as SettingsIcon, Smartphone } from 'lucide-react';

interface SettingsViewProps {
  currentUser: User | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ currentUser }) => {
  return (
    <div className="w-full max-w-3xl mx-auto px-4 pb-24 pt-4 text-white space-y-6">
      <div className="flex items-center gap-3 mb-6">
        <SettingsIcon className="w-6 h-6 text-[#FF2442]" />
        <h2 className="text-xl font-black">Momi App Settings</h2>
      </div>

      {/* PWA Install Section */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <Smartphone className="w-5 h-5 text-[#FF2442]" />
          <div>
            <h3 className="font-bold text-sm">Install Momi App on Device</h3>
            <p className="text-xs text-zinc-400">Add Momi to your home screen for lightning-fast native experience.</p>
          </div>
        </div>
        <PWAInstallButton />
      </div>

      {/* Account Settings */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-4">
        <h3 className="font-bold text-sm text-zinc-400 uppercase tracking-wider">Account & Privacy</h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-800 rounded-2xl">
            <span className="text-xs font-medium">Username</span>
            <span className="text-xs text-zinc-400">{currentUser ? `@${currentUser.username}` : 'Not signed in'}</span>
          </div>
          <div className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-800 rounded-2xl">
            <span className="text-xs font-medium">Account Role</span>
            <span className="text-xs text-[#FF2442] font-bold">
              {currentUser ? (currentUser.isAdmin ? 'Administrator' : 'Creator') : 'Guest'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
