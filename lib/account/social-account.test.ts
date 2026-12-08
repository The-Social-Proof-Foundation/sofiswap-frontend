import assert from 'node:assert/strict'
import test from 'node:test'

import { Ed25519Keypair } from '@socialproof/myso/keypairs/ed25519'

import { deriveAccountKeys } from './phrase-keys'
import { bytesToHex, socialAccountPublicKey, verifyAccountMembers, type StoredAccount } from './social-account'

// Shared with myso-ts-sdks social-account-vectors.json, myso-keys pq-social-account-vectors.json,
// mysocial-frontend and the salt service.
const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const GOOGLE_SEED = '13322897930163218532266430409510394316985274769125667290600321564259466511711'
const GOOGLE_ADDRESS = '0xd8df2cc659c2e24bf745fd41f6cbb1dd9d1030def86f3d18b518757744a458c5'
const APPLE_ADDRESS = '0x538983979c9429f7b1b6491caa08ee641368b47d77262431d7434502cbcf6c30'
const PHRASE_ADDRESS = '0x7611b857950ea5d6fd1033c82f87fe4b7ceaa077d6577ff9ca156ac9278fbb06'

const phrase = deriveAccountKeys(MNEMONIC).accountKey

test('phrase member is ML-DSA-65 at the shared vector', () => {
  assert.equal(phrase.getKeyScheme(), 'MLDSA65')
  assert.equal(phrase.toMySoAddress(), PHRASE_ADDRESS)
})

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
    APPLE_ADDRESS,
  )
})

test('an Ed25519 phrase member is refused', () => {
  const ed = Ed25519Keypair.deriveKeypair(MNEMONIC, "m/44'/6976'/0'/0'/0'")
  assert.throws(() => socialAccountPublicKey({ iss: 'https://accounts.google.com', addressSeed: GOOGLE_SEED, phrasePublicKey: ed.getPublicKey() }))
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
  assert.equal(
    verifyAccountMembers({ address: PHRASE_ADDRESS, kind: 'phrase', phrasePublicKey: account.phrasePublicKey }),
    true,
  )
})
