import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curveTerms, marginalPrice, reserveAt, priceAtReserve } from '../lib/graphql/landing-spt';
import { SPT_SCALE as scale } from '../lib/spt/amounts';
import { GET } from '../app/api/myso-price/route';

const config = {
  postThreshold: '25000000000',
  profileThreshold: '70000000000',
  maxIndividualReservationBps: 1250,
  maxHoldPercentBps: 525,
  basePrice: 1000000000,
  quadraticCoefficient: 100000,
  tradingEnabled: true,
};

test('thresholds and wallet caps follow GraphQL settings', () => {
  const post = curveTerms(config, 'Post');
  assert.equal(post.threshold, BigInt(25) * scale);
  assert.equal(post.holdPercent, 5.25);
  assert.equal(post.cap, BigInt(3125000000));
  assert.equal(curveTerms(config, 'Profile').threshold, BigInt(70) * scale);
  assert.throws(() => curveTerms({}, 'Post'));
});

test('pool launch and curve terms take precedence over new launch settings', () => {
  const pool = curveTerms(config, 'Post', {
    launch_supply: '30000000000',
    circulating_supply: '5030000000000',
    base_price: '1000000000',
    quadratic_coefficient: '200000',
  });
  assert.equal(marginalPrice(pool, pool.supply), BigInt(1500000000));
  const reserve = reserveAt(pool, pool.supply);
  assert.equal(priceAtReserve(pool, reserve), BigInt(1500000000));
  assert.equal(priceAtReserve(pool, pool.launch), scale);
  assert.equal(priceAtReserve(pool, pool.launch - scale), scale);
  assert.ok(priceAtReserve(pool, reserve + scale) > BigInt(1500000000));
  assert.ok(priceAtReserve(pool, reserve - scale) < BigInt(1500000000));
});

test('MySo quote endpoint forwards valid prices and rejects zero', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ priceUsd: 0.005 }));
  assert.deepEqual(await (await GET()).json(), { priceUsd: 0.005 });
  fetchMock.mock.mockImplementation(async () => Response.json({ priceUsd: 0 }));
  assert.equal((await GET()).status, 503);
});
