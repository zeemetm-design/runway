/**
 * Durable storage for the encrypted vault.
 *
 * The vault is written to IndexedDB and mirrored to localStorage, so a failure or
 * eviction in one store doesn't lose data. Only encrypted data is stored.
 * On load the newest valid copy wins.
 */
import { isVault, type Vault } from './crypto'
import { kvClear, kvGet, kvSet } from './db'

const LS_VAULT = 'runway.vault'
/** Plain flag (no financial data): set once the first-time setup has been completed on this device. */
export const SETUP_FLAG = 'runway.hasCompletedSetup'

export type LoadResult = { status: 'found'; vault: Vault } | { status: 'empty' } | { status: 'error'; error: unknown }

function readMirror(): Vault | undefined {
  try {
    const raw = localStorage.getItem(LS_VAULT)
    if (!raw) return undefined
    const v: unknown = JSON.parse(raw)
    return isVault(v) ? v : undefined
  } catch {
    return undefined
  }
}

function writeMirror(v: Vault): boolean {
  try {
    localStorage.setItem(LS_VAULT, JSON.stringify(v))
    return true
  } catch {
    // Quota exceeded or storage disabled; IndexedDB still holds the data.
    return false
  }
}

const age = (v?: Vault) => v?.savedAt ?? 0

export async function loadVault(): Promise<LoadResult> {
  let idb: Vault | undefined
  let idbError: unknown = null
  try {
    const v = await kvGet<unknown>('vault')
    idb = isVault(v) ? v : undefined
  } catch (e) {
    idbError = e
  }
  const mirror = readMirror()
  const best = !idb ? mirror : !mirror ? idb : age(mirror) > age(idb) ? mirror : idb
  if (best) {
    // Heal whichever copy is missing or older.
    if (best !== idb && !idbError) kvSet('vault', best).catch(() => undefined)
    if (best !== mirror) writeMirror(best)
    return { status: 'found', vault: best }
  }
  if (idbError) return { status: 'error', error: idbError }
  return { status: 'empty' }
}

/** Saves to both stores. Succeeds if at least one store accepted the write. */
export async function writeVault(v: Vault): Promise<void> {
  const mirrored = writeMirror(v)
  try {
    await kvSet('vault', v)
  } catch (e) {
    if (!mirrored) throw e
  }
}

/** When the newest stored copy was saved (from the localStorage mirror; cheap and synchronous). 0 if unknown. */
export function storedSavedAt(): number {
  return age(readMirror())
}

export async function clearVault(): Promise<void> {
  try {
    localStorage.removeItem(LS_VAULT)
    localStorage.removeItem(SETUP_FLAG)
  } catch {
    /* ignore */
  }
  await kvClear()
}

export const setupDoneOnDevice = (): boolean => {
  try {
    return localStorage.getItem(SETUP_FLAG) === 'true'
  } catch {
    return false
  }
}

export const markSetupDone = () => {
  try {
    localStorage.setItem(SETUP_FLAG, 'true')
  } catch {
    /* ignore */
  }
}
