/** A recovery salt is the decimal integer stored by the salt server. */

const LABELED_SALT = /recovery salt:\s*([0-9]+)/i

export function parseRecoverySalt(input: string): string | null {
  const text = input.replace(/^\uFEFF/, '').trim()
  if (!text) return null
  const labeled = text.match(LABELED_SALT)
  if (labeled?.[1]) return labeled[1]
  if (/^[0-9]+$/.test(text)) return text
  return null
}

export function randomZkLoginSalt(): string {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return BigInt(`0x${hex}`).toString()
}

export type RecoverySaltChoice = { kind: 'paste'; salt: string } | { kind: 'new' }

type Listener = () => void

let open = false
let pending: ((choice: RecoverySaltChoice) => void) | null = null
const listeners = new Set<Listener>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

export function recoverySaltPromptOpen(): boolean {
  return open
}

export function subscribeRecoverySaltPrompt(onStoreChange: Listener): () => void {
  listeners.add(onStoreChange)
  return () => {
    listeners.delete(onStoreChange)
  }
}

/** Resolves when the sign-in overlay submits a pasted salt or a new wallet. */
export function requestRecoverySaltChoice(): Promise<RecoverySaltChoice> {
  if (pending) return Promise.reject(new Error('A recovery salt prompt is already open.'))
  open = true
  emit()
  return new Promise((resolve) => {
    pending = (choice) => {
      pending = null
      open = false
      emit()
      resolve(choice)
    }
  })
}

export function submitRecoverySaltChoice(choice: RecoverySaltChoice): void {
  pending?.(choice)
}
