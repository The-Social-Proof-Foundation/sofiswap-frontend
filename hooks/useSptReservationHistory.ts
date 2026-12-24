'use client';

import { useEffect, useState } from 'react';

import type { NetworkType } from '@/lib/network-utils';
import { fetchReservationHistory, type ReservationChange } from '@/lib/spt/reservation-history';

const RETRY_MS = 3_000;
const MAX_RETRIES = 4;

/**
 * Every deposit and withdrawal in a reservation pool, or null until loaded. `totalReserved` is the
 * pool's on-chain total: a new reservation reaches it first, so this retries until history catches up.
 */
export function useSptReservationHistory(
  network: NetworkType,
  poolId: string | null,
  totalReserved: number
): readonly ReservationChange[] | null {
  const [loaded, setLoaded] = useState<{ key: string; rows: ReservationChange[] } | null>(null);
  const key = `${network}:${poolId}`;

  useEffect(() => {
    if (!poolId) return;
    let cancelled = false;
    let timer = 0;
    const load = async (retries: number) => {
      let caughtUp = false;
      try {
        const rows = await fetchReservationHistory(network, poolId);
        if (cancelled) return;
        setLoaded({ key, rows });
        caughtUp = Math.abs(rows.reduce((sum, row) => sum + row.amount, 0) - totalReserved) < 1e-6;
      } catch (error) {
        if (cancelled) return;
        console.warn('Could not load the reservation history.', error);
      }
      if (!caughtUp && retries > 0) timer = window.setTimeout(() => void load(retries - 1), RETRY_MS);
    };
    void load(MAX_RETRIES);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [network, poolId, key, totalReserved]);

  return loaded?.key === key ? loaded.rows : null;
}
