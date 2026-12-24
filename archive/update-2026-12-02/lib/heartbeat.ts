'use client';

import { createBrowserClient } from '@supabase/ssr';

/**
 * Study-time tracker.
 *
 * Pings record_heartbeat() while the class tab is actually in front of the
 * user. Pauses on blur, on tab hide, and after a stretch with no input, so an
 * idle tab left open overnight does not count as study time — which is the
 * whole reason the server treats a timer alone as insufficient evidence.
 */
export type HeartbeatHandle = { stop: () => void };

export function startHeartbeat(
  sessionId: string,
  { intervalMs = 15_000, idleAfterMs = 120_000 } = {},
): HeartbeatHandle {
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { db: { schema: 'public' } },
  );

  let lastInput = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const markInput = () => { lastInput = Date.now(); };
  const events = ['mousemove', 'keydown', 'pointerdown', 'wheel', 'touchstart'] as const;
  events.forEach((e) => window.addEventListener(e, markInput, { passive: true }));

  const active = () =>
    document.visibilityState === 'visible' &&
    document.hasFocus() &&
    Date.now() - lastInput < idleAfterMs;

  const beat = async () => {
    if (stopped || !active()) return;
    const seconds = Math.round(intervalMs / 1000);
    const { error } = await supabase.rpc('record_heartbeat', {
      p_session: sessionId,
      p_seconds: seconds,
    });
    // a failed beat is not worth interrupting a class over; the next one retries
    if (error && process.env.NODE_ENV === 'development') console.warn('heartbeat', error.message);
  };

  timer = setInterval(beat, intervalMs);
  void beat();

  return {
    stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, markInput));
    },
  };
}

/** React hook form. */
export function useHeartbeat(sessionId: string | null) {
  if (typeof window === 'undefined') return;
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { useEffect } = require('react') as typeof import('react');
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (!sessionId) return;
    const h = startHeartbeat(sessionId);
    return () => h.stop();
  }, [sessionId]);
}
