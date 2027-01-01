import React from 'react';

interface MomiLogoProps {
  size?: number;
  className?: string;
}

export const MomiLogo: React.FC<MomiLogoProps> = ({ size = 48, className = '' }) => {
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none rounded-full ${className}`}
      style={{
        width: size,
        height: size,
      }}
    >
      <img
        src="/logo.png"
        alt="MoMi Logo"
        width={size}
        height={size}
        draggable={false}
        className="w-full h-full object-contain rounded-full block drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]"
      />
    </span>
  );
};
