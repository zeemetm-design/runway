import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { CoinGecko, Finnhub, MarketError, TwelveData, type Fetched } from './market'

/** Data providers built from the keys saved in Settings. */
export function useProviders() {
  const { data } = useStore()
  const s = data.settings
  const finnhub = useMemo(() => new Finnhub(s.apiKey), [s.apiKey])
  const twelve = useMemo(() => new TwelveData(s.twelveDataKey), [s.twelveDataKey])
  const coins = useMemo(() => new CoinGecko(s.coingeckoKey), [s.coingeckoKey])
  return { finnhub, twelve, coins }
}

export interface FetchState<T> {
  data: T | undefined
  fetchedAt: number | null
  stale: boolean
  fromCache: boolean
  error: MarketError | Error | null
  loading: boolean
  reload: () => void
}

/**
 * Run an async loader that returns Fetched<T>. Re-runs when `key` changes. `reload()` forces a refresh.
 * Pass key = null to skip loading.
 */
export function useFetched<T>(key: string | null, load: (force: boolean) => Promise<Fetched<T>>): FetchState<T> {
  const [state, setState] = useState<Omit<FetchState<T>, 'reload'>>({ data: undefined, fetchedAt: null, stale: false, fromCache: false, error: null, loading: !!key })
  const loadRef = useRef(load)
  loadRef.current = load
  const [nonce, setNonce] = useState(0)
  const forceRef = useRef(false)

  useEffect(() => {
    if (!key) {
      setState({ data: undefined, fetchedAt: null, stale: false, fromCache: false, error: null, loading: false })
      return
    }
    let alive = true
    const force = forceRef.current
    forceRef.current = false
    setState((s) => ({ ...s, loading: true, error: null }))
    loadRef
      .current(force)
      .then((r) => alive && setState({ data: r.data, fetchedAt: r.fetchedAt, stale: r.stale, fromCache: r.fromCache, error: null, loading: false }))
      .catch((e: unknown) => alive && setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e : new Error(String(e)) })))
    return () => {
      alive = false
    }
  }, [key, nonce])

  const reload = useCallback(() => {
    forceRef.current = true
    setNonce((n) => n + 1)
  }, [])
  return { ...state, reload }
}

/** Data-status badge kind for a fetched result. */
export function fetchedKind(s: { stale: boolean; fromCache: boolean }): 'stale' | 'cached' | 'delayed' {
  return s.stale ? 'stale' : s.fromCache ? 'cached' : 'delayed'
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [q])
  return m
}

/* ---------- live prices for holdings ---------- */

export interface PriceState {
  prices: Record<string, import('./finance/portfolio').PriceInfo>
  fetchedAt: number | null
  loading: boolean
  /** symbol → message */
  errors: Record<string, string>
  anyStale: boolean
  reload: () => void
}

/** Fetch current prices for market tickers (Finnhub) and crypto ids (CoinGecko). Keys match priceKey(). */
export function usePrices(holdings: { symbol: string; priceSource: 'market' | 'crypto' | 'manual' }[]): PriceState {
  const { finnhub, coins } = useProviders()
  const market = [...new Set(holdings.filter((h) => h.priceSource === 'market').map((h) => h.symbol.toUpperCase()))].sort()
  const crypto = [...new Set(holdings.filter((h) => h.priceSource === 'crypto').map((h) => h.symbol.toLowerCase()))].sort()
  const key = `${market.join(',')}|${crypto.join(',')}`
  const [state, setState] = useState<Omit<PriceState, 'reload'>>({ prices: {}, fetchedAt: null, loading: false, errors: {}, anyStale: false })
  const [nonce, setNonce] = useState(0)
  const forceRef = useRef(false)

  useEffect(() => {
    if (!market.length && !crypto.length) {
      setState({ prices: {}, fetchedAt: null, loading: false, errors: {}, anyStale: false })
      return
    }
    let alive = true
    const force = forceRef.current
    forceRef.current = false
    setState((s) => ({ ...s, loading: true }))
    ;(async () => {
      const prices: PriceState['prices'] = {}
      const errors: Record<string, string> = {}
      let oldest = Infinity
      let anyStale = false
      if (market.length) {
        if (!finnhub.hasKey) for (const s of market) errors[s] = 'Add a Finnhub key in Settings for live prices.'
        else {
          const r = await finnhub.quotes(market, force)
          for (const [s, v] of Object.entries(r)) {
            if (v instanceof MarketError) errors[s] = v.message
            else {
              prices[`market:${s}`] = { priceCents: Math.round(v.data.price * 100), dayChangePct: v.data.changePct, cached: v.fromCache }
              oldest = Math.min(oldest, v.fetchedAt)
              anyStale ||= v.stale
            }
          }
        }
      }
      if (crypto.length) {
        try {
          const r = await coins.prices(crypto)
          for (const id of crypto) {
            const p = r.data[id]
            if (p) prices[`crypto:${id.toUpperCase()}`] = { priceCents: Math.round(p.price * 100), dayChangePct: p.changePct24h, cached: r.fromCache }
            else errors[id] = `No CoinGecko price for “${id}”.`
          }
          oldest = Math.min(oldest, r.fetchedAt)
          anyStale ||= r.stale
        } catch (e) {
          for (const id of crypto) errors[id] = e instanceof Error ? e.message : 'Crypto prices unavailable.'
        }
      }
      if (alive) setState({ prices, errors, loading: false, fetchedAt: Number.isFinite(oldest) ? oldest : null, anyStale })
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce, finnhub, coins])

  const reload = useCallback(() => {
    forceRef.current = true
    setNonce((n) => n + 1)
  }, [])
  return { ...state, reload }
}
