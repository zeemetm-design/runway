/**
 * Market data. Only ticker symbols and your API key are ever sent, never your amounts.
 * Provider: Finnhub free tier (https://finnhub.io), called directly from the browser.
 */
import type { Risk } from '../types'

export interface Quote {
  price: number
  change: number
  changePct: number
  prevClose: number
  updatedAt: number
}
export interface Profile {
  name: string
  industry: string
}
export interface Metrics {
  high52: number | null
  low52: number | null
}
export interface SearchHit {
  symbol: string
  description: string
  type: string
}

export interface MarketDataProvider {
  quote(symbol: string): Promise<Quote>
  profile(symbol: string): Promise<Profile | null>
  metrics(symbol: string): Promise<Metrics>
  search(q: string): Promise<SearchHit[]>
}

export class MarketError extends Error {}

const BASE = 'https://finnhub.io/api/v1'
const MIN_GAP_MS = 1100 // free tier allows ~60 calls/min; stay well under
const TTL = { quote: 15 * 60_000, profile: 7 * 86400_000, metrics: 86400_000, search: 86400_000 }

let lastCall = 0
let chain: Promise<unknown> = Promise.resolve()

function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(async () => {
    const wait = lastCall + MIN_GAP_MS - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastCall = Date.now()
    return fn()
  })
  chain = next.catch(() => undefined)
  return next
}

interface Cached<T> {
  at: number
  value: T
}
const CACHE_PREFIX = 'runway.mkt.'

function readCache<T>(key: string): Cached<T> | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key)
    return raw ? (JSON.parse(raw) as Cached<T>) : null
  } catch {
    return null
  }
}
function writeCache<T>(key: string, value: T) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), value }))
  } catch {
    /* storage full: ignore */
  }
}
export function clearMarketCache() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k)
}

export function cachedAt(kind: keyof typeof TTL, symbol: string): number | null {
  return readCache(`${kind}:${symbol}`)?.at ?? null
}

export class FinnhubProvider implements MarketDataProvider {
  constructor(private apiKey: string) {}

  private async get<T>(kind: keyof typeof TTL, cacheKey: string, path: string, params: Record<string, string>): Promise<T> {
    const ck = `${kind}:${cacheKey}`
    const hit = readCache<T>(ck)
    if (hit && Date.now() - hit.at < TTL[kind]) return hit.value
    if (!navigator.onLine && hit) return hit.value
    try {
      const value = await throttled(async () => {
        const qs = new URLSearchParams({ ...params, token: this.apiKey })
        const res = await fetch(`${BASE}${path}?${qs}`, { referrerPolicy: 'no-referrer', credentials: 'omit' })
        if (res.status === 401 || res.status === 403) throw new MarketError('API key was rejected (or this data needs a paid plan).')
        if (res.status === 429) throw new MarketError('Rate limit reached, so try again in a minute.')
        if (!res.ok) throw new MarketError(`Market data error (${res.status}).`)
        return (await res.json()) as T
      })
      writeCache(ck, value)
      return value
    } catch (e) {
      if (hit) return hit.value // fall back to stale cache
      throw e instanceof MarketError ? e : new MarketError('Couldn’t reach the market data service. Are you online?')
    }
  }

  async quote(symbol: string): Promise<Quote> {
    const r = await this.get<{ c: number; d: number | null; dp: number | null; pc: number; t: number }>(
      'quote',
      symbol,
      '/quote',
      { symbol },
    )
    if (!r || !r.c) throw new MarketError(`No price found for ${symbol}.`)
    return { price: r.c, change: r.d ?? 0, changePct: r.dp ?? 0, prevClose: r.pc, updatedAt: r.t * 1000 }
  }

  async profile(symbol: string): Promise<Profile | null> {
    try {
      const r = await this.get<{ name?: string; finnhubIndustry?: string }>('profile', symbol, '/stock/profile2', { symbol })
      return r?.name ? { name: r.name, industry: r.finnhubIndustry ?? '' } : null
    } catch {
      return null
    }
  }

  async metrics(symbol: string): Promise<Metrics> {
    try {
      const r = await this.get<{ metric?: Record<string, number> }>('metrics', symbol, '/stock/metric', {
        symbol,
        metric: 'all',
      })
      return { high52: r?.metric?.['52WeekHigh'] ?? null, low52: r?.metric?.['52WeekLow'] ?? null }
    } catch {
      return { high52: null, low52: null }
    }
  }

  async search(q: string): Promise<SearchHit[]> {
    const r = await this.get<{ result?: { symbol: string; description: string; type: string }[] }>(
      'search',
      q.toUpperCase(),
      '/search',
      { q, exchange: 'US' },
    )
    return (r?.result ?? [])
      .filter((h) => !h.symbol.includes('.'))
      .slice(0, 12)
      .map((h) => ({ symbol: h.symbol, description: h.description, type: h.type }))
  }
}

/* ---------- Curated ETF universe (static, educational) ---------- */

export type Role = 'us' | 'intl' | 'bonds' | 'dividend' | 'growth'

export interface Etf {
  symbol: string
  name: string
  role: Role
  /** approximate annual expense ratio in %, verify on the fund's site */
  expenseRatio: number
  why: string
}

export const ETF_DATA_AS_OF = 'late 2025'

export const ETFS: Etf[] = [
  { symbol: 'VTI', name: 'Vanguard Total Stock Market', role: 'us', expenseRatio: 0.03, why: 'Owns ~3,500 US companies in one fund, at a tiny cost.' },
  { symbol: 'ITOT', name: 'iShares Core S&P Total US Stock', role: 'us', expenseRatio: 0.03, why: 'Same idea as VTI from a different provider.' },
  { symbol: 'VOO', name: 'Vanguard S&P 500', role: 'us', expenseRatio: 0.03, why: 'The 500 largest US companies.' },
  { symbol: 'IVV', name: 'iShares Core S&P 500', role: 'us', expenseRatio: 0.03, why: 'S&P 500 alternative to VOO.' },
  { symbol: 'SPLG', name: 'SPDR Portfolio S&P 500', role: 'us', expenseRatio: 0.02, why: 'S&P 500 with a lower share price, so it’s easier to buy whole shares.' },
  { symbol: 'VXUS', name: 'Vanguard Total International Stock', role: 'intl', expenseRatio: 0.05, why: 'Thousands of companies outside the US, for global diversification.' },
  { symbol: 'IXUS', name: 'iShares Core MSCI Total Intl Stock', role: 'intl', expenseRatio: 0.07, why: 'International alternative to VXUS.' },
  { symbol: 'BND', name: 'Vanguard Total Bond Market', role: 'bonds', expenseRatio: 0.03, why: 'Investment-grade US bonds that cushion stock drops.' },
  { symbol: 'AGG', name: 'iShares Core US Aggregate Bond', role: 'bonds', expenseRatio: 0.03, why: 'Bond alternative to BND.' },
  { symbol: 'SCHD', name: 'Schwab US Dividend Equity', role: 'dividend', expenseRatio: 0.06, why: 'Quality dividend-paying US companies.' },
  { symbol: 'QQQM', name: 'Invesco Nasdaq-100', role: 'growth', expenseRatio: 0.15, why: 'Tech-heavy growth tilt; more volatile and overlaps with total-market funds.' },
]

export const ROLE_LABEL: Record<Role, string> = {
  us: 'US stocks',
  intl: 'International stocks',
  bonds: 'Bonds',
  dividend: 'Dividend stocks',
  growth: 'Growth tilt',
}

export interface ModelSlice {
  role: Role
  pct: number
  primary: string
  alternatives: string[]
}

export const MODEL_MIX: Record<Risk, ModelSlice[]> = {
  conservative: [
    { role: 'us', pct: 40, primary: 'VTI', alternatives: ['ITOT', 'VOO'] },
    { role: 'intl', pct: 15, primary: 'VXUS', alternatives: ['IXUS'] },
    { role: 'bonds', pct: 45, primary: 'BND', alternatives: ['AGG'] },
  ],
  balanced: [
    { role: 'us', pct: 60, primary: 'VTI', alternatives: ['ITOT', 'VOO', 'SPLG'] },
    { role: 'intl', pct: 20, primary: 'VXUS', alternatives: ['IXUS'] },
    { role: 'bonds', pct: 20, primary: 'BND', alternatives: ['AGG'] },
  ],
  growth: [
    { role: 'us', pct: 70, primary: 'VTI', alternatives: ['VOO', 'SPLG', 'QQQM'] },
    { role: 'intl', pct: 25, primary: 'VXUS', alternatives: ['IXUS'] },
    { role: 'bonds', pct: 5, primary: 'BND', alternatives: ['AGG'] },
  ],
}

export const etf = (symbol: string) => ETFS.find((e) => e.symbol === symbol)

/** Split an amount (cents) across the model mix. Remainder cents go to the largest slice. */
export function splitByMix(amountCents: number, risk: Risk): { slice: ModelSlice; cents: number }[] {
  const mix = MODEL_MIX[risk]
  const out = mix.map((slice) => ({ slice, cents: Math.floor((amountCents * slice.pct) / 100) }))
  const rem = amountCents - out.reduce((s, x) => s + x.cents, 0)
  out[0].cents += rem
  return out
}
