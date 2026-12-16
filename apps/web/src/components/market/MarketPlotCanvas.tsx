import { useEffect, useRef } from 'react';
import { drawMarketChart } from './drawMarketChart';
import type { Candle } from './marketSeries';

type Props = {
  candles: Candle[];
  minPrice: number;
  maxPrice: number;
  range: string;
  onSelect: (index: number | null) => void;
};

export function MarketPlotCanvas({ candles, minPrice, maxPrice, range, onSelect }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const selected = useRef<number | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;

    const draw = () => {
      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const context = canvas.getContext('2d');
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawMarketChart(context, candles, minPrice, maxPrice, width, height);
    };

    draw();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw);
    observer?.observe(canvas);
    window.addEventListener('resize', draw);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', draw);
    };
  }, [candles, minPrice, maxPrice]);

  return (
    <canvas
      ref={ref}
      className="market-canvas"
      aria-label={`Демо-график КУМ за ${range}`}
      tabIndex={0}
      onMouseMove={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (!bounds.width) return;
        const index = Math.floor(((event.clientX - bounds.left) / bounds.width) * candles.length);
        selected.current = Math.max(0, Math.min(candles.length - 1, index));
        onSelect(selected.current);
      }}
      onMouseLeave={() => {
        selected.current = null;
        onSelect(null);
      }}
      onBlur={() => {
        selected.current = null;
        onSelect(null);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Escape')
          return;
        event.preventDefault();
        if (event.key === 'Escape') {
          selected.current = null;
          onSelect(null);
          return;
        }
        const current = selected.current ?? -1;
        const next = Math.max(
          0,
          Math.min(candles.length - 1, current + (event.key === 'ArrowRight' ? 1 : -1)),
        );
        selected.current = next;
        onSelect(next);
      }}
    />
  );
}
