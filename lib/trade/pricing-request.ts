import type { NetworkType } from '@/lib/network-utils';
import type { OhlcvInterval, TradeCandle } from '@/lib/orderbook-indexer/ohlcv';
import { pricingAsset } from './market-chart';

export function pricingUrlForPair(
  network: NetworkType,
  pair: { base: string; quote: string },
  interval: OhlcvInterval
) {
  const asset = pricingAsset(pair.base, pair.quote);
  return asset ? `/api/market-chart?network=${network}&asset=${asset}&interval=${interval}` : null;
}

export async function fetchPricingPage(url: string, signal: AbortSignal): Promise<TradeCandle[]> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Pricing history unavailable');
  return response.json();
}

// Only the latest page is shared. Scrollback has a separate cancellation lifecycle.
const latest = new Map<string, { expires: number; request: Promise<TradeCandle[]> }>();

export function requestPricing(url: string): Promise<TradeCandle[]> {
  const cached = latest.get(url);
  if (cached && cached.expires > Date.now()) return cached.request;
  const entry = { expires: Infinity, request: fetchPricingPage(url, AbortSignal.timeout(18000)) };
  latest.set(url, entry);
  entry.request.then(
    rows => {
      if (rows.length) entry.expires = Date.now() + 15000;
      else latest.delete(url);
    },
    () => latest.delete(url)
  );
  return entry.request;
}
