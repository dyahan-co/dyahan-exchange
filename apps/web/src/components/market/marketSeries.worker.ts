import { makeCandles, type SeriesRequest, type SeriesResponse } from './marketSeries';

self.onmessage = (event: MessageEvent<SeriesRequest>) => {
  const { id, count, step, tick } = event.data;
  const response: SeriesResponse = { id, candles: makeCandles(count, step, tick) };
  self.postMessage(response);
};
