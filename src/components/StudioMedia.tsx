import React from 'react';
import { User as UserIcon } from 'lucide-react';
import { sanitizeMediaSrc } from '../utils/safeUrl';

interface StudioAvatarProps {
  src?: string | null;
  name?: string;
  alt?: string;
  className?: string;
  textClassName?: string;
}

export const StudioAvatar: React.FC<StudioAvatarProps> = ({
  src,
  name = '',
  alt,
  className = 'w-10 h-10 rounded-full border border-[#d89756]/75',
  textClassName = 'text-xs',
}) => {
  const cleanSrc = sanitizeMediaSrc(src || '', '');
  const trimmedName = (name || '').trim();
  const initial = trimmedName ? trimmedName.charAt(0).toUpperCase() : '';

  if (cleanSrc) {
    return (
      <img
        src={cleanSrc}
        alt={alt || trimmedName || 'Studio DP'}
        referrerPolicy="no-referrer"
        className={`${className} object-cover`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt || trimmedName || 'Empty Studio DP'}
      className={`${className} flex items-center justify-center bg-[linear-gradient(145deg,#3f0818_0%,#140b10_52%,#062c21_100%)] text-[#eeb97a] font-display font-bold select-none shrink-0`}
    >
      {initial ? (
        <span className={textClassName}>{initial}</span>
      ) : (
        <UserIcon className="w-1/2 h-1/2 opacity-80" />
      )}
    </div>
  );
};

interface StudioCoverProps {
  src?: string | null;
  alt?: string;
  className?: string;
  children?: React.ReactNode;
}

export const StudioCover: React.FC<StudioCoverProps> = ({
  src,
  alt = 'Studio Cover',
  className = 'w-full h-32',
  children,
}) => {
  const cleanSrc = sanitizeMediaSrc(src || '', '');

  return (
    <div
      className={`${className} relative overflow-hidden bg-[linear-gradient(145deg,#43081a_0%,#1a0910_48%,#052b20_100%)]`}
    >
      {cleanSrc ? (
        <img
          src={cleanSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <div
          aria-label={alt}
          className="w-full h-full bg-[radial-gradient(circle_at_25%_20%,rgba(216,151,86,0.14),transparent_55%),radial-gradient(circle_at_80%_80%,rgba(16,120,88,0.22),transparent_60%)]"
        />
      )}
      {children}
    </div>
  );
};
