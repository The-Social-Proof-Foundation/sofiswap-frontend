import { getMySoGraphQLClient } from '@/lib/myso-graphql-client';
import type { NetworkType } from '@/lib/network-utils';

export type PoolTransaction = { digest: string; timeMs: number };

const ADDRESS_RE = /^0x[0-9a-f]{1,64}$/i;
const BATCH = 10;

/** The transaction that made a reservation: checkpoint time is moments after the contract's clock. */
export function matchReservationTransaction(
  transactions: readonly PoolTransaction[],
  reservedAtMs: number
): string | null {
  const distance = (tx: PoolTransaction) => Math.abs(tx.timeMs - reservedAtMs);
  const nearby = transactions.filter((tx) => distance(tx) <= 30_000).sort((a, b) => distance(a) - distance(b));
  return nearby[0]?.digest ?? null;
}

/** Each wallet's latest successful transactions on a pool, keyed by lowercase address. */
export async function fetchPoolTransactions(
  network: NetworkType,
  poolId: string,
  wallets: readonly string[]
): Promise<Map<string, PoolTransaction[]>> {
  const addresses = [...new Set(wallets.map((wallet) => wallet.toLowerCase()))].filter((a) => ADDRESS_RE.test(a));
  const found = new Map<string, PoolTransaction[]>();
  const batches: string[][] = [];
  for (let i = 0; i < addresses.length; i += BATCH) batches.push(addresses.slice(i, i + BATCH));
  await Promise.all(
    batches.map(async (batch) => {
      const fields = batch.map(
        (address, i) =>
          `t${i}: transactions(last: 50, filter: { affectedObject: $pool, sentAddress: "${address}" }) { nodes { digest effects { timestamp status } } }`
      );
      const result = await getMySoGraphQLClient(network).query<
        Record<string, { nodes: Array<{ digest: string; effects: { timestamp: string | null; status: string | null } | null }> } | null>
      >({
        query: `query SofiSwapPoolTransactions($pool: MySoAddress!) { ${fields.join('\n')} }`,
        variables: { pool: poolId },
      });
      batch.forEach((address, i) => {
        const nodes = result.data?.[`t${i}`]?.nodes ?? [];
        found.set(
          address,
          nodes
            .filter((node) => node.effects?.status === 'SUCCESS')
            .map((node) => ({ digest: node.digest, timeMs: Date.parse(node.effects?.timestamp ?? '') }))
            .filter((tx) => Number.isFinite(tx.timeMs))
        );
      });
    })
  );
  return found;
}
