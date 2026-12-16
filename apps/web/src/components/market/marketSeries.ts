export type Candle = { open: number; high: number; low: number; close: number; volume: number };

export type SeriesRequest = { id: number; count: number; step: number; tick: number };
export type SeriesResponse = { id: number; candles: Candle[] };

export function makeCandles(count: number, step: number, tick: number): Candle[] {
  let previous = 38.6;
  return Array.from({ length: count }, (_, index) => {
    const open = previous;
    const drift = Math.sin(index * 0.63) * step * 0.72 + Math.cos(index * 0.19) * step * 0.38;
    const pulse = index === count - 1 ? Math.sin(tick * 0.42) * 0.09 : 0;
    const close = Math.max(35.4, Math.min(44.8, open + drift + pulse));
    const wick = 0.12 + ((index * 17) % 9) / 100;
    const high = Math.max(open, close) + wick + ((index * 7) % 5) / 100;
    const low = Math.min(open, close) - wick - ((index * 11) % 4) / 100;
    const volume = 16 + ((index * 37 + Math.floor(Math.abs(drift) * 100)) % 84);
    previous = close;
    return { open, high, low, close, volume };
  });
}
