/**
 * This browser's copy of the account recovery phrase, sealed with a non-extractable AES key in
 * IndexedDB. Same store and layout as mysocial-frontend (per origin).
 */
const DB_NAME = 'mysocial-device-key'
const STORE = 'keys'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function idbGet<T>(key: string): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
        request.onsuccess = () => resolve(request.result as T | undefined)
        request.onerror = () => reject(request.error)
      }),
  )
}

function idbSet(key: string, value: unknown): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put(value, key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      }),
  )
}

async function deviceKey(): Promise<CryptoKey> {
  const existing = await idbGet<CryptoKey>('device-key')
  if (existing) return existing
  const created = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  await idbSet('device-key', created)
  return created
}

async function sealText(keyName: string, value: string): Promise<void> {
  const key = await deviceKey()
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = new TextEncoder().encode(value)
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.byteLength) as ArrayBuffer),
  )
  await idbSet(keyName, { iv: Array.from(iv), cipher: Array.from(cipher) })
}

async function openText(keyName: string): Promise<string | null> {
  const wrapped = await idbGet<{ iv: number[]; cipher: number[] }>(keyName)
  const key = await idbGet<CryptoKey>('device-key')
  if (!wrapped || !key) return null
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(wrapped.iv) },
      key,
      new Uint8Array(wrapped.cipher),
    )
    return new TextDecoder().decode(plain)
  } catch {
    return null
  }
}

export async function enrollDeviceMnemonic(mnemonic: string): Promise<void> {
  await sealText('wrapped-mnemonic', mnemonic.trim())
}

export async function readDeviceMnemonic(): Promise<string | null> {
  const phrase = await openText('wrapped-mnemonic')
  if (!phrase || phrase.trim().split(/\s+/).length < 12) return null
  return phrase.trim()
}
