'use client';

import { useTheme } from '../providers/ThemeProvider';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { mode, toggle } = useTheme();
  const dark = mode === 'dark';

  return (
    <button
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title="Day / night"
      className={`icon-btn mode-btn ${className}`}
    >
      <svg className="m-moon" viewBox="0 0 20 20" width="18" height="18" fill="none"
           stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 11.6A6.5 6.5 0 018.4 4a6.8 6.8 0 103.2 12.8 6.8 6.8 0 004.4-5.2z" />
      </svg>
      <svg className="m-sun" viewBox="0 0 20 20" width="18" height="18" fill="none"
           stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="10" cy="10" r="3.6" />
        <path d="M10 2.2v2M10 15.8v2M17.8 10h-2M4.2 10h-2M15.5 4.5l-1.4 1.4M5.9 14.1l-1.4 1.4M15.5 15.5l-1.4-1.4M5.9 5.9L4.5 4.5" />
      </svg>
    </button>
  );
}
