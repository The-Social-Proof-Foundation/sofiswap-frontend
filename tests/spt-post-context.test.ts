import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { resolvePostTransactionContext } from '../lib/tx/social-proof-token';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('the post lookup sends the reservation amount as a number, which UInt53 requires', async () => {
  let amount: unknown;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    amount = JSON.parse(String(init?.body)).variables.amount;
    return Response.json({ data: { post: { owner: '0x1', postReserveRequiresBeneficiaryVault: false } } });
  }) as typeof fetch;
  await resolvePostTransactionContext({ network: 'testnet', postId: '0x2', reservationAmount: BigInt(18_750_000_000) });
  assert.equal(amount, 18_750_000_000);
});
