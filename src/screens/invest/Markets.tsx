import { useState } from 'react'
import { useStore } from '../../store'
import { navigate } from '../../lib/router'
import { fetchedKind, useFetched, useProviders } from '../../lib/hooks'
import { INDEX_PROXIES, MOVERS_UNIVERSE, SECTOR_ETFS, MarketError, clockMarketStatus, type Fetched, type Quote, type NewsItem } from '../../lib/market'
import { Button, Card, DataBadge, Delta, Disclaimer, EmptyState, ErrorNote, Icon, PageHeader, SectionTitle, Skeleton, Sparkline, cx, inputCls, timeAgo } from '../../components/ui'
import { TrendChart } from '../../components/charts'

type QuoteMap = Record<string, Fetched<Quote> | MarketError>

/** Load a group of quotes; resolves with per-symbol results. */
function useQuotes(name: string, symbols: string[]) {
  const { finnhub } = useProviders()
  return useFetched<QuoteMap>(finnhub.hasKey && symbols.length ? `${name}:${symbols.join(',')}` : null, async (force) => {
    const data = await finnhub.quotes(symbols, force)
    const ok = Object.values(data).filter((v): v is Fetched<Quote> => !(v instanceof MarketError))
    if (!ok.length) {
      const first = Object.values(data)[0]
      throw first instanceof MarketError ? first : new MarketError('No quotes available.')
    }
    return { data, fetchedAt: Math.min(...ok.map((o) => o.fetchedAt)), stale: ok.some((o) => o.stale), fromCache: ok.every((o) => o.fromCache) }
  })
}

const q = (m: QuoteMap | undefined, s: string): Quote | null => {
  const v = m?.[s]
  return v && !(v instanceof MarketError) ? v.data : null
}

export function Markets() {
  const { finnhub, twelve } = useProviders()
  const hasKey = finnhub.hasKey
  const status = useFetched(hasKey ? 'status' : null, () => finnhub.marketStatus())
  const clock = clockMarketStatus()
  const indices = useQuotes('idx', INDEX_PROXIES.map((i) => i.symbol))
  const sectors = useQuotes('sec', SECTOR_ETFS.map((s) => s.symbol))
  const movers = useQuotes('mov', MOVERS_UNIVERSE)
  const spy = useFetched(twelve.hasKey ? 'spy-1y' : null, () => twelve.daily('SPY', 260))
  const isOpen = status.data ? status.data.isOpen : clock.isOpen
  const statusLabel = status.data ? (status.data.holiday ? `Closed: ${status.data.holiday}` : status.data.isOpen ? 'Market open' : status.data.session === 'pre-market' ? 'Pre-market' : status.data.session === 'post-market' ? 'After hours' : 'Market closed') : clock.label

  function refreshAll() {
    indices.reload()
    sectors.reload()
    movers.reload()
    status.reload()
  }

  const moverList = MOVERS_UNIVERSE.map((s) => ({ s, quote: q(movers.data, s) })).filter((x): x is { s: string; quote: Quote } => !!x.quote)
  const gainers = [...moverList].sort((a, b) => b.quote.changePct - a.quote.changePct).slice(0, 5)
  const losers = [...moverList].sort((a, b) => a.quote.changePct - b.quote.changePct).slice(0, 5)

  return (
    <div>
      <PageHeader
        title="Markets"
        subtitle={
          <span className="inline-flex items-center gap-2">
            <span className={cx('size-2 rounded-full', isOpen ? 'bg-emerald-500' : 'bg-zinc-400')} />
            {statusLabel}
            {!status.data && <span className="text-xs text-zinc-500">(by the clock; holidays not included)</span>}
          </span>
        }
        actions={
          hasKey ? (
            <Button variant="outline" size="sm" onClick={refreshAll} disabled={indices.loading}>
              <Icon name="refresh" className="size-4" /> Refresh
            </Button>
          ) : undefined
        }
      />

      {!hasKey && (
        <Card className="mb-4">
          <EmptyState icon="markets" title="Connect free market data" action={<Button onClick={() => navigate('/settings')}>Add a Finnhub key</Button>}>
            Stock and ETF quotes, sectors, movers and news use Finnhub’s free tier (a 1-minute sign-up, no card). Your key stays encrypted on this device. Crypto prices below work without a key.
          </EmptyState>
        </Card>
      )}

      {hasKey && (
        <>
          <SectionTitle action={indices.fetchedAt ? <DataBadge kind={fetchedKind(indices)} at={indices.fetchedAt} title="Finnhub quotes; may be delayed" /> : undefined}>Major indexes (via ETFs)</SectionTitle>
          {indices.error && !indices.data ? (
            <div className="mb-4">
              <ErrorNote error={indices.error} onRetry={indices.reload} />
            </div>
          ) : (
            <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {INDEX_PROXIES.map((i) => {
                const qt = q(indices.data, i.symbol)
                return (
                  <button key={i.symbol} type="button" className="tap text-left" onClick={() => navigate(`/invest/stock/${i.symbol}`)}>
                    <Card className="!p-4 transition hover:border-emerald-300 dark:hover:border-emerald-800">
                      <div className="truncate text-sm font-medium">{i.name}</div>
                      <div className="text-xs text-zinc-500">{i.note}</div>
                      {indices.loading && !qt ? (
                        <Skeleton className="mt-2 h-6 w-20" />
                      ) : qt ? (
                        <div className="mt-2 flex items-baseline justify-between gap-2">
                          <span className="text-lg font-semibold tabular-nums">${qt.price.toFixed(2)}</span>
                          <Delta pct={qt.changePct} className="text-sm" />
                        </div>
                      ) : (
                        <div className="mt-2 text-sm text-zinc-500">Unavailable</div>
                      )}
                    </Card>
                  </button>
                )
              })}
            </div>
          )}
          <p className="mb-6 text-xs text-zinc-500">Index levels require paid data, so Runway shows the ETFs that track each index. Their % change closely mirrors the index.</p>

          <Card className="mb-4">
            <SectionTitle action={spy.fetchedAt ? <DataBadge kind={fetchedKind(spy)} at={spy.fetchedAt} title="Twelve Data daily closes" /> : undefined}>S&P 500 (SPY) · 1 year</SectionTitle>
            {!twelve.hasKey ? (
              <p className="text-sm text-zinc-500">
                Add a free Twelve Data key in{' '}
                <button type="button" className="font-semibold text-emerald-700 underline dark:text-emerald-400" onClick={() => navigate('/settings')}>
                  Settings
                </button>{' '}
                to see historical charts.
              </p>
            ) : spy.loading && !spy.data ? (
              <Skeleton className="h-[200px] w-full" />
            ) : spy.error && !spy.data ? (
              <ErrorNote error={spy.error} onRetry={spy.reload} />
            ) : spy.data && spy.data.length > 1 ? (
              <TrendChart
                data={spy.data.map((b) => ({ x: new Date(b.date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), close: b.close }))}
                series={[{ key: 'close', name: 'SPY close', color: spy.data[spy.data.length - 1].close >= spy.data[0].close ? '#10b981' : '#ef4444' }]}
                format={(v) => `$${v.toFixed(0)}`}
                height={200}
                summary={`SPY closed at $${spy.data[spy.data.length - 1].close.toFixed(2)} on ${spy.data[spy.data.length - 1].date}, ${(((spy.data[spy.data.length - 1].close / spy.data[0].close) - 1) * 100).toFixed(1)}% over the period.`}
              />
            ) : null}
          </Card>

          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <SectionTitle action={sectors.fetchedAt ? <DataBadge kind={fetchedKind(sectors)} at={sectors.fetchedAt} /> : undefined}>Sectors today</SectionTitle>
              {sectors.error && !sectors.data ? (
                <ErrorNote error={sectors.error} onRetry={sectors.reload} />
              ) : sectors.loading && !sectors.data ? (
                <div className="space-y-2">
                  {Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-6 w-full" />
                  ))}
                </div>
              ) : (
                <SectorBars data={sectors.data} />
              )}
              <p className="mt-3 text-xs text-zinc-500">Measured with the 11 Select Sector SPDR ETFs.</p>
            </Card>

            <Card>
              <SectionTitle action={movers.fetchedAt ? <DataBadge kind={fetchedKind(movers)} at={movers.fetchedAt} /> : undefined}>Top movers</SectionTitle>
              {movers.error && !movers.data ? (
                <ErrorNote error={movers.error} onRetry={movers.reload} />
              ) : movers.loading && !movers.data ? (
                <Skeleton className="h-48 w-full" />
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  <MoverList title="Gainers" items={gainers} />
                  <MoverList title="Losers" items={losers} />
                </div>
              )}
              <p className="mt-3 text-xs text-zinc-500">Ranked among 20 of the largest US companies. A market-wide scan needs paid data.</p>
            </Card>
          </div>

          <Watchlist />
        </>
      )}

      <CryptoCard />

      {hasKey && <NewsCard />}

      <Disclaimer className="mt-6">Market data from Finnhub, Twelve Data and CoinGecko free tiers. Quotes may be delayed and are for information only. Nothing here is a recommendation to buy or sell.</Disclaimer>
    </div>
  )
}

function SectorBars({ data }: { data: QuoteMap | undefined }) {
  const rows = SECTOR_ETFS.map((s) => ({ ...s, quote: q(data, s.symbol) }))
    .filter((r) => r.quote)
    .sort((a, b) => b.quote!.changePct - a.quote!.changePct)
  const max = Math.max(0.5, ...rows.map((r) => Math.abs(r.quote!.changePct)))
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => {
        const v = r.quote!.changePct
        return (
          <li key={r.symbol}>
            <button type="button" className="tap grid w-full grid-cols-[1fr_auto] items-center gap-3 rounded-lg px-1 py-1 text-left text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/50" onClick={() => navigate(`/invest/stock/${r.symbol}`)}>
              <span className="min-w-0">
                <span className="block truncate">{r.name}</span>
                <span className="mt-1 flex h-1.5 items-center">
                  <span className="relative h-full w-full">
                    <span className="absolute inset-y-0 left-1/2 w-px bg-zinc-300 dark:bg-zinc-700" />
                    <span
                      className={cx('absolute inset-y-0 rounded-full', v >= 0 ? 'bg-emerald-500' : 'bg-red-500')}
                      style={v >= 0 ? { left: '50%', width: `${(Math.abs(v) / max) * 50}%` } : { right: '50%', width: `${(Math.abs(v) / max) * 50}%` }}
                    />
                  </span>
                </span>
              </span>
              <Delta pct={v} className="w-20 text-right" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function MoverList({ title, items }: { title: string; items: { s: string; quote: Quote }[] }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">{title}</div>
      <ul>
        {items.map(({ s, quote }) => (
          <li key={s}>
            <button type="button" onClick={() => navigate(`/invest/stock/${s}`)} className="tap flex w-full items-center justify-between rounded-lg px-1 py-1.5 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
              <span className="font-semibold">{s}</span>
              <Delta pct={quote.changePct} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ---------- Watchlist ---------- */

function Watchlist() {
  const { data, update } = useStore()
  const { finnhub } = useProviders()
  const quotes = useQuotes('wl', data.watchlist)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<{ symbol: string; description: string }[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function search(e: React.FormEvent) {
    e.preventDefault()
    if (!query.trim()) return
    setBusy(true)
    setErr(null)
    try {
      setHits((await finnhub.search(query.trim())).data)
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Search failed')
    }
    setBusy(false)
  }
  const add = (sym: string) => {
    update((d) => ({ ...d, watchlist: d.watchlist.includes(sym) ? d.watchlist : [...d.watchlist, sym].slice(0, 30) }))
    setHits(null)
    setQuery('')
  }

  return (
    <Card className="mb-4">
      <SectionTitle action={quotes.fetchedAt ? <DataBadge kind={fetchedKind(quotes)} at={quotes.fetchedAt} /> : undefined}>Watchlist</SectionTitle>
      <form onSubmit={search} className="flex gap-2" role="search">
        <input className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a ticker or company" aria-label="Search a ticker or company" autoCapitalize="characters" autoCorrect="off" enterKeyHint="search" maxLength={40} />
        <Button type="submit" variant="secondary" aria-label="Search" disabled={busy}>
          <Icon name="search" className="size-5" />
        </Button>
      </form>
      {err && (
        <div className="mt-2">
          <ErrorNote error={err} />
        </div>
      )}
      {hits && (
        <ul className="mt-2 max-h-64 divide-y divide-zinc-100 overflow-y-auto rounded-xl bg-zinc-50 px-3 dark:divide-zinc-800 dark:bg-zinc-800/60">
          {hits.length === 0 && <li className="py-3 text-sm text-zinc-500">No matches.</li>}
          {hits.map((h) => (
            <li key={h.symbol} className="flex items-center gap-2">
              <button type="button" className="tap min-w-0 flex-1 py-2.5 text-left" onClick={() => navigate(`/invest/stock/${h.symbol}`)}>
                <span className="font-semibold">{h.symbol}</span> <span className="text-sm text-zinc-500">{h.description}</span>
              </button>
              <button type="button" aria-label={`Add ${h.symbol} to watchlist`} onClick={() => add(h.symbol)} className="tap grid size-9 place-items-center rounded-full text-emerald-600 hover:bg-emerald-50 dark:hover:bg-zinc-700">
                <Icon name="plus" className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {data.watchlist.length === 0 && !hits && <p className="mt-3 text-sm text-zinc-500">Search above to add tickers you want to follow.</p>}
      <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
        {data.watchlist.map((sym) => {
          const qt = q(quotes.data, sym)
          const err = quotes.data?.[sym] instanceof MarketError ? (quotes.data[sym] as MarketError).message : null
          return (
            <li key={sym} className="flex items-center gap-2">
              <button type="button" className="tap flex min-w-0 flex-1 items-center justify-between py-3 text-left" onClick={() => navigate(`/invest/stock/${sym}`)}>
                <span className="font-semibold">{sym}</span>
                <span className="text-right tabular-nums">
                  {qt ? (
                    <>
                      <span className="font-medium">${qt.price.toFixed(2)}</span> <Delta pct={qt.changePct} className="ml-2 text-sm" />
                    </>
                  ) : (
                    <span className="text-sm text-zinc-500">{quotes.loading ? '…' : err ? 'Unavailable' : '—'}</span>
                  )}
                </span>
              </button>
              <button type="button" aria-label={`Remove ${sym} from watchlist`} onClick={() => update((d) => ({ ...d, watchlist: d.watchlist.filter((x) => x !== sym) }))} className="tap grid size-9 place-items-center text-zinc-400 hover:text-zinc-700">
                <Icon name="close" className="size-4" />
              </button>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/* ---------- Crypto ---------- */

function CryptoCard() {
  const { coins } = useProviders()
  const m = useFetched('cg-markets', () => coins.markets(10))
  return (
    <Card className="mb-4">
      <SectionTitle
        action={
          <span className="flex items-center gap-2">
            {m.fetchedAt && <DataBadge kind={fetchedKind(m)} at={m.fetchedAt} title="CoinGecko; trades 24/7" />}
            <button type="button" aria-label="Refresh crypto" onClick={m.reload} className="tap grid size-8 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <Icon name="refresh" className="size-4" />
            </button>
          </span>
        }
      >
        Crypto
      </SectionTitle>
      {m.error && !m.data ? (
        <ErrorNote error={m.error} onRetry={m.reload} />
      ) : m.loading && !m.data ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {m.data?.map((c) => (
            <li key={c.id}>
              <button type="button" className="tap grid w-full grid-cols-[1.5rem_1fr_auto_auto] items-center gap-3 py-2.5 text-left" onClick={() => navigate(`/invest/crypto/${c.id}`)}>
                <span className="text-xs tabular-nums text-zinc-500">{c.rank ?? ''}</span>
                <span className="min-w-0">
                  <span className="font-semibold">{c.symbol.toUpperCase()}</span> <span className="truncate text-sm text-zinc-500">{c.name}</span>
                </span>
                <Sparkline values={c.sparkline.filter((_, i) => i % 4 === 0)} width={64} height={24} className="hidden sm:block" />
                <span className="text-right tabular-nums">
                  <span className="block text-sm font-medium">${c.price >= 1 ? c.price.toLocaleString(undefined, { maximumFractionDigits: 2 }) : c.price.toPrecision(3)}</span>
                  <Delta pct={c.changePct24h} className="text-xs" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-zinc-500">24-hour change. Crypto is highly volatile and not FDIC or SIPC insured.</p>
    </Card>
  )
}

/* ---------- News ---------- */

export function NewsList({ items, limit = 12 }: { items: NewsItem[]; limit?: number }) {
  if (!items.length) return <p className="text-sm text-zinc-500">No recent headlines.</p>
  return (
    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
      {items.slice(0, limit).map((n) => (
        <li key={n.id + n.url}>
          {n.url ? (
            <a href={n.url} target="_blank" rel="noopener noreferrer" className="group block py-3">
              <div className="font-medium leading-snug group-hover:underline">{n.headline}</div>
              <div className="mt-1 text-xs text-zinc-500">
                {n.source} · {timeAgo(n.datetime)}
                {n.related ? ` · ${n.related.split(',').slice(0, 3).join(', ')}` : ''}
              </div>
            </a>
          ) : (
            <div className="py-3">
              <div className="font-medium leading-snug">{n.headline}</div>
              <div className="mt-1 text-xs text-zinc-500">
                {n.source} · {timeAgo(n.datetime)}
              </div>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function NewsCard() {
  const { finnhub } = useProviders()
  const [cat, setCat] = useState<'general' | 'crypto' | 'merger'>('general')
  const news = useFetched(`news:${cat}`, () => finnhub.news(cat))
  return (
    <Card className="mb-4">
      <SectionTitle action={news.fetchedAt ? <DataBadge kind={fetchedKind(news)} at={news.fetchedAt} /> : undefined}>
        <span className="flex items-center gap-2">
          <Icon name="newspaper" className="size-4" /> Market news
        </span>
      </SectionTitle>
      <div className="mb-2 flex gap-1">
        {(['general', 'merger', 'crypto'] as const).map((c) => (
          <button key={c} type="button" onClick={() => setCat(c)} aria-pressed={cat === c} className={cx('tap rounded-full px-3 py-1 text-xs font-semibold', cat === c ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300')}>
            {c === 'general' ? 'Top stories' : c === 'merger' ? 'M&A' : 'Crypto'}
          </button>
        ))}
      </div>
      {news.error && !news.data ? <ErrorNote error={news.error} onRetry={news.reload} /> : news.loading && !news.data ? <Skeleton className="h-40 w-full" /> : <NewsList items={news.data ?? []} />}
      <p className="mt-2 text-xs text-zinc-500">Headlines link to the original publishers. Runway doesn’t summarize or verify them.</p>
    </Card>
  )
}
