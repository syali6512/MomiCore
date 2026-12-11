import React from 'react';
import { BadgeCheck } from 'lucide-react';

interface VerifiedBadgeProps {
  isVerified?: boolean;
  isAdmin?: boolean;
  badgeTitle?: string;
  mode?: 'icon' | 'pill';
  className?: string;
}

export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  isVerified,
  isAdmin,
  badgeTitle,
  mode = 'icon',
  className = '',
}) => {
  if (!isVerified && !isAdmin) return null;

  const label = badgeTitle || (isAdmin ? 'Platform Master' : 'Verified Creator');

  if (mode === 'pill') {
    return (
      <span
        title={label}
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500/20 to-emerald-500/20 border border-amber-500/50 text-amber-300 text-[11px] font-bold shadow-sm ${className}`}
      >
        <BadgeCheck className="w-3.5 h-3.5 text-amber-400 fill-amber-400/20 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span
      title={label}
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
    >
      <BadgeCheck className="w-4 h-4 text-amber-400 fill-amber-400/20 drop-shadow-xs" />
    </span>
  );
};
