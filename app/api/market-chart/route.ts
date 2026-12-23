import { z } from 'zod';
import { OHLCV_INTERVALS } from '@/lib/orderbook-indexer/ohlcv';
import { pricingCandles } from '@/lib/trade/market-chart';

const query = z.object({
  asset: z.enum(['bitcoin', 'ethereum']),
  interval: z.enum(OHLCV_INTERVALS),
  before: z.coerce.number().int().positive().refine(time => time * 1000 < Date.now()).optional(),
  network: z.enum(['testnet', 'localnet', 'mainnet']),
});

export async function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: 'Invalid chart request' }, { status: 400 });
  const { asset, interval, network, before } = parsed.data;
  // The service can include local book prices. Keep mainnet isolated from testnet.
  const base =
    network === 'mainnet'
      ? process.env.DRIPDROP_MAINNET_API_URL
      : process.env.DRIPDROP_TESTNET_API_URL || 'https://api.testnet.dripdrop.social';
  if (!base) return Response.json([], { status: 200 });
  try {
    const url = new URL('/token-chart/' + asset, base);
    url.searchParams.set('interval', interval === '30m' ? '15m' : interval);
    if (before) url.searchParams.set('before', String(before));
    const response = await fetch(url, { next: { revalidate: 30 }, signal: AbortSignal.timeout(15000) });
    if (response.ok) {
      const candles = pricingCandles(await response.json(), interval);
      return Response.json(candles, { headers: { 'Cache-Control': 'public, max-age=15, s-maxage=30' } });
    }
  } catch {
    // The chart remains usable with the exchange's own candles.
  }
  return Response.json({ error: 'Pricing history unavailable' }, { status: 502 });
}
