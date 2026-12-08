import { MySoJsonRpcClient } from '@socialproof/myso/jsonRpc'
import { getRequirePqAuthorization } from '@socialproof/myso/multisig'

import { getCurrentNetwork } from '@/lib/network-utils'

// The flag only changes at an epoch boundary (a protocol upgrade); re-reading every few minutes
// is enough, and a stale "off" only costs one rejected zkLogin signature before the next read.
const TTL_MS = 5 * 60 * 1000

let cached: { network: string; value: boolean; at: number } | null = null

/**
 * Sign as if the network required post-quantum authorization: a Google/Apple account signs only
 * with its ML-DSA-65 phrase key, never zkLogin alone. On unless `NEXT_PUBLIC_PQ_ONLY_SIGNING=false`;
 * the chain's `require_pq_authorization` forces it either way.
 */
const PQ_ONLY_SIGNING = process.env.NEXT_PUBLIC_PQ_ONLY_SIGNING !== 'false'

/** Whether to sign post-quantum only (the setting above, or the network requires it). */
export async function requirePqAuthorization(): Promise<boolean> {
  if (PQ_ONLY_SIGNING) return true
  const network = getCurrentNetwork()
  if (cached && cached.network === network && Date.now() - cached.at < TTL_MS) return cached.value
  const value = await getRequirePqAuthorization(new MySoJsonRpcClient({ url: '/api/fullnode', network }))
  cached = { network, value, at: Date.now() }
  return value
}
