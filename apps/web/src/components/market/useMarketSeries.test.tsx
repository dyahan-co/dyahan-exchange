import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeCandles, type SeriesRequest } from './marketSeries';
import { useMarketSeries } from './useMarketSeries';

class TestWorker {
  static instances: TestWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage = vi.fn<(request: SeriesRequest) => void>();
  terminate = vi.fn();

  constructor() {
    TestWorker.instances.push(this);
  }

  respond(request: SeriesRequest) {
    this.onmessage?.(
      new MessageEvent('message', {
        data: { id: request.id, candles: makeCandles(request.count, request.step, request.tick) },
      }),
    );
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  TestWorker.instances = [];
});

describe('useMarketSeries', () => {
  it('uses the worker and ignores stale responses', () => {
    vi.stubGlobal('Worker', TestWorker);
    const { result, rerender, unmount } = renderHook(
      ({ count, tick }) => useMarketSeries(count, 0.4, tick),
      { initialProps: { count: 24, tick: 0 } },
    );
    const worker = TestWorker.instances[0];
    const first = worker.postMessage.mock.calls[0][0];
    rerender({ count: 36, tick: 1 });
    const second = worker.postMessage.mock.calls[1][0];

    act(() => worker.respond(first));
    expect(result.current).toHaveLength(24);
    act(() => worker.respond(second));
    expect(result.current).toEqual(makeCandles(36, 0.4, 1));
    unmount();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('continues locally when the worker fails', () => {
    vi.stubGlobal('Worker', TestWorker);
    const { result, rerender } = renderHook(({ tick }) => useMarketSeries(24, 0.4, tick), {
      initialProps: { tick: 0 },
    });
    const worker = TestWorker.instances[0];
    act(() => worker.onerror?.());
    rerender({ tick: 2 });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(result.current).toEqual(makeCandles(24, 0.4, 2));
  });

  it('works when workers are unavailable', () => {
    vi.stubGlobal('Worker', undefined);
    const { result } = renderHook(() => useMarketSeries(12, 0.2, 0));
    expect(result.current).toEqual(makeCandles(12, 0.2, 0));
  });
});
