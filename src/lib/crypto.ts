/** PIN-derived encryption for everything stored on the device. */

export const PBKDF2_ITERATIONS = 310_000

export interface Vault {
  v: 1
  kind: 'runway-vault'
  iter: number
  pinLength: number
  salt: string
  iv: string
  ct: string
  /** when this copy was written (ms); used to pick the newest copy on load */
  savedAt?: number
}

const enc = new TextEncoder()
const dec = new TextDecoder()

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function deriveKey(pin: string, salt: Uint8Array<ArrayBuffer>, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export interface Session {
  key: CryptoKey
  salt: string
  iter: number
  pinLength: number
}

export async function seal(session: Session, data: unknown): Promise<Vault> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, session.key, enc.encode(JSON.stringify(data)))
  return {
    v: 1,
    kind: 'runway-vault',
    iter: session.iter,
    pinLength: session.pinLength,
    salt: session.salt,
    iv: toB64(iv),
    ct: toB64(ct),
    savedAt: Date.now(),
  }
}

export async function newSession(pin: string, iterations = PBKDF2_ITERATIONS): Promise<Session> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey(pin, salt, iterations)
  return { key, salt: toB64(salt), iter: iterations, pinLength: pin.length }
}

export class WrongPinError extends Error {
  constructor() {
    super('Wrong PIN')
  }
}

/** Decrypt a vault. Throws WrongPinError if the PIN is wrong (AES-GCM authentication fails). */
export async function open<T>(pin: string, vault: Vault): Promise<{ data: T; session: Session }> {
  const key = await deriveKey(pin, fromB64(vault.salt), vault.iter)
  let plain: ArrayBuffer
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(vault.iv) }, key, fromB64(vault.ct))
  } catch {
    throw new WrongPinError()
  }
  return {
    data: JSON.parse(dec.decode(plain)) as T,
    session: { key, salt: vault.salt, iter: vault.iter, pinLength: vault.pinLength },
  }
}

/** Decrypt a vault with an already-unlocked session (same PIN and salt). Used to pick up saves from another window. */
export async function openWithSession<T>(session: Session, vault: Vault): Promise<T> {
  if (vault.salt !== session.salt || vault.iter !== session.iter) throw new WrongPinError()
  let plain: ArrayBuffer
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(vault.iv) }, session.key, fromB64(vault.ct))
  } catch {
    throw new WrongPinError()
  }
  return JSON.parse(dec.decode(plain)) as T
}

export function isVault(x: unknown): x is Vault {
  if (!x || typeof x !== 'object') return false
  const v = x as Record<string, unknown>
  return (
    v.kind === 'runway-vault' &&
    typeof v.salt === 'string' &&
    typeof v.iv === 'string' &&
    typeof v.ct === 'string' &&
    typeof v.iter === 'number' &&
    typeof v.pinLength === 'number'
  )
}
