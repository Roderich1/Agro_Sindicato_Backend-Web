import { useEffect } from 'react';

export const VISIBLE_REFRESH_MS = 60_000;
const EVENT_GAP_MS = 2_000;

/** Revalida una vista activa al pasar a primer plano, volver la red y una vez por minuto. */
export function useVisibleRefresh(refresh: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let lastStarted = Number.NEGATIVE_INFINITY;
    let timer: ReturnType<typeof window.setInterval> | undefined;
    const ready = () => document.visibilityState !== 'hidden' && navigator.onLine !== false;
    const tick = () => {
      const now = Date.now();
      if (!ready() || now - lastStarted < EVENT_GAP_MS) return;
      lastStarted = now;
      refresh();
    };
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      if (ready() && timer === undefined) timer = window.setInterval(tick, VISIBLE_REFRESH_MS);
    };
    const activation = () => {
      if (!ready()) {
        stop();
        return;
      }
      tick();
      start();
    };
    const offline = () => {
      lastStarted = Number.NEGATIVE_INFINITY;
      stop();
    };
    start();
    window.addEventListener('focus', activation);
    window.addEventListener('online', activation);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', activation);
    return () => {
      stop();
      window.removeEventListener('focus', activation);
      window.removeEventListener('online', activation);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', activation);
    };
  }, [enabled, refresh]);
}
