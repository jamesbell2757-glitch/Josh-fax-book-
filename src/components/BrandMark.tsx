import React from 'react';

export const BrandMark: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="64" height="64" rx="14" fill="#0B1120" stroke="#1E293B" strokeWidth="2" />
    {/* FVG Zone */}
    <rect x="24" y="27" width="28" height="10" rx="2.5" fill="#10B981" fillOpacity="0.22" stroke="#10B981" strokeOpacity="0.45" strokeWidth="1" />
    {/* Candle 1 */}
    <line x1="18" y1="22" x2="18" y2="48" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" />
    <rect x="14.5" y="28" width="7" height="13" rx="2" fill="#1E293B" stroke="#475569" strokeWidth="1.5" />
    {/* BOS line */}
    <line x1="14" y1="19" x2="38" y2="19" stroke="#34D399" strokeWidth="1.5" strokeLinecap="round" />
    {/* Candle 2 */}
    <line x1="32" y1="13" x2="32" y2="46" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />
    <rect x="28.5" y="19" width="7" height="21" rx="2" fill="#10B981" />
    {/* Candle 3 */}
    <line x1="46" y1="11" x2="46" y2="37" stroke="#34D399" strokeWidth="2.5" strokeLinecap="round" />
    <rect x="42.5" y="15" width="7" height="14" rx="2" fill="#34D399" />
  </svg>
);
