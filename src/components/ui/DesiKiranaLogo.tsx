'use client';

import React from 'react';

interface DesiKiranaLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export const DesiKiranaLogo: React.FC<DesiKiranaLogoProps> = ({
  variant = 'light',
  compact = false,
}) => {
  const desiColor = variant === 'light' ? 'text-white' : 'text-[#174D24]';
  const subColor = variant === 'light' ? 'text-emerald-100/90' : 'text-slate-600';

  return (
    <div className="inline-flex items-center gap-2 select-none">
      {/* Gold Shopping Cart + Leaf Icon */}
      <div className="relative flex items-center justify-center shrink-0">
        <svg
          width={compact ? 28 : 34}
          height={compact ? 28 : 34}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Cart body */}
          <path
            d="M4 7H8.5L11.8 22.5C12.1 23.9 13.3 24.9 14.7 24.9H27.2C28.5 24.9 29.7 24 30 22.7L32.4 12.5H10.2"
            stroke="#FACC15"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Wheels */}
          <circle cx="14.5" cy="29.5" r="2.3" fill="#FACC15" />
          <circle cx="26.5" cy="29.5" r="2.3" fill="#FACC15" />
          {/* Fresh green/gold accent lines inside cart */}
          <path
            d="M15.5 16.5H26.5"
            stroke="#FDE047"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M16.5 20.5H24.5"
            stroke="#86EFAC"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Wordmark & Tagline */}
      <div className="leading-none">
        <div
          className={`${
            compact ? 'text-lg' : 'text-xl sm:text-2xl'
          } font-black tracking-tight leading-none`}
        >
          <span className={desiColor}>Desi</span>{' '}
          <span className="text-[#FACC15]">Kirana</span>
        </div>
        {!compact && (
          <div
            className={`text-[10px] sm:text-[11px] font-medium tracking-wide mt-0.5 ${subColor}`}
          >
            Har Ghar Ki Dukaan
          </div>
        )}
      </div>
    </div>
  );
};
