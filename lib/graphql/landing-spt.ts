import { getMySoGraphQLClient } from '@/lib/myso-graphql-client';
import type { NetworkType } from '@/lib/network-utils';
import { SPT_SCALE, SPT_BPS_DENOMINATOR, scalarToBigInt } from '@/lib/spt/amounts';
import { moveRecord, readMoveObject } from '@/lib/spt/pool-state';

export const LANDING_SPT_QUERY = /* GraphQL */ `
  query LandingSpt($type: Int!) {
    sptConfiguration {
      postThreshold
      profileThreshold
      maxIndividualReservationBps
      maxHoldPercentBps
      basePrice
      quadraticCoefficient
      tradingEnabled
    }
    sptPools(tokenType: $type, limit: 1) {
      poolId
      tokenType
    }
  }
`;

export type Subject = 'Post' | 'Profile';
function amount(value: unknown, zeroAllowed = false) {
  const n = typeof value === 'string' || typeof value === 'number' ? scalarToBigInt(value) : null;
  if (n === null || n < BigInt(zeroAllowed ? 0 : 1)) throw new Error('Invalid SPT data');
  return n;
}

export function curveTerms(config: Record<string, unknown>, type: Subject, info?: Record<string, unknown>) {
  const threshold = amount(type === 'Post' ? config.postThreshold : config.profileThreshold);
  const cap = (threshold * amount(config.maxIndividualReservationBps, true)) / SPT_BPS_DENOMINATOR;
  const launch = info ? amount(info.launch_supply) : threshold;
  return {
    threshold,
    cap,
    holdPercent: Number(amount(config.maxHoldPercentBps, true)) / 100,
    launch,
    supply: info ? amount(info.circulating_supply, true) : launch,
    base: amount(info ? info.base_price : config.basePrice),
    coefficient: amount(info ? info.quadratic_coefficient : config.quadraticCoefficient, true),
    enabled: config.tradingEnabled === true,
  };
}

// Mirrors social_proof_tokens::calculate_token_price in nano-MYSO.
export function marginalPrice(terms: ReturnType<typeof curveTerms>, supply: bigint) {
  const excess = supply > terms.launch ? supply - terms.launch : BigInt(0);
  return terms.base + (terms.coefficient * excess * excess) / (SPT_SCALE * SPT_SCALE * SPT_BPS_DENOMINATOR);
}

export async function fetchLandingSpt(network: NetworkType, subject: Subject) {
  const type = subject === 'Post' ? 2 : 1;
  const response = await getMySoGraphQLClient(network).query<{
    sptConfiguration: Record<string, unknown> | null;
    sptPools: { poolId: string; tokenType: number }[] | null;
  }>({ query: LANDING_SPT_QUERY, variables: { type } });
  const config = response.data?.sptConfiguration;
  const pools = response.data?.sptPools;
  if (response.errors?.length || !config || !pools) throw new Error('SPT data unavailable');
  const pool = pools[0];
  const projection = { ...curveTerms(config, subject), poolId: null };
  if (!pool) return { ...projection, projection };
  const info = moveRecord((await readMoveObject(network, pool.poolId))?.info);
  if (pool.tokenType !== type || info.token_type !== type) throw new Error('Unexpected pool type');
  return { ...curveTerms(config, subject, info), poolId: pool.poolId, projection };
}

// R(S) in nano-MySo. A trade changes the reserve by its net demand.
export function reserveAt(terms: ReturnType<typeof curveTerms>, supply: bigint) {
  const excess = supply > terms.launch ? supply - terms.launch : BigInt(0);
  return (
    (terms.base * supply) / SPT_SCALE +
    (terms.coefficient * excess ** BigInt(3)) / (BigInt(30000) * SPT_SCALE ** BigInt(3))
  );
}

export function priceAtReserve(terms: ReturnType<typeof curveTerms>, reserve: bigint) {
  let low = BigInt(0);
  let high = (reserve * SPT_SCALE) / terms.base;
  while (low < high) {
    const mid = (low + high + BigInt(1)) / BigInt(2);
    if (reserveAt(terms, mid) <= reserve) low = mid;
    else high = mid - BigInt(1);
  }
  return marginalPrice(terms, low);
}
