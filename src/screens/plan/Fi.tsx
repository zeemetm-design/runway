import { useMemo } from 'react'
import type { FiPlan } from '../../types'
import { useStore } from '../../store'
import { MAX_CENTS, fmt } from '../../lib/money'
import { overview } from '../../lib/finance/overview'
import { coastFiNumber, savingsRateTable, yearsToFi } from '../../lib/finance/fi'
import { Button, Card, Collapsible, DataBadge, Disclaimer, Field, MoneyInput, NumberInput, PageHeader, ProgressBar, SectionTitle, Slider, Stat, cx } from '../../components/ui'
import { TrendChart, compactMoney } from '../../components/charts'

const SOURCE_NOTE = { plan: 'your entry', bills: 'from your bills', 'check-ins': 'from recent check-ins', none: 'not set' } as const

export function FiCalculator() {
  const { data, update } = useStore()
  const cur = data.settings.currency
  const fi = data.fi
  const ov = useMemo(() => overview(data), [data])
  const set = (patch: Partial<FiPlan>) => update((d) => ({ ...d, fi: { ...d.fi, ...patch } }))
  const age = fi.currentAge ?? (data.retirement.profile.birthYear ? new Date().getFullYear() - data.retirement.profile.birthYear : undefined)
  const res = ov.fi
  const years = res.months !== null ? res.months / 12 : null
  const extra = useMemo(
    () =>
      yearsToFi({
        investedCents: ov.investedCents,
        annualSavingsCents: ov.annualSavingsCents + 1_200_00,
        annualExpensesCents: ov.annualExpensesCents,
        expectedReturnPct: fi.expectedReturnPct,
        inflationPct: fi.inflationPct,
        withdrawalRatePct: fi.withdrawalRatePct,
      }),
    [ov, fi],
  )
  const table = useMemo(() => savingsRateTable(Math.round(res.realReturnPct * 10) / 10, fi.withdrawalRatePct), [res.realReturnPct, fi.withdrawalRatePct])
  const ready = ov.annualExpensesCents > 0
  const coastYears = age !== undefined ? Math.max(0, data.retirement.profile.retireAge - age) : null
  const coast = coastYears !== null && ready ? coastFiNumber(res.fiNumberCents, res.realReturnPct, coastYears) : null
  const chart = res.series.slice(0, 61).map((p) => ({ x: age !== undefined ? `Age ${age + p.year}` : `Yr ${p.year}`, invested: p.investedCents / 100, target: p.targetCents / 100 }))

  return (
    <div>
      <PageHeader title="FI calculator" subtitle="When could work become optional?" />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <SectionTitle>Your numbers</SectionTitle>
          <Field label="Current age">{(id) => <NumberInput id={id} value={age ?? null} onChange={(v) => set({ currentAge: v ?? undefined })} min={0} max={100} decimals={false} placeholder="30" />}</Field>
          <Field label="Yearly spending in retirement" hint={`Default ${SOURCE_NOTE[ov.expensesSource]}${ov.expensesSource === 'bills' ? ' (bills × 12; add other spending for a truer number)' : ''}.`}>
            {(id) => <MoneyInput key={`e${fi.annualExpensesCents === undefined}`} id={id} cents={Math.min(MAX_CENTS, ov.annualExpensesCents) || null} onChange={(c) => set({ annualExpensesCents: c ?? undefined })} />}
          </Field>
          <Field label="Yearly savings & investing" hint={`Default ${SOURCE_NOTE[ov.savingsSource]}.`}>
            {(id) => <MoneyInput key={`s${fi.annualSavingsCents === undefined}`} id={id} cents={Math.min(MAX_CENTS, ov.annualSavingsCents) || null} onChange={(c) => set({ annualSavingsCents: c ?? undefined })} />}
          </Field>
          <Field label="Invested today" hint={fi.investedCents === undefined ? 'From brokerage & retirement accounts plus real portfolios.' : 'Your entry.'}>
            {(id) => <MoneyInput key={`i${fi.investedCents === undefined}`} id={id} cents={Math.min(MAX_CENTS, ov.investedCents) || null} onChange={(c) => set({ investedCents: c ?? undefined })} />}
          </Field>
          {(fi.annualExpensesCents !== undefined || fi.annualSavingsCents !== undefined || fi.investedCents !== undefined) && (
            <Button variant="ghost" size="sm" className="-mt-2 mb-3" onClick={() => set({ annualExpensesCents: undefined, annualSavingsCents: undefined, investedCents: undefined })}>
              Reset to values from the app
            </Button>
          )}
          <Field label={`Withdrawal rate: ${fi.withdrawalRatePct}%`} hint="4% is the classic “safe withdrawal rate”. 3–3.5% is more cautious for early retirees.">
            {(id) => <Slider id={id} value={fi.withdrawalRatePct} min={2.5} max={6} step={0.25} onChange={(v) => set({ withdrawalRatePct: v })} />}
          </Field>
          <div className="grid grid-cols-2 gap-x-4">
            <Field label="Expected return">{(id) => <NumberInput id={id} value={fi.expectedReturnPct} onChange={(v) => v !== null && set({ expectedReturnPct: v })} min={0} max={15} suffix="%/yr" />}</Field>
            <Field label="Inflation">{(id) => <NumberInput id={id} value={fi.inflationPct} onChange={(v) => v !== null && set({ inflationPct: v })} min={0} max={10} suffix="%/yr" />}</Field>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <div className="mb-3 flex items-center gap-2">
              <DataBadge kind="estimate" />
              <span className="text-xs text-zinc-500">In today’s dollars, using a {res.realReturnPct.toFixed(1)}% real return</span>
            </div>
            {!ready ? (
              <p className="text-sm text-zinc-500">Enter your yearly spending (or add bills) to calculate your FI number.</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <Stat label="FI number" value={fmt(res.fiNumberCents, cur, true)} sub={`${(100 / fi.withdrawalRatePct).toFixed(0)}× yearly spending`} />
                  <Stat label="Time to FI" value={years === null ? '100+ yrs' : years === 0 ? 'You’re there' : `${years.toFixed(1)} yrs`} sub={years !== null && age !== undefined ? `Around age ${Math.round(age + years)}` : undefined} />
                  <Stat label="Progress" value={`${res.progressPct.toFixed(1)}%`} sub={`${fmt(ov.investedCents, cur, true)} invested`} />
                </div>
                <ProgressBar value={res.progressPct} label="Progress to FI" className="mt-4" />
                {extra.months !== null && res.months !== null && res.months - extra.months > 0 && (
                  <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                    Saving an extra {fmt(10_000, cur, true)}/month could move FI about <b>{((res.months - extra.months) / 12).toFixed(1)} years</b> sooner.
                  </p>
                )}
              </>
            )}
          </Card>

          {ready && chart.length > 1 && (
            <Card>
              <SectionTitle>Projected path</SectionTitle>
              <TrendChart
                data={chart}
                series={[
                  { key: 'invested', name: 'Invested', color: '#10b981' },
                  { key: 'target', name: 'FI number', color: '#64748b', dashed: true },
                ]}
                format={(v) => compactMoney(v, cur)}
                summary={`Invested assets grow from ${fmt(ov.investedCents, cur)} toward an FI number of ${fmt(res.fiNumberCents, cur)}${years !== null ? `, reached in about ${years.toFixed(1)} years` : ''}.`}
              />
            </Card>
          )}

          {ready && (
            <Card>
              <SectionTitle>Coast FI</SectionTitle>
              {coast !== null ? (
                <>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    With <b className="text-zinc-900 dark:text-zinc-100">{fmt(coast, cur, true)}</b> invested today, growth alone could reach your FI number by age {data.retirement.profile.retireAge}, even if you stopped saving.
                  </p>
                  <ProgressBar value={(ov.investedCents / coast) * 100} label="Progress to Coast FI" className="mt-3" color="bg-sky-500" />
                  <p className="mt-2 text-xs text-zinc-500">
                    {ov.investedCents >= coast ? 'You’ve reached Coast FI on these assumptions.' : `${((ov.investedCents / coast) * 100).toFixed(0)}% of the way.`} Retirement age is set on the Roth & retirement page.
                  </p>
                </>
              ) : (
                <p className="text-sm text-zinc-500">Enter your age to see your Coast FI number.</p>
              )}
            </Card>
          )}
        </div>
      </div>

      <Card className="mt-4">
        <SectionTitle>Savings rate is the biggest lever</SectionTitle>
        <p className="mb-3 text-sm text-zinc-500">Years to FI starting from zero, if you spend everything you don’t save ({res.realReturnPct.toFixed(1)}% real return, {fi.withdrawalRatePct}% withdrawal).</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
          {table.map((r) => {
            const mine = ov.savingsRatePct !== null && Math.abs(ov.savingsRatePct - r.ratePct) < 5
            return (
              <div key={r.ratePct} className={cx('rounded-xl p-2.5 text-center', mine ? 'bg-emerald-600 text-white' : 'bg-zinc-50 dark:bg-zinc-800/60')}>
                <div className="text-xs opacity-80">{r.ratePct}% saved</div>
                <div className="font-semibold tabular-nums">{r.years === null ? '—' : `${r.years} yr`}</div>
              </div>
            )
          })}
        </div>
        {ov.savingsRatePct !== null && <p className="mt-3 text-xs text-zinc-500">Your recent check-ins show about {ov.savingsRatePct.toFixed(0)}% of income left after bills (highlighted).</p>}
      </Card>

      <Card className="mt-4">
        <SectionTitle>How this works</SectionTitle>
        <Collapsible title="What is the FI number?">Your yearly spending divided by your withdrawal rate. At 4%, that’s 25 times your spending. The idea comes from studies of historical US returns (often called the Trinity study) where a 4% first-year withdrawal, adjusted for inflation, lasted 30 years in most periods.</Collapsible>
        <Collapsible title="Why today’s dollars?">Prices rise over time. The calculator subtracts inflation from your expected return, so every amount on this page is in today’s purchasing power.</Collapsible>
        <Collapsible title="Limitations">Returns aren’t steady. A bad market early in retirement (sequence risk) can matter a lot. Taxes, Social Security, healthcare and changing spending aren’t modelled. Treat the result as a rough guide.</Collapsible>
      </Card>
      <Disclaimer className="mt-6" />
    </div>
  )
}
