import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';

type Result<T> = { key: string; data: T | null; error: unknown };

export function lostReadAccess(error: unknown) {
  return axios.isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0);
}

/** Una lectura en vuelo por recurso. Los errores temporales conservan la última respuesta. */
export function useRefreshResource<T>(key: string | null, read: (signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<Result<T> | null>(null);
  const inFlight = useRef<{ key: string; controller: AbortController; promise: Promise<T | null> } | null>(null);

  const refresh = useCallback((replace = false): Promise<T | null> => {
    if (key === null) return Promise.resolve(null);
    const existing = inFlight.current;
    if (existing?.key === key && !replace) return existing.promise;
    existing?.controller.abort();
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && inFlight.current?.controller === controller;
    const promise = Promise.resolve().then(async () => {
      if (!current()) return null;
      try {
        const data = await read(controller.signal);
        if (!current()) return null;
        setResult({ key, data, error: null });
        return data;
      } catch (error) {
        if (current()) setResult((previous) => ({
          key,
          data: previous?.key === key && !lostReadAccess(error) ? previous.data : null,
          error,
        }));
        return null;
      } finally {
        if (current()) inFlight.current = null;
      }
    });
    inFlight.current = { key, controller, promise };
    return promise;
  }, [key, read]);

  useEffect(() => {
    void refresh();
    return () => {
      if (inFlight.current?.key !== key) return;
      inFlight.current?.controller.abort();
      inFlight.current = null;
    };
  }, [key, refresh]);

  return {
    data: key !== null && result?.key === key ? result.data : null,
    error: key !== null && result?.key === key ? result.error : null,
    refresh,
  };
}
