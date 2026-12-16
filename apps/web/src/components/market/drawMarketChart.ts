import type { Candle } from './marketSeries';

export function drawMarketChart(
  context: CanvasRenderingContext2D,
  candles: Candle[],
  minPrice: number,
  maxPrice: number,
  width: number,
  height: number,
) {
  context.clearRect(0, 0, width, height);
  if (!candles.length || width <= 0 || height <= 47 || maxPrice <= minPrice) return;

  const priceHeight = height - 47;
  const span = maxPrice - minPrice;
  const slot = width / candles.length;
  const bodyWidth = Math.max(2, slot * 0.58);
  const y = (price: number) => ((maxPrice - price) / span) * priceHeight;

  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(0, priceHeight + 4, width, 1);

  candles.forEach((candle, index) => {
    const x = index * slot + (slot - bodyWidth) / 2;
    const color = candle.close >= candle.open ? '#a8e65a' : '#f05a63';
    const top = y(Math.max(candle.open, candle.close));
    const bottom = y(Math.min(candle.open, candle.close));
    context.fillStyle = color;
    context.fillRect(x + bodyWidth / 2, y(candle.high), 1, y(candle.low) - y(candle.high));
    context.fillRect(x, top, bodyWidth, Math.max(2, bottom - top));
    context.globalAlpha = 0.38;
    const volumeHeight = (candle.volume / 100) * 42;
    context.fillRect(x, height - volumeHeight, bodyWidth, volumeHeight);
    context.globalAlpha = 1;
  });
}
