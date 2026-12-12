import { useMemo } from 'react'
import { useStore } from '../store'
import { fmt, fmtFit } from '../lib/money'
import { navigate } from '../lib/router'
import { weekKey, weekLabel } from '../lib/weeks'
import { overview } from '../lib/finance/overview'
import { changeSince } from '../lib/finance/networth'
import { fetchedKind, useFetched, useProviders, usePrices } from '../lib/hooks'
import { BUCKETS, bucketValue } from '../components/Donut'
import { Button, Card, DataBadge, Delta, Disclaimer, Icon, IconButton, PageHeader, ProgressBar, ProgressRing, SectionTitle, Skeleton, Stat } from '../components/ui'
import { checkup } from '../lib/finance/checkup'

const SNAPSHOT = [
  { symbol: 'SPY', name: 'S&P 500' },
  { symbol: 'QQQ', name: 'Nasdaq-100' },
  { symbol: 'VXUS', name: 'Intl stocks' },
  { symbol: 'BND', name: 'US bonds' },
]

export function Dashboard() {
  const { data, openCheckIn, lock } = useStore()
  const cur = data.settings.currency
  const ov = useMemo(() => overview(data), [data])
  const ck = checkup(data, ov)
  const nowKey = weekKey(new Date(), data.settings.weekStartsOn)
  const thisWeek = data.checkIns.find((c) => c.weekKey === nowKey)
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const nw30 = changeSince(data.netWorth.snapshots, 30, new Date())
  const { coins } = useProviders()
  const quotes = usePrices(data.settings.apiKey ? SNAPSHOT.map((s) => ({ symbol: s.symbol, priceSource: 'market' as const })) : [])
  const btc = useFetched('dash-btc', () => coins.prices(['bitcoin', 'ethereum']))
  const years = ov.fi.months !== null ? ov.fi.months / 12 : null
  const hasNw = data.netWorth.items.length > 0 || data.portfolios.some((p) => !p.simulated)

  return (
    <div>
      <PageHeader
        title="Home"
        subtitle={greet}
        actions={
          <div className="flex gap-2 lg:hidden">
            <IconButton icon="settings" label="Settings" onClick={() => navigate('/settings')} />
            <IconButton icon="lock" label="Lock" onClick={lock} />
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        {/* This week */}
        <Card className="lg:col-span-2">
          {thisWeek ? (
            <>
              <SectionTitle
                action={
                  <Button variant="ghost" size="sm" onClick={() => navigate('/budget')}>
                    Details <Icon name="chevron" className="size-4" />
                  </Button>
                }
              >
                {weekLabel(nowKey)}
              </SectionTitle>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-3xl font-semibold tabular-nums tracking-tight" aria-label={fmt(thisWeek.incomeCents, cur)}>{fmtFit(thisWeek.incomeCents, cur, 14)}</span>
                <span className="text-sm text-zinc-500">income this week</span>
              </div>
              <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" role="img" aria-label={BUCKETS.map((b) => `${b.label} ${fmt(bucketValue(thisWeek.allocation, b.key), cur)}`).join(', ')}>
                {BUCKETS.map((b) => {
                  const v = bucketValue(thisWeek.allocation, b.key)
                  return v > 0 ? <span key={b.key} style={{ width: `${(v / Math.max(1, thisWeek.incomeCents)) * 100}%`, background: b.color }} /> : null
                })}
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-5">
                {BUCKETS.map((b) => (
                  <li key={b.key} className="min-w-0">
                    <span className="flex items-center gap-1.5 text-zinc-500">
                      <span className="size-2 rounded-full" style={{ background: b.color }} />
                      {b.label}
                    </span>
                    <span className="font-semibold tabular-nums">{fmt(bucketValue(thisWeek.allocation, b.key), cur)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{weekLabel(nowKey)}</div>
                <h2 className="mt-1 text-xl font-semibold">Time for your weekly check-in</h2>
                <p className="mt-1 max-w-md text-sm text-zinc-500">Enter what you made and Runway splits it across bills, goals, your emergency fund, savings and investing.</p>
              </div>
              <Button onClick={() => openCheckIn(nowKey)}>Check in now</Button>
            </div>
          )}
        </Card>

        {/* Next step */}
        <Card>
          <SectionTitle action={<span className="text-sm text-zinc-500">{ck.doneCount}/{ck.steps.length}</span>}>Your next step</SectionTitle>
          {ck.next ? (
            <>
              <div className="font-semibold">{ck.next.title}</div>
              <p className="mt-1 text-sm text-zinc-500">{ck.next.text}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate(ck.next!.to)}>
                Get started
              </Button>
            </>
          ) : (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">You’ve covered the fundamentals. Keep investing consistently and check your plan a few times a year. 🎉</p>
          )}
          <ProgressBar value={(ck.doneCount / ck.steps.length) * 100} label="Money checkup progress" className="mt-4" />
        </Card>

        {/* Net worth */}
        <Card>
          <SectionTitle
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/plan/networth')}>
                {hasNw ? 'Open' : 'Set up'}
              </Button>
            }
          >
            Net worth
          </SectionTitle>
          {hasNw ? (
            <Stat label="Assets minus debts" value={fmt(ov.nw.netWorthCents, cur)} sub={nw30 !== null ? <span>30 days <Delta cents={nw30} currency={cur} /></span> : `${fmt(ov.nw.assetsCents, cur, true)} assets · ${fmt(ov.nw.liabilitiesCents, cur, true)} debts`} />
          ) : (
            <p className="text-sm text-zinc-500">Add your accounts and debts (just names and balances) to see your full picture.</p>
          )}
        </Card>

        {/* FI */}
        <Card>
          <SectionTitle
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/plan')}>
                Plan
              </Button>
            }
          >
            Financial independence
          </SectionTitle>
          <div className="flex items-center gap-4">
            <ProgressRing value={ov.fi.progressPct} size={64}>
              <span className="text-sm font-semibold tabular-nums">{ov.fi.progressPct.toFixed(0)}%</span>
            </ProgressRing>
            <div className="min-w-0 text-sm">
              {ov.annualExpensesCents > 0 ? (
                <>
                  <div className="font-semibold">{fmt(ov.fi.fiNumberCents, cur, true)} FI number</div>
                  <div className="text-zinc-500">{years === null ? '100+ years at current pace' : years === 0 ? 'Reached on these assumptions' : `~${years.toFixed(1)} years at current pace`}</div>
                </>
              ) : (
                <div className="text-zinc-500">Add bills to estimate your FI number.</div>
              )}
            </div>
          </div>
        </Card>

        {/* Safety */}
        <Card>
          <SectionTitle>Emergency fund</SectionTitle>
          <div className="text-2xl font-semibold tabular-nums">{fmt(ov.emergencyFundCents, cur, true)}</div>
          <ProgressBar value={ov.efTargetCents ? (ov.emergencyFundCents / ov.efTargetCents) * 100 : 0} color="bg-teal-500" label="Emergency fund progress" className="mt-2" />
          <p className="mt-2 text-sm text-zinc-500">{ov.efTargetCents ? `of ${fmt(ov.efTargetCents, cur, true)} (${data.settings.efTargetMonths} months of bills)` : 'Add bills to set a target.'}</p>
        </Card>

        {/* Markets */}
        <Card className="lg:col-span-3">
          <SectionTitle
            action={
              <span className="flex items-center gap-2">
                {quotes.fetchedAt && <DataBadge kind={quotes.anyStale ? 'stale' : 'delayed'} at={quotes.fetchedAt} />}
                <Button variant="ghost" size="sm" onClick={() => navigate('/invest/markets')}>
                  Markets <Icon name="chevron" className="size-4" />
                </Button>
              </span>
            }
          >
            Market snapshot
          </SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {SNAPSHOT.map((s) => {
              const p = quotes.prices[`market:${s.symbol}`]
              return (
                <button key={s.symbol} type="button" onClick={() => navigate(`/invest/stock/${s.symbol}`)} className="tap rounded-xl bg-zinc-50 p-3 text-left hover:bg-zinc-100 dark:bg-zinc-800/60 dark:hover:bg-zinc-800">
                  <div className="text-xs text-zinc-500">
                    {s.name} · {s.symbol}
                  </div>
                  {!data.settings.apiKey ? <div className="mt-1 text-sm text-zinc-500">Needs key</div> : p ? <div className="mt-1 flex items-baseline justify-between gap-1"><span className="font-semibold tabular-nums">{fmt(p.priceCents, 'USD')}</span><Delta pct={p.dayChangePct} className="text-xs" /></div> : quotes.loading ? <Skeleton className="mt-1 h-5 w-16" /> : <div className="mt-1 text-sm text-zinc-500">—</div>}
                </button>
              )
            })}
            {(['bitcoin', 'ethereum'] as const).map((id) => {
              const p = btc.data?.[id]
              return (
                <button key={id} type="button" onClick={() => navigate(`/invest/crypto/${id}`)} className="tap rounded-xl bg-zinc-50 p-3 text-left hover:bg-zinc-100 dark:bg-zinc-800/60 dark:hover:bg-zinc-800">
                  <div className="text-xs text-zinc-500">{id === 'bitcoin' ? 'Bitcoin · BTC' : 'Ether · ETH'}</div>
                  {p ? (
                    <div className="mt-1 flex items-baseline justify-between gap-1">
                      <span className="font-semibold tabular-nums">${Math.round(p.price).toLocaleString()}</span>
                      <Delta pct={p.changePct24h} className="text-xs" />
                    </div>
                  ) : btc.loading ? (
                    <Skeleton className="mt-1 h-5 w-16" />
                  ) : (
                    <div className="mt-1 text-sm text-zinc-500">—</div>
                  )}
                </button>
              )
            })}
          </div>
          {btc.fetchedAt && (
            <p className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
              Crypto <DataBadge kind={fetchedKind(btc)} at={btc.fetchedAt} /> {!data.settings.apiKey && '· Add a free Finnhub key in Settings for stock and ETF quotes.'}
            </p>
          )}
        </Card>

        <button type="button" onClick={() => navigate('/assistant')} className="tap text-left lg:col-span-3">
          <Card className="flex items-center gap-4 border-emerald-200 bg-emerald-50/60 transition hover:border-emerald-300 dark:border-emerald-900 dark:bg-emerald-950/20">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white">
              <Icon name="sparkle" className="size-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Ask the assistant</span>
              <span className="text-sm text-zinc-600 dark:text-zinc-400">“How does a Roth IRA work?” · “Where do I track my debts?” · “What moved the market today?”</span>
            </span>
            <Icon name="chevron" className="size-5 text-zinc-400" />
          </Card>
        </button>
      </div>
      <Disclaimer className="mt-6">Figures come from what you enter plus market data that may be delayed. Projections are estimates, not guarantees.</Disclaimer>
    </div>
  )
}
