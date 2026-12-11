/**
 * Shared plumbing for market data: caching, rate limiting and error handling.
 * Only ticker symbols / coin ids and your API keys are ever sent, never your amounts.
 */

export type MarketErrorKind = 'no-key' | 'auth' | 'rate' | 'network' | 'not-found' | 'unsupported' | 'bad-response'

export class MarketError extends Error {
  constructor(
    message: string,
    public kind: MarketErrorKind = 'bad-response',
  ) {
    super(message)
  }
}

export interface Fetched<T> {
  data: T
  /** when this data was fetched from the provider (ms) */
  fetchedAt: number
  fromCache: boolean
  /** served from cache after a failed refresh */
  stale: boolean
}

/* ---------- rate limiting ---------- */

export class Limiter {
  private stamps: number[] = []
  private chain: Promise<unknown> = Promise.resolve()
  constructor(
    private maxPerWindow: number,
    private windowMs: number,
    private minGapMs: number,
  ) {}

  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(async () => {
      for (;;) {
        const now = Date.now()
        this.stamps = this.stamps.filter((t) => now - t < this.windowMs)
        const last = this.stamps[this.stamps.length - 1] ?? 0
        const waitGap = last + this.minGapMs - now
        const waitWindow = this.stamps.length >= this.maxPerWindow ? this.stamps[0] + this.windowMs - now : 0
        const wait = Math.max(waitGap, waitWindow)
        if (wait <= 0) break
        await new Promise((r) => setTimeout(r, wait))
      }
      this.stamps.push(Date.now())
      return fn()
    })
    this.chain = next.catch(() => undefined)
    return next
  }
}

/* ---------- caching ---------- */

const PREFIX = 'runway.mkt.'
const memory = new Map<string, { at: number; value: unknown }>()
const inflight = new Map<string, Promise<Fetched<unknown>>>()

function readStore<T>(key: string): { at: number; value: T } | null {
  const m = memory.get(key)
  if (m) return m as { at: number; value: T }
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { at: number; value: T }
    memory.set(key, parsed)
    return parsed
  } catch {
    return null
  }
}

function writeStore(key: string, value: unknown) {
  const entry = { at: Date.now(), value }
  memory.set(key, entry)
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(entry))
  } catch {
    // storage full: drop the oldest market entries and keep going
    pruneCache(50)
  }
}

export function pruneCache(keep = 400) {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX))
    if (keys.length <= keep) return
    const aged = keys
      .map((k) => {
        try {
          return { k, at: (JSON.parse(localStorage.getItem(k) ?? '{}') as { at?: number }).at ?? 0 }
        } catch {
          return { k, at: 0 }
        }
      })
      .sort((a, b) => a.at - b.at)
    for (const { k } of aged.slice(0, aged.length - keep)) localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

export function clearMarketCache() {
  memory.clear()
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

/**
 * Return cached data if fresh; otherwise load it. If loading fails and something is cached,
 * return the cached value marked stale instead of throwing.
 */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, force = false): Promise<Fetched<T>> {
  const hit = readStore<T>(key)
  if (hit && !force && Date.now() - hit.at < ttlMs) return { data: hit.value, fetchedAt: hit.at, fromCache: true, stale: false }
  const running = inflight.get(key) as Promise<Fetched<T>> | undefined
  if (running) return running
  const p = (async () => {
    try {
      const value = await load()
      writeStore(key, value)
      return { data: value, fetchedAt: Date.now(), fromCache: false, stale: false }
    } catch (e) {
      if (hit && !(e instanceof MarketError && e.kind === 'auth')) return { data: hit.value, fetchedAt: hit.at, fromCache: true, stale: true }
      throw e
    } finally {
      inflight.delete(key)
    }
  })()
  inflight.set(key, p as Promise<Fetched<unknown>>)
  return p
}

/* ---------- fetch ---------- */

export async function getJson<T>(url: string, provider: string, init?: RequestInit, timeoutMs = 15_000): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  let res: Response
  try {
    res = await fetch(url, { ...init, signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
  } catch {
    throw new MarketError(
      typeof navigator !== 'undefined' && !navigator.onLine ? 'You’re offline.' : `Couldn’t reach ${provider}. Check your connection and try again.`,
      'network',
    )
  } finally {
    clearTimeout(timer)
  }
  if (res.status === 401 || res.status === 403) throw new MarketError(`${provider} rejected the request. The API key may be wrong, or this data needs a paid plan.`, 'auth')
  if (res.status === 429) throw new MarketError(`${provider} rate limit reached. Try again in a minute.`, 'rate')
  if (res.status === 404) throw new MarketError(`${provider} has no data for that.`, 'not-found')
  if (!res.ok) throw new MarketError(`${provider} returned an error (${res.status}).`, 'bad-response')
  try {
    return (await res.json()) as T
  } catch {
    throw new MarketError(`${provider} sent an unreadable response.`, 'bad-response')
  }
}

/** YYYY-MM-DD in local time */
export function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
