'use client';

import { useCallback } from 'react';
import { usePolledResource } from '@/hooks/usePolledResource';
import { getMySoJsonRpcClient } from '@/lib/myso-client';
import type { NetworkType } from '@/lib/network-utils';
import { fetchBalanceManagerCoinBalance } from '@/lib/orderbook/runtime';
import { orderbookCoinsForSdkNetwork } from '@/lib/orderbook/sdk-surface';
import { poolTickerForKey } from '@/lib/trade/trade-pool-catalog';

export function useTradeFunds(
  network: NetworkType,
  pool: string,
  owner: string | null | undefined,
  manager: string | null | undefined,
  enabled: boolean
) {
  const { base, quote } = poolTickerForKey(network, pool);
  const coins = orderbookCoinsForSdkNetwork(network);
  const baseType = coins[base]?.type;
  const quoteType = coins[quote]?.type;
  const load = useCallback(async () => {
    if (!owner) throw new Error('Sign in to view balances.');
    const client = getMySoJsonRpcClient(network);
    const assets = orderbookCoinsForSdkNetwork(network);
    const read = async (coinKey: string) => {
      const coin = assets[coinKey];
      if (!coin) return { wallet: null, trading: null };
      // A failed read must not hide the other balance or be presented as zero.
      const [wallet, trading] = await Promise.all([
        client
          .getBalance({ owner, coinType: coin.type })
          .then((result) => Number(result.totalBalance) / coin.scalar)
          .catch(() => null),
        manager
          ? fetchBalanceManagerCoinBalance({
              jsonRpcClient: client,
              network,
              simulationSender: owner,
              balanceManagerObjectId: manager,
              coinKey,
            })
              .then((result) => (result.ok ? result.balance : null))
              .catch(() => null)
          : null,
      ]);
      return { wallet, trading };
    };
    const [baseFunds, quoteFunds] = await Promise.all([read(base), read(quote)]);
    return { base: baseFunds, quote: quoteFunds };
  }, [network, owner, manager, base, quote]);
  return usePolledResource(
    enabled && owner && pool ? JSON.stringify([network, owner, manager, pool, baseType, quoteType]) : null,
    load
  );
}

export type CoinFunds = { wallet: number | null; trading: number | null };

/**
 * Wallet and trading-account balances for every coin traded on SofiSwap, each read once.
 * The trading account is one balance manager for all pools, so a coin shared by two pairs
 * (myUSD) must not be counted twice.
 */
export function useAllTradeFunds(
  network: NetworkType,
  coinKeys: string[],
  owner: string | null | undefined,
  manager: string | null | undefined,
  enabled: boolean
) {
  const keyList = coinKeys.join(',');
  const load = useCallback(async () => {
    if (!owner) throw new Error('Sign in to view balances.');
    const client = getMySoJsonRpcClient(network);
    const assets = orderbookCoinsForSdkNetwork(network);
    const entries = await Promise.all(
      keyList.split(',').filter(Boolean).map(async (coinKey): Promise<[string, CoinFunds]> => {
        const coin = assets[coinKey];
        if (!coin) return [coinKey, { wallet: null, trading: null }];
        const [wallet, trading] = await Promise.all([
          client
            .getBalance({ owner, coinType: coin.type })
            .then((result) => Number(result.totalBalance) / coin.scalar)
            .catch(() => null),
          manager
            ? fetchBalanceManagerCoinBalance({
                jsonRpcClient: client,
                network,
                simulationSender: owner,
                balanceManagerObjectId: manager,
                coinKey,
              })
                .then((result) => (result.ok ? result.balance : null))
                .catch(() => null)
            : null,
        ]);
        return [coinKey, { wallet, trading }];
      })
    );
    return Object.fromEntries(entries) as Record<string, CoinFunds>;
  }, [network, owner, manager, keyList]);
  return usePolledResource(
    enabled && owner && keyList ? JSON.stringify([network, owner, manager, keyList]) : null,
    load
  );
}
