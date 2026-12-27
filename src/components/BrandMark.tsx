import React from 'react';

interface BrandMarkProps {
  className?: string;
  variant?: 'default' | 'gold';
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  className = 'w-5 h-5',
  variant = 'default',
}) => {
  if (variant === 'gold') {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="meridianGoldGrad" x1="3" y1="3" x2="29" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE08D" />
            <stop offset="50%" stopColor="#E5A91A" />
            <stop offset="100%" stopColor="#B87A00" />
          </linearGradient>
        </defs>
        <circle
          cx="16"
          cy="16"
          r="13"
          stroke="url(#meridianGoldGrad)"
          strokeWidth="3.2"
        />
        <line x1="11" y1="10.5" x2="11" y2="21.5" stroke="#B87A00" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="9.3" y="13" width="3.4" height="5.5" rx="0.8" fill="#15803D" />
        <line x1="16" y1="9" x2="16" y2="23" stroke="#B87A00" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="14.3" y="11" width="3.4" height="8" rx="0.8" fill="url(#meridianGoldGrad)" />
        <line x1="21" y1="11" x2="21" y2="21" stroke="#B87A00" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="19.3" y="14" width="3.4" height="4.5" rx="0.8" fill="#DC2626" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2.5"
        y="2.5"
        width="19"
        height="19"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.6"
        opacity="0.28"
      />
      <line x1="7.5" y1="6.5" x2="7.5" y2="17.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="6" y="9" width="3" height="5.5" rx="0.75" fill="var(--bullish)" />
      <line x1="12" y1="5.5" x2="12" y2="18.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="10.5" y="7.5" width="3" height="7" rx="0.75" fill="var(--accent-primary)" />
      <line x1="16.5" y1="7" x2="16.5" y2="16.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="15" y="10" width="3" height="4.5" rx="0.75" fill="var(--bearish)" />
    </svg>
  );
};
