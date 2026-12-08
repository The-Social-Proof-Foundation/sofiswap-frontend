/**
 * After a Google/Apple sign-in: load the person's MySocial account, or create it.
 *
 * The account is the 1-of-2 multisig {zkLogin, phrase key}. An account made on any MySocial
 * site is found here by `GET /account`. On a first sign-in the phrase is generated in this
 * browser, the phrase key signs the account registration, the phrase is kept on this device and
 * uploaded only as a vault sealed by the phrase (same format as mysocial-frontend).
 */

import * as bip39 from 'bip39'
import type { Keypair } from '@socialproof/myso/cryptography'

import {
  ACCOUNT_KEY_DERIVATION_PATH,
  deriveAccountKeys,
  simpleSignature,
  type AccountKeys,
} from '@/lib/account/phrase-keys'
import {
  bytesToHex,
  isPhraseMember,
  socialAccountPublicKey,
  writeStoredAccount,
  type StoredAccount,
} from '@/lib/account/social-account'
import {
  MNEMONIC_RECOVERY_INFO,
  recoveryIkmForMnemonic,
  sealVault,
  sha256Hex,
  vaultPossessionMessage,
} from '@/lib/wallet-vault/crypto'
import { enrollDeviceMnemonic, readDeviceMnemonic } from '@/lib/wallet-vault/device-key'

export { simpleSignature }

/** Derive the account's keys from `mnemonic`; `null` when it isn't this account's phrase. */
export function accountKeysForMnemonic(account: StoredAccount, mnemonic: string): AccountKeys | null {
  const keys = deriveAccountKeys(mnemonic)
  return isPhraseMember(account, keys.accountKey) ? keys : null
}

type AccountResponse = {
  address: string
  kind: 'social' | 'phrase'
  members: { zkLogin?: { iss: string; addressSeed: string }; phrasePublicKey: string }
  session_access_token?: string
}

export function sessionSubject(accessToken: string): string {
  const payload = accessToken.split('.')[1] ?? ''
  const padded = payload.replace(/-/g, '+').replace(/_/g, '/')
  const json = JSON.parse(atob(padded.padEnd(padded.length + ((4 - (padded.length % 4)) % 4), '='))) as {
    sub?: string
  }
  if (!json.sub) throw new Error('Session token is missing a subject.')
  return json.sub
}

/** `iss:sub` session subject → issuer and subject, as the salt service normalizes them. */
function sessionIssuerAndSub(accessToken: string): { iss: string; sub: string } {
  const subject = sessionSubject(accessToken)
  const split = subject.lastIndexOf(':')
  if (split <= 0) throw new Error('A Google or Apple session is required.')
  const iss = subject.slice(0, split)
  return { iss: iss.startsWith('https://') ? iss : `https://${iss}`, sub: subject.slice(split + 1) }
}

async function errorDetail(response: Response): Promise<string> {
  const text = (await response.text().catch(() => '')).trim()
  return text ? ` (${response.status}): ${text.slice(0, 200)}` : ` (${response.status}).`
}

function toStored(body: AccountResponse): StoredAccount {
  return {
    address: body.address.toLowerCase(),
    kind: body.kind,
    ...(body.members.zkLogin && { zkLogin: body.members.zkLogin }),
    phrasePublicKey: body.members.phrasePublicKey.toLowerCase(),
  }
}

async function uploadVault(input: {
  accessToken: string
  account: StoredAccount
  mnemonic: string
  keypair: Keypair
}): Promise<void> {
  const { record } = await sealVault({
    address: input.account.address,
    plaintext: { kind: 'mnemonic', mnemonic: input.mnemonic, derivationPath: ACCOUNT_KEY_DERIVATION_PATH },
    recoveryIkm: recoveryIkmForMnemonic(input.mnemonic),
    recoveryInfo: MNEMONIC_RECOVERY_INFO,
  })
  const headers = { Authorization: `Bearer ${input.accessToken}`, 'Content-Type': 'application/json' }
  const challengeRes = await fetch('/api/mysocial/wallet-vault/challenge', { method: 'POST', headers })
  if (!challengeRes.ok) throw new Error(`Could not start the vault upload${await errorDetail(challengeRes)}`)
  const { nonce } = (await challengeRes.json()) as { nonce?: string }
  if (!nonce) throw new Error('Vault challenge was empty.')
  const signature = await simpleSignature(
    input.keypair,
    vaultPossessionMessage(sessionSubject(input.accessToken), record.address, await sha256Hex(record.vault), nonce),
  )
  const put = await fetch('/api/mysocial/wallet-vault', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ ...record, nonce, signature }),
  })
  if (!put.ok) throw new Error(`Could not store the encrypted account vault${await errorDetail(put)}`)
}

/** Retry a vault upload that failed between account creation and the first vault write. */
async function repairMissingVault(accessToken: string, account: StoredAccount): Promise<void> {
  const vault = await fetch('/api/mysocial/wallet-vault', { headers: { Authorization: `Bearer ${accessToken}` } })
  if (vault.status !== 404) return
  const mnemonic = await readDeviceMnemonic().catch(() => null)
  if (!mnemonic) return
  const keys = accountKeysForMnemonic(account, mnemonic)
  if (!keys) return
  await uploadVault({ accessToken, account, mnemonic, keypair: keys.accountKey })
}

/**
 * The session's account, created on first sign-in. Returns the account and the access token to
 * use from now on (a new one carrying the account address when the account was just created).
 */
export async function ensureSocialAccount(input: {
  accessToken: string
  zkLogin: { iss: string; addressSeed: string }
}): Promise<{ account: StoredAccount; accessToken: string; created: boolean }> {
  const headers = { Authorization: `Bearer ${input.accessToken}` }
  const existing = await fetch('/api/mysocial/account', { headers })
  if (existing.ok) {
    const account = toStored((await existing.json()) as AccountResponse)
    if (
      account.kind !== 'social' ||
      account.zkLogin?.addressSeed !== input.zkLogin.addressSeed ||
      account.zkLogin?.iss !== input.zkLogin.iss
    ) {
      throw new Error("This account's sign-in doesn't match its zkLogin member.")
    }
    writeStoredAccount(account)
    // An account whose creation died before the vault upload, on this browser.
    await repairMissingVault(input.accessToken, account).catch(() => undefined)
    return { account, accessToken: input.accessToken, created: false }
  }
  if (existing.status !== 404) throw new Error(`Could not load your account${await errorDetail(existing)}`)

  // First sign-in: the phrase is made here and never leaves this browser except as ciphertext.
  // The phrase member is ML-DSA-65, so the account keeps authorizing once the network requires
  // post-quantum authorization.
  const mnemonic = bip39.generateMnemonic(128)
  const { accountKey: keypair } = deriveAccountKeys(mnemonic)
  const phrasePublicKey = bytesToHex(keypair.getPublicKey().toRawBytes())
  const { iss, sub } = sessionIssuerAndSub(input.accessToken)
  if (iss !== input.zkLogin.iss) throw new Error('Session issuer does not match zkLogin.')

  const challengeRes = await fetch('/api/mysocial/account/challenge', { method: 'POST' })
  if (!challengeRes.ok) throw new Error(`Could not start account creation${await errorDetail(challengeRes)}`)
  const { nonce } = (await challengeRes.json()) as { nonce?: string }
  if (!nonce) throw new Error('Account challenge was empty.')
  const message = `mysocial/account/v1\n${iss}\n${sub}\n${phrasePublicKey}\n${nonce}`
  const created = await fetch('/api/mysocial/account', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      addressSeed: input.zkLogin.addressSeed,
      phrasePublicKey,
      signature: await simpleSignature(keypair, message),
      nonce,
    }),
  })
  if (!created.ok) throw new Error(`Could not create your account${await errorDetail(created)}`)
  const body = (await created.json()) as AccountResponse
  const account = toStored(body)
  const expected = socialAccountPublicKey({ ...input.zkLogin, phrasePublicKey }).toMySoAddress()
  if (account.address !== expected) throw new Error('The account address does not match its keys.')

  // Keep the phrase before the vault upload: if the upload fails, the next sign-in retries it.
  await enrollDeviceMnemonic(mnemonic)
  writeStoredAccount(account)
  const accessToken = body.session_access_token ?? input.accessToken
  await uploadVault({ accessToken, account, mnemonic, keypair })
  return { account, accessToken, created: true }
}

