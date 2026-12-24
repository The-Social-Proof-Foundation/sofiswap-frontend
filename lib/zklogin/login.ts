/**
 * MySocial sign-in with zkLogin and the multisig social account (same flow as mysocial-frontend
 * and dripdrop).
 *
 * The app generates the zkLogin nonce (ephemeral key + max epoch) and opens the auth site with it.
 * - Google/Apple: the returned id_token is proved, then the person's account, the 1-of-2 multisig
 *   {zkLogin, phrase key}, is loaded from the salt service or created on first sign-in. The session
 *   JWT is bound to the account address (`wallet_address`).
 * - Create/Import wallet (phrase account): the auth site returns the address and, in popup mode, the
 *   signing key, which stays in this tab's sessionStorage.
 *
 * The session is written where `@socialproof/mysocial-auth` keeps it, so the SDK refreshes it.
 */

import type { Session } from '@socialproof/mysocial-auth'

import { ensureSocialAccount } from '@/lib/account/ensure-social-account'
import { clearStoredAccount } from '@/lib/account/social-account'
import {
  getMySocialAuth,
  getMySocialAuthConfig,
  MYSOCIAL_AUTH_BROADCAST_CHANNEL,
  MYSOCIAL_AUTH_BROADCAST_SESSION_EVENT,
  resetMySocialAuthInstance,
  SESSION_KEY,
} from '@/lib/mysocial-auth-client'
import { clearPopupIntent, markPopupIntent } from '@/lib/mysocial-popup-handshake'
import { storeWalletSigningKey } from '@/lib/mysocial-wallet-signing-storage'
import { setZkLoginAuthBusy } from '@/lib/zklogin/auth-busy'
import { loadZkLoginSigner } from '@/lib/zklogin/persist'
import {
  beginZkLogin,
  clearZkLoginSession,
  completeZkLogin,
  endZkLoginRuntime,
  zkLoginIdentity,
  zkLoginPendingRequest,
} from '@/lib/zklogin/session'

export type ZkSignInProvider = 'google' | 'apple' | 'none'

type AuthResult = {
  type?: string
  state?: string | null
  nonce?: string | null
  id_token?: string | null
  access_token?: string | null
  session_access_token?: string | null
  refresh_token?: string | null
  expires_in?: number | null
  error?: string | null
  error_description?: string | null
  user?: { address?: string; sub?: string; email?: string }
  signingKey?: string
  passkeyPublicKey?: string
}

const POPUP_TIMEOUT_MS = 120_000

function jwtWalletAddress(token: string | null | undefined): string | null {
  if (!token || !token.includes('.')) return null
  try {
    const part = token.split('.')[1] || ''
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const payload = JSON.parse(atob(padded)) as { wallet_address?: unknown }
    if (typeof payload.wallet_address !== 'string') return null
    const wallet = payload.wallet_address.trim().toLowerCase()
    return /^0x[0-9a-f]{64}$/.test(wallet) ? wallet : null
  } catch {
    return null
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function authUrl(provider: ZkSignInProvider, mode: 'popup' | 'redirect') {
  const { clientId, authOrigin, redirectUri, baseUrl } = getMySocialAuthConfig()
  if (!clientId) throw new Error('MySocial Auth is not configured.')
  const { nonce, state } = await beginZkLogin()
  // Warm the IndexedDB signer store so a reusable proof is found quickly on return.
  void loadZkLoginSigner()
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    nonce,
    return_origin: typeof window !== 'undefined' ? window.location.origin : baseUrl,
    mode,
    provider,
    code_challenge_method: 'S256',
  })
  return { url: `${authOrigin.replace(/\/$/, '')}/login?${params.toString()}`, nonce, state, authOrigin }
}

/** Writes the session where the SDK reads it, without telling the app yet. */
function stageSession(session: Session): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  resetMySocialAuthInstance()
}

function announceSession(): void {
  window.dispatchEvent(new Event(MYSOCIAL_AUTH_BROADCAST_SESSION_EVENT))
}

function sessionFrom(result: AuthResult, accessToken: string): Session {
  return {
    access_token: accessToken,
    session_access_token: result.session_access_token || accessToken,
    refresh_token: result.refresh_token ?? undefined,
    id_token: result.id_token ?? undefined,
    expires_at: result.expires_in != null ? Date.now() + result.expires_in * 1000 : Date.now() + 36e5,
    sub: result.user?.sub ?? '',
    user: { ...(result.user ?? {}) },
  }
}

/**
 * Load or create the session's social account and return a session whose JWT carries the
 * account address.
 */
async function sessionWithAccount(staged: Session, accessToken: string): Promise<Session> {
  const identity = zkLoginIdentity()
  if (!identity) throw new Error('Sign in again to refresh zkLogin.')
  const { account, accessToken: token } = await ensureSocialAccount({ accessToken, zkLogin: identity })
  const withAddress = (session: Session): Session => ({
    ...session,
    user: { ...session.user, address: account.address },
  })
  if (jwtWalletAddress(token) === account.address) {
    return withAddress({ ...staged, access_token: token, session_access_token: token })
  }

  // An existing account: refresh so the session JWT is minted with the account address.
  if (!staged.refresh_token) {
    throw new Error('Sign-in did not return a refresh token, so the session cannot be bound to your account.')
  }
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt++) {
    let refreshed: Session | null
    try {
      refreshed = await getMySocialAuth().refresh()
    } catch (err) {
      lastError = err
      await delay(400 * (attempt + 1))
      continue
    }
    if (!refreshed) throw new Error('Sign in again.')
    if (jwtWalletAddress(refreshed.session_access_token ?? refreshed.access_token) === account.address) {
      return withAddress({ ...refreshed, id_token: refreshed.id_token ?? staged.id_token })
    }
    await delay(400 * (attempt + 1))
  }
  if (lastError instanceof Error) throw lastError
  throw new Error('Session is missing the account address. Sign out and sign in again.')
}

async function storeZkLoginSession(result: AuthResult, accessToken: string): Promise<void> {
  if (!result.id_token) throw new Error('Sign-in did not return an OAuth token.')
  // Refresh needs the tokens in storage; the app only sees the session once it carries an address.
  const staged = sessionFrom(result, accessToken)
  stageSession(staged)
  await completeZkLogin({ jwt: result.id_token, accessToken })
  stageSession(await sessionWithAccount(staged, accessToken))
}

async function handleAuthResult(result: AuthResult): Promise<void> {
  if (result.type === 'MYSOCIAL_AUTH_ERROR' || result.error) {
    throw new Error(result.error_description || result.error || 'Sign-in failed.')
  }
  const accessToken = result.session_access_token || result.access_token
  const address = result.user?.address?.trim().toLowerCase()

  if (result.id_token && accessToken) {
    setZkLoginAuthBusy(true)
    try {
      await storeZkLoginSession(result, accessToken)
    } finally {
      setZkLoginAuthBusy(false)
    }
    announceSession()
    return
  }

  // Phrase or passkey account: no zkLogin member, the auth site already resolved the address.
  if (!accessToken || !address) throw new Error('Sign-in did not return a session.')
  clearZkLoginSession()
  clearStoredAccount()
  if (result.signingKey) storeWalletSigningKey(address, result.signingKey)
  stageSession(sessionFrom(result, accessToken))
  announceSession()
}

function failSignIn(err: unknown): never {
  sessionStorage.removeItem(SESSION_KEY)
  resetMySocialAuthInstance()
  clearStoredAccount()
  endZkLoginRuntime()
  throw err
}

/** Desktop popup sign-in. Resolves once the session is stored. */
export async function signInWithZkLoginPopup(provider: ZkSignInProvider = 'none'): Promise<void> {
  // Open during the click, before fetching the epoch consumes browser activation.
  const popup = window.open('about:blank', '_blank', 'width=420,height=720')
  if (!popup) throw new PopupBlockedError()
  const { url, nonce, state, authOrigin } = await authUrl(provider, 'popup').catch((error) => {
    popup.close()
    throw error
  })
  if (popup.closed) throw new Error('Sign-in was cancelled.')
  markPopupIntent()
  popup.location.replace(url)
  const expectedOrigin = new URL(authOrigin).origin
  const channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(MYSOCIAL_AUTH_BROADCAST_CHANNEL) : null

  const result = await new Promise<AuthResult>((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timer)
      window.clearInterval(closedPoll)
      window.removeEventListener('message', onMessage)
      channel?.removeEventListener('message', onBroadcast)
      channel?.close()
    }
    const finish = (data: AuthResult) => {
      cleanup()
      resolve(data)
    }
    const accept = (data: AuthResult | null | undefined) =>
      Boolean(data) &&
      (data!.type === 'MYSOCIAL_AUTH_RESULT' || data!.type === 'MYSOCIAL_AUTH_ERROR') &&
      data!.state === state
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== expectedOrigin) return
      if (accept(event.data as AuthResult)) finish(event.data as AuthResult)
    }
    const onBroadcast = (event: MessageEvent) => {
      if (accept(event.data as AuthResult)) finish(event.data as AuthResult)
    }
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('Sign-in timed out.'))
    }, POPUP_TIMEOUT_MS)
    // The person closed the window without finishing.
    let closedChecks = 0
    const closedPoll = window.setInterval(() => {
      let closed = false
      try {
        closed = popup.closed
      } catch {
        // Cross-origin opener policy can hide `closed`; rely on the timeout then.
      }
      // Grace period: the BroadcastChannel fallback can arrive just after the popup closes.
      if (closed && ++closedChecks > 4) {
        cleanup()
        reject(new Error('Sign-in was cancelled.'))
      }
    }, 500)
    window.addEventListener('message', onMessage)
    channel?.addEventListener('message', onBroadcast)
  })
  clearPopupIntent()
  try {
    popup.close()
  } catch {
    // The opener policy can block close.
  }
  if (result.type !== 'MYSOCIAL_AUTH_ERROR' && result.nonce && result.nonce !== nonce) {
    failSignIn(new Error('Sign-in nonce did not match.'))
  }
  try {
    await handleAuthResult(result)
  } catch (err) {
    failSignIn(err)
  }
}

export class PopupBlockedError extends Error {
  constructor() {
    super('The sign-in window was blocked.')
    this.name = 'PopupBlockedError'
  }
}

/** Mobile / popup-blocked sign-in: leaves the page and returns to /auth/callback. */
export async function startZkLoginRedirect(provider: ZkSignInProvider = 'none'): Promise<void> {
  const { url } = await authUrl(provider, 'redirect')
  window.location.href = url
}

/** True when /auth/callback is returning from a sign-in this tab started with zkLogin. */
export function isZkLoginRedirectCallback(): boolean {
  if (typeof window === 'undefined') return false
  const expected = zkLoginPendingRequest()
  if (!expected) return false
  const state = new URLSearchParams(window.location.search).get('state')
  return state === expected.state
}

let redirectCompletion: Promise<void> | null = null

/** Finishes the redirect sign-in on /auth/callback: prove, bind the account, store the session. */
export function completeZkLoginRedirect(): Promise<void> {
  redirectCompletion ??= finishRedirect().finally(() => {
    redirectCompletion = null
  })
  return redirectCompletion
}

async function finishRedirect(): Promise<void> {
  const params = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams((window.location.hash || '').slice(1))
  const get = (key: string) => hash.get(key) ?? params.get(key)

  const expected = zkLoginPendingRequest()
  if (!expected) throw new Error('Authentication session expired. Please try again.')
  if (params.get('state') !== expected.state) throw new Error('Sign-in state did not match. Please try again.')
  if (params.get('nonce') !== expected.nonce) throw new Error('Sign-in nonce did not match.')

  const expiresIn = get('expires_in')
  const address = params.get('address') ?? undefined
  try {
    await handleAuthResult({
      error: get('error'),
      error_description: get('error_description'),
      id_token: get('id_token'),
      access_token: get('access_token'),
      session_access_token: get('session_access_token'),
      refresh_token: get('refresh_token'),
      expires_in: expiresIn ? Number(expiresIn) : null,
      user: {
        ...(address && { address }),
        ...(params.get('sub') && { sub: params.get('sub')! }),
        ...(params.get('email') && { email: params.get('email')! }),
      },
    })
  } catch (err) {
    failSignIn(err)
  }
}
