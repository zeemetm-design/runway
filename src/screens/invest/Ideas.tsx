import { useStore } from '../../store'
import { efTargetCents, RISK_LABEL } from '../../lib/budget'
import { fmt } from '../../lib/money'
import { navigate } from '../../lib/router'
import { usePrices } from '../../lib/hooks'
import { ETF_DATA_AS_OF, ETFS, ROLE_LABEL, etf, splitByMix } from '../../lib/market'
import { Banner, Button, Card, DataBadge, Delta, Disclaimer, PageHeader, SectionTitle } from '../../components/ui'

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
  const prices = usePrices(parts.map((p) => ({ symbol: p.slice.primary, priceSource: 'market' as const })))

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
        <div className="text-4xl font-semibold tabular-nums tracking-tight">{fmt(pool, cur)}</div>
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
          {parts
            .filter((p) => p.slice.pct > 0)
            .map(({ slice, cents }) => {
              const info = etf(slice.primary)
              const pr = prices.prices[`market:${slice.primary}`]
              const shares = pr && cents > 0 ? cents / pr.priceCents : null
              return (
                <li key={slice.role} className="rounded-2xl bg-zinc-50 p-4 dark:bg-zinc-800/60">
                  <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                    {ROLE_LABEL[slice.role]} · {slice.pct}%
                  </div>
                  <button type="button" onClick={() => navigate(`/invest/stock/${slice.primary}`)} className="mt-1 text-lg font-semibold hover:underline">
                    {slice.primary}
                  </button>
                  <div className="text-sm text-zinc-500">{info?.name}</div>
                  <div className="mt-2 text-xl font-semibold tabular-nums">{fmt(cents, cur)}</div>
                  {pr && (
                    <div className="text-sm tabular-nums text-zinc-500">
                      {fmt(pr.priceCents, cur)} <Delta pct={pr.dayChangePct} />
                    </div>
                  )}
                  {shares !== null && <div className="text-xs text-zinc-500">≈ {shares < 1 ? shares.toFixed(3) : shares.toFixed(2)} shares</div>}
                  {info && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{info.why} About {info.expenseRatio.toFixed(2)}% a year.</p>}
                  <p className="mt-1 text-xs text-zinc-500">Similar: {slice.alternatives.join(', ')}</p>
                </li>
              )
            })}
        </ul>
        {!s.apiKey && <p className="mt-3 text-xs text-zinc-500">Add a Finnhub key in Settings to see live prices and share estimates.</p>}
      </Card>

      <Card className="mb-4">
        <SectionTitle>Fund library</SectionTitle>
        <p className="mb-2 text-sm text-zinc-500">
          Expense ratios are approximate as of {ETF_DATA_AS_OF} <DataBadge kind="reference" />. Check the fund’s website before buying.
        </p>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {ETFS.map((e) => (
            <li key={e.symbol}>
              <button type="button" className="tap w-full py-2.5 text-left" onClick={() => navigate(`/invest/stock/${e.symbol}`)}>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">
                    {e.symbol} <span className="font-normal text-zinc-500">· {ROLE_LABEL[e.role]}</span>
                  </span>
                  <span className="text-sm tabular-nums text-zinc-500">{e.expenseRatio.toFixed(2)}%/yr</span>
                </div>
                <div className="text-sm text-zinc-600 dark:text-zinc-400">
                  {e.name}. {e.why}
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
