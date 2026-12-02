import assert from 'node:assert/strict'
import test from 'node:test'

import { Ed25519Keypair } from '@socialproof/myso/keypairs/ed25519'

import { bytesToHex, socialAccountPublicKey, verifyAccountMembers, type StoredAccount } from './social-account'

// Shared with myso-ts-sdks social-account-vectors.json, mysocial-frontend and the salt service.
const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const GOOGLE_SEED = '13322897930163218532266430409510394316985274769125667290600321564259466511711'
const GOOGLE_ADDRESS = '0xb29a3a15f189ee65ac7d500827338e7191247762da96c9d8411f735c3fb8ebbc'

const phrase = Ed25519Keypair.deriveKeypair(MNEMONIC, "m/44'/6976'/0'/0'/0'")

test('social account address matches the shared vector', () => {
  assert.equal(
    socialAccountPublicKey({
      iss: 'https://accounts.google.com',
      addressSeed: GOOGLE_SEED,
      phrasePublicKey: phrase.getPublicKey(),
    }).toMySoAddress(),
    GOOGLE_ADDRESS,
  )
  assert.equal(
    socialAccountPublicKey({
      iss: 'https://appleid.apple.com',
      addressSeed: '1',
      phrasePublicKey: bytesToHex(phrase.getPublicKey().toRawBytes()),
    }).toMySoAddress(),
    '0xb42e2bf9b8b1a4513f5994e741be0f322c113a809e564aac920c0ebd91310e73',
  )
})

test('account members must hash to the address', () => {
  const account: StoredAccount = {
    address: GOOGLE_ADDRESS,
    kind: 'social',
    zkLogin: { iss: 'https://accounts.google.com', addressSeed: GOOGLE_SEED },
    phrasePublicKey: bytesToHex(phrase.getPublicKey().toRawBytes()),
  }
  assert.equal(verifyAccountMembers(account), true)
  assert.equal(verifyAccountMembers({ ...account, address: '0x' + '0'.repeat(64) }), false)
})
