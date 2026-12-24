import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchReservationTransaction } from '../lib/spt/reservation-transactions';

test('a reservation links to the closest transaction, or to none when nothing is near', () => {
  const at = 1_798_118_071_553;
  const transactions = [
    { digest: 'enable', timeMs: at - 86_400_000 },
    { digest: 'reserve', timeMs: at + 157 },
    { digest: 'later', timeMs: at + 20_000 },
  ];
  assert.equal(matchReservationTransaction(transactions, at), 'reserve');
  assert.equal(matchReservationTransaction(transactions, at - 3_600_000), null);
  assert.equal(matchReservationTransaction(transactions, NaN), null);
});
