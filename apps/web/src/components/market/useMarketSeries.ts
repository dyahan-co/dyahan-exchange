import { useEffect, useRef, useState } from 'react';
import { makeCandles, type SeriesRequest, type SeriesResponse } from './marketSeries';

export function useMarketSeries(count: number, step: number, tick: number) {
  const [candles, setCandles] = useState(() => makeCandles(count, step, tick));
  const [fallback, setFallback] = useState(false);
  const worker = useRef<Worker | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (typeof Worker === 'undefined') {
      setFallback(true);
      return;
    }

    try {
      const instance = new Worker(new URL('./marketSeries.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.current = instance;
      instance.onmessage = (event: MessageEvent<SeriesResponse>) => {
        if (event.data.id === requestId.current) setCandles(event.data.candles);
      };
      instance.onerror = () => {
        instance.terminate();
        worker.current = null;
        setFallback(true);
      };
      return () => {
        instance.terminate();
        worker.current = null;
      };
    } catch {
      setFallback(true);
    }
  }, []);

  useEffect(() => {
    const id = ++requestId.current;
    if (fallback) {
      setCandles(makeCandles(count, step, tick));
    } else if (worker.current) {
      const request: SeriesRequest = { id, count, step, tick };
      worker.current.postMessage(request);
    }
  }, [count, step, tick, fallback]);

  return candles;
}
