import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HISTORY_LIMIT, mergeReservationHistory, type ReservationBucket } from '../lib/spt/reservation-history';

const HOUR = 3_600;
const DAY = 86_400;
type Event = { at: number; deposit: number; withdrawal?: number };

/** What the API returns for these events: buckets of `size` seconds, newest first, one page. */
function page(events: Event[], size: number): ReservationBucket[] {
  const buckets = new Map<number, ReservationBucket>();
  for (const { at, deposit, withdrawal = 0 } of events) {
    const start = Math.floor(at / size) * size;
    const row = buckets.get(start) ?? { bucketStart: start, bucketEnd: start + size, latestAt: at, depositVolume: 0, withdrawalVolume: 0 };
    row.latestAt = Math.max(row.latestAt, at);
    row.depositVolume = Number(row.depositVolume) + deposit * 1e9;
    row.withdrawalVolume = Number(row.withdrawalVolume) + withdrawal * 1e9;
    buckets.set(start, row);
  }
  return [...buckets.values()].sort((a, b) => b.bucketStart - a.bucketStart).slice(0, HISTORY_LIMIT);
}

const start = 20_000 * DAY;

test('repeat reservations and withdrawals each stay a separate change', () => {
  const events = [{ at: start, deposit: 5 }, { at: start + 60, deposit: 2 }, { at: start + 7_200, deposit: 0, withdrawal: 3 }];
  assert.deepEqual(mergeReservationHistory(page(events, 1), page(events, HOUR), page(events, DAY)), [
    { timeMs: start * 1000, amount: 5 },
    { timeMs: (start + 60) * 1000, amount: 2 },
    { timeMs: (start + 7_200) * 1000, amount: -3 },
  ]);
});

test('a busy pool falls back to hours, then days, counting everything once', () => {
  const events = Array.from({ length: 6_000 }, (_, i) => ({ at: start + i * 1_000, deposit: 1 }));
  const changes = mergeReservationHistory(page(events, 1), page(events, HOUR), page(events, DAY));
  assert.equal(changes.reduce((sum, row) => sum + row.amount, 0), events.length);
  assert.equal(changes.at(-1)?.timeMs, events.at(-1)!.at * 1000);
});
