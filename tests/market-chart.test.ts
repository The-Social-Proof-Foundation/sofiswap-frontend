import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { GET } from '../app/api/market-chart/route';
import { historyKeys } from '../hooks/useHistoryRows';
import { ohlcvBucketStartSec } from '../lib/orderbook-indexer/ohlcv';
import { mergeChartPages, needsChartHistory, fillChartGaps, pricingAsset, pricingCandles, selectChartWindow } from '../lib/trade/market-chart';
import { pricingUrlForPair, requestPricing } from '../lib/trade/pricing-request';
import { withCurrency } from '../lib/trade/orderbook-format';

const start = Date.UTC(2026, 11, 21);
const point = (minute: number, value: number) => ({
  t: start + minute * 60000, o: value, h: value + 2, l: value - 1, c: value + 1,
});
const series = { kind: 'candle', intervalSeconds: 900, points: [point(15, 11), point(0, 10), point(60, 13)] };

test('DripDrop references apply only to BTC and ETH against dollars', () => {
  assert.equal(pricingAsset('ETH', 'MyUSD'), 'ethereum');
  assert.equal(pricingAsset('BTC', 'MYUSD'), 'bitcoin');
  assert.equal(pricingAsset('MySo', 'MyUSD'), null);
  assert.equal(pricingAsset('BTC', 'ETH'), null);
});

test('30m aggregates two 15m candles, carries closes only inside gaps and keeps native volume', () => {
  const prices = pricingCandles(series, '30m');
  assert.deepEqual(prices[0], { time: start / 1000, open: 10, high: 13, low: 9, close: 12 });
  const native = [{ ...prices[0], close: 9, volume: 4 }];
  const result = selectChartWindow(native, prices, '30m');
  assert.equal(result.usePricing, true);
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[0].close, 12);
  assert.equal(result.rows[0].volume, 4);
  assert.deepEqual(result.rows[1], { time: start / 1000 + 1800, open: 12, high: 12, low: 12, close: 12, volume: 0 });
  assert.equal(result.rows[2].volume, 0);
  assert.deepEqual(selectChartWindow(native, [], '30m').rows, native);
  assert.equal(selectChartWindow(prices, prices, '30m').usePricing, false);
  assert.deepEqual(fillChartGaps([], '1m'), []);
  assert.throws(() => pricingCandles(series, '1h'));
  assert.equal(ohlcvBucketStartSec('1w', start + 86400000), start / 1000);
});

test('chart route uses the wallet endpoint and rejects unsupported assets', async () => {
  const base = 'https://example.org/api/market-chart?network=testnet&interval=30m&asset=';
  let url = '';
  const fetchMock = mock.method(globalThis, 'fetch', async (input: URL) => {
    url = String(input);
    return Response.json(series);
  });
  try {
    const response = await GET(new Request(base + 'bitcoin'));
    assert.equal(response.status, 200);
    assert.ok(url.endsWith('/token-chart/bitcoin?interval=15m'));
    assert.deepEqual(await response.json(), pricingCandles(series, '30m'));
    assert.equal((await GET(new Request(base + 'mysocial'))).status, 400);
    const older = await GET(new Request(base + 'ethereum&before=1700000000'));
    assert.equal(older.status, 200);
    assert.ok(url.endsWith('/token-chart/ethereum?interval=15m&before=1700000000'));
    assert.equal((await GET(new Request(base + 'ethereum&before=-1'))).status, 400);
    assert.equal(fetchMock.mock.callCount(), 2);
  } finally {
    fetchMock.mock.restore();
  }
});

test('history rows retain identity on reorder, including duplicate fills', () => {
  const buy = { side: 'buy' as const, size: 2 };
  const sell = { side: 'sell' as const, size: 1 };
  const previous = historyKeys([buy, buy, sell]);
  assert.equal(new Set(previous).size, 3);
  assert.deepEqual(historyKeys([sell, buy, buy]), [previous[2], previous[0], previous[1]]);
  const changed = { ...buy, size: 3 };
  assert.equal(historyKeys([changed, buy, buy, sell]).filter(key => !previous.includes(key)).length, 1);
});

test('currency formatting preserves signs and avoids dollar prefixes for token quantities', () => {
  assert.equal(withCurrency('0.0047', 'MyUSD'), '$0.0047');
  assert.equal(withCurrency('+0.01', 'MyUSD'), '+$0.01');
  assert.equal(withCurrency('—', 'MyUSD'), '—');
  assert.equal(withCurrency('1.20', 'MySo'), '1.20');
});

test('history prefetch keeps a visible window in reserve and merges rolling pages', () => {
  assert.equal(needsChartHistory(100, 150), true);
  assert.equal(needsChartHistory(200, 500), true);
  assert.equal(needsChartHistory(400, 650), false);
  const [a, b, c] = pricingCandles(series, '15m');
  const history = mergeChartPages([b, c], [a, b]);
  const refreshed = mergeChartPages(history, [{ ...c, close: 22 }]);
  assert.deepEqual(refreshed, [a, b, { ...c, close: 22 }]);
});

test('market discovery and the chart share a pending or recently completed pricing request', async () => {
  const btc = pricingUrlForPair('testnet', { base: 'BTC', quote: 'MYUSD' }, '1h')!;
  const eth = pricingUrlForPair('testnet', { base: 'ETH', quote: 'MYUSD' }, '1h')!;
  assert.equal(pricingUrlForPair('testnet', { base: 'MYSO', quote: 'MYUSD' }, '1h'), null);
  const fetchMock = mock.method(globalThis, 'fetch', async () => Response.json(pricingCandles(series, '15m')));
  try {
    const early = requestPricing(btc);
    assert.equal(requestPricing(btc), early);
    await early;
    assert.equal(requestPricing(btc), early);
    assert.equal(fetchMock.mock.callCount(), 1);
    await requestPricing(eth);
    assert.equal(fetchMock.mock.callCount(), 2);
  } finally {
    fetchMock.mock.restore();
  }
});

test('failed prefetch does not block the chart from retrying', async () => {
  const url = pricingUrlForPair('testnet', { base: 'ETH', quote: 'MYUSD' }, '4h')!;
  const fetchMock = mock.method(globalThis, 'fetch', async () => new Response(null, { status: 502 }));
  try {
    await assert.rejects(requestPricing(url));
    await assert.rejects(requestPricing(url));
    assert.equal(fetchMock.mock.callCount(), 2);
  } finally {
    fetchMock.mock.restore();
  }
});
