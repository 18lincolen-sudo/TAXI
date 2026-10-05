import React from 'react';

type TaxiLoadingScreenProps = {
  label?: string;
  theme?: 'light' | 'dark';
  dir?: 'ltr' | 'rtl';
  vibrant?: boolean;
  detail?: string;
};

/** Lightweight route fallback. The taxi advances quickly, then waits near completion. */
export const TaxiLoadingScreen: React.FC<TaxiLoadingScreenProps> = ({
  label = 'Loading...',
  theme = 'light',
  dir = 'rtl',
  vibrant = false,
  detail,
}) => (
  <div
    className={`taxi-loading-screen taxi-loading-${theme}${vibrant ? ' taxi-loading-vibrant' : ''}`}
    role="status"
    aria-live="polite"
    aria-label={label}
    dir={dir}
  >
    <div className="taxi-loading-content">
      <div className="taxi-progress-track" aria-hidden="true">
        <div className="taxi-progress-fill" />
        <svg className="taxi-progress-car" viewBox="0 0 56 38" focusable="false">
          <rect x="22" y="2" width="15" height="8" rx="2" fill="#FACC15" />
          <text x="29.5" y="8" textAnchor="middle" fontSize="4.5" fontWeight="800" fill="#172033">TAXI</text>
          <path d="M9 17.5 14 11h27l7 7 4 2v10H7V21z" fill="#FACC15" stroke="#D49B00" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="m16 13-3.5 5h11v-5zm10 0v5h17l-5-5z" fill="#1E293B" />
          <path d="M7.5 22h4M49 22h3" stroke="#FFF7CC" strokeWidth="2" strokeLinecap="round" />
          <circle cx="16" cy="30" r="4.5" fill="#172033" />
          <circle cx="16" cy="30" r="1.8" fill="#CBD5E1" />
          <circle cx="43" cy="30" r="4.5" fill="#172033" />
          <circle cx="43" cy="30" r="1.8" fill="#CBD5E1" />
        </svg>
      </div>
      <div className="taxi-loading-copy">
        <p className="taxi-loading-label">{label}</p>
        {detail && <p className="taxi-loading-detail">{detail}</p>}
      </div>
    </div>
  </div>
);
