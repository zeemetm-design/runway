import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import { efTargetCents, RISK_LABEL } from '../lib/budget'
import { fmt } from '../lib/money'
import { ETF_DATA_AS_OF, ETFS, FinnhubProvider, MarketError, ROLE_LABEL, etf, splitByMix, type MarketDataProvider, type Metrics, type Profile, type Quote, type SearchHit } from '../lib/market'
import { Banner, Button, Card, Icon, ScreenHeader, cx, inputCls } from '../components/ui'

interface Live {
  quote?: Quote
  profile?: Profile | null
  metrics?: Metrics
  error?: string
}

function useLive(provider: MarketDataProvider | null, symbol: string, full = false): Live {
  const [live, setLive] = useState<Live>({})
  useEffect(() => {
    if (!provider) return
    let alive = true
    provider
      .quote(symbol)
      .then((quote) => alive && setLive((l) => ({ ...l, quote, error: undefined })))
      .catch((e: unknown) => alive && setLive((l) => ({ ...l, error: e instanceof Error ? e.message : 'Error' })))
    if (full) {
      provider.metrics(symbol).then((metrics) => alive && setLive((l) => ({ ...l, metrics })))
      provider.profile(symbol).then((profile) => alive && setLive((l) => ({ ...l, profile })))
    }
    return () => {
      alive = false
    }
  }, [provider, symbol, full])
  return live
}

export function Invest() {
  const { data, update, toast } = useStore()
  const s = data.settings
  const cur = s.currency
  const provider = useMemo(() => (s.apiKey ? new FinnhubProvider(s.apiKey) : null), [s.apiKey])
  const pool = data.balances.investingPoolCents
  const efTarget = efTargetCents(data.expenses, s.efTargetMonths)
  const efFunded = efTarget ? data.balances.emergencyFundCents / efTarget : 1
  const parts = splitByMix(pool, s.risk)
  const lastWeekInvest = data.checkIns[0]?.allocation.investing ?? 0

  return (
    <div>
      <ScreenHeader title="Invest" subtitle="Research & ideas" />

      {efFunded < 0.5 && (
        <div className="mb-4">
          <Banner tone="warn">
            <b>Build your safety net first.</b> Your emergency fund is {Math.round(efFunded * 100)}% funded. Many people finish at least half of it before investing, so a surprise bill doesn’t force you to sell at a bad time.
          </Banner>
        </div>
      )}

      <Card className="mb-4 bg-gradient-to-br from-emerald-600 to-teal-600 !ring-0 text-white">
        <div className="text-xs font-medium uppercase tracking-wide text-emerald-100">Ready to invest</div>
        <div className="text-4xl font-bold tabular-nums">{fmt(pool, cur)}</div>
        <div className="mt-1 text-sm text-emerald-50">
          {lastWeekInvest > 0 ? `+${fmt(lastWeekInvest, cur)} from your latest check-in · ` : ''}
          {fmt(data.balances.investedTotalCents, cur, true)} invested so far
        </div>
        {pool > 0 && (
          <Button
            variant="secondary"
            className="mt-4 w-full !bg-white/20 !text-white active:!bg-white/30"
            onClick={() => {
              const before = data.balances
              update((d) => ({ ...d, balances: { ...d.balances, investedTotalCents: d.balances.investedTotalCents + d.balances.investingPoolCents, investingPoolCents: 0 } }))
              toast(`Marked ${fmt(pool, cur)} as invested 🚀`, () => update((d) => ({ ...d, balances: before })))
            }}
          >
            I invested this: mark it done
          </Button>
        )}
      </Card>

      {!provider && <ApiKeySetup />}

      <Card className="mb-4">
        <h2 className="font-semibold">Suggested mix · {RISK_LABEL[s.risk]}</h2>
        <p className="mb-3 text-sm text-zinc-500">A simple, diversified split of your {fmt(pool, cur)} using low-cost index funds. Change your style in Settings.</p>
        {pool > 0 && pool < 2500 && (
          <div className="mb-3">
            <Banner>Small amount: consider letting it build for a few weeks so each purchase is worth making. Most brokers allow fractional shares with no fees.</Banner>
          </div>
        )}
        <ul className="space-y-3">
          {parts
            .filter((p) => p.slice.pct > 0)
            .map(({ slice, cents }) => (
              <MixRow key={slice.role} provider={provider} symbol={slice.primary} pct={slice.pct} cents={cents} role={ROLE_LABEL[slice.role]} alternatives={slice.alternatives} currency={cur} />
            ))}
        </ul>
      </Card>

      {provider && <Watchlist provider={provider} />}

      <Card className="mb-4">
        <h2 className="font-semibold">Fund library</h2>
        <p className="mb-2 text-sm text-zinc-500">Expense ratios are approximate as of {ETF_DATA_AS_OF}, so check the fund’s website before buying.</p>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {ETFS.map((e) => (
            <li key={e.symbol} className="py-2.5">
              <div className="flex justify-between">
                <span className="font-semibold">
                  {e.symbol} <span className="font-normal text-zinc-500">· {ROLE_LABEL[e.role]}</span>
                </span>
                <span className="text-sm text-zinc-500">{e.expenseRatio.toFixed(2)}%/yr</span>
              </div>
              <div className="text-sm text-zinc-600 dark:text-zinc-400">{e.name}. {e.why}</div>
            </li>
          ))}
        </ul>
      </Card>

      <p className="px-2 pb-4 text-center text-xs leading-relaxed text-zinc-500">
        Educational information only, not financial advice. Runway doesn’t know your full situation, taxes or timeline. Do your own research or talk to a fiduciary advisor. Market data may be delayed.
      </p>
    </div>
  )
}

function MixRow({ provider, symbol, pct, cents, role, alternatives, currency }: { provider: MarketDataProvider | null; symbol: string; pct: number; cents: number; role: string; alternatives: string[]; currency: string }) {
  const live = useLive(provider, symbol)
  const info = etf(symbol)
  const shares = live.quote && cents > 0 ? cents / 100 / live.quote.price : null
  return (
    <li className="rounded-2xl bg-zinc-50 p-3.5 dark:bg-zinc-800/60">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            {role} · {pct}%
          </div>
          <div className="text-lg font-bold">{symbol}</div>
          <div className="text-sm text-zinc-500">{info?.name}</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold tabular-nums">{fmt(cents, currency)}</div>
          {live.quote && (
            <div className="text-sm tabular-nums text-zinc-500">
              ${live.quote.price.toFixed(2)} <Change pct={live.quote.changePct} />
            </div>
          )}
          {shares !== null && <div className="text-xs text-zinc-500">≈ {shares < 1 ? shares.toFixed(3) : shares.toFixed(2)} shares</div>}
        </div>
      </div>
      {info && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Why: {info.why} Costs about {info.expenseRatio.toFixed(2)}% a year.</p>}
      <p className="mt-1 text-xs text-zinc-500">Similar: {alternatives.join(', ')}</p>
      {live.error && <p className="mt-1 text-xs text-red-600">{live.error}</p>}
    </li>
  )
}

function Change({ pct }: { pct: number }) {
  return <span className={pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>{`${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(2)}%`}</span>
}

function ApiKeySetup() {
  const { update } = useStore()
  const [key, setKey] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function test() {
    setBusy(true)
    setStatus(null)
    try {
      const q = await new FinnhubProvider(key.trim()).quote('VTI')
      update((d) => ({ ...d, settings: { ...d.settings, apiKey: key.trim() } }))
      setStatus(`✅ Works! VTI is $${q.price.toFixed(2)}.`)
    } catch (e) {
      setStatus(e instanceof MarketError ? e.message : 'That key didn’t work.')
    }
    setBusy(false)
  }
  return (
    <Card className="mb-4">
      <h2 className="font-semibold">Turn on live prices</h2>
      <ol className="my-2 list-decimal space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
        <li>Create a free account at finnhub.io (no card needed).</li>
        <li>Copy the API key from your dashboard.</li>
        <li>Paste it below. It’s stored encrypted on this phone only.</li>
      </ol>
      <input className={inputCls} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste API key" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      <Button className="mt-3 w-full" disabled={!key.trim() || busy} onClick={test}>
        {busy ? 'Testing…' : 'Test & save key'}
      </Button>
      {status && <p className="mt-2 text-sm">{status}</p>}
    </Card>
  )
}

function Watchlist({ provider }: { provider: MarketDataProvider }) {
  const { data, update } = useStore()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function search(e: React.FormEvent) {
    e.preventDefault()
    if (!q.trim()) return
    setBusy(true)
    setErr(null)
    try {
      setHits(await provider.search(q.trim()))
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Search failed')
    }
    setBusy(false)
  }
  const add = (sym: string) => {
    update((d) => ({ ...d, watchlist: d.watchlist.includes(sym) ? d.watchlist : [...d.watchlist, sym] }))
    setHits(null)
    setQ('')
  }

  return (
    <Card className="mb-4">
      <h2 className="mb-3 font-semibold">Watchlist</h2>
      <form onSubmit={search} className="flex gap-2">
        <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a ticker or company" autoCapitalize="characters" autoCorrect="off" enterKeyHint="search" />
        <Button type="submit" variant="secondary" aria-label="Search" disabled={busy}>
          <Icon name="search" className="size-5" />
        </Button>
      </form>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
      {hits && (
        <ul className="mt-2 divide-y divide-zinc-100 rounded-2xl bg-zinc-50 px-3 dark:divide-zinc-800 dark:bg-zinc-800/60">
          {hits.length === 0 && <li className="py-3 text-sm text-zinc-500">No matches.</li>}
          {hits.map((h) => (
            <li key={h.symbol}>
              <button type="button" className="tap flex w-full items-center justify-between py-2.5 text-left" onClick={() => add(h.symbol)}>
                <span>
                  <span className="font-semibold">{h.symbol}</span> <span className="text-sm text-zinc-500">{h.description}</span>
                </span>
                <Icon name="plus" className="size-5 text-emerald-600" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {data.watchlist.length === 0 && !hits && <p className="mt-3 text-sm text-zinc-500">Add tickers you want to keep an eye on.</p>}
      <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
        {data.watchlist.map((sym) => (
          <WatchRow key={sym} provider={provider} symbol={sym} onRemove={() => update((d) => ({ ...d, watchlist: d.watchlist.filter((x) => x !== sym) }))} />
        ))}
      </ul>
    </Card>
  )
}

function WatchRow({ provider, symbol, onRemove }: { provider: MarketDataProvider; symbol: string; onRemove: () => void }) {
  const live = useLive(provider, symbol, true)
  const isEtf = !!etf(symbol)
  const { quote, metrics } = live
  const range = quote && metrics?.high52 && metrics.low52 && metrics.high52 > metrics.low52 ? ((quote.price - metrics.low52) / (metrics.high52 - metrics.low52)) * 100 : null
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold">{symbol}</div>
          <div className="truncate text-sm text-zinc-500">{live.profile?.name ?? etf(symbol)?.name ?? ''}{live.profile?.industry ? ` · ${live.profile.industry}` : ''}</div>
        </div>
        <div className="flex items-start gap-2">
          <div className="text-right tabular-nums">
            {quote ? (
              <>
                <div className="font-semibold">${quote.price.toFixed(2)}</div>
                <div className="text-sm">
                  <Change pct={quote.changePct} />
                </div>
              </>
            ) : (
              <div className="text-sm text-zinc-400">{live.error ? '—' : '…'}</div>
            )}
          </div>
          <button type="button" aria-label={`Remove ${symbol}`} onClick={onRemove} className="tap -mr-2 grid size-9 place-items-center text-zinc-400">
            <Icon name="close" className="size-4" />
          </button>
        </div>
      </div>
      {range !== null && metrics && (
        <div className="mt-2">
          <div className="relative h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800">
            <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-600 ring-2 ring-white dark:ring-zinc-900" style={{ left: `${Math.max(0, Math.min(100, range))}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs tabular-nums text-zinc-500">
            <span>52w low ${metrics.low52?.toFixed(2)}</span>
            <span>high ${metrics.high52?.toFixed(2)}</span>
          </div>
        </div>
      )}
      {!isEtf && live.profile && <p className={cx('mt-2 text-xs text-zinc-500')}>Single stocks swing more than funds. Many investors keep any one company under 5–10% of their portfolio.</p>}
      {live.error && <p className="mt-1 text-xs text-red-600">{live.error}</p>}
    </li>
  )
}
