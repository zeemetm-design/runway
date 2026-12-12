/**
 * Secondary data providers:
 *  - CoinGecko (crypto prices & charts). Works without a key at low rate limits; a free demo key raises them.
 *  - Twelve Data (daily price history for stocks/ETFs). Free key, 8 calls/min, 800/day.
 *  - U.S. Treasury Fiscal Data (average interest rate on Treasury bills, monthly). No key.
 */
import { cached, getJson, Limiter, MarketError, type Fetched } from './http'

/* ---------------- CoinGecko ---------------- */

const CG = 'https://api.coingecko.com/api/v3'
const cgKeyless = new Limiter(4, 60_000, 2_000)
const cgKeyed = new Limiter(60, 60_000, 400)

export interface CoinMarket {
  id: string
  symbol: string
  name: string
  price: number
  changePct24h: number | null
  marketCap: number | null
  rank: number | null
  sparkline: number[]
  lastUpdated: number
}

export interface CoinHit {
  id: string
  symbol: string
  name: string
  rank: number | null
}

export class CoinGecko {
  constructor(private demoKey = '') {}

  private call<T>(path: string, params: Record<string, string>): Promise<T> {
    const qs = new URLSearchParams(params)
    if (this.demoKey) qs.set('x_cg_demo_api_key', this.demoKey)
    const lim = this.demoKey ? cgKeyed : cgKeyless
    return lim.run(() => getJson<T>(`${CG}${path}?${qs}`, 'CoinGecko'))
  }

  markets(limit = 10): Promise<Fetched<CoinMarket[]>> {
    return cached(`cg:markets:${limit}`, 5 * 60_000, async () => {
      const r = await this.call<
        { id: string; symbol: string; name: string; current_price: number; price_change_percentage_24h: number | null; market_cap: number | null; market_cap_rank: number | null; sparkline_in_7d?: { price: number[] }; last_updated: string }[]
      >('/coins/markets', { vs_currency: 'usd', order: 'market_cap_desc', per_page: String(limit), page: '1', sparkline: 'true' })
      if (!Array.isArray(r)) throw new MarketError('CoinGecko sent an unexpected response.')
      return r.map((c) => ({
        id: c.id,
        symbol: c.symbol.toUpperCase(),
        name: c.name,
        price: c.current_price,
        changePct24h: c.price_change_percentage_24h,
        marketCap: c.market_cap,
        rank: c.market_cap_rank,
        sparkline: (c.sparkline_in_7d?.price ?? []).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 42)) === 0),
        lastUpdated: Date.parse(c.last_updated) || Date.now(),
      }))
    })
  }

  /** Prices for coin ids (e.g. "bitcoin"). */
  prices(ids: string[]): Promise<Fetched<Record<string, { price: number; changePct24h: number | null }>>> {
    const list = [...new Set(ids.map((i) => i.toLowerCase()))].sort()
    return cached(`cg:price:${list.join(',')}`, 5 * 60_000, async () => {
      if (!list.length) return {}
      const r = await this.call<Record<string, { usd?: number; usd_24h_change?: number }>>('/simple/price', { ids: list.join(','), vs_currencies: 'usd', include_24hr_change: 'true' })
      const out: Record<string, { price: number; changePct24h: number | null }> = {}
      for (const [id, v] of Object.entries(r ?? {})) if (typeof v.usd === 'number') out[id] = { price: v.usd, changePct24h: v.usd_24h_change ?? null }
      return out
    })
  }

  search(q: string): Promise<Fetched<CoinHit[]>> {
    return cached(`cg:search:${q.toLowerCase()}`, 86400_000, async () => {
      const r = await this.call<{ coins?: { id: string; symbol: string; name: string; market_cap_rank: number | null }[] }>('/search', { query: q })
      return (r?.coins ?? []).slice(0, 10).map((c) => ({ id: c.id, symbol: c.symbol.toUpperCase(), name: c.name, rank: c.market_cap_rank }))
    })
  }

  chart(id: string, days = 365): Promise<Fetched<{ t: number; v: number }[]>> {
    return cached(`cg:chart:${id}:${days}`, 6 * 3600_000, async () => {
      const r = await this.call<{ prices?: [number, number][] }>(`/coins/${encodeURIComponent(id)}/market_chart`, { vs_currency: 'usd', days: String(days), interval: 'daily' })
      return (r?.prices ?? []).map(([t, v]) => ({ t, v }))
    })
  }
}

/* ---------------- Twelve Data ---------------- */

const TD = 'https://api.twelvedata.com'
const tdLimiter = new Limiter(7, 60_000, 500)

export interface Bar {
  /** YYYY-MM-DD */
  date: string
  close: number
}

export class TwelveData {
  constructor(private apiKey: string) {}

  get hasKey() {
    return !!this.apiKey
  }

  /** Daily closes, oldest first. ~1 trading year by default. */
  daily(symbol: string, points = 260): Promise<Fetched<Bar[]>> {
    const s = symbol.toUpperCase()
    if (!this.apiKey) return Promise.reject(new MarketError('Add a free Twelve Data key in Settings to see price history.', 'no-key'))
    return cached(`td:daily:${s}:${points}`, 12 * 3600_000, async () => {
      const qs = new URLSearchParams({ symbol: s, interval: '1day', outputsize: String(points), apikey: this.apiKey, order: 'ASC' })
      const r = await tdLimiter.run(() =>
        getJson<{ status?: string; code?: number; message?: string; values?: { datetime: string; close: string }[] }>(`${TD}/time_series?${qs}`, 'Twelve Data'),
      )
      if (r.status === 'error') {
        if (r.code === 401 || r.code === 403) throw new MarketError('Twelve Data rejected the key (or this symbol needs a paid plan).', 'auth')
        if (r.code === 429) throw new MarketError('Twelve Data rate limit reached. Try again in a minute.', 'rate')
        throw new MarketError(r.message || 'Twelve Data has no history for that symbol.', 'not-found')
      }
      const bars = (r.values ?? []).map((v) => ({ date: v.datetime.slice(0, 10), close: Number(v.close) })).filter((b) => Number.isFinite(b.close))
      bars.sort((a, b) => a.date.localeCompare(b.date))
      // An empty answer is not data; don't cache it (the last good copy is kept instead).
      if (!bars.length) throw new MarketError('Twelve Data returned no history for that symbol.', 'not-found')
      return bars
    })
  }
}

/* ---------------- U.S. Treasury Fiscal Data ---------------- */

const FISCAL = 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates'

export interface TreasuryRate {
  ratePct: number
  /** month-end date the average applies to (YYYY-MM-DD) */
  recordDate: string
  source: string
}

/** Average interest rate on marketable Treasury bills (monthly), a benchmark that savings rates tend to track. */
export function treasuryBillRate(): Promise<Fetched<TreasuryRate>> {
  return cached('ust:tbill', 24 * 3600_000, async () => {
    const qs = new URLSearchParams({ filter: 'security_desc:eq:Treasury Bills', sort: '-record_date', 'page[size]': '1', fields: 'record_date,security_desc,avg_interest_rate_amt' })
    const r = await getJson<{ data?: { record_date: string; avg_interest_rate_amt: string }[] }>(`${FISCAL}?${qs}`, 'U.S. Treasury')
    const row = r?.data?.[0]
    const rate = row ? Number(row.avg_interest_rate_amt) : NaN
    if (!row || !Number.isFinite(rate)) throw new MarketError('Treasury rate data is unavailable right now.')
    return { ratePct: rate, recordDate: row.record_date, source: 'U.S. Treasury Fiscal Data, Average Interest Rates on U.S. Treasury Securities' }
  })
}

/**
 * FDIC national average savings rate. FDIC publishes this monthly; there is no CORS-friendly API,
 * so this is a dated reference value. Source: FDIC National Rates (FRED series SNDR), July 2026.
 */
export const FDIC_NATIONAL_SAVINGS = { ratePct: 0.38, asOf: 'July 2026', source: 'FDIC National Rates and Rate Caps (FRED: SNDR)', url: 'https://fred.stlouisfed.org/series/SNDR' }
