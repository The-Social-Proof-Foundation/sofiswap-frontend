'use client';

import { useEffect, useState } from 'react';

import type { NetworkType } from '@/lib/network-utils';
import { fetchPoolTransactions, matchReservationTransaction } from '@/lib/spt/reservation-transactions';

/** Transaction digests for reservation rows, keyed by row id. Rows without a match are left out. */
export function useReservationTransactions(
  network: NetworkType,
  poolId: string | null,
  rows: ReadonlyArray<{ id: string; address?: string; time: string }>
): ReadonlyMap<string, string> {
  const [digests, setDigests] = useState<ReadonlyMap<string, string>>(new Map());

  useEffect(() => {
    if (!poolId || rows.length === 0) return;
    let cancelled = false;
    void fetchPoolTransactions(network, poolId, rows.flatMap((row) => row.address ?? []))
      .then((byWallet) => {
        if (cancelled) return;
        const next = new Map<string, string>();
        for (const row of rows) {
          const digest = matchReservationTransaction(byWallet.get(row.address?.toLowerCase() ?? '') ?? [], Date.parse(row.time));
          if (digest) next.set(row.id, digest);
        }
        setDigests(next);
      })
      .catch((error) => console.warn('Could not find the reservation transactions.', error));
    return () => {
      cancelled = true;
    };
  }, [network, poolId, rows]);

  return digests;
}
