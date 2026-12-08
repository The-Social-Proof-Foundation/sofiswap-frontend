/**
 * "Secure your account": a social account is set up only once the salt service holds a verified
 * backup of its phrase, made here or on any other MySocial site. Once the network requires
 * post-quantum authorization the phrase key is the only way to spend, so a lost phrase with no
 * backup is a lost account.
 *
 * A backup is verified by a passkey round trip (the stored vault is fetched back, unwrapped with
 * the passkey, and its phrase must derive the account's phrase member) or by the user re-entering
 * words of the phrase. The phrase key then signs the record, so only its holder can mark it.
 */

import { accountKeysForMnemonic, sessionSubject, simpleSignature } from '@/lib/account/ensure-social-account'
import { readStoredAccount, type StoredAccount } from '@/lib/account/social-account'
import { getMySocialAuthOrNull } from '@/lib/mysocial-auth-client'
import {
  MNEMONIC_RECOVERY_INFO,
  WEK_INFO,
  openVault,
  recoveryIkmForMnemonic,
  sha256Hex,
  unwrapWek,
  vaultPossessionMessage,
  withPasskeyWrap,
  type EncryptedVault,
} from '@/lib/wallet-vault/crypto'
import { readDeviceMnemonic } from '@/lib/wallet-vault/device-key'
import { PASSKEY_RP_ID, enrollPasskeyForVault, evaluatePasskeyPrf } from '@/lib/wallet-vault/passkey'

const API = '/api/mysocial'

async function getApiAccessToken(): Promise<string | null> {
  return (await getMySocialAuthOrNull()?.getAccessTokenForApi().catch(() => null)) ?? null
}

export type BackupMethod = 'passkey' | 'phrase'

export type AccountBackupState = {
  account: StoredAccount
  mnemonic: string
  verified: boolean
}

export type AccountBackupRequest = { reason: 'required' } | { reason: 'signOut'; proceed: () => void }

const listeners = new Set<(request: AccountBackupRequest) => void>()

function normalize(mnemonic: string): string {
  return mnemonic.trim().toLowerCase().split(/\s+/).join(' ')
}

async function requireToken(): Promise<string> {
  const token = await getApiAccessToken()
  if (!token) throw new Error('Sign in again to secure your account.')
  return token
}

async function nonceFrom(response: Response): Promise<string> {
  if (!response.ok) throw new Error('Could not confirm your backup. Try again.')
  const { nonce } = (await response.json()) as { nonce?: string }
  if (!nonce) throw new Error('Could not confirm your backup. Try again.')
  return nonce
}

/** Whether the salt service has a verified backup for the session's account; null if unknown. */
async function hasVerifiedBackup(): Promise<boolean | null> {
  const token = await getApiAccessToken()
  if (!token) return null
  const response = await fetch(`${API}/account`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) return null
  const body = (await response.json()) as { backup?: { method?: string } | null }
  return Boolean(body.backup?.method)
}

/** The account's backup state; null when signed out, not a social account, or the phrase isn't here. */
export async function readAccountBackup(): Promise<AccountBackupState | null> {
  if (typeof window === 'undefined') return null
  const account = readStoredAccount()
  if (account?.kind !== 'social') return null
  const mnemonic = await readDeviceMnemonic().catch(() => null)
  if (!mnemonic || !accountKeysForMnemonic(account, mnemonic)) return null
  const verified = await hasVerifiedBackup().catch(() => null)
  if (verified === null) return null
  return { account, mnemonic, verified }
}

export function accountNeedsBackup(state: AccountBackupState | null): state is AccountBackupState {
  return Boolean(state && !state.verified)
}

/** Record the verified backup with the salt service, signed by the phrase key. */
export async function recordVerifiedBackup(state: AccountBackupState, method: BackupMethod): Promise<void> {
  const keys = accountKeysForMnemonic(state.account, state.mnemonic)
  if (!keys) throw new Error("This phrase doesn't match your account.")
  const token = await requireToken()
  const nonce = await nonceFrom(await fetch(`${API}/account/challenge`, { method: 'POST' }))
  const message = `mysocial/account-backup/v1\n${state.account.address.toLowerCase()}\n${method}\n${nonce}`
  const response = await fetch(`${API}/account/backup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, nonce, signature: await simpleSignature(keys.accountKey, message) }),
  })
  if (!response.ok) throw new Error('Could not confirm your backup. Try again.')
}

/** The account's vault as the server holds it (what another device would read). */
async function loadServerVault(token: string): Promise<EncryptedVault | null> {
  const response = await fetch(`${API}/wallet-vault`, { headers: { Authorization: `Bearer ${token}` } })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Could not read your account vault. Try again.')
  const body = (await response.json()) as Partial<EncryptedVault>
  if (!body.address || !body.vault || !body.recoveryWrappedWek || !body.recoveryKdfSalt || !body.version) {
    throw new Error('Your account vault is incomplete. Try again.')
  }
  return {
    version: body.version,
    address: body.address,
    credentialId: body.credentialId ?? null,
    prfSalt: body.prfSalt ?? null,
    prfWrappedWek: body.prfWrappedWek ?? null,
    passkeyRpId: body.passkeyRpId ?? null,
    recoveryWrappedWek: body.recoveryWrappedWek,
    recoveryKdfSalt: body.recoveryKdfSalt,
    vault: body.vault,
  }
}

async function saveServerVault(token: string, state: AccountBackupState, record: EncryptedVault): Promise<void> {
  const keys = accountKeysForMnemonic(state.account, state.mnemonic)
  if (!keys) throw new Error("This phrase doesn't match your account.")
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const nonce = await nonceFrom(await fetch(`${API}/wallet-vault/challenge`, { method: 'POST', headers }))
  const signature = await simpleSignature(
    keys.accountKey,
    vaultPossessionMessage(sessionSubject(token), record.address, await sha256Hex(record.vault), nonce),
  )
  const put = await fetch(`${API}/wallet-vault`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ ...record, nonce, signature }),
  })
  if (!put.ok) throw new Error('Could not save your passkey backup. Try again.')
}

/**
 * Save the account's mysocial.network passkey as a backup: wrap the vault key with the passkey,
 * store it, prove the stored copy opens with the passkey, then record the verified backup.
 */
export async function backUpWithPasskey(state: AccountBackupState): Promise<void> {
  const token = await requireToken()
  const record = await loadServerVault(token)
  if (!record) throw new Error('This account has no vault yet. Sign in again and retry.')
  const wek = await unwrapWek(
    record.recoveryWrappedWek,
    record.recoveryKdfSalt,
    recoveryIkmForMnemonic(normalize(state.mnemonic)),
    MNEMONIC_RECOVERY_INFO,
  )
  const passkey = await enrollPasskeyForVault(state.account.address)
  if (!passkey) {
    wek.fill(0)
    throw new Error('The passkey was not saved.')
  }
  const updated = await withPasskeyWrap(record, wek, passkey.prfOutput, passkey.credentialId, PASSKEY_RP_ID)
  passkey.prfOutput.fill(0)
  wek.fill(0)
  await saveServerVault(token, state, updated)
  await verifyPasskeyBackup(token, state.account)
  await recordVerifiedBackup(state, 'passkey')
}

/** Round trip: fetch the vault, unwrap it with the passkey, re-derive the phrase member. */
async function verifyPasskeyBackup(token: string, account: StoredAccount): Promise<void> {
  const record = await loadServerVault(token)
  if (!record?.credentialId || !record.prfWrappedWek || !record.prfSalt) {
    throw new Error('The passkey backup could not be read back. Try again.')
  }
  const prf = await evaluatePasskeyPrf(record.credentialId)
  if (!prf) throw new Error('The passkey could not unlock the backup. Try again.')
  const wek = await unwrapWek(record.prfWrappedWek, record.prfSalt, prf, WEK_INFO)
  prf.fill(0)
  const plain = await openVault(record, wek)
  wek.fill(0)
  if (!accountKeysForMnemonic(account, normalize(plain.mnemonic))) {
    throw new Error("The passkey backup doesn't match your account. Try again.")
  }
}

/** `count` distinct word positions (0-based, ascending) for the phrase quiz. */
export function pickQuizPositions(wordCount: number, count: number): number[] {
  const picked = new Set<number>()
  const random = new Uint32Array(1)
  while (picked.size < Math.min(count, wordCount)) {
    crypto.getRandomValues(random)
    picked.add(random[0] % wordCount)
  }
  return Array.from(picked).sort((a, b) => a - b)
}

export function quizAnswersMatch(mnemonic: string, positions: number[], answers: string[]): boolean {
  const words = normalize(mnemonic).split(' ')
  return positions.every((position, i) => answers[i]?.trim().toLowerCase() === words[position])
}

export function subscribeAccountBackupRequests(listener: (request: AccountBackupRequest) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Sign out, unless this browser holds the only copy of the phrase: then ask to back it up first. */
export async function signOutWithBackupCheck(signOut: () => void): Promise<void> {
  const state = await readAccountBackup().catch(() => null)
  if (!accountNeedsBackup(state) || listeners.size === 0) {
    signOut()
    return
  }
  listeners.forEach((listener) => listener({ reason: 'signOut', proceed: signOut }))
}
