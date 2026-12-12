import { useStore } from '../../store'
import { efTargetCents, RISK_LABEL } from '../../lib/budget'
import { fmt, fmtFit } from '../../lib/money'
import { navigate } from '../../lib/router'
import { useEffect, useState } from 'react'
import { usePrices, useProviders } from '../../lib/hooks'
import {
  ETF_DATA_AS_OF,
  ETFS,
  FUND_FACTS,
  MarketError,
  type TwelveData,
  ROLE_LABEL,
  STYLE_LABEL,
  annualizedVolPct,
  blendedExpenseRatio,
  mixCandidates,
  rankSlice,
  scoreFund,
  splitByMix,
  whyOver,
  type FundScore,
  type FundStyle,
} from '../../lib/market'
import { Banner, Button, Card, DataBadge, Delta, Disclaimer, PageHeader, SectionTitle } from '../../components/ui'

type VolState = { vols: Record<string, number | null>; failed: string[]; why: string | null; done: number; total: number; loading: boolean; stale: boolean }

/**
 * Measured volatility, one fund at a time (Twelve Data's free tier allows ~8 calls a minute), so results appear as they
 * arrive. The first rate-limit, offline or key error stops the run; the remaining funds use typical figures, labelled.
 */
function useVolatility(twelve: TwelveData, symbols: string[]): VolState {
  const key = twelve.hasKey ? symbols.join(',') : ''
  const [st, setSt] = useState<VolState>({ vols: {}, failed: [], why: null, done: 0, total: 0, loading: false, stale: false })
  useEffect(() => {
    if (!key) {
      setSt({ vols: {}, failed: [], why: null, done: 0, total: 0, loading: false, stale: false })
      return
    }
    let alive = true
    const syms = key.split(',')
    setSt({ vols: {}, failed: [], why: null, done: 0, total: syms.length, loading: true, stale: false })
    ;(async () => {
      for (let i = 0; i < syms.length; i++) {
        const sym = syms[i]
        try {
          const r = await twelve.daily(sym)
          if (!alive) return
          const v = annualizedVolPct(r.data.map((b) => b.close))
          setSt((s) => ({ ...s, vols: { ...s.vols, [sym]: v }, done: s.done + 1, stale: s.stale || r.stale }))
        } catch (e) {
          if (!alive) return
          const kind = e instanceof MarketError ? e.kind : 'bad-response'
          const why = kind === 'rate' ? 'the price-history service is rate limited right now' : kind === 'network' ? 'you appear to be offline' : kind === 'auth' ? 'the Twelve Data key was rejected' : 'price history wasn’t available'
          const stop = kind === 'rate' || kind === 'network' || kind === 'auth'
          const failedNow = stop ? syms.slice(i) : [sym]
          setSt((s) => ({ ...s, failed: [...s.failed, ...failedNow], why: s.why ?? why, done: s.done + failedNow.length }))
          if (stop) break
        }
      }
      if (alive) setSt((s) => ({ ...s, loading: false }))
    })()
    return () => {
      alive = false
    }
  }, [key, twelve])
  return st
}

function ScoreBars({ sc }: { sc: FundScore }) {
  const rows: [string, number][] = [
    ['Cost', sc.cost],
    ['Diversification', sc.diversification],
    ['Volatility fit', sc.volatility],
  ]
  return (
    <div className="mt-2 grid gap-1">
      {rows.map(([l, v]) => (
        <div key={l} className="flex items-center gap-2 text-xs text-zinc-500">
          <span className="w-[6.5rem] shrink-0">{l}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700" role="meter" aria-label={`${l} score`} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
            <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${v}%` }} />
          </span>
          <span className="w-7 shrink-0 text-right tabular-nums">{v}</span>
        </div>
      ))}
    </div>
  )
}

const STYLES: (FundStyle | 'all')[] = ['all', 'broad-market', 'large-cap', 'international', 'bonds', 'dividend', 'growth']

/** The original "Invest" tab: what to do with money the weekly split set aside for investing. */
export function Ideas() {
  const { data, update, toast } = useStore()
  const s = data.settings
  const cur = s.currency
  const pool = data.balances.investingPoolCents
  const efTarget = efTargetCents(data.expenses, s.efTargetMonths)
  const efFunded = efTarget ? data.balances.emergencyFundCents / efTarget : 1
  const parts = splitByMix(pool, s.risk)
  const lastWeekInvest = [...data.checkIns].sort((a, b) => b.weekKey.localeCompare(a.weekKey))[0]?.allocation.investing ?? 0
  const { twelve } = useProviders()
  const [style, setStyle] = useState<FundStyle | 'all'>('all')

  // Measured volatility from a year of daily closes, when a Twelve Data key is set. Any failure (offline, rate limit)
  // falls back per fund to the typical long-run figure, labelled as such.
  const candidates = mixCandidates(s.risk)
  const volState = useVolatility(twelve, candidates)
  const vols = volState.vols
  const ranked = parts.map((p) => rankSlice(p.slice, s.risk, vols))
  const picks = parts.map((p, i) => ({ ...p, best: ranked[i][0] ?? scoreFund(ETFS.find((e) => e.symbol === p.slice.primary)!, s.risk), rank: ranked[i] }))
  const blended = blendedExpenseRatio(picks.filter((p) => p.slice.pct > 0).map((p) => ({ pct: p.slice.pct, expenseRatio: p.best.fund.expenseRatio })))
  const anyMeasured = picks.some((p) => p.best.volSource === 'measured')
  const prices = usePrices(picks.map((p) => ({ symbol: p.best.symbol, priceSource: 'market' as const })))
  const library = ETFS.map((e) => scoreFund(e, s.risk, vols[e.symbol]))
    .filter((x) => style === 'all' || x.facts.style === style)
    .sort((a, b) => b.total - a.total || a.fund.expenseRatio - b.fund.expenseRatio)

  return (
    <div>
      <PageHeader title="Investing ideas" subtitle={`A simple mix for your ${RISK_LABEL[s.risk].toLowerCase()} profile`} />

      {efFunded < 0.5 && (
        <div className="mb-4">
          <Banner tone="warn">
            <b>Build your safety net first.</b> Your emergency fund is {Math.round(efFunded * 100)}% funded. Many people finish at least half of it before investing, so a surprise bill doesn’t force them to sell at a bad time.
          </Banner>
        </div>
      )}

      <Card className="mb-4 border-0 bg-gradient-to-br from-emerald-600 to-teal-700 text-white dark:from-emerald-700 dark:to-teal-800">
        <div className="text-xs font-medium uppercase tracking-wide text-emerald-100">Ready to invest</div>
        <div className="text-4xl font-semibold tabular-nums tracking-tight" aria-label={fmt(pool, cur)}>{fmtFit(pool, cur, 13)}</div>
        <div className="mt-1 text-sm text-emerald-50">
          {lastWeekInvest > 0 ? `+${fmt(lastWeekInvest, cur)} from your latest check-in · ` : ''}
          {fmt(data.balances.investedTotalCents, cur, true)} invested so far
        </div>
        {pool > 0 && (
          <Button
            variant="secondary"
            className="mt-4 w-full !bg-white/20 !text-white hover:!bg-white/30"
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

      <Card className="mb-4">
        <SectionTitle action={prices.fetchedAt ? <DataBadge kind={prices.anyStale ? 'stale' : 'delayed'} at={prices.fetchedAt} /> : undefined}>Suggested mix · {RISK_LABEL[s.risk]}</SectionTitle>
        <p className="mb-3 text-sm text-zinc-500">
          A diversified split of {fmt(pool, cur)} using low-cost index funds. Change your style in{' '}
          <button type="button" className="font-medium text-emerald-700 underline dark:text-emerald-400" onClick={() => navigate('/settings')}>
            Settings
          </button>
          .
        </p>
        {pool > 0 && pool < 2500 && (
          <div className="mb-3">
            <Banner>Small amount: consider letting it build for a few weeks so each purchase is worth making. Most brokers allow fractional shares with no fees.</Banner>
          </div>
        )}
        <ul className="grid gap-3 md:grid-cols-3">
          {picks
            .filter((p) => p.slice.pct > 0)
            .map(({ slice, cents, best, rank }) => {
              const info = best.fund
              const pr = prices.prices[`market:${best.symbol}`]
              const shares = pr && cents > 0 ? cents / pr.priceCents : null
              const usual = rank.find((r) => r.symbol === slice.primary)
              const why = best.symbol !== slice.primary && usual ? whyOver(best, usual)?.replace(`over ${usual.symbol}:`, `over ${usual.symbol} (the usual pick):`) : whyOver(best, rank[1])
              return (
                <li key={slice.role} className="min-w-0 rounded-2xl bg-zinc-50 p-4 dark:bg-zinc-800/60" data-testid={`pick-${slice.role}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                      {ROLE_LABEL[slice.role]} · {slice.pct}%
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200" aria-label={`Score ${best.total} out of 100`}>
                      {best.total}/100
                    </span>
                  </div>
                  <button type="button" onClick={() => navigate(`/invest/stock/${best.symbol}`)} className="tap -mx-1 mt-0.5 inline-flex min-h-11 items-center rounded px-1 text-lg font-semibold hover:underline">
                    {best.symbol}
                  </button>
                  <div className="text-sm text-zinc-500">{info.name}</div>
                  <div className="mt-1 inline-block rounded-full bg-white px-2 py-0.5 text-xs font-medium text-zinc-600 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700">{STYLE_LABEL[best.facts.style]}</div>
                  <div className="mt-2 text-xl font-semibold tabular-nums">{fmt(cents, cur)}</div>
                  {pr && (
                    <div className="text-sm tabular-nums text-zinc-500">
                      {fmt(pr.priceCents, cur)} <Delta pct={pr.dayChangePct} />
                    </div>
                  )}
                  {shares !== null && <div className="text-xs text-zinc-500">≈ {shares < 1 ? shares.toFixed(3) : shares.toFixed(2)} shares</div>}
                  <ScoreBars sc={best} />
                  <details className="group mt-2">
                    <summary className="tap cursor-pointer list-none py-1 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                      Why this fund <span className="inline-block transition group-open:rotate-90" aria-hidden>›</span>
                    </summary>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-zinc-600 dark:text-zinc-400">
                      {best.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                      {why && <li>{why}</li>}
                    </ul>
                  </details>
                  {rank.length > 1 && (
                    <p className="mt-1 text-xs text-zinc-500">
                      Compared with:{' '}
                      {rank.slice(1).map((r, i) => (
                        <span key={r.symbol}>
                          {i > 0 && ', '}
                          <button type="button" className="underline" onClick={() => navigate(`/invest/stock/${r.symbol}`)}>
                            {r.symbol}
                          </button>{' '}
                          {r.total}
                        </span>
                      ))}
                    </p>
                  )}
                </li>
              )
            })}
        </ul>
        <div className="mt-3 rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-400">
          <b className="text-zinc-800 dark:text-zinc-200">Blended cost: {blended.toFixed(3)}% a year</b> (≈ ${((blended / 100) * 10_000).toFixed(2)} per $10,000). Scores weigh cost 40%, diversification 30% and how well the fund’s swings fit your profile 30%. They rank funds; they don’t predict returns.
        </div>
        <p className="mt-2 text-xs text-zinc-500" data-testid="vol-note">
          {!twelve.hasKey
            ? 'Volatility uses typical long-run figures. Add a free Twelve Data key in Settings to measure it from the past year of prices.'
            : volState.loading
              ? `Measuring volatility from the past year of prices… (${volState.done} of ${volState.total})`
              : volState.failed.length
                ? `Volatility for ${volState.failed.join(', ')} uses typical long-run figures because ${volState.why}.`
                : anyMeasured
                  ? `Volatility measured from the past year of daily prices${volState.stale ? ' (saved copy; the latest refresh failed)' : ''}.`
                  : 'Volatility uses typical long-run figures.'}
        </p>
        {!s.apiKey && <p className="mt-3 text-xs text-zinc-500">Add a Finnhub key in Settings to see live prices and share estimates.</p>}
      </Card>

      <Card className="mb-4">
        <SectionTitle>Fund library</SectionTitle>
        <p className="mb-2 text-sm text-zinc-500">
          Sorted by score for your {RISK_LABEL[s.risk].toLowerCase()} profile. Expense ratios and holdings are approximate as of {ETF_DATA_AS_OF} <DataBadge kind="reference" />. Check the fund’s website before buying.
        </p>
        <div className="no-scrollbar -mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Filter by fund type">
          {STYLES.filter((st) => st === 'all' || ETFS.some((e) => FUND_FACTS[e.symbol]?.style === st)).map((st) => (
            <button
              key={st}
              type="button"
              aria-pressed={style === st}
              onClick={() => setStyle(st)}
              className={`tap shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${style === st ? 'bg-emerald-600 text-white ring-emerald-600' : 'bg-white text-zinc-700 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700'}`}
            >
              {st === 'all' ? 'All' : STYLE_LABEL[st]}
            </button>
          ))}
        </div>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {library.map((x) => (
            <li key={x.symbol}>
              <button type="button" className="tap w-full py-2.5 text-left" onClick={() => navigate(`/invest/stock/${x.symbol}`)}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{x.symbol}</span>
                  <span className="shrink-0 text-sm tabular-nums text-zinc-500">
                    <b className="text-zinc-800 dark:text-zinc-200">{x.total}</b>/100 · {x.fund.expenseRatio.toFixed(2)}%/yr
                  </span>
                </div>
                <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{STYLE_LABEL[x.facts.style]}</div>
                <div className="text-sm text-zinc-600 dark:text-zinc-400">
                  {x.fund.name}. {x.fund.why}
                </div>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Disclaimer>Educational information only, not financial advice. Runway doesn’t know your full situation, taxes or timeline. Do your own research or talk to a fee-only fiduciary advisor. Market data may be delayed.</Disclaimer>
    </div>
  )
}
