import { describe, expect, it, vi } from 'vitest';
import { drawMarketChart } from './drawMarketChart';
import { makeCandles } from './marketSeries';

describe('drawMarketChart', () => {
  it('draws candles and volume with the correct scale', () => {
    const context = { clearRect: vi.fn(), fillRect: vi.fn(), fillStyle: '', globalAlpha: 1 };
    drawMarketChart(
      context as unknown as CanvasRenderingContext2D,
      makeCandles(3, 0.2, 0),
      30,
      50,
      300,
      200,
    );
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 300, 200);
    expect(context.fillRect).toHaveBeenCalledTimes(10);
    expect(context.globalAlpha).toBe(1);
  });

  it('skips invalid dimensions and price ranges', () => {
    const context = { clearRect: vi.fn(), fillRect: vi.fn() };
    drawMarketChart(
      context as unknown as CanvasRenderingContext2D,
      makeCandles(1, 0.2, 0),
      40,
      40,
      100,
      100,
    );
    expect(context.fillRect).not.toHaveBeenCalled();
  });
});
