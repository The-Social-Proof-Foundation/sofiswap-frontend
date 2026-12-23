import type { UTCTimestamp } from 'lightweight-charts';
import { z } from 'zod';
import { OHLCV_INTERVAL_MS, type OhlcvInterval, type TradeCandle } from '@/lib/orderbook-indexer/ohlcv';

export function pricingAsset(base: string, quote: string) {
  if (!['MYUSD', 'USD', 'USDC', 'USDT'].includes(quote.toUpperCase())) return null;
  switch (base.toUpperCase()) {
    case 'BTC':
      return 'bitcoin';
    case 'ETH':
      return 'ethereum';
    default:
      return null;
  }
}

const price = z.number().positive().finite();
const envelope = z.object({
  kind: z.literal('candle'),
  intervalSeconds: z.number(),
  points: z.array(z.object({ t: z.number().int().positive(), o: price, h: price, l: price, c: price })),
});

// DripDrop returns milliseconds. The exchange additionally supports a 30m view.
export function pricingCandles(json: unknown, interval: OhlcvInterval): TradeCandle[] {
  const { points, intervalSeconds } = envelope.parse(json);
  const step = OHLCV_INTERVAL_MS[interval];
  const sourceStep = interval === '30m' ? step / 2 : step;
  if (intervalSeconds * 1000 !== sourceStep) throw new Error('Unexpected chart interval');
  const buckets = new Map<number, TradeCandle>();
  for (const { t, o, h, l, c } of points.sort((a, b) => a.t - b.t)) {
    // Weekly windows in the wallet start on Monday UTC.
    const origin = interval === '1w' ? 4 * 86_400_000 : 0;
    if ((t - origin) % sourceStep || h < Math.max(o, c) || l > Math.min(o, c)) continue;
    const time = ((interval === '30m' ? t - (t % step) : t) / 1000) as UTCTimestamp;
    const first = buckets.get(time);
    buckets.set(time, {
      time,
      open: first?.open ?? o,
      high: Math.max(first?.high ?? h, h),
      low: Math.min(first?.low ?? l, l),
      close: c,
    });
  }
  return [...buckets.values()];
}

// Match the wallet: only carry a close between observed candles, never before
// the first price or beyond the latest one. Bound very sparse histories.
export function fillChartGaps(rows: TradeCandle[], interval: OhlcvInterval): TradeCandle[] {
  const step = OHLCV_INTERVAL_MS[interval] / 1000;
  const result: TradeCandle[] = [];
  for (const row of rows) {
    const prev = result.at(-1);
    if (prev) {
      const distance = (Number(row.time) - Number(prev.time)) / step;
      if (!Number.isInteger(distance) || distance < 1 || result.length + distance > 10000) return rows;
      const close = prev.close;
      for (let i = 1; i < distance; i++) {
        result.push({
          time: (Number(prev.time) + i * step) as UTCTimestamp,
          open: close,
          high: close,
          low: close,
          close,
          volume: 0,
        });
      }
    }
    result.push(row);
  }
  return result;
}

export function selectChartWindow(book: TradeCandle[], pricing: TradeCandle[], interval: OhlcvInterval) {
  // The pricing backend chooses book or provider for the whole window.
  // Never splice two different price scales, or count external volume as local fills.
  const step = OHLCV_INTERVAL_MS[interval] / 1000;
  const last = Number(pricing.at(-1)?.time);
  const slots = (last - Number(pricing[0]?.time)) / step + 1;
  const local = book.filter((row) => Number(row.time) > last - slots * step && Number(row.time) <= last);
  const usePricing = pricing.length > local.length && local.length < 0.6 * slots;
  if (!usePricing) return { rows: fillChartGaps(book, interval), usePricing };
  const volume = new Map(book.map((row) => [row.time, row.volume]));
  const rows = fillChartGaps(pricing, interval).map((row) => ({ ...row, volume: volume.get(row.time) ?? 0 }));
  return { rows, usePricing };
}

// Live refreshes roll forward. Retain the earlier pages and replace overlapping timestamps.
export function mergeChartPages(previous: TradeCandle[], incoming: TradeCandle[]) {
  const candles = new Map(previous.map(row => [row.time, row]));
  for (const row of incoming) candles.set(row.time, row);
  return [...candles.values()].sort((a, b) => Number(a.time) - Number(b.time));
}

export function needsChartHistory(from: number, to: number) {
  return from < Math.max(120, Math.ceil(to - from));
}
