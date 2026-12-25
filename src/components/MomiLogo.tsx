import React from 'react';

interface MomiLogoProps {
  size?: number;
  className?: string;
}

export const MomiLogo: React.FC<MomiLogoProps> = ({ size = 48, className = '' }) => {
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{
        width: size,
        height: size,
      }}
    >
      <img
        src="/logo.png"
        alt="MomiCore Logo"
        width={size}
        height={size}
        draggable={false}
        className="w-full h-full object-contain block dark:hidden drop-shadow-[0_2px_6px_rgba(30,27,24,0.18)]"
      />
      <img
        src="/logo-dark.png"
        alt="MomiCore Logo"
        width={size}
        height={size}
        draggable={false}
        className="w-full h-full object-contain hidden dark:block drop-shadow-[0_3px_10px_rgba(0,0,0,0.48)]"
      />
    </span>
  );
};
