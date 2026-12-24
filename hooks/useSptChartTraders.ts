'use client';

import { useEffect, useMemo, useState } from 'react';

import { getMySoGraphQLClient } from '@/lib/myso-graphql-client';
import type { NetworkType } from '@/lib/network-utils';

export type ChartTrader = { address: string; name: string; photo: string | null; isViewer: boolean };

type ProfileRow = { displayName: string | null; username: string | null; profilePhoto: string | null } | null;

/** Two lookups per wallet, so keep each request small. */
const BATCH = 15;
const ADDRESS_RE = /^0x[0-9a-f]{1,64}$/;

async function fetchBatch(network: NetworkType, viewer: string, wallets: string[]): Promise<ChartTrader[]> {
  const fields = wallets.map(
    (wallet, i) => `
      p${i}: profile(address: "${wallet}") { displayName username profilePhoto }
      ${wallet === viewer ? '' : `f${i}: socialGraphFollowing(follower: "${viewer}", following: "${wallet}")`}`
  );
  const result = await getMySoGraphQLClient(network).query<Record<string, ProfileRow | boolean>>({
    query: `query SofiSwapChartTraders {${fields.join('')}\n}`,
    variables: {},
  });
  return wallets.flatMap((wallet, i) => {
    const isViewer = wallet === viewer;
    if (!isViewer && result.data?.[`f${i}`] !== true) return [];
    const profile = (result.data?.[`p${i}`] ?? null) as ProfileRow;
    return [{
      address: wallet,
      name: isViewer ? 'You' : profile?.displayName?.trim() || profile?.username?.trim() || `${wallet.slice(0, 6)}…${wallet.slice(-4)}`,
      photo: profile?.profilePhoto?.trim() || null,
      isViewer,
    }];
  });
}

/** Of the wallets that traded, the signed-in user and the people they follow, keyed by address. */
export function useSptChartTraders(
  network: NetworkType,
  viewerAddress: string | null | undefined,
  addresses: readonly string[]
): ReadonlyMap<string, ChartTrader> {
  const viewer = viewerAddress?.trim().toLowerCase() ?? '';
  const walletKey = useMemo(
    () => [...new Set(addresses.map((a) => a.trim().toLowerCase()))].filter((a) => ADDRESS_RE.test(a)).sort().join(','),
    [addresses]
  );
  const [traders, setTraders] = useState<ReadonlyMap<string, ChartTrader>>(new Map());

  useEffect(() => {
    setTraders(new Map());
    if (!ADDRESS_RE.test(viewer) || !walletKey) return;
    let cancelled = false;
    const wallets = walletKey.split(',');
    const batches: string[][] = [];
    for (let i = 0; i < wallets.length; i += BATCH) batches.push(wallets.slice(i, i + BATCH));
    // The avatars are an extra: a failed batch just leaves its people off the chart.
    void Promise.all(batches.map((b) => fetchBatch(network, viewer, b).catch(() => []))).then((rows) => {
      if (!cancelled) setTraders(new Map(rows.flat().map((t) => [t.address, t])));
    });
    return () => {
      cancelled = true;
    };
  }, [network, viewer, walletKey]);

  return traders;
}
