'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';

type Mode = 'light' | 'dark';
type Ctx = { mode: Mode; toggle: () => void; setMode: (m: Mode) => void; followSystem: () => void };

const ThemeCtx = createContext<Ctx>({
  mode: 'light', toggle: () => {}, setMode: () => {}, followSystem: () => {},
});
export const useTheme = () => useContext(ThemeCtx);

export const THEME_KEY = 'am-mode';

/**
 * Paste this into <head> (see app/layout.tsx) so the page paints in the right
 * mode on the very first frame. Without it you get a white flash before React
 * hydrates, which is the thing people actually notice about dark mode.
 */
export const themeScript = `(function(){try{
var m=localStorage.getItem('${THEME_KEY}');
if(!m)m=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
document.documentElement.setAttribute('data-mode',m);
}catch(e){}})();`;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<Mode>('light');

  useEffect(() => {
    const el = document.documentElement;
    setModeState((el.getAttribute('data-mode') as Mode) ?? 'light');

    // follow the OS only while the user has not made a choice
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      if (localStorage.getItem(THEME_KEY)) return;
      const next: Mode = e.matches ? 'dark' : 'light';
      el.setAttribute('data-mode', next);
      setModeState(next);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setMode = useCallback((m: Mode) => {
    document.documentElement.setAttribute('data-mode', m);
    try { localStorage.setItem(THEME_KEY, m); } catch {}
    setModeState(m);
  }, []);

  const toggle = useCallback(() => setMode(mode === 'dark' ? 'light' : 'dark'), [mode, setMode]);

  const followSystem = useCallback(() => {
    try { localStorage.removeItem(THEME_KEY); } catch {}
    const m: Mode = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-mode', m);
    setModeState(m);
  }, []);

  return (
    <ThemeCtx.Provider value={{ mode, toggle, setMode, followSystem }}>
      {children}
    </ThemeCtx.Provider>
  );
}
