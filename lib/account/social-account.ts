/**
 * Social accounts: every Google/Apple sign-up is the 1-of-2 multisig
 * {zkLogin member (index 0), phrase ML-DSA-65 member (index 1)}, weights 1, threshold 1.
 * Member order is part of the address and must match myso-ts-sdks `createSocialAccount`,
 * mysocial-frontend, the Swift kit and the salt service.
 */

import type { Keypair, PublicKey } from '@socialproof/myso/cryptography'
import { MultiSigPublicKey } from '@socialproof/myso/multisig'
import { toZkLoginPublicIdentifier } from '@socialproof/myso/zklogin'

import { phrasePublicKeyFromHex } from '@/lib/account/phrase-keys'

export type AccountKind = 'social' | 'phrase'

/** The account the session is signed in to (public data only). */
export type StoredAccount = {
  address: string
  kind: AccountKind
  /** Social accounts only. */
  zkLogin?: { iss: string; addressSeed: string }
  /** Hex ML-DSA-65 key of the phrase member (1952 bytes). */
  phrasePublicKey: string
}

const ACCOUNT_KEY = 'mysocial_account'

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function socialAccountPublicKey(input: {
  iss: string
  addressSeed: string
  phrasePublicKey: PublicKey | string
}): MultiSigPublicKey {
  const phrase =
    typeof input.phrasePublicKey === 'string' ? phrasePublicKeyFromHex(input.phrasePublicKey) : input.phrasePublicKey
  if (phrase.flag() !== 0x07) throw new Error('Social account phrase member must be an ML-DSA-65 key')
  return MultiSigPublicKey.fromPublicKeys({
    threshold: 1,
    publicKeys: [
      {
        publicKey: toZkLoginPublicIdentifier(BigInt(input.addressSeed), input.iss, { legacyAddress: false }),
        weight: 1,
      },
      { publicKey: phrase, weight: 1 },
    ],
  })
}

/** Members must hash to the address; anything else is a corrupt or hostile account record. */
export function verifyAccountMembers(account: StoredAccount): boolean {
  try {
    if (account.kind === 'phrase') {
      return phrasePublicKeyFromHex(account.phrasePublicKey).toMySoAddress() === account.address.toLowerCase()
    }
    if (!account.zkLogin) return false
    return (
      socialAccountPublicKey({ ...account.zkLogin, phrasePublicKey: account.phrasePublicKey }).toMySoAddress() ===
      account.address.toLowerCase()
    )
  } catch {
    return false
  }
}

/** True when `keypair` is this account's phrase member. */
export function isPhraseMember(account: StoredAccount, keypair: Keypair): boolean {
  return bytesToHex(keypair.getPublicKey().toRawBytes()) === account.phrasePublicKey.toLowerCase()
}

export function readStoredAccount(): StoredAccount | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredAccount
    return parsed?.address && parsed.phrasePublicKey && verifyAccountMembers(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function writeStoredAccount(account: StoredAccount): void {
  if (typeof window === 'undefined') return
  if (!verifyAccountMembers(account)) throw new Error("This account's keys don't match its address.")
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ ...account, address: account.address.toLowerCase() }))
}

export function clearStoredAccount(): void {
  if (typeof window === 'undefined') return
  localStorage.removeItem(ACCOUNT_KEY)
}
