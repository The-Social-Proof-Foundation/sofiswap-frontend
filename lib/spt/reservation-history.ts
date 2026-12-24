import { getMySoGraphQLClient } from '@/lib/myso-graphql-client';
import type { NetworkType } from '@/lib/network-utils';
import { scalarToBigInt } from '@/lib/spt/amounts';

/** A change in a pool's reserved MySo: deposits are positive, withdrawals negative. */
export type ReservationChange = { timeMs: number; amount: number };

export type ReservationBucket = {
  /** Unix seconds; the end is exclusive. */
  bucketStart: number;
  bucketEnd: number;
  latestAt: number;
  depositVolume: string | number;
  withdrawalVolume: string | number;
};

/** The most rows the API returns for one interval, newest first. */
export const HISTORY_LIMIT = 500;
const HOUR = 3_600;
const DAY = 86_400;

/**
 * Newest changes come event by event. If a busy pool has more than one page of them, hourly and
 * then daily totals cover the time before, with no period counted twice.
 */
export function mergeReservationHistory(
  events: readonly ReservationBucket[],
  hours: readonly ReservationBucket[],
  days: readonly ReservationBucket[]
): ReservationChange[] {
  const kept: ReservationBucket[] = [];
  let before = Infinity;
  for (const [rows, coarser] of [[events, HOUR], [hours, DAY], [days, 0]] as const) {
    const usable = rows.filter((row) => row.bucketStart < before && (before === Infinity || row.bucketEnd <= before));
    if (rows.length < HISTORY_LIMIT || !coarser) {
      kept.push(...usable);
      break;
    }
    // This page is full, so older rows are missing: hand over at a boundary of the next interval.
    const oldest = Math.min(...rows.map((row) => row.bucketStart));
    const handover = Math.min(before, Math.ceil(oldest / coarser) * coarser);
    kept.push(...usable.filter((row) => row.bucketStart >= handover));
    before = handover;
  }
  const units = (value: string | number) => scalarToBigInt(value) ?? BigInt(0);
  return kept
    .map((row) => ({
      timeMs: row.latestAt * 1000,
      amount: Number(units(row.depositVolume) - units(row.withdrawalVolume)) / 1e9,
    }))
    .filter((row) => row.amount !== 0)
    .sort((a, b) => a.timeMs - b.timeMs);
}

const FIELDS = 'bucketStart bucketEnd latestAt depositVolume withdrawalVolume';
const RESERVATION_HISTORY_QUERY = /* GraphQL */ `
  query SofiSwapReservationHistory($poolId: ID!, $limit: Int!) {
    events: sptReservationVolumeHistory(poolId: $poolId, interval: EVENT, limit: $limit) { ${FIELDS} }
    hours: sptReservationVolumeHistory(poolId: $poolId, interval: HOUR, limit: $limit) { ${FIELDS} }
    days: sptReservationVolumeHistory(poolId: $poolId, interval: DAY, limit: $limit) { ${FIELDS} }
  }
`;

export async function fetchReservationHistory(network: NetworkType, poolId: string): Promise<ReservationChange[]> {
  const result = await getMySoGraphQLClient(network).query<
    Record<'events' | 'hours' | 'days', ReservationBucket[] | null>
  >({ query: RESERVATION_HISTORY_QUERY, variables: { poolId, limit: HISTORY_LIMIT } });
  if (result.errors?.length) throw new Error(result.errors.map((e) => e.message).join('; '));
  return mergeReservationHistory(result.data?.events ?? [], result.data?.hours ?? [], result.data?.days ?? []);
}
