/**
 * The account passkey, as on mysocial.network and iOS: one passkey for RP `mysocial.network`
 * whose PRF output wraps the shared account vault.
 *
 * This site uses that same RP through WebAuthn related origins (mysocial.network serves
 * `/.well-known/webauthn` listing this origin), so it never creates a passkey of its own that would
 * replace the vault's mysocial.network wrap.
 */

export const PASSKEY_RP_ID = 'mysocial.network'

const RELATED_ORIGIN_HOSTS = new Set(['sofiswap.xyz', 'www.sofiswap.xyz'])

const PRF_EVAL_LABEL = 'mysocial/wallet-prf-eval/v1'

/** Whether this origin may use the mysocial.network passkey (localhost and previews cannot). */
export function canUseAccountPasskey(): boolean {
  if (typeof window === 'undefined' || typeof PublicKeyCredential === 'undefined') return false
  const host = window.location.hostname.toLowerCase()
  return RELATED_ORIGIN_HOSTS.has(host) || host === PASSKEY_RP_ID || host.endsWith(`.${PASSKEY_RP_ID}`)
}

async function prfSupport(): Promise<'available' | 'unavailable' | 'unknown'> {
  const credentials = PublicKeyCredential as typeof PublicKeyCredential & {
    getClientCapabilities?: () => Promise<Record<string, boolean>>
  }
  if (typeof credentials.getClientCapabilities !== 'function') return 'unknown'
  try {
    const capabilities = await credentials.getClientCapabilities()
    if (capabilities['extension:prf'] === true) return 'available'
    if (capabilities['extension:prf'] === false) return 'unavailable'
    return 'unknown'
  } catch {
    return 'unknown'
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function asBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

/** Same display name on mysocial.network and iOS so one passkey is recognizable everywhere. */
function passkeyAccountName(address: string): string {
  const trimmed = address.trim()
  const short = trimmed.length > 18 ? `${trimmed.slice(0, 8)}…${trimmed.slice(-6)}` : trimmed
  return `MySocial · ${short}`
}

/** The passkey's PRF output (not a hash of the assertion signature); null if unavailable. */
export async function evaluatePasskeyPrf(credentialId: string): Promise<Uint8Array | null> {
  if (!canUseAccountPasskey()) return null
  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: asBuffer(crypto.getRandomValues(new Uint8Array(32))),
        timeout: 60_000,
        rpId: PASSKEY_RP_ID,
        userVerification: 'required',
        allowCredentials: [{ type: 'public-key', id: asBuffer(base64ToBytes(credentialId)) }],
        extensions: { prf: { eval: { first: asBuffer(await sha256(PRF_EVAL_LABEL)) } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null
    if (!assertion) return null
    const results = assertion.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer } } }
    const first = results.prf?.results?.first
    return first && first.byteLength > 0 ? new Uint8Array(first) : null
  } catch {
    return null
  }
}

/**
 * Create the account's mysocial.network passkey and return its PRF output. The user id is the
 * address hash, as on mysocial.network, so saving again replaces the same passkey.
 */
export async function enrollPasskeyForVault(address: string): Promise<{ credentialId: string; prfOutput: Uint8Array } | null> {
  if (!canUseAccountPasskey()) return null
  if ((await prfSupport()) === 'unavailable') return null
  try {
    const accountName = passkeyAccountName(address)
    const created = (await navigator.credentials.create({
      publicKey: {
        challenge: asBuffer(crypto.getRandomValues(new Uint8Array(32))),
        rp: { name: 'MySocial', id: PASSKEY_RP_ID },
        user: { id: asBuffer(await sha256(address.trim().toLowerCase())), name: accountName, displayName: accountName },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'required',
          requireResidentKey: true,
          userVerification: 'required',
        },
        extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null
    if (!created) return null
    const credentialId = bytesToBase64(new Uint8Array(created.rawId))
    // Create-time PRF bytes don't match what an assertion returns; unwrapping uses assertions.
    const prfOutput = await evaluatePasskeyPrf(credentialId)
    return prfOutput ? { credentialId, prfOutput } : null
  } catch {
    return null
  }
}
