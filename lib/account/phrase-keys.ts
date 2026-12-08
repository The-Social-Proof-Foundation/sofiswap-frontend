/**
 * Keys derived from an account's recovery phrase.
 *
 * - Account key: ML-DSA-65 at m/94'/6976'/0'/0'/0'. The phrase account's own key, or a social
 *   account's phrase member; it keeps authorizing once the network requires post-quantum signatures.
 * - Private-keys key: Ed25519 at m/44'/6976'/0'/0'/0'. Roots private balances, message backup
 *   and the messaging key; never authorizes on-chain transactions. iOS derives the same.
 */

import type { Keypair, PublicKey } from '@socialproof/myso/cryptography'
import { Ed25519Keypair } from '@socialproof/myso/keypairs/ed25519'
import { MLDSA65Keypair, MLDSA65PublicKey } from '@socialproof/myso/keypairs/mldsa65'

export const ACCOUNT_KEY_DERIVATION_PATH = "m/94'/6976'/0'/0'/0'"
export const PRIVATE_KEYS_DERIVATION_PATH = "m/44'/6976'/0'/0'/0'"

const MLDSA65_PUBLIC_KEY_LENGTH = 1952

export type AccountKeys = {
  /** Signs as the account (ML-DSA-65). */
  accountKey: MLDSA65Keypair
  /** Ed25519 key for private balances and message backup. */
  privateKeysKey: Ed25519Keypair
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

/** The phrase member public key (ML-DSA-65) from its stored hex. */
export function phrasePublicKeyFromHex(hex: string): PublicKey {
  const bytes = hexToBytes(hex)
  if (bytes.length !== MLDSA65_PUBLIC_KEY_LENGTH) throw new Error('Phrase public key must be ML-DSA-65.')
  return new MLDSA65PublicKey(bytes)
}

/** Derive both keys from a (validated, normalized) mnemonic. */
export function deriveAccountKeys(mnemonic: string): AccountKeys {
  return {
    accountKey: MLDSA65Keypair.deriveKeypair(mnemonic, ACCOUNT_KEY_DERIVATION_PATH),
    privateKeysKey: Ed25519Keypair.deriveKeypair(mnemonic, PRIVATE_KEYS_DERIVATION_PATH),
  }
}

/** SimpleSignature (base64 `flag || sig || pk`) by `keypair` over UTF-8 `message`, as the salt service verifies. */
export async function simpleSignature(keypair: Keypair, message: string): Promise<string> {
  const signature = await keypair.sign(new TextEncoder().encode(message))
  const publicKey = keypair.getPublicKey().toRawBytes()
  const bytes = new Uint8Array(1 + signature.length + publicKey.length)
  bytes[0] = keypair.getPublicKey().flag()
  bytes.set(signature, 1)
  bytes.set(publicKey, 1 + signature.length)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}
