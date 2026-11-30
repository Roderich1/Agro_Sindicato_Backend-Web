import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useRefreshResource } from './use-refresh-resource';
import { useVisibleRefresh, VISIBLE_REFRESH_MS } from './use-visible-refresh';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('consulta en primer plano por intervalo, foco y reconexión; pausa oculta y sin internet', () => {
  vi.useFakeTimers();
  const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const refresh = vi.fn();
  const view = renderHook(() => useVisibleRefresh(refresh));
  act(() => vi.advanceTimersByTime(VISIBLE_REFRESH_MS));
  expect(refresh).toHaveBeenCalledTimes(1);
  visible.mockReturnValue('hidden');
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  act(() => vi.advanceTimersByTime(2 * VISIBLE_REFRESH_MS));
  expect(refresh).toHaveBeenCalledTimes(1);
  visible.mockReturnValue('visible');
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  expect(refresh).toHaveBeenCalledTimes(2);
  online.mockReturnValue(false);
  act(() => window.dispatchEvent(new Event('offline')));
  act(() => vi.advanceTimersByTime(100));
  expect(refresh).toHaveBeenCalledTimes(2);
  online.mockReturnValue(true);
  act(() => window.dispatchEvent(new Event('online')));
  expect(refresh).toHaveBeenCalledTimes(3);
  view.unmount();
  act(() => vi.advanceTimersByTime(VISIBLE_REFRESH_MS));
  expect(refresh).toHaveBeenCalledTimes(3);
});

it('deduplica lecturas y descarta una respuesta tardía de otra campaña', async () => {
  let finishOld: (value: string) => void = () => {};
  const old = vi.fn(() => new Promise<string>((resolve) => { finishOld = resolve; }));
  const next = vi.fn(async () => 'nueva');
  const view = renderHook(({ key, read }) => useRefreshResource(key, read), { initialProps: { key: 'A', read: old } });
  await act(async () => { void view.result.current.refresh(); void view.result.current.refresh(); });
  expect(old).toHaveBeenCalledTimes(1);
  view.rerender({ key: 'B', read: next });
  await act(async () => { await view.result.current.refresh(); finishOld('vieja'); });
  expect(next).toHaveBeenCalledTimes(1);
  expect(view.result.current.data).toBe('nueva');
});
