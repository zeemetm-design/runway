import { useState } from 'react'
import { useStore } from '../../store'
import { goBack, navigate } from '../../lib/router'
import { fetchedKind, useFetched, useProviders } from '../../lib/hooks'
import { KNOWN_FUNDS, etf } from '../../lib/market'
import { Banner, Button, Card, DataBadge, Delta, Disclaimer, ErrorNote, ExtLink, Icon, PageHeader, SectionTitle, Segmented, Sheet, Skeleton, cx } from '../../components/ui'
import { TrendChart } from '../../components/charts'
import { NewsList } from './Markets'
import { pendingHolding } from './Portfolios'

const RANGES = [
  { value: 22, label: '1M' },
  { value: 66, label: '3M' },
  { value: 130, label: '6M' },
  { value: 260, label: '1Y' },
]

function money(v: number | null | undefined, digits = 2) {
  return v === null || v === undefined ? '—' : `$${v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}
function bigMoney(millions: number | null | undefined) {
  if (!millions) return '—'
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(millions * 1_000_000)
}

export function StockDetail({ symbol: raw }: { symbol: string }) {
  const symbol = raw.toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12)
  const { data, update, toast } = useStore()
  const { finnhub, twelve } = useProviders()
  const quote = useFetched(finnhub.hasKey ? `q:${symbol}` : null, (f) => finnhub.quote(symbol, f))
  const profile = useFetched(finnhub.hasKey ? `p:${symbol}` : null, () => finnhub.profile(symbol))
  const metrics = useFetched(finnhub.hasKey ? `m:${symbol}` : null, () => finnhub.metrics(symbol))
  const news = useFetched(finnhub.hasKey ? `cn:${symbol}` : null, () => finnhub.companyNews(symbol))
  const hist = useFetched(twelve.hasKey ? `h:${symbol}` : null, () => twelve.daily(symbol, 260))
  const [range, setRange] = useState(260)
  const [picking, setPicking] = useState(false)
  const watching = data.watchlist.includes(symbol)
  const fund = KNOWN_FUNDS[symbol]
  const curated = etf(symbol)
  const qt = quote.data
  const m = metrics.data
  const p = profile.data
  const bars = hist.data?.slice(-range) ?? []
  const isFundLike = !!fund || !p // Finnhub has no company profile for most ETFs
  const pos52 = qt && m?.high52 && m.low52 && m.high52 > m.low52 ? ((qt.price - m.low52) / (m.high52 - m.low52)) * 100 : null

  return (
    <div>
      <PageHeader
        back={() => goBack('/invest/markets')}
        title={symbol}
        subtitle={p?.name ?? fund?.name ?? curated?.name ?? (profile.loading ? 'Loading…' : 'Stock or fund')}
        actions={
          <Button
            variant={watching ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => {
              update((d) => ({ ...d, watchlist: watching ? d.watchlist.filter((x) => x !== symbol) : [...d.watchlist, symbol].slice(0, 30) }))
              toast(watching ? `Removed ${symbol} from watchlist` : `Added ${symbol} to watchlist`)
            }}
          >
            <Icon name={watching ? 'check' : 'star'} className="size-4" /> {watching ? 'Watching' : 'Watch'}
          </Button>
        }
      />

      {!finnhub.hasKey && (
        <div className="mb-4">
          <Banner>
            Add a free Finnhub key in{' '}
            <button type="button" className="font-semibold underline" onClick={() => navigate('/settings')}>
              Settings
            </button>{' '}
            to see live quotes and company data.
          </Banner>
        </div>
      )}

      <Card className="mb-4">
        {quote.loading && !qt ? (
          <Skeleton className="h-10 w-40" />
        ) : quote.error && !qt ? (
          <ErrorNote error={quote.error} onRetry={quote.reload} />
        ) : qt ? (
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-4xl font-semibold tabular-nums tracking-tight">{money(qt.price)}</div>
              <div className="mt-1 flex items-center gap-2 text-sm">
                <Delta pct={qt.changePct} />
                <span className={cx('tabular-nums', qt.change >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')}>
                  {qt.change >= 0 ? '+' : '−'}${Math.abs(qt.change).toFixed(2)} today
                </span>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              {quote.fetchedAt && <DataBadge kind={fetchedKind(quote)} at={quote.fetchedAt} title="Finnhub quote; may be delayed" />}
              {qt.updatedAt > 0 && <span className="text-xs text-zinc-500">Last trade {new Date(qt.updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>}
            </div>
          </div>
        ) : null}

        <div className="mt-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="w-56">
              <Segmented size="sm" label="Chart range" value={range} onChange={setRange} options={RANGES} />
            </div>
            {hist.fetchedAt && <DataBadge kind={fetchedKind(hist)} at={hist.fetchedAt} title="Twelve Data daily closes" />}
          </div>
          {!twelve.hasKey ? (
            <p className="text-sm text-zinc-500">Price history needs a free Twelve Data key (Settings).</p>
          ) : hist.loading && !hist.data ? (
            <Skeleton className="h-[220px] w-full" />
          ) : hist.error && !hist.data ? (
            <ErrorNote error={hist.error} onRetry={hist.reload} />
          ) : bars.length > 1 ? (
            <TrendChart
              data={bars.map((b) => ({ x: new Date(b.date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), close: b.close }))}
              series={[{ key: 'close', name: 'Close', color: bars[bars.length - 1].close >= bars[0].close ? '#10b981' : '#ef4444' }]}
              format={(v) => `$${v.toFixed(v < 10 ? 2 : 0)}`}
              summary={`${symbol} daily closes from ${bars[0].date} ($${bars[0].close}) to ${bars[bars.length - 1].date} ($${bars[bars.length - 1].close}).`}
            />
          ) : (
            <p className="text-sm text-zinc-500">No history available.</p>
          )}
          {bars.length > 1 && (
            <p className="mt-2 text-sm">
              Change over period: <Delta pct={(bars[bars.length - 1].close / bars[0].close - 1) * 100} /> <span className="text-xs text-zinc-500">(price only, excludes dividends)</span>
            </p>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle action={metrics.fetchedAt ? <DataBadge kind={fetchedKind(metrics)} at={metrics.fetchedAt} /> : undefined}>Key stats</SectionTitle>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            {[
              ['Open', money(qt?.open)],
              ['Previous close', money(qt?.prevClose)],
              ['Day high', money(qt?.high)],
              ['Day low', money(qt?.low)],
              ['52-week high', money(m?.high52)],
              ['52-week low', money(m?.low52)],
              ['P/E (TTM)', m?.pe ? m.pe.toFixed(1) : '—'],
              ['Beta', m?.beta ? m.beta.toFixed(2) : '—'],
              ['Dividend yield', m?.dividendYieldPct ? `${m.dividendYieldPct.toFixed(2)}%` : '—'],
              ['Market cap', bigMoney(m?.marketCapMillions ?? p?.marketCapMillions)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-zinc-100 pb-2 dark:border-zinc-800">
                <dt className="text-zinc-500">{k}</dt>
                <dd className="font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {pos52 !== null && m && (
            <div className="mt-4">
              <div className="relative h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800">
                <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-600 ring-2 ring-white dark:ring-zinc-900" style={{ left: `${Math.max(0, Math.min(100, pos52))}%` }} />
              </div>
              <div className="mt-1 text-xs text-zinc-500">Where today’s price sits in its 52-week range</div>
            </div>
          )}
          {metrics.error && !m && (
            <div className="mt-3">
              <ErrorNote error={metrics.error} onRetry={metrics.reload} />
            </div>
          )}
        </Card>

        <Card>
          <SectionTitle>About</SectionTitle>
          {p ? (
            <dl className="space-y-2 text-sm">
              {[
                ['Industry', p.industry],
                ['Exchange', p.exchange],
                ['Country', p.country],
                ['IPO', p.ipo],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-zinc-500">{k}</dt>
                    <dd className="text-right font-medium">{v}</dd>
                  </div>
                ))}
              {p.weburl && (
                <div className="pt-1">
                  <ExtLink href={p.weburl}>Company website</ExtLink>
                </div>
              )}
            </dl>
          ) : fund || curated ? (
            <div className="space-y-2 text-sm">
              <p className="font-medium">{fund?.name ?? curated?.name}</p>
              {curated && <p className="text-zinc-600 dark:text-zinc-400">{curated.why}</p>}
              {(fund?.expenseRatio ?? curated?.expenseRatio) !== undefined && (
                <p className="text-zinc-500">
                  Expense ratio about {(fund?.expenseRatio ?? curated?.expenseRatio)!.toFixed(2)}% a year <DataBadge kind="reference" title="Approximate; check the fund's website" />
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-zinc-500">{profile.loading ? 'Loading…' : 'No company profile available (common for funds and ETFs).'}</p>
          )}
          <div className="mt-4 rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">
            {isFundLike
              ? 'Funds spread money across many holdings. Compare expense ratios and what index a fund tracks before choosing between similar ones.'
              : 'Single stocks can swing far more than diversified funds. Many investors keep any one company to a small slice (often under 5–10%) of their portfolio.'}
          </div>
          <Button variant="outline" className="mt-4 w-full" onClick={() => setPicking(true)}>
            <Icon name="plus" className="size-4" /> Add to a portfolio
          </Button>
        </Card>
      </div>

      <Card className="mt-4">
        <SectionTitle action={news.fetchedAt ? <DataBadge kind={fetchedKind(news)} at={news.fetchedAt} /> : undefined}>Recent news</SectionTitle>
        {!finnhub.hasKey ? <p className="text-sm text-zinc-500">Needs a Finnhub key.</p> : news.loading && !news.data ? <Skeleton className="h-32 w-full" /> : news.error && !news.data ? <ErrorNote error={news.error} onRetry={news.reload} /> : <NewsList items={news.data ?? []} limit={8} />}
      </Card>

      <Disclaimer className="mt-6">Data from Finnhub and Twelve Data free tiers; may be delayed or incomplete. Shown for research and education, not as a recommendation.</Disclaimer>
      <PortfolioPicker open={picking} onClose={() => setPicking(false)} symbol={symbol} />
    </div>
  )
}

function PortfolioPicker({ open, onClose, symbol }: { open: boolean; onClose: () => void; symbol: string }) {
  const { data } = useStore()
  return (
    <Sheet open={open} onClose={onClose} title={`Add ${symbol} to…`}>
      {data.portfolios.length === 0 ? (
        <div className="text-center">
          <p className="mb-4 text-sm text-zinc-500">You don’t have a portfolio yet.</p>
          <Button
            onClick={() => {
              onClose()
              navigate('/invest')
            }}
          >
            Create a portfolio
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {data.portfolios.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="tap flex w-full items-center justify-between py-3 text-left"
                onClick={() => {
                  onClose()
                  pendingHolding.symbol = symbol
                  navigate(`/invest/p/${p.id}`)
                }}
              >
                <span>
                  <span className="font-medium">{p.name}</span>
                  {p.simulated && <span className="ml-2 text-xs text-violet-600">Simulated</span>}
                </span>
                <Icon name="chevron" className="size-4 text-zinc-400" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

export function CryptoDetail({ id: raw }: { id: string }) {
  const id = raw.toLowerCase().replace(/[^a-z0-9\-]/g, '').slice(0, 60)
  const { coins } = useProviders()
  const [days, setDays] = useState(30)
  const price = useFetched(`cp:${id}`, () => coins.prices([id]))
  const chart = useFetched(`cc:${id}:${days}`, () => coins.chart(id, days))
  const p = price.data?.[id]
  const name = id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  const pts = chart.data ?? []
  return (
    <div>
      <PageHeader back={() => goBack('/invest/markets')} title={name} subtitle="Cryptocurrency" />
      <Card className="mb-4">
        {price.loading && !price.data ? (
          <Skeleton className="h-10 w-40" />
        ) : price.error && !price.data ? (
          <ErrorNote error={price.error} onRetry={price.reload} />
        ) : p ? (
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-4xl font-semibold tabular-nums tracking-tight">${p.price >= 1 ? p.price.toLocaleString(undefined, { maximumFractionDigits: 2 }) : p.price.toPrecision(4)}</div>
              <div className="mt-1 text-sm">
                <Delta pct={p.changePct24h} /> <span className="text-zinc-500">24h</span>
              </div>
            </div>
            {price.fetchedAt && <DataBadge kind={fetchedKind(price)} at={price.fetchedAt} title="CoinGecko" />}
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No price found for “{id}”.</p>
        )}
        <div className="mt-5">
          <div className="mb-3 w-56">
            <Segmented
              size="sm"
              label="Chart range"
              value={days}
              onChange={setDays}
              options={[
                { value: 7, label: '7D' },
                { value: 30, label: '1M' },
                { value: 365, label: '1Y' },
              ]}
            />
          </div>
          {chart.loading && !chart.data ? (
            <Skeleton className="h-[220px] w-full" />
          ) : chart.error && !chart.data ? (
            <ErrorNote error={chart.error} onRetry={chart.reload} />
          ) : pts.length > 1 ? (
            <TrendChart
              data={pts.map((x) => ({ x: new Date(x.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), v: x.v }))}
              series={[{ key: 'v', name: 'Price', color: pts[pts.length - 1].v >= pts[0].v ? '#10b981' : '#ef4444' }]}
              format={(v) => (v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${v.toPrecision(3)}`)}
              summary={`${name} price over ${days} days, from $${pts[0].v.toFixed(2)} to $${pts[pts.length - 1].v.toFixed(2)}.`}
            />
          ) : null}
        </div>
      </Card>
      <Card>
        <SectionTitle>Before you buy crypto</SectionTitle>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
          <li>Prices can fall 50–80% in a downturn; size it so a big drop wouldn’t derail your plans.</li>
          <li>Crypto held on exchanges isn’t FDIC insured, and SIPC generally doesn’t cover it.</li>
          <li>It produces no earnings or interest, so its value depends entirely on demand.</li>
          <li>Sales are taxable events in the US; keep records of what you paid.</li>
        </ul>
      </Card>
      <Disclaimer className="mt-6">Prices from CoinGecko; crypto trades 24/7. Educational only.</Disclaimer>
    </div>
  )
}
