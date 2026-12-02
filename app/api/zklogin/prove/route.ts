import { NextRequest, NextResponse } from 'next/server'
import { zkLoginProverNetwork } from '@/lib/zklogin/prover-network'
import type { NetworkType } from '@/lib/network-utils'
import { clientKey, enforceBodyLimit, enforceRateLimit, isAllowedOrigin, jsonError } from '@/lib/api-guard'

export const runtime = 'nodejs'
/** Proving is expensive: one sign-in needs one proof. */
const PROVE_LIMIT = 10
const PROVE_MAX_BODY_BYTES = 64 * 1024

export const maxDuration = 300

const PROVE_TIMEOUT_MS = 280_000

const PROVER = process.env.MYSO_ZKLOGIN_PROVER_URL || process.env.ZKLOGIN_PROVER_URL

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request.headers.get('origin'))) {
    return jsonError(request, 'origin_not_allowed', 'This origin is not allowed to use the prover.')
  }
  if (!enforceBodyLimit(request, PROVE_MAX_BODY_BYTES)) {
    return jsonError(request, 'body_too_large', 'Request body is too large.')
  }
  const limit = enforceRateLimit(`prove:${clientKey(request)}`, PROVE_LIMIT, 60_000)
  if (!limit.ok) {
    return jsonError(request, 'rate_limited', 'Too many sign-in attempts. Please wait a minute.', {
      retryAfterSeconds: limit.retryAfterSeconds,
    })
  }
  if (!PROVER) {
    return NextResponse.json(
      {
        error:
          'MYSO_ZKLOGIN_PROVER_URL or ZKLOGIN_PROVER_URL is not set. Proofs must come from a prover loaded with zklogin_myso_final.zkey.',
      },
      { status: 500 },
    )
  }
  const rawBody = await request.text()
  let forwardBody = rawBody
  try {
    const parsed = JSON.parse(rawBody) as { network?: string }
    if (parsed && typeof parsed === 'object') {
      const chainNetwork =
        parsed.network === 'mainnet' || parsed.network === 'testnet' || parsed.network === 'localnet'
          ? (parsed.network as NetworkType)
          : undefined
      parsed.network = zkLoginProverNetwork(chainNetwork)
      forwardBody = JSON.stringify(parsed)
    }
  } catch {
    // Non-JSON body — forward unchanged.
  }
  const endpoint = PROVER.replace(/\/$/, '')
  const proveUrl = endpoint.endsWith('/prove') || endpoint.endsWith('/v1') ? endpoint : `${endpoint}/prove`
  let response: Response
  try {
    response = await fetch(proveUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: forwardBody,
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVE_TIMEOUT_MS),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'zkLogin prover request failed'
    console.error('[zklogin/prove] upstream request failed', message)
    return NextResponse.json(
      { error: `zkLogin prover did not respond in time. ${message}` },
      { status: 504 },
    )
  }
  return new NextResponse(await response.text(), {
    status: response.status,
    headers: { 'content-type': response.headers.get('content-type') ?? 'application/json' },
  })
}
