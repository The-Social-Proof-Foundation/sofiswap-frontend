import type { OrderbookRuntimeNetwork } from '@/lib/orderbook/config';
import { envOrderbookTreasury, setDiscoveredOrderbookTreasury } from '@/lib/orderbook/sdk-surface';
import type { NetworkType } from '@/lib/network-utils';
import { resolveSptChainConfig } from '@/lib/spt/chain-config';

/**
 * Point the orderbook SDK at the chain's current ecosystem treasury before building an order or
 * swap. Orders pass it as the fee recipient; the SDK's own testnet id no longer exists on chain.
 * Read from GraphQL like the Social Proof Token flows, and cached there.
 */
export async function ensureOrderbookEcosystemTreasury(network: NetworkType, obNet: OrderbookRuntimeNetwork): Promise<void> {
  if (envOrderbookTreasury(obNet)) return;
  const { ecosystemTreasuryId } = await resolveSptChainConfig(network);
  setDiscoveredOrderbookTreasury(obNet, ecosystemTreasuryId);
}
