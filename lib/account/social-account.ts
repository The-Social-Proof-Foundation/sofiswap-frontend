/**
 * Social accounts: every Google/Apple sign-up is the 1-of-2 multisig
 * {zkLogin member (index 0), phrase Ed25519 member (index 1)}, weights 1, threshold 1.
 * Member order is part of the address and must match myso-ts-sdks `createSocialAccount`,
 * mysocial-frontend, the Swift kit and the salt service.
 */

import type { PublicKey } from '@socialproof/myso/cryptography'
import { Ed25519PublicKey, type Ed25519Keypair } from '@socialproof/myso/keypairs/ed25519'
import { MultiSigPublicKey } from '@socialproof/myso/multisig'
import { toZkLoginPublicIdentifier } from '@socialproof/myso/zklogin'

export type AccountKind = 'social' | 'phrase'

/** The account the session is signed in to (public data only). */
export type StoredAccount = {
  address: string
  kind: AccountKind
  /** Social accounts only. */
  zkLogin?: { iss: string; addressSeed: string }
  /** Hex Ed25519 key of the phrase member. */
  phrasePublicKey: string
}

const ACCOUNT_KEY = 'mysocial_account'

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function socialAccountPublicKey(input: {
  iss: string
  addressSeed: string
  phrasePublicKey: PublicKey | string
}): MultiSigPublicKey {
  const phrase =
    typeof input.phrasePublicKey === 'string'
      ? new Ed25519PublicKey(hexToBytes(input.phrasePublicKey))
      : input.phrasePublicKey
  if (phrase.flag() !== 0x00) throw new Error('Social account phrase member must be an Ed25519 key')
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
      return new Ed25519PublicKey(hexToBytes(account.phrasePublicKey)).toMySoAddress() === account.address.toLowerCase()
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
export function isPhraseMember(account: StoredAccount, keypair: Ed25519Keypair): boolean {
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
