import type { CoinMap, PoolMap } from '@socialproof/orderbook';
import type { NetworkType } from '@/lib/network-utils';

export type DiscoveredOrderbookMarkets = { coins: CoinMap; pools: PoolMap };
const markets = new Map<NetworkType, DiscoveredOrderbookMarkets>();
const revisions = new Map<NetworkType, number>();

export function getDiscoveredOrderbookMarkets(network: NetworkType) { return markets.get(network); }
export function orderbookMarketRevision(network: NetworkType) { return revisions.get(network) ?? 0; }
export function setDiscoveredOrderbookMarkets(network: NetworkType, value: DiscoveredOrderbookMarkets) {
  if (JSON.stringify(markets.get(network)) === JSON.stringify(value)) return;
  markets.set(network, value);
  revisions.set(network, orderbookMarketRevision(network) + 1);
}

/** Union indexer / GraphQL snapshots so BTC, ETH, MYSO, and later markets stay in one map. */
export function mergeDiscoveredOrderbookMarkets(
  network: NetworkType,
  incoming: DiscoveredOrderbookMarkets
) {
  const prev = markets.get(network);
  if (!prev) {
    setDiscoveredOrderbookMarkets(network, incoming);
    return;
  }
  setDiscoveredOrderbookMarkets(network, {
    coins: { ...prev.coins, ...incoming.coins },
    pools: withoutDuplicatePools({ ...prev.pools, ...incoming.pools }),
  });
}

/**
 * GraphQL names a second pool of the same pair `MYSO_MYUSD-<address>`. When the indexer then
 * points the plain `MYSO_MYUSD` at that same pool, one pool shows up twice in every picker.
 * Keep one key per pool address, preferring the plain (shortest) name.
 */
function withoutDuplicatePools(pools: PoolMap): PoolMap {
  const byAddress = new Map<string, string>();
  for (const key of Object.keys(pools).sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    const address = pools[key].address.toLowerCase();
    if (!byAddress.has(address)) byAddress.set(address, key);
  }
  const kept = new Set(byAddress.values());
  return Object.fromEntries(Object.entries(pools).filter(([key]) => kept.has(key)));
}
