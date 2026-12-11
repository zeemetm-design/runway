import { useEffect, useMemo, useState } from 'react'
import type { AssetClass, Holding, HoldingKind, Portfolio, PriceSource } from '../../types'
import { useStore } from '../../store'
import { fmt, uid } from '../../lib/money'
import { toKey } from '../../lib/weeks'
import { goBack, navigate } from '../../lib/router'
import { fetchedKind, useFetched, useProviders, usePrices } from '../../lib/hooks'
import { INDEX_PROXIES, KNOWN_FUNDS, MODEL_MIX, type Bar } from '../../lib/market'
import { RISK_LABEL } from '../../lib/budget'
import {
  ASSET_CLASS_COLOR,
  ASSET_CLASS_LABEL,
  allocationBy,
  driftVsTargets,
  feeDrag,
  riskProfile,
  summarize,
  targetsTotal,
  upsertSnapshot,
  weightedExpenseRatio,
  type PortfolioSummary,
} from '../../lib/finance/portfolio'
import {
  Banner,
  Button,
  Card,
  Collapsible,
  DataBadge,
  Delta,
  Disclaimer,
  EmptyState,
  ErrorNote,
  Field,
  Icon,
  IconButton,
  MoneyInput,
  NumberInput,
  PageHeader,
  SectionTitle,
  Segmented,
  Select,
  Sheet,
  Skeleton,
  Stat,
  TextInput,
  Toggle,
  cx,
  inputCls,
} from '../../components/ui'
import { DonutChart, Legend2, TrendChart, compactMoney } from '../../components/charts'

const ASSET_CLASSES = Object.keys(ASSET_CLASS_LABEL) as AssetClass[]
const KIND_LABEL: Record<HoldingKind, string> = { stock: 'Stock', etf: 'ETF', mutual_fund: 'Mutual fund', bond: 'Bond', crypto: 'Crypto', cash: 'Cash', other: 'Other' }
const BENCHMARKS = [...INDEX_PROXIES.map((i) => ({ value: i.symbol, label: `${i.name} (${i.symbol})` })), { value: 'VT', label: 'Total world stocks (VT)' }, { value: 'AOR', label: '60/40 allocation (AOR)' }]

const defaultClassFor = (kind: HoldingKind): AssetClass =>
  kind === 'crypto' ? 'crypto' : kind === 'bond' ? 'bond' : kind === 'cash' ? 'cash' : kind === 'other' ? 'other' : 'us_stock'
const defaultSourceFor = (kind: HoldingKind): PriceSource => (kind === 'crypto' ? 'crypto' : kind === 'cash' || kind === 'bond' || kind === 'other' ? 'manual' : 'market')

/** Keep a daily valuation snapshot so real performance can be charted over time. */
function useSnapshot(p: Portfolio | undefined, sum: PortfolioSummary | null, loading: boolean) {
  const { update } = useStore()
  useEffect(() => {
    if (!p || !sum || loading || !p.holdings.length || sum.missingPrices > 0) return
    const today = toKey(new Date())
    const last = p.history[p.history.length - 1]
    if (last && last.date === today && last.valueCents === sum.valueCents && last.costCents === sum.costCents) return
    update((d) => ({
      ...d,
      portfolios: d.portfolios.map((x) => (x.id === p.id ? { ...x, history: upsertSnapshot(x.history, { date: today, valueCents: sum.valueCents, costCents: sum.costCents }) } : x)),
    }))
  }, [p, sum, loading, update])
}

/** Set by other screens (e.g. stock detail) to open the add-holding form pre-filled. */
export const pendingHolding: { symbol: string | null } = { symbol: null }

/** Display ticker: crypto holdings store the CoinGecko id, so show the ticker from the name ("Bitcoin (BTC)") when present. */
export function holdingTicker(h: Pick<Holding, 'symbol' | 'name' | 'kind'>): string {
  if (h.kind === 'crypto') {
    const m = /\(([A-Za-z0-9.]{1,12})\)\s*$/.exec(h.name)
    if (m) return m[1].toUpperCase()
  }
  return h.symbol.toUpperCase()
}

/* ===================== List ===================== */

export function Portfolios() {
  const { data } = useStore()
  const cur = data.settings.currency
  const [creating, setCreating] = useState(false)
  const all = data.portfolios.flatMap((p) => p.holdings)
  const prices = usePrices(all)
  const sums = data.portfolios.map((p) => ({ p, s: summarize(p, prices.prices) }))
  const real = sums.filter((x) => !x.p.simulated)
  const realValue = real.reduce((a, x) => a + x.s.valueCents, 0)
  const realCost = real.reduce((a, x) => a + x.s.costCents, 0)
  const realDay = real.reduce((a, x) => a + x.s.dayChangeCents, 0)

  return (
    <div>
      <PageHeader
        title="Portfolios"
        subtitle="Track real holdings or practice with simulated ones"
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Icon name="plus" className="size-4" /> New
          </Button>
        }
      />

      {data.portfolios.length === 0 ? (
        <Card>
          <EmptyState
            icon="pie"
            title="Build your first portfolio"
            action={
              <Button onClick={() => setCreating(true)}>
                <Icon name="plus" className="size-4" /> Create a portfolio
              </Button>
            }
          >
            Enter holdings from any brokerage by hand (no logins). Runway values them with market data when you add a free key, and shows allocation, gains, risk and fees. Or make a simulated portfolio to practise.
          </EmptyState>
        </Card>
      ) : (
        <>
          {real.length > 0 && (
            <Card className="mb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <Stat label="Real portfolios" value={fmt(realValue, cur)} sub={<Delta cents={realValue - realCost} currency={cur} />} />
                <div className="flex flex-col items-end gap-1.5">
                  {prices.fetchedAt && <DataBadge kind={prices.anyStale ? 'stale' : 'delayed'} at={prices.fetchedAt} title="Quotes from Finnhub/CoinGecko may be delayed" />}
                  {realDay !== 0 && (
                    <span className="text-sm">
                      Today <Delta cents={realDay} currency={cur} />
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-3 text-xs text-zinc-500">Included in your net worth. Simulated portfolios are not.</p>
            </Card>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {sums.map(({ p, s }) => (
              <button key={p.id} type="button" onClick={() => navigate(`/invest/p/${p.id}`)} className="tap text-left">
                <Card className="h-full transition hover:border-emerald-300 dark:hover:border-emerald-800">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{p.name}</div>
                      <div className="truncate text-sm text-zinc-500">{p.purpose || `${p.holdings.length} holding${p.holdings.length === 1 ? '' : 's'}`}</div>
                    </div>
                    {p.simulated ? <DataBadge kind="simulated" /> : <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Real</span>}
                  </div>
                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div className="text-2xl font-semibold tabular-nums">{prices.loading && !s.valueCents ? <Skeleton className="h-7 w-28" /> : fmt(s.valueCents, cur)}</div>
                    <div className="text-right text-sm">
                      <Delta pct={s.gainPct} />
                    </div>
                  </div>
                  <AllocationStrip summary={s} />
                  {s.missingPrices > 0 && !prices.loading && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">{s.missingPrices} holding{s.missingPrices === 1 ? '' : 's'} without a price</p>}
                </Card>
              </button>
            ))}
          </div>
        </>
      )}
      <Disclaimer className="mt-6">Portfolio values use quotes that may be delayed and the quantities you enter. Simulated portfolios are for practice and are never mixed with real totals. Educational only, not investment advice.</Disclaimer>
      <PortfolioForm open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}

function AllocationStrip({ summary }: { summary: PortfolioSummary }) {
  const slices = allocationBy(summary.holdings, (v) => v.holding.assetClass, (k) => ASSET_CLASS_LABEL[k])
  if (!slices.length) return <div className="mt-4 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800" />
  return (
    <div className="mt-4 flex h-1.5 overflow-hidden rounded-full" aria-label={slices.map((s) => `${s.label} ${s.pct.toFixed(0)}%`).join(', ')} role="img">
      {slices.map((s) => (
        <span key={s.key} style={{ width: `${s.pct}%`, background: ASSET_CLASS_COLOR[s.key] }} />
      ))}
    </div>
  )
}

/* ===================== Create / edit portfolio ===================== */

function PortfolioForm({ open, onClose, existing }: { open: boolean; onClose: () => void; existing?: Portfolio }) {
  const { data, update, toast } = useStore()
  const [name, setName] = useState('')
  const [purpose, setPurpose] = useState('')
  const [simulated, setSimulated] = useState(false)
  const [benchmark, setBenchmark] = useState('SPY')
  const [template, setTemplate] = useState<'none' | 'conservative' | 'balanced' | 'growth'>('none')
  useEffect(() => {
    if (!open) return
    setName(existing?.name ?? '')
    setPurpose(existing?.purpose ?? '')
    setSimulated(existing?.simulated ?? false)
    setBenchmark(existing?.benchmark ?? 'SPY')
    setTemplate('none')
  }, [open, existing])

  function save() {
    const n = name.trim() || 'My portfolio'
    if (existing) {
      update((d) => ({ ...d, portfolios: d.portfolios.map((p) => (p.id === existing.id ? { ...p, name: n, purpose: purpose.trim(), simulated, benchmark } : p)) }))
      toast('Portfolio updated')
      onClose()
      return
    }
    const targets: Partial<Record<AssetClass, number>> = {}
    if (template !== 'none') {
      for (const s of MODEL_MIX[template]) {
        const cls: AssetClass = s.role === 'intl' ? 'intl_stock' : s.role === 'bonds' ? 'bond' : 'us_stock'
        targets[cls] = (targets[cls] ?? 0) + s.pct
      }
    }
    const p: Portfolio = { id: uid(), name: n, purpose: purpose.trim(), simulated, benchmark, targets, holdings: [], history: [], createdAt: Date.now() }
    update((d) => ({ ...d, portfolios: [...d.portfolios, p] }))
    onClose()
    navigate(`/invest/p/${p.id}`)
  }

  return (
    <Sheet open={open} onClose={onClose} title={existing ? 'Edit portfolio' : 'New portfolio'}>
      <Field label="Name">{(id) => <TextInput id={id} value={name} onChange={setName} placeholder="e.g. Roth IRA, Taxable brokerage" autoFocus={!existing} />}</Field>
      <Field label="Purpose (optional)">{(id) => <TextInput id={id} value={purpose} onChange={setPurpose} placeholder="e.g. Retirement, house in 5 years" />}</Field>
      <div className="mb-4 flex items-center justify-between gap-4 rounded-xl bg-white p-3.5 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
        <div>
          <div className="font-medium">Simulated portfolio</div>
          <div className="text-sm text-zinc-500">For practice or “what if”. Labelled everywhere and kept out of net worth.</div>
        </div>
        <Toggle checked={simulated} onChange={setSimulated} label="Simulated portfolio" />
      </div>
      <Field label="Benchmark" hint="Used for the hypothetical comparison chart.">
        {(id) => <Select id={id} value={benchmark} onChange={setBenchmark} options={BENCHMARKS} />}
      </Field>
      {!existing && (
        <Field label="Start with target allocation" hint={`Sets target percentages you can rebalance toward. Your profile is ${RISK_LABEL[data.settings.risk]}.`}>
          {(id) => (
            <Select
              id={id}
              value={template}
              onChange={setTemplate}
              options={[
                { value: 'none', label: 'No targets yet' },
                { value: 'conservative', label: 'Conservative (40/15/45)' },
                { value: 'balanced', label: 'Balanced (60/20/20)' },
                { value: 'growth', label: 'Growth (70/25/5)' },
              ]}
            />
          )}
        </Field>
      )}
      <Button className="w-full" onClick={save}>
        {existing ? 'Save changes' : 'Create portfolio'}
      </Button>
    </Sheet>
  )
}

/* ===================== Detail ===================== */

export function PortfolioDetail({ id }: { id: string }) {
  const { data, update, toast } = useStore()
  const cur = data.settings.currency
  const p = data.portfolios.find((x) => x.id === id)
  const prices = usePrices(p?.holdings ?? [])
  const sum = useMemo(() => (p ? summarize(p, prices.prices) : null), [p, prices.prices])
  useSnapshot(p, sum, prices.loading)
  const [editing, setEditing] = useState(false)
  const [holding, setHolding] = useState<Holding | 'new' | null>(null)
  const [targetsOpen, setTargetsOpen] = useState(false)
  const [allocView, setAllocView] = useState<'class' | 'sector' | 'holding'>('class')
  const [prefill, setPrefill] = useState<string | null>(null)
  useEffect(() => {
    if (pendingHolding.symbol && p) {
      setPrefill(pendingHolding.symbol)
      setHolding('new')
    }
    pendingHolding.symbol = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!p || !sum) {
    return (
      <EmptyState icon="pie" title="Portfolio not found" action={<Button onClick={() => navigate('/invest', { replace: true })}>All portfolios</Button>}>
        It may have been deleted.
      </EmptyState>
    )
  }

  const slicesClass = allocationBy(sum.holdings, (v) => v.holding.assetClass, (k) => ASSET_CLASS_LABEL[k])
  const slicesSector = allocationBy(sum.holdings, (v) => v.holding.sector?.trim() || ASSET_CLASS_LABEL[v.holding.assetClass], (k) => k)
  const slicesHolding = allocationBy(sum.holdings, (v) => holdingTicker(v.holding), (k) => k)
  const risk = riskProfile(sum.holdings)
  const er = weightedExpenseRatio(sum.holdings)
  const drift = driftVsTargets(slicesClass, p.targets, sum.valueCents)
  const hasTargets = targetsTotal(p.targets) > 0
  const palette = ['#2563eb', '#0891b2', '#7c3aed', '#d97706', '#db2777', '#16a34a', '#ca8a04', '#64748b', '#ef4444', '#14b8a6']

  function remove() {
    if (!p) return
    if (!window.confirm(`Delete “${p.name}” and its ${p.holdings.length} holdings?`)) return
    const before = data.portfolios
    update((d) => ({ ...d, portfolios: d.portfolios.filter((x) => x.id !== p.id) }))
    navigate('/invest', { replace: true })
    toast('Portfolio deleted', () => update((d) => ({ ...d, portfolios: before })))
  }

  return (
    <div>
      <PageHeader
        back={() => goBack('/invest')}
        title={p.name}
        subtitle={p.purpose || (p.simulated ? 'Simulated portfolio' : 'Real portfolio')}
        actions={
          <>
            <IconButton icon="edit" label="Edit portfolio" onClick={() => setEditing(true)} />
            <IconButton icon="trash" label="Delete portfolio" onClick={remove} />
          </>
        }
      />

      {p.simulated && (
        <div className="mb-4">
          <Banner icon="info">
            <b>Simulated portfolio.</b> Holdings are hypothetical practice positions. Prices are real quotes when available, but this portfolio isn’t money you own and is excluded from net worth.
          </Banner>
        </div>
      )}

      <Card className="mb-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <Stat label="Value" value={fmt(sum.valueCents, cur)} sub={`Cost basis ${fmt(sum.costCents, cur)}`} />
          <Stat label="Total gain / loss" value={<Delta cents={sum.gainCents} currency={cur} className="!font-semibold" />} sub={sum.gainPct !== null ? `${sum.gainPct >= 0 ? '+' : ''}${sum.gainPct.toFixed(2)}%` : '—'} tone={sum.gainCents >= 0 ? 'up' : 'down'} />
          <Stat label="Today" value={sum.dayChangeCents ? <Delta cents={sum.dayChangeCents} currency={cur} className="!font-semibold" /> : '—'} sub="From live-priced holdings" />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {p.simulated ? <DataBadge kind="simulated" /> : null}
          {prices.fetchedAt && <DataBadge kind={prices.anyStale ? 'stale' : 'delayed'} at={prices.fetchedAt} title="Market quotes may be delayed up to 15 minutes or more" />}
          {sum.holdings.some((h) => h.priceKind === 'manual') && <DataBadge kind="manual" title="Some holdings use a price you entered" />}
          {prices.loading && <span className="text-xs text-zinc-500">Updating prices…</span>}
          {p.holdings.length > 0 && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={prices.reload} disabled={prices.loading}>
              <Icon name="refresh" className="size-4" /> Refresh
            </Button>
          )}
        </div>
        {Object.keys(prices.errors).length > 0 && (
          <div className="mt-3">
            <ErrorNote error={`Couldn’t price ${Object.keys(prices.errors).join(', ')}: ${Object.values(prices.errors)[0]}`} onRetry={prices.reload} />
          </div>
        )}
      </Card>

      <Card className="mb-4 !px-0 !pb-2">
        <div className="px-5">
          <SectionTitle
            action={
              <Button size="sm" onClick={() => setHolding('new')}>
                <Icon name="plus" className="size-4" /> Add holding
              </Button>
            }
          >
            Holdings
          </SectionTitle>
        </div>
        {p.holdings.length === 0 ? (
          <EmptyState icon="coins" title="No holdings yet">
            Add stocks, ETFs, funds, bonds, crypto or cash. Enter the quantity and what you paid in total; Runway works out gains and allocation.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-zinc-100 text-left text-xs font-medium text-zinc-500 dark:border-zinc-800">
                  <th className="px-5 py-2 font-medium">Holding</th>
                  <th className="px-2 py-2 text-right font-medium">Price</th>
                  <th className="px-2 py-2 text-right font-medium">Value</th>
                  <th className="px-2 py-2 text-right font-medium">Gain</th>
                  <th className="px-5 py-2 text-right font-medium">Weight</th>
                </tr>
              </thead>
              <tbody>
                {[...sum.holdings]
                  .sort((a, b) => b.valueCents - a.valueCents)
                  .map((v) => (
                    <tr key={v.holding.id} onClick={() => setHolding(v.holding)} className="tap cursor-pointer border-b border-zinc-100 last:border-0 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/40">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span className="size-2 shrink-0 rounded-full" style={{ background: ASSET_CLASS_COLOR[v.holding.assetClass] }} />
                          <span className="font-semibold">{holdingTicker(v.holding)}</span>
                          {v.priceKind === 'manual' && <span className="text-[10px] font-semibold uppercase text-zinc-400">manual</span>}
                          {v.priceKind === 'missing' && <span className="text-[10px] font-semibold uppercase text-amber-600">no price</span>}
                        </div>
                        <div className="max-w-[220px] truncate text-xs text-zinc-500">
                          {v.holding.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })} × {v.holding.name || KIND_LABEL[v.holding.kind]}
                        </div>
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums">
                        {v.priceCents !== null ? fmt(v.priceCents, cur) : '—'}
                        {v.dayChangePct !== null && (
                          <div className="text-xs">
                            <Delta pct={v.dayChangePct} />
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-3 text-right font-medium tabular-nums">{v.priceCents !== null ? fmt(v.valueCents, cur) : '—'}</td>
                      <td className="px-2 py-3 text-right tabular-nums">
                        {v.gainCents !== null ? <Delta cents={v.gainCents} currency={cur} /> : '—'}
                        {v.gainPct !== null && <div className="text-xs text-zinc-500">{v.gainPct >= 0 ? '+' : ''}{v.gainPct.toFixed(1)}%</div>}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-zinc-600 dark:text-zinc-300">{sum.valueCents > 0 ? ((v.valueCents / sum.valueCents) * 100).toFixed(1) : '0.0'}%</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {sum.valueCents > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <SectionTitle>Allocation</SectionTitle>
            <Segmented
              size="sm"
              label="Allocation view"
              value={allocView}
              onChange={setAllocView}
              options={[
                { value: 'class', label: 'Asset class' },
                { value: 'sector', label: 'Sector' },
                { value: 'holding', label: 'Holding' },
              ]}
            />
            {(() => {
              const sl = allocView === 'class' ? slicesClass : allocView === 'sector' ? slicesSector : slicesHolding
              const color = (k: string, i: number) => (allocView === 'class' ? ASSET_CLASS_COLOR[k as AssetClass] : palette[i % palette.length])
              return (
                <>
                  <div className="my-4">
                    <DonutChart slices={sl.map((s, i) => ({ key: s.key, label: s.label, value: s.valueCents, color: color(s.key, i) }))} center={compactMoney(sum.valueCents / 100, cur)} centerLabel="Allocation" format={(v) => fmt(v, cur, true)} size={190} />
                  </div>
                  <Legend2 items={sl.slice(0, 10).map((s, i) => ({ label: s.label, color: color(s.key, i), value: `${s.pct.toFixed(1)}%` }))} />
                  {allocView === 'sector' && <p className="mt-3 text-xs text-zinc-500">Holdings without a sector are grouped by asset class. Funds hold many sectors; set a sector on individual stocks for a sharper view.</p>}
                </>
              )
            })()}
          </Card>

          <Card>
            <SectionTitle
              action={
                <Button variant="ghost" size="sm" onClick={() => setTargetsOpen(true)}>
                  {hasTargets ? 'Edit targets' : 'Set targets'}
                </Button>
              }
            >
              Target vs current
            </SectionTitle>
            {hasTargets ? (
              <>
                <ul className="space-y-3">
                  {drift.map((r) => (
                    <li key={r.assetClass}>
                      <div className="mb-1 flex items-baseline justify-between text-sm">
                        <span className="flex items-center gap-2">
                          <span className="size-2.5 rounded-full" style={{ background: ASSET_CLASS_COLOR[r.assetClass] }} />
                          {ASSET_CLASS_LABEL[r.assetClass]}
                        </span>
                        <span className="tabular-nums text-zinc-500">
                          {r.currentPct.toFixed(1)}% <span className="text-zinc-400">/ {r.targetPct}%</span>
                        </span>
                      </div>
                      <div className="relative h-2 rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div className="absolute inset-y-0 left-0 rounded-full opacity-80" style={{ width: `${Math.min(100, r.currentPct)}%`, background: ASSET_CLASS_COLOR[r.assetClass] }} />
                        <div className="absolute -inset-y-1 w-0.5 rounded bg-zinc-900 dark:bg-white" style={{ left: `${Math.min(100, r.targetPct)}%` }} title="Target" />
                      </div>
                      {Math.abs(r.diffPct) >= 1 && (
                        <div className={cx('mt-1 text-xs', Math.abs(r.diffPct) >= 5 ? 'text-amber-700 dark:text-amber-400' : 'text-zinc-500')}>
                          {r.tradeCents > 0 ? `Buy about ${fmt(r.tradeCents, cur, true)}` : `Sell about ${fmt(-r.tradeCents, cur, true)}`} to reach target
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-xs leading-relaxed text-zinc-500">
                  A common rule of thumb is to rebalance when a class drifts more than 5 points from target. Directing new contributions to underweight classes avoids selling (and taxes in taxable accounts).
                </p>
              </>
            ) : (
              <EmptyState icon="scale" title="No target allocation">
                Set target percentages by asset class to see drift and how much to buy or sell to rebalance.
              </EmptyState>
            )}
          </Card>

          <Card>
            <SectionTitle>Risk & diversification</SectionTitle>
            <div className="flex items-center gap-4">
              <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-zinc-100 text-2xl font-semibold tabular-nums dark:bg-zinc-800">{risk.score}</div>
              <div>
                <div className="font-semibold">{risk.label}</div>
                <div className="text-sm text-zinc-500">Risk score out of 10 · est. volatility ~{risk.volatilityPct.toFixed(0)}%/yr</div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Stat label="Largest holding" value={`${risk.topHoldingPct.toFixed(0)}%`} />
              <Stat label="Acts like" value={`${risk.effectiveHoldings.toFixed(1)} holdings`} sub="Equal-weight equivalent" />
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {risk.topHoldingPct > 25 && sum.holdings.find((h) => h.valueCents / sum.valueCents === risk.topHoldingPct / 100)?.holding.kind === 'stock' && (
                <li className="flex gap-2 text-amber-800 dark:text-amber-300">
                  <Icon name="alert" className="mt-0.5 size-4 shrink-0" />A single stock is {risk.topHoldingPct.toFixed(0)}% of this portfolio. Concentrated positions can swing the whole portfolio.
                </li>
              )}
              {(slicesClass.find((s) => s.key === 'crypto')?.pct ?? 0) > 10 && (
                <li className="flex gap-2 text-amber-800 dark:text-amber-300">
                  <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
                  Crypto is over 10% of this portfolio. It has historically been several times more volatile than stocks.
                </li>
              )}
              {!slicesClass.some((s) => s.key === 'intl_stock') && slicesClass.some((s) => s.key === 'us_stock') && (
                <li className="flex gap-2 text-zinc-600 dark:text-zinc-400">
                  <Icon name="info" className="mt-0.5 size-4 shrink-0" />
                  No international stocks. Many diversified portfolios hold some for global exposure.
                </li>
              )}
            </ul>
            <p className="mt-3 text-xs text-zinc-500">Estimate based on long-run asset-class volatility; it ignores correlations, so real portfolio volatility is usually a bit lower.</p>
          </Card>

          <Card>
            <SectionTitle>Fees</SectionTitle>
            {er.coveragePct > 0 ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Stat label="Weighted expense ratio" value={`${er.ratioPct.toFixed(3)}%`} sub={`Covers ${er.coveragePct.toFixed(0)}% of value`} />
                  <Stat label="Yearly cost now" value={fmt(Math.round((sum.valueCents * er.ratioPct) / 100), cur)} />
                </div>
                <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
                  Over 30 years at 7% growth, these fees would cost about <b className="text-zinc-900 dark:text-zinc-100">{fmt(feeDrag(sum.valueCents, 0, 7, er.ratioPct, 30), cur, true)}</b> in lost growth on today’s balance. At 1% (a typical advisor fee) it would be {fmt(feeDrag(sum.valueCents, 0, 7, 1, 30), cur, true)}.
                </p>
              </>
            ) : (
              <EmptyState icon="info" title="No fee data">
                Add an expense ratio to your funds (well-known ETFs are filled in automatically) to see what fees cost you over time.
              </EmptyState>
            )}
          </Card>
        </div>
      )}

      <PerformanceCard portfolio={p} summary={sum} />

      <Disclaimer className="mt-6" />

      <PortfolioForm open={editing} onClose={() => setEditing(false)} existing={p} />
      <HoldingForm portfolio={p} holding={holding} prefillSymbol={prefill} onClose={() => {
        setHolding(null)
        setPrefill(null)
      }} />
      <TargetsForm portfolio={p} open={targetsOpen} onClose={() => setTargetsOpen(false)} />
    </div>
  )
}

/* ===================== Performance ===================== */

function PerformanceCard({ portfolio: p, summary }: { portfolio: Portfolio; summary: PortfolioSummary }) {
  const { data } = useStore()
  const cur = data.settings.currency
  const { twelve } = useProviders()
  const [mode, setMode] = useState<'tracked' | 'backtest'>(p.history.length >= 2 ? 'tracked' : 'backtest')
  // Hypothetical backtest uses the current weights of market-priced holdings (top 6 to respect free rate limits).
  const weights = useMemo(() => {
    const m = summary.holdings.filter((h) => h.holding.priceSource === 'market' && h.valueCents > 0).sort((a, b) => b.valueCents - a.valueCents).slice(0, 6)
    const tot = m.reduce((s, h) => s + h.valueCents, 0)
    return m.map((h) => ({ symbol: h.holding.symbol.toUpperCase(), w: tot ? h.valueCents / tot : 0 }))
  }, [summary])
  const coveredPct = summary.valueCents ? (weights.length ? (summary.holdings.filter((h) => weights.some((w) => w.symbol === h.holding.symbol.toUpperCase())).reduce((s, h) => s + h.valueCents, 0) / summary.valueCents) * 100 : 0) : 0
  const symbols = [...new Set([...weights.map((w) => w.symbol), p.benchmark])]
  const bt = useFetched<Record<string, Bar[]>>(mode === 'backtest' && weights.length && twelve.hasKey ? `bt:${symbols.join(',')}` : null, async () => {
    const out: Record<string, Bar[]> = {}
    let at = Date.now()
    let stale = false
    let fromCache = true
    for (const s of symbols) {
      const r = await twelve.daily(s, 260)
      out[s] = r.data
      at = Math.min(at, r.fetchedAt)
      stale ||= r.stale
      fromCache &&= r.fromCache
    }
    return { data: out, fetchedAt: at, stale, fromCache }
  })

  const btSeries = useMemo(() => {
    if (!bt.data) return null
    const bench = bt.data[p.benchmark]
    if (!bench?.length) return null
    const maps = Object.fromEntries(weights.map((w) => [w.symbol, new Map(bt.data![w.symbol]?.map((b) => [b.date, b.close]) ?? [])]))
    const dates = bench.map((b) => b.date).filter((d) => weights.every((w) => maps[w.symbol].has(d)))
    if (dates.length < 20) return null
    const first = Object.fromEntries(weights.map((w) => [w.symbol, maps[w.symbol].get(dates[0])!]))
    const benchMap = new Map(bench.map((b) => [b.date, b.close]))
    const b0 = benchMap.get(dates[0])!
    return dates.map((d) => ({
      x: new Date(d + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      portfolio: Math.round(weights.reduce((s, w) => s + w.w * (maps[w.symbol].get(d)! / first[w.symbol]), 0) * 10000) / 100,
      bench: Math.round((benchMap.get(d)! / b0) * 10000) / 100,
    }))
  }, [bt.data, weights, p.benchmark])

  const tracked = p.history.map((h) => ({ x: new Date(h.date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), value: h.valueCents / 100, cost: h.costCents / 100 }))

  return (
    <Card className="mt-4">
      <SectionTitle>Performance</SectionTitle>
      <Segmented
        size="sm"
        label="Performance view"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'tracked', label: 'Tracked history' },
          { value: 'backtest', label: `vs ${p.benchmark} (1 yr)` },
        ]}
      />
      <div className="mt-4">
        {mode === 'tracked' ? (
          tracked.length >= 2 ? (
            <>
              <div className="mb-2 flex gap-2">
                <DataBadge kind={p.simulated ? 'simulated' : 'reference'} title="Daily snapshots Runway saves when you open this portfolio" />
              </div>
              <TrendChart
                data={tracked}
                series={[
                  { key: 'value', name: 'Value', color: '#10b981' },
                  { key: 'cost', name: 'Amount invested', color: '#94a3b8', dashed: true },
                ]}
                format={(v) => compactMoney(v, cur)}
                summary={`Tracked value from ${tracked[0].x} (${fmt(p.history[0].valueCents, cur)}) to ${tracked[tracked.length - 1].x} (${fmt(p.history[p.history.length - 1].valueCents, cur)}).`}
              />
              <p className="mt-2 text-xs text-zinc-500">Saved automatically once a day when this portfolio is opened with all prices available. Includes the effect of holdings you add or remove.</p>
            </>
          ) : (
            <EmptyState icon="invest" title="History builds over time">
              Runway saves a valuation snapshot each day you open this portfolio. Come back over the next few days to see a chart of your real results.
            </EmptyState>
          )
        ) : !twelve.hasKey ? (
          <EmptyState icon="markets" title="Add a Twelve Data key" action={<Button variant="outline" size="sm" onClick={() => navigate('/settings')}>Open Settings</Button>}>
            The benchmark comparison uses daily price history from Twelve Data (free key, 800 requests a day).
          </EmptyState>
        ) : !weights.length ? (
          <EmptyState icon="markets" title="No market-priced holdings">
            Add stocks or ETFs with live prices to compare against {p.benchmark}.
          </EmptyState>
        ) : bt.loading ? (
          <Skeleton className="h-[220px] w-full" />
        ) : bt.error ? (
          <ErrorNote error={bt.error} onRetry={bt.reload} />
        ) : btSeries ? (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <DataBadge kind="estimate" title="Hypothetical: today's weights applied to the past year" />
              {bt.fetchedAt && <DataBadge kind={fetchedKind(bt)} at={bt.fetchedAt} />}
              <span className="ml-auto text-sm tabular-nums">
                Portfolio <Delta pct={btSeries[btSeries.length - 1].portfolio - 100} /> · {p.benchmark} <Delta pct={btSeries[btSeries.length - 1].bench - 100} />
              </span>
            </div>
            <TrendChart
              data={btSeries}
              area={false}
              series={[
                { key: 'portfolio', name: 'Current mix (hypothetical)', color: '#10b981' },
                { key: 'bench', name: p.benchmark, color: '#64748b', dashed: true },
              ]}
              format={(v) => v.toFixed(0)}
              showLegend
              summary={`Hypothetical growth of 100 over the past year: current mix ${btSeries[btSeries.length - 1].portfolio}, ${p.benchmark} ${btSeries[btSeries.length - 1].bench}.`}
            />
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">
              Hypothetical: what 100 invested a year ago in today’s weights would be worth, using closing prices (dividends not included). Covers {coveredPct.toFixed(0)}% of the portfolio’s value{weights.length === 6 ? ' (largest 6 market holdings)' : ''}. Past performance does not predict future results.
            </p>
          </>
        ) : (
          <ErrorNote error="Not enough overlapping price history to compare." />
        )}
      </div>
    </Card>
  )
}

/* ===================== Holding form ===================== */

function HoldingForm({ portfolio, holding, onClose, prefillSymbol }: { portfolio: Portfolio; holding: Holding | 'new' | null; onClose: () => void; prefillSymbol?: string | null }) {
  const { update, toast, data } = useStore()
  const { finnhub, coins } = useProviders()
  const existing = holding && holding !== 'new' ? holding : null
  const [kind, setKind] = useState<HoldingKind>('etf')
  const [symbol, setSymbol] = useState('')
  const [name, setName] = useState('')
  const [assetClass, setAssetClass] = useState<AssetClass>('us_stock')
  const [qty, setQty] = useState<number | null>(null)
  const [costMode, setCostMode] = useState<'total' | 'per'>('total')
  const [cost, setCost] = useState<number | null>(null)
  const [source, setSource] = useState<PriceSource>('market')
  const [manualPrice, setManualPrice] = useState<number | null>(null)
  const [sector, setSector] = useState('')
  const [er, setEr] = useState<number | null>(null)
  const [hits, setHits] = useState<{ id: string; label: string; sub: string }[] | null>(null)
  const [searchErr, setSearchErr] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [formKey, setFormKey] = useState(0)

  useEffect(() => {
    if (!holding) return
    const h = existing
    setKind(h?.kind ?? 'etf')
    const pre = !h && prefillSymbol ? prefillSymbol.toUpperCase() : ''
    const known = pre ? KNOWN_FUNDS[pre] : undefined
    setSymbol(h?.symbol ?? pre)
    setName(h?.name ?? known?.name ?? '')
    setAssetClass(h?.assetClass ?? known?.assetClass ?? 'us_stock')
    setQty(h?.quantity ?? null)
    setCostMode('total')
    setCost(h?.costBasisCents ?? null)
    setSource(h?.priceSource ?? 'market')
    setManualPrice(h?.manualPriceCents ?? null)
    setSector(h?.sector ?? '')
    setEr(h?.expenseRatio ?? known?.expenseRatio ?? null)
    if (pre && !known) setKind('stock')
    setHits(null)
    setSearchErr(null)
    setFormKey((k) => k + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding])

  function changeKind(k: HoldingKind) {
    setKind(k)
    setAssetClass(defaultClassFor(k))
    setSource(defaultSourceFor(k))
    if (k === 'cash') {
      setSymbol((s) => s || 'CASH')
      setManualPrice(100)
    }
    setHits(null)
  }

  function prefill(sym: string) {
    const known = KNOWN_FUNDS[sym.toUpperCase()]
    if (known) {
      setName((n) => n || known.name)
      setAssetClass(known.assetClass)
      if (known.expenseRatio !== undefined) setEr((e) => e ?? known.expenseRatio!)
      setFormKey((k) => k + 1)
    }
  }

  async function search() {
    const q = symbol.trim()
    if (!q) return
    setSearching(true)
    setSearchErr(null)
    try {
      if (source === 'crypto') {
        const r = await coins.search(q)
        setHits(r.data.map((c) => ({ id: c.id, label: `${c.name} (${c.symbol})`, sub: c.rank ? `Rank #${c.rank} · id ${c.id}` : `id ${c.id}` })))
      } else {
        const r = await finnhub.search(q)
        setHits(r.data.map((h) => ({ id: h.symbol, label: h.symbol, sub: `${h.description}${h.type ? ` · ${h.type}` : ''}` })))
      }
    } catch (e) {
      setSearchErr(e instanceof Error ? e.message : 'Search failed')
    }
    setSearching(false)
  }

  const costTotal = cost === null ? null : costMode === 'total' ? cost : qty ? Math.round(cost * qty) : null
  const valid = symbol.trim().length > 0 && qty !== null && qty > 0 && costTotal !== null && costTotal >= 0 && (source !== 'manual' || (manualPrice ?? 0) > 0)

  function save() {
    if (!valid || qty === null || costTotal === null) return
    const h: Holding = {
      id: existing?.id ?? uid(),
      symbol: source === 'crypto' ? symbol.trim().toLowerCase() : symbol.trim().toUpperCase().slice(0, 20),
      name: name.trim().slice(0, 80),
      kind,
      assetClass,
      quantity: qty,
      costBasisCents: costTotal,
      priceSource: source,
      manualPriceCents: manualPrice ?? undefined,
      sector: sector.trim() || undefined,
      expenseRatio: er ?? undefined,
      addedAt: existing?.addedAt ?? Date.now(),
    }
    update((d) => ({
      ...d,
      portfolios: d.portfolios.map((p) => (p.id === portfolio.id ? { ...p, holdings: existing ? p.holdings.map((x) => (x.id === h.id ? h : x)) : [...p.holdings, h] } : p)),
    }))
    toast(existing ? 'Holding updated' : `Added ${holdingTicker(h)}`)
    onClose()
  }

  function remove() {
    if (!existing) return
    const before = data.portfolios
    update((d) => ({ ...d, portfolios: d.portfolios.map((p) => (p.id === portfolio.id ? { ...p, holdings: p.holdings.filter((x) => x.id !== existing.id) } : p)) }))
    toast(`Removed ${holdingTicker(existing)}`, () => update((d) => ({ ...d, portfolios: before })))
    onClose()
  }

  return (
    <Sheet open={!!holding} onClose={onClose} title={existing ? `Edit ${holdingTicker(existing)}` : 'Add holding'} wide>
      <div key={formKey}>
        <Field label="Type">
          {(id) => <Select id={id} value={kind} onChange={changeKind} options={(Object.keys(KIND_LABEL) as HoldingKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />}
        </Field>

        <Field
          label={source === 'crypto' ? 'CoinGecko coin id' : source === 'manual' ? 'Label' : 'Ticker symbol'}
          hint={source === 'crypto' ? 'Search by name, then pick a coin (e.g. bitcoin, ethereum).' : source === 'market' ? 'US-listed stocks, ETFs and many mutual funds. Search if unsure.' : 'Anything that identifies it, e.g. “I-Bond 2026” or “Treasury 4.25% 2030”.'}
        >
          {(id) => (
            <div className="flex gap-2">
              <input
                id={id}
                className={inputCls}
                value={symbol}
                maxLength={40}
                autoCapitalize={source === 'market' ? 'characters' : 'off'}
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setSymbol(e.target.value)}
                onBlur={() => source === 'market' && prefill(symbol)}
                placeholder={source === 'crypto' ? 'bitcoin' : source === 'manual' ? 'Label' : 'VTI'}
              />
              {source !== 'manual' && (
                <Button variant="secondary" onClick={search} disabled={searching || !symbol.trim()} aria-label="Search">
                  <Icon name="search" className="size-5" />
                </Button>
              )}
            </div>
          )}
        </Field>
        {searchErr && (
          <div className="-mt-2 mb-4">
            <ErrorNote error={searchErr} />
          </div>
        )}
        {hits && (
          <ul className="-mt-2 mb-4 max-h-56 divide-y divide-zinc-100 overflow-y-auto rounded-xl bg-white ring-1 ring-zinc-200 dark:divide-zinc-800 dark:bg-zinc-900 dark:ring-zinc-800">
            {hits.length === 0 && <li className="p-3 text-sm text-zinc-500">No matches.</li>}
            {hits.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  className="tap flex w-full flex-col px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  onClick={() => {
                    setSymbol(h.id)
                    if (source === 'crypto') setName(h.label.replace(/\(([^)]*)\)$/, (_, t: string) => `(${t.toUpperCase()})`))
                    else {
                      setName(h.sub.split(' · ')[0])
                      prefill(h.id)
                    }
                    setHits(null)
                    setFormKey((k) => k + 1)
                  }}
                >
                  <span className="font-semibold">{h.label}</span>
                  <span className="truncate text-xs text-zinc-500">{h.sub}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Name (optional)">{(id) => <TextInput id={id} value={name} onChange={setName} placeholder="Vanguard Total Stock Market ETF" />}</Field>
          <Field label="Asset class">
            {(id) => <Select id={id} value={assetClass} onChange={setAssetClass} options={ASSET_CLASSES.map((a) => ({ value: a, label: ASSET_CLASS_LABEL[a] }))} />}
          </Field>
          <Field label={kind === 'cash' ? 'Amount (units of $1)' : 'Quantity'} hint="Shares, units or coins. Fractions are fine.">
            {(id) => <NumberInput id={id} value={qty} onChange={setQty} min={0} placeholder="10" />}
          </Field>
          <Field label="What you paid" hint={<Segmented size="sm" label="Cost entry" value={costMode} onChange={setCostMode} options={[{ value: 'total', label: 'Total' }, { value: 'per', label: 'Per unit' }]} />}>
            {(id) => <MoneyInput key={costMode} id={id} cents={cost} onChange={setCost} />}
          </Field>
        </div>

        <Field label="Price source">
          {(id) => (
            <Select
              id={id}
              value={source}
              onChange={(v) => {
                setSource(v)
                setHits(null)
              }}
              options={[
                { value: 'market', label: 'Market quote (Finnhub)' },
                { value: 'crypto', label: 'Crypto price (CoinGecko)' },
                { value: 'manual', label: 'Price I enter' },
              ]}
            />
          )}
        </Field>
        {(source === 'manual' || kind === 'cash') && (
          <Field label="Current price per unit" hint="You update this yourself; it’s labelled “manual”.">
            {(id) => <MoneyInput id={id} cents={manualPrice} onChange={setManualPrice} />}
          </Field>
        )}

        <Collapsible title="More details (sector, expense ratio)">
          <div className="grid gap-x-4 pt-2 sm:grid-cols-2">
            <Field label="Sector (optional)">{(id) => <TextInput id={id} value={sector} onChange={setSector} placeholder="Technology" />}</Field>
            <Field label="Expense ratio (optional)">{(id) => <NumberInput id={id} value={er} onChange={setEr} min={0} max={5} suffix="%/yr" placeholder="0.03" />}</Field>
          </div>
        </Collapsible>

        {qty !== null && costTotal !== null && qty > 0 && <p className="mt-3 text-sm text-zinc-500">Average cost {fmt(Math.round(costTotal / qty), data.settings.currency)} per unit.</p>}

        <div className="mt-5 flex gap-3">
          {existing && (
            <Button variant="danger" onClick={remove}>
              <Icon name="trash" className="size-4" /> Remove
            </Button>
          )}
          <Button className="flex-1" disabled={!valid} onClick={save}>
            {existing ? 'Save' : 'Add holding'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

/* ===================== Targets ===================== */

function TargetsForm({ portfolio, open, onClose }: { portfolio: Portfolio; open: boolean; onClose: () => void }) {
  const { update } = useStore()
  const [t, setT] = useState<Partial<Record<AssetClass, number>>>({})
  useEffect(() => {
    if (open) setT({ ...portfolio.targets })
  }, [open, portfolio.targets])
  const total = targetsTotal(t)
  return (
    <Sheet open={open} onClose={onClose} title="Target allocation">
      <p className="mb-4 text-sm text-zinc-500">Percentages by asset class. They should add up to 100%.</p>
      <div className="grid grid-cols-2 gap-x-4">
        {ASSET_CLASSES.map((a) => (
          <Field key={a} label={ASSET_CLASS_LABEL[a]}>
            {(id) => <NumberInput id={id} value={t[a] ?? null} min={0} max={100} suffix="%" onChange={(v) => setT((x) => ({ ...x, [a]: v ?? undefined }))} placeholder="0" />}
          </Field>
        ))}
      </div>
      <div className={cx('mb-4 text-sm font-medium', Math.abs(total - 100) < 0.01 ? 'text-emerald-600' : 'text-amber-600')}>Total {total.toFixed(1)}%</div>
      <div className="flex gap-3">
        <Button
          variant="secondary"
          onClick={() => {
            update((d) => ({ ...d, portfolios: d.portfolios.map((p) => (p.id === portfolio.id ? { ...p, targets: {} } : p)) }))
            onClose()
          }}
        >
          Clear
        </Button>
        <Button
          className="flex-1"
          disabled={Math.abs(total - 100) > 0.01}
          onClick={() => {
            const clean = Object.fromEntries(Object.entries(t).filter(([, v]) => v && v > 0)) as Partial<Record<AssetClass, number>>
            update((d) => ({ ...d, portfolios: d.portfolios.map((p) => (p.id === portfolio.id ? { ...p, targets: clean } : p)) }))
            onClose()
          }}
        >
          Save targets
        </Button>
      </div>
    </Sheet>
  )
}

