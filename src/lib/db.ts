/** Minimal IndexedDB key/value store. Only encrypted data is written here. */

const DB_NAME = 'runway'
const STORE = 'kv'

let dbPromise: Promise<IDBDatabase> | null = null

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => {
        const d = req.result
        // iOS can drop the connection while the app is suspended; reopen on next use.
        d.onclose = () => resetDb()
        d.onversionchange = () => {
          d.close()
          resetDb()
        }
        resolve(d)
      }
      req.onerror = () => {
        resetDb()
        reject(req.error)
      }
      req.onblocked = () => reject(new Error('Storage is blocked by another tab'))
    })
  }
  return dbPromise
}

export function resetDb() {
  dbPromise = null
}

function once<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        let tx: IDBTransaction
        let req: IDBRequest
        try {
          tx = d.transaction(STORE, mode, { durability: 'strict' })
          req = fn(tx.objectStore(STORE))
        } catch (e) {
          reject(e)
          return
        }
        tx.oncomplete = () => resolve(req.result as T)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted'))
      }),
  )
}

/** Runs a transaction, reopening the database and retrying if the connection was lost (a known iOS issue after backgrounding). */
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  let last: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await once<T>(mode, fn)
    } catch (e) {
      last = e
      resetDb()
      await new Promise((r) => setTimeout(r, 100 * (attempt + 1)))
    }
  }
  throw last
}

export const kvGet = <T>(key: string) => run<T | undefined>('readonly', (s) => s.get(key))
export const kvSet = (key: string, value: unknown) => run<void>('readwrite', (s) => s.put(value, key))
export const kvDel = (key: string) => run<void>('readwrite', (s) => s.delete(key))
export const kvClear = () => run<void>('readwrite', (s) => s.clear())
