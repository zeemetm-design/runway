/**
 * Finnhub (https://finnhub.io) free tier: US stock/ETF quotes, profiles, basic metrics,
 * symbol search, market news, company news and market status. Free-tier quotes for US
 * listings; data may be delayed. Historical candles are not on the free tier (see twelvedata.ts).
 */
import { cached, getJson, Limiter, MarketError, ymd, type Fetched } from './http'

const BASE = 'https://finnhub.io/api/v1'
// Free tier: 60 calls/min. Stay a little under, with a small gap between calls.
const limiter = new Limiter(55, 60_000, 120)

export interface Quote {
  symbol: string
  price: number
  change: number
  changePct: number
  prevClose: number
  open: number
  high: number
  low: number
  /** provider timestamp of the last trade (ms) */
  updatedAt: number
}
export interface Profile {
  name: string
  industry: string
  exchange: string
  country: string
  marketCapMillions: number | null
  ipo: string | null
  weburl: string | null
}
export interface Metrics {
  high52: number | null
  low52: number | null
  pe: number | null
  beta: number | null
  dividendYieldPct: number | null
  marketCapMillions: number | null
}
export interface SearchHit {
  symbol: string
  description: string
  type: string
}
export interface NewsItem {
  id: string
  headline: string
  summary: string
  source: string
  url: string
  datetime: number
  related: string
}
export interface MarketStatus {
  isOpen: boolean
  session: string | null
  holiday: string | null
  fetchedAt: number
}

export class Finnhub {
  constructor(private apiKey: string) {}

  get hasKey() {
    return !!this.apiKey
  }

  private call<T>(path: string, params: Record<string, string>): Promise<T> {
    if (!this.apiKey) return Promise.reject(new MarketError('Add a free Finnhub API key in Settings to load market data.', 'no-key'))
    const qs = new URLSearchParams({ ...params, token: this.apiKey })
    return limiter.run(() => getJson<T>(`${BASE}${path}?${qs}`, 'Finnhub'))
  }

  quote(symbol: string, force = false): Promise<Fetched<Quote>> {
    const s = symbol.toUpperCase()
    return cached(`fh:quote:${s}`, 5 * 60_000, async () => {
      const r = await this.call<{ c: number; d: number | null; dp: number | null; pc: number; o: number; h: number; l: number; t: number }>('/quote', { symbol: s })
      if (!r || !r.c) throw new MarketError(`No price found for ${s}.`, 'not-found')
      return { symbol: s, price: r.c, change: r.d ?? 0, changePct: r.dp ?? 0, prevClose: r.pc, open: r.o, high: r.h, low: r.l, updatedAt: r.t * 1000 }
    }, force)
  }

  /** Quotes for many symbols; failures are returned per symbol instead of failing the batch. */
  async quotes(symbols: string[], force = false): Promise<Record<string, Fetched<Quote> | MarketError>> {
    const out: Record<string, Fetched<Quote> | MarketError> = {}
    await Promise.all(
      [...new Set(symbols.map((s) => s.toUpperCase()))].map(async (s) => {
        try {
          out[s] = await this.quote(s, force)
        } catch (e) {
          out[s] = e instanceof MarketError ? e : new MarketError(String(e))
        }
      }),
    )
    return out
  }

  profile(symbol: string): Promise<Fetched<Profile | null>> {
    const s = symbol.toUpperCase()
    return cached(`fh:profile:${s}`, 7 * 86400_000, async () => {
      const r = await this.call<{ name?: string; finnhubIndustry?: string; exchange?: string; country?: string; marketCapitalization?: number; ipo?: string; weburl?: string }>(
        '/stock/profile2',
        { symbol: s },
      )
      if (!r?.name) return null
      return {
        name: r.name,
        industry: r.finnhubIndustry ?? '',
        exchange: r.exchange ?? '',
        country: r.country ?? '',
        marketCapMillions: r.marketCapitalization ?? null,
        ipo: r.ipo ?? null,
        weburl: r.weburl ?? null,
      }
    })
  }

  metrics(symbol: string): Promise<Fetched<Metrics>> {
    const s = symbol.toUpperCase()
    return cached(`fh:metric:${s}`, 86400_000, async () => {
      const r = await this.call<{ metric?: Record<string, number | null> }>('/stock/metric', { symbol: s, metric: 'all' })
      const m = r?.metric ?? {}
      const num = (k: string) => (typeof m[k] === 'number' ? (m[k] as number) : null)
      return {
        high52: num('52WeekHigh'),
        low52: num('52WeekLow'),
        pe: num('peTTM') ?? num('peBasicExclExtraTTM'),
        beta: num('beta'),
        dividendYieldPct: num('currentDividendYieldTTM') ?? num('dividendYieldIndicatedAnnual'),
        marketCapMillions: num('marketCapitalization'),
      }
    })
  }

  search(q: string): Promise<Fetched<SearchHit[]>> {
    const query = q.trim()
    return cached(`fh:search:${query.toUpperCase()}`, 86400_000, async () => {
      const r = await this.call<{ result?: { symbol: string; description: string; type: string }[] }>('/search', { q: query, exchange: 'US' })
      return (r?.result ?? [])
        .filter((h) => h.symbol && !h.symbol.includes(':'))
        .slice(0, 15)
        .map((h) => ({ symbol: h.symbol, description: h.description, type: h.type }))
    })
  }

  news(category: 'general' | 'forex' | 'crypto' | 'merger' = 'general'): Promise<Fetched<NewsItem[]>> {
    return cached(`fh:news:${category}`, 15 * 60_000, async () => {
      const r = await this.call<{ id: number; headline: string; summary: string; source: string; url: string; datetime: number; related: string }[]>('/news', { category })
      return (Array.isArray(r) ? r : []).slice(0, 40).map(normalizeNews)
    })
  }

  companyNews(symbol: string, days = 14): Promise<Fetched<NewsItem[]>> {
    const s = symbol.toUpperCase()
    const to = new Date()
    const from = new Date(to.getTime() - days * 86400_000)
    return cached(`fh:cnews:${s}`, 30 * 60_000, async () => {
      const r = await this.call<{ id: number; headline: string; summary: string; source: string; url: string; datetime: number; related: string }[]>('/company-news', {
        symbol: s,
        from: ymd(from),
        to: ymd(to),
      })
      return (Array.isArray(r) ? r : []).slice(0, 20).map(normalizeNews)
    })
  }

  marketStatus(): Promise<Fetched<MarketStatus>> {
    return cached('fh:status', 5 * 60_000, async () => {
      const r = await this.call<{ isOpen: boolean; session?: string | null; holiday?: string | null }>('/stock/market-status', { exchange: 'US' })
      return { isOpen: !!r.isOpen, session: r.session ?? null, holiday: r.holiday ?? null, fetchedAt: Date.now() }
    })
  }
}

function normalizeNews(n: { id: number; headline: string; summary: string; source: string; url: string; datetime: number; related: string }): NewsItem {
  return {
    id: String(n.id),
    headline: n.headline ?? '',
    summary: n.summary ?? '',
    source: n.source ?? '',
    url: /^https?:\/\//.test(n.url ?? '') ? n.url : '',
    datetime: (n.datetime ?? 0) * 1000,
    related: n.related ?? '',
  }
}

/** US regular-session status from the clock (no holidays), used when Finnhub can't be reached. */
export function clockMarketStatus(now = new Date()): { isOpen: boolean; label: string } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hour12: false }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const wd = get('weekday')
  const mins = Number(get('hour')) * 60 + Number(get('minute'))
  const weekday = !['Sat', 'Sun'].includes(wd)
  const open = weekday && mins >= 570 && mins < 960
  return { isOpen: open, label: open ? 'Market open (regular hours)' : weekday && mins < 570 ? 'Pre-market' : weekday && mins >= 960 && mins < 1200 ? 'After hours' : 'Market closed' }
}
