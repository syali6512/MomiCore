import React, { useId } from 'react';

interface MomiLogoProps {
  size?: number;
  className?: string;
}

export const MomiLogo: React.FC<MomiLogoProps> = ({ size = 48, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `mc_bg_${uid}`;
  const goldId = `mc_gold_${uid}`;
  const rimId = `mc_rim_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="MomiCore Logo"
      className={`shrink-0 select-none ${className}`}
      style={{
        filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.45))',
      }}
    >
      <defs>
        {/* Top 2 Maroon -> Bottom 3 Emerald */}
        <linearGradient id={bgId} x1="20" y1="0" x2="100" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#720f28" />
          <stop offset="38%" stopColor="#460818" />
          <stop offset="62%" stopColor="#083d2e" />
          <stop offset="100%" stopColor="#04251c" />
        </linearGradient>

        {/* Sculpted Copper Gold Metallic */}
        <linearGradient id={goldId} x1="22" y1="18" x2="98" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fae0b5" />
          <stop offset="35%" stopColor="#e5aa68" />
          <stop offset="70%" stopColor="#c17837" />
          <stop offset="100%" stopColor="#f0bd80" />
        </linearGradient>

        {/* Thin Raised Copper Gold Edge */}
        <linearGradient id={rimId} x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f7d49c" />
          <stop offset="50%" stopColor="#b56b2e" />
          <stop offset="100%" stopColor="#f1c283" />
        </linearGradient>
      </defs>

      {/* Rounded Square Badge */}
      <rect x="3" y="3" width="114" height="114" rx="26" fill={`url(#${bgId})`} stroke={`url(#${rimId})`} strokeWidth="2.5" />

      {/* Subtle Geometric Copper Facets */}
      <g stroke="#e6ab6b" strokeOpacity="0.22" strokeWidth="0.9">
        <line x1="6" y1="34" x2="114" y2="34" />
        <line x1="6" y1="84" x2="114" y2="84" />
        <line x1="36" y1="6" x2="36" y2="114" />
        <line x1="84" y1="6" x2="84" y2="114" />
        <line x1="12" y1="98" x2="98" y2="12" />
        <line x1="24" y1="114" x2="114" y2="44" />
      </g>

      {/* Inner Highlight */}
      <rect
        x="6.5"
        y="6.5"
        width="107"
        height="107"
        rx="23"
        stroke="rgba(255, 240, 214, 0.16)"
        strokeWidth="1"
      />

      {/* Sculpted Serif MC Monogram */}
      <text
        x="60"
        y="74"
        textAnchor="middle"
        fill={`url(#${goldId})`}
        fontFamily="Cinzel, Georgia, serif"
        fontWeight="800"
        fontSize="50"
        letterSpacing="-1.5"
      >
        MC
      </text>

      {/* Graceful Copper Gold Wave (No Gem) */}
      <path
        d="M18 93 C40 79, 58 84, 72 91 C84 97, 94 97, 103 88 C92 94, 81 92, 68 85 C53 77, 36 77, 18 93 Z"
        fill={`url(#${goldId})`}
      />
    </svg>
  );
};
