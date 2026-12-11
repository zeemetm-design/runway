import { useMemo, useState } from 'react'
import type { FilingStatus, RetirementProfile, RothContribution } from '../../types'
import { useStore } from '../../store'
import { fmt, uid } from '../../lib/money'
import { toKey } from '../../lib/weeks'
import { navigate } from '../../lib/router'
import { FILING_LABEL, IRA_RULES, RULES_VERIFIED_ON, ageAtYearEnd, defaultTaxYear, openTaxYears, projectRetirement, rothEligibility, rothVsTraditional } from '../../lib/finance/retirement'
import { Banner, Button, Card, Collapsible, DataBadge, Disclaimer, ExtLink, Field, Icon, MoneyInput, NumberInput, PageHeader, ProgressBar, SectionTitle, Segmented, Select, Sheet, Stat, cx } from '../../components/ui'
import { TrendChart, compactMoney } from '../../components/charts'

const YEARS = Object.keys(IRA_RULES).map(Number).sort()

export function Retirement() {
  const { data, update, toast } = useStore()
  const cur = data.settings.currency
  const prof = data.retirement.profile
  const setProf = (patch: Partial<RetirementProfile>) => update((d) => ({ ...d, retirement: { ...d.retirement, profile: { ...d.retirement.profile, ...patch } } }))
  const [year, setYear] = useState(defaultTaxYear(new Date()))
  const [adding, setAdding] = useState(false)
  const rules = IRA_RULES[year]
  const age = ageAtYearEnd(prof.birthYear, year)
  const elig = prof.magiCents !== undefined ? rothEligibility({ taxYear: year, status: prof.filingStatus, magiCents: prof.magiCents, age, earnedIncomeCents: prof.earnedIncomeCents }) : null
  const contributions = data.retirement.contributions.filter((c) => c.taxYear === year).sort((a, b) => b.date.localeCompare(a.date))
  const contributed = contributions.reduce((s, c) => s + c.amountCents, 0)
  const cap = elig ? elig.maxCents : rules.iraLimit + (age !== null && age >= 50 ? rules.catchUp50 : 0)
  const open = openTaxYears(new Date())
  const [lo, hi] = rules.phaseOut[prof.filingStatus]

  const nowAge = prof.birthYear ? new Date().getFullYear() - prof.birthYear : null
  const yearsToRetire = nowAge !== null ? Math.max(0, prof.retireAge - nowAge) : 30
  const proj = useMemo(
    () => projectRetirement({ balanceCents: prof.rothBalanceCents, annualContributionCents: prof.annualContributionCents, returnPct: prof.expectedReturnPct, inflationPct: prof.inflationPct, years: yearsToRetire, startAge: nowAge }),
    [prof, yearsToRetire, nowAge],
  )
  const last = proj[proj.length - 1]
  const cmp = rothVsTraditional({ annualCostCents: prof.annualContributionCents || rules.iraLimit, years: yearsToRetire, returnPct: prof.expectedReturnPct, currentTaxPct: prof.currentTaxRatePct, retireTaxPct: prof.retireTaxRatePct })

  return (
    <div>
      <PageHeader title="Roth IRA & retirement" subtitle="Rules, eligibility, contributions and projections" />

      <Card className="mb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionTitle className="!mb-0">IRS limits</SectionTitle>
          <div className="w-40">
            <Segmented size="sm" label="Tax year" value={year} onChange={setYear} options={YEARS.map((y) => ({ value: y, label: String(y) }))} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="IRA limit" value={fmt(rules.iraLimit, cur, true)} sub="Roth + Traditional combined" />
          <Stat label="Catch-up (50+)" value={`+${fmt(rules.catchUp50, cur, true)}`} />
          <Stat label="401(k) employee limit" value={fmt(rules.k401Limit, cur, true)} />
          <Stat label={`Roth phase-out (${FILING_LABEL[prof.filingStatus]})`} value={`${fmt(lo, cur, true)}–${fmt(hi, cur, true)}`} sub="Modified AGI" />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          <DataBadge kind="reference" />
          Source: <ExtLink href={rules.source.url}>{rules.source.label}</ExtLink> · checked {RULES_VERIFIED_ON}. Contributions for a tax year are allowed until that year’s filing deadline (usually April 15 of the next year).
        </div>
        <details className="mt-3 text-sm">
          <summary className="tap cursor-pointer font-medium text-emerald-700 dark:text-emerald-400">All filing statuses</summary>
          <table className="mt-2 w-full text-left text-sm">
            <tbody>
              {(Object.keys(FILING_LABEL) as FilingStatus[]).map((f) => (
                <tr key={f} className="border-b border-zinc-100 dark:border-zinc-800">
                  <td className="py-1.5 text-zinc-600 dark:text-zinc-400">{FILING_LABEL[f]}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {fmt(rules.phaseOut[f][0], cur, true)} – {fmt(rules.phaseOut[f][1], cur, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-zinc-500">Married filing separately applies the $0–$10,000 range if you lived with your spouse at any time during the year; otherwise use the single range.</p>
        </details>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle>Can I contribute to a Roth IRA?</SectionTitle>
          <Field label="Filing status">
            {(id) => <Select id={id} value={prof.filingStatus} onChange={(v) => setProf({ filingStatus: v })} options={(Object.keys(FILING_LABEL) as FilingStatus[]).map((f) => ({ value: f, label: FILING_LABEL[f] }))} />}
          </Field>
          <div className="grid grid-cols-2 gap-x-4">
            <Field label={`Expected MAGI for ${year}`} hint="Roughly your adjusted gross income.">
              {(id) => <MoneyInput id={id} cents={prof.magiCents ?? null} onChange={(c) => setProf({ magiCents: c ?? undefined })} />}
            </Field>
            <Field label="Birth year" hint="For the 50+ catch-up.">
              {(id) => <NumberInput id={id} value={prof.birthYear ?? null} onChange={(v) => setProf({ birthYear: v && v > 1900 && v <= new Date().getFullYear() ? v : undefined })} decimals={false} placeholder="1995" />}
            </Field>
          </div>
          <Field label="Earned income (optional)" hint="Wages or self-employment income. You can’t contribute more than this.">
            {(id) => <MoneyInput id={id} cents={prof.earnedIncomeCents ?? null} onChange={(c) => setProf({ earnedIncomeCents: c ?? undefined })} />}
          </Field>
          {elig ? (
            <div className={cx('rounded-2xl p-4', elig.phase === 'full' ? 'bg-emerald-50 dark:bg-emerald-950/30' : elig.phase === 'partial' ? 'bg-amber-50 dark:bg-amber-950/30' : 'bg-red-50 dark:bg-red-950/30')}>
              <div className="text-sm font-medium">Your {year} Roth IRA limit</div>
              <div className="text-3xl font-semibold tabular-nums">{fmt(elig.maxCents, cur)}</div>
              <p className="mt-1 text-sm">{elig.explanation}</p>
              {elig.phase === 'none' && <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">Some people above the limit use a “backdoor Roth” (a non-deductible Traditional IRA contribution converted to Roth). It has tax traps (the pro-rata rule), so it’s worth reading up or asking a tax professional first.</p>}
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Enter your expected income to check eligibility.</p>
          )}
        </Card>

        <Card>
          <SectionTitle
            action={
              <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
                <Icon name="plus" className="size-4" /> Log
              </Button>
            }
          >
            {year} contributions
          </SectionTitle>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-semibold tabular-nums">{fmt(contributed, cur)}</span>
            <span className="text-sm text-zinc-500">of {fmt(cap, cur)}</span>
          </div>
          <ProgressBar value={cap ? (contributed / cap) * 100 : 0} label="Contributions toward limit" className="mt-2" color={contributed > cap ? 'bg-red-500' : 'bg-emerald-500'} />
          {contributed > cap ? (
            <div className="mt-3">
              <Banner tone="error">You’re {fmt(contributed - cap, cur)} over your limit. Excess IRA contributions are taxed 6% a year until removed; contact your provider about a “return of excess contribution”.</Banner>
            </div>
          ) : (
            <p className="mt-2 text-sm text-zinc-500">
              {fmt(cap - contributed, cur)} left{open.includes(year) ? '' : ` · the ${year} window isn’t open right now`}. {cap - contributed > 0 && open.includes(year) ? `That’s about ${fmt(Math.ceil((cap - contributed) / Math.max(1, monthsLeft(year))), cur, true)}/month until the deadline.` : ''}
            </p>
          )}
          <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
            {contributions.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {new Date(c.date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  {c.note ? <span className="text-zinc-500"> · {c.note}</span> : null}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-medium tabular-nums">{fmt(c.amountCents, cur)}</span>
                  <button
                    type="button"
                    aria-label="Delete contribution"
                    className="tap grid size-8 place-items-center text-zinc-400 hover:text-red-600"
                    onClick={() => {
                      const before = data.retirement.contributions
                      update((d) => ({ ...d, retirement: { ...d.retirement, contributions: d.retirement.contributions.filter((x) => x.id !== c.id) } }))
                      toast('Contribution deleted', () => update((d) => ({ ...d, retirement: { ...d.retirement, contributions: before } })))
                    }}
                  >
                    <Icon name="trash" className="size-4" />
                  </button>
                </span>
              </li>
            ))}
            {contributions.length === 0 && <li className="py-3 text-sm text-zinc-500">Nothing logged for {year} yet.</li>}
          </ul>
          <p className="mt-2 text-xs text-zinc-500">The limit is shared across all your IRAs (Roth and Traditional). 401(k) contributions don’t count toward it.</p>
        </Card>
      </div>

      <Card className="mt-4">
        <SectionTitle action={<DataBadge kind="estimate" />}>Roth IRA projection</SectionTitle>
        <div className="grid gap-x-4 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Current balance">{(id) => <MoneyInput id={id} cents={prof.rothBalanceCents || null} onChange={(c) => setProf({ rothBalanceCents: c ?? 0 })} />}</Field>
          <Field label="Yearly contribution">{(id) => <MoneyInput id={id} cents={prof.annualContributionCents || null} onChange={(c) => setProf({ annualContributionCents: c ?? 0 })} />}</Field>
          <Field label="Retire at age">{(id) => <NumberInput id={id} value={prof.retireAge} onChange={(v) => v !== null && setProf({ retireAge: Math.round(v) })} min={30} max={80} decimals={false} />}</Field>
          <Field label="Return">{(id) => <NumberInput id={id} value={prof.expectedReturnPct} onChange={(v) => v !== null && setProf({ expectedReturnPct: v })} min={0} max={15} suffix="%" />}</Field>
          <Field label="Inflation">{(id) => <NumberInput id={id} value={prof.inflationPct} onChange={(v) => v !== null && setProf({ inflationPct: v })} min={0} max={10} suffix="%" />}</Field>
          <Field label="Birth year">{(id) => <NumberInput id={id} value={prof.birthYear ?? null} onChange={(v) => setProf({ birthYear: v && v > 1900 && v <= new Date().getFullYear() ? v : undefined })} decimals={false} placeholder="1995" />}</Field>
        </div>
        {prof.annualContributionCents > rules.iraLimit + (age !== null && age >= 50 ? rules.catchUp50 : 0) && (
          <div className="mb-3">
            <Banner tone="warn">That’s more than the {year} IRA limit. The projection uses it anyway.</Banner>
          </div>
        )}
        <div className="grid grid-cols-3 gap-4">
          <Stat label={nowAge !== null ? `At ${prof.retireAge}` : `In ${yearsToRetire} yrs`} value={compactMoney(last.balanceCents / 100, cur)} sub="Future dollars" />
          <Stat label="In today’s dollars" value={compactMoney(last.realBalanceCents / 100, cur)} sub={`After ${prof.inflationPct}% inflation`} />
          <Stat label="You put in" value={compactMoney(last.contributedCents / 100, cur)} sub={`Growth ${compactMoney((last.balanceCents - last.contributedCents) / 100, cur)}`} />
        </div>
        {nowAge === null && <p className="mt-2 text-xs text-zinc-500">Add your birth year for an age-based timeline (showing 30 years for now).</p>}
        {proj.length > 1 && (
          <div className="mt-4">
            <TrendChart
              data={proj.map((p) => ({ x: p.age !== null ? `${p.age}` : `Yr ${p.year}`, nominal: p.balanceCents / 100, real: p.realBalanceCents / 100, contributed: p.contributedCents / 100 }))}
              series={[
                { key: 'nominal', name: 'Balance (future $)', color: '#10b981' },
                { key: 'real', name: 'Balance (today’s $)', color: '#3b82f6' },
                { key: 'contributed', name: 'Contributions', color: '#94a3b8', dashed: true },
              ]}
              showLegend
              format={(v) => compactMoney(v, cur)}
              summary={`Projected Roth IRA balance ${fmt(last.balanceCents, cur)} (${fmt(last.realBalanceCents, cur)} in today's dollars) after ${yearsToRetire} years.`}
            />
          </div>
        )}
        <p className="mt-2 text-xs text-zinc-500">A projection with a constant {prof.expectedReturnPct}% yearly return. Real returns vary year to year and can be negative. This is not a guarantee.</p>
      </Card>

      <Card className="mt-4">
        <SectionTitle action={<DataBadge kind="estimate" />}>Roth vs Traditional</SectionTitle>
        <p className="mb-3 text-sm text-zinc-500">
          Same out-of-pocket cost today ({fmt(prof.annualContributionCents || rules.iraLimit, cur, true)}/yr for {yearsToRetire} years). With Traditional, the tax deduction lets you invest more now, but withdrawals are taxed later.
        </p>
        <div className="grid grid-cols-2 gap-x-4">
          <Field label="Tax rate now" hint="Your marginal federal + state rate.">
            {(id) => <NumberInput id={id} value={prof.currentTaxRatePct} onChange={(v) => v !== null && setProf({ currentTaxRatePct: v })} min={0} max={60} suffix="%" />}
          </Field>
          <Field label="Tax rate in retirement" hint="Your best guess.">
            {(id) => <NumberInput id={id} value={prof.retireTaxRatePct} onChange={(v) => v !== null && setProf({ retireTaxRatePct: v })} min={0} max={60} suffix="%" />}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className={cx('rounded-2xl p-4', cmp.better === 'roth' ? 'bg-emerald-50 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-900' : 'bg-zinc-50 dark:bg-zinc-800/60')}>
            <div className="text-sm font-medium">Roth, after tax</div>
            <div className="text-2xl font-semibold tabular-nums">{compactMoney(cmp.rothCents / 100, cur)}</div>
          </div>
          <div className={cx('rounded-2xl p-4', cmp.better === 'traditional' ? 'bg-emerald-50 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-900' : 'bg-zinc-50 dark:bg-zinc-800/60')}>
            <div className="text-sm font-medium">Traditional, after tax</div>
            <div className="text-2xl font-semibold tabular-nums">{compactMoney(cmp.traditionalCents / 100, cur)}</div>
          </div>
        </div>
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
          {cmp.better === 'tie'
            ? 'With equal tax rates now and later, both come out the same. The deciding factor is your tax rate now versus in retirement.'
            : cmp.better === 'roth'
              ? 'Roth comes out ahead because you expect a higher tax rate in retirement than now.'
              : 'Traditional comes out ahead because you expect a lower tax rate in retirement than now.'}{' '}
          It assumes the Traditional tax savings are invested too. Roth also offers flexibility: contributions can be withdrawn anytime, and Roth IRAs have no required minimum distributions for the owner.
        </p>
      </Card>

      <Card className="mt-4">
        <SectionTitle>Learn: Roth IRA basics</SectionTitle>
        <Collapsible title="What is a Roth IRA?" defaultOpen>
          An individual retirement account you fund with after-tax money. Investments grow tax-free, and qualified withdrawals in retirement are tax-free too. You open one at a brokerage and choose the investments inside it (often index funds or a target-date fund).
        </Collapsible>
        <Collapsible title="Who can contribute?">
          You need taxable compensation (wages or self-employment income) for the year, and your modified AGI must be below the phase-out range above. A non-working spouse can contribute through a spousal IRA if you file jointly. There’s no age limit.
        </Collapsible>
        <Collapsible title="Withdrawals: contributions vs earnings">
          You can take out your <b>contributions</b> at any time, tax- and penalty-free. <b>Earnings</b> come out tax-free in a “qualified distribution”: you’re 59½ or older (or disabled, or it’s up to $10,000 for a first home) <i>and</i> it’s been at least 5 tax years since your first Roth contribution. Otherwise earnings may be taxed plus a 10% penalty, with some exceptions.
        </Collapsible>
        <Collapsible title="Tax advantages compared">
          Roth: no deduction now, tax-free later. Traditional IRA/401(k): possible deduction now, taxed as income later, and required minimum distributions start in your 70s. Taxable brokerage: no deduction, and you pay tax on dividends and gains along the way. Note that Traditional IRA deductions phase out if you or your spouse have a workplace plan.
        </Collapsible>
        <Collapsible title="A common order of operations">
          Many people (1) contribute enough to a 401(k) to get any employer match, (2) pay off high-interest debt, (3) fund a Roth IRA, then (4) add more to the 401(k). Your situation may differ.
        </Collapsible>
        <Collapsible title="Choosing investments inside it">
          Common approaches: a single target-date fund that gets more conservative as you near retirement, or a mix of total US stock, international stock and bond index funds. A rough rule of thumb holds more stocks when retirement is far away and more bonds as it approaches. See{' '}
          <button type="button" className="font-medium text-emerald-700 underline dark:text-emerald-400" onClick={() => navigate('/invest/ideas')}>
            investing ideas
          </button>{' '}
          and the{' '}
          <button type="button" className="font-medium text-emerald-700 underline dark:text-emerald-400" onClick={() => navigate('/plan/learn/asset-allocation')}>
            asset allocation lesson
          </button>
          .
        </Collapsible>
      </Card>
      <Disclaimer className="mt-6">Educational information based on IRS publications for the years shown, not tax advice. Rules have exceptions; confirm with IRS Publication 590-A/590-B or a tax professional.</Disclaimer>
      <ContributionForm open={adding} onClose={() => setAdding(false)} defaultYear={year} />
    </div>
  )
}

function monthsLeft(taxYear: number) {
  const deadline = new Date(taxYear + 1, 3, 15)
  const now = new Date()
  return Math.max(1, (deadline.getFullYear() - now.getFullYear()) * 12 + deadline.getMonth() - now.getMonth())
}

function ContributionForm({ open, onClose, defaultYear }: { open: boolean; onClose: () => void; defaultYear: number }) {
  const { update, toast } = useStore()
  const [amount, setAmount] = useState<number | null>(null)
  const [date, setDate] = useState(toKey(new Date()))
  const [year, setYear] = useState(defaultYear)
  return (
    <Sheet open={open} onClose={onClose} title="Log a Roth IRA contribution">
      <Field label="Amount">{(id) => <MoneyInput id={id} cents={amount} onChange={setAmount} autoFocus />}</Field>
      <div className="grid grid-cols-2 gap-x-4">
        <Field label="Date">{(id) => <input id={id} type="date" className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-base dark:border-zinc-700 dark:bg-zinc-900" value={date} max={toKey(new Date())} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="For tax year">{(id) => <Select id={id} value={year} onChange={setYear} options={YEARS.map((y) => ({ value: y, label: String(y) }))} />}</Field>
      </div>
      <Button
        className="w-full"
        disabled={!amount || amount <= 0 || !date}
        onClick={() => {
          if (!amount) return
          const c: RothContribution = { id: uid(), taxYear: year, amountCents: amount, date }
          update((d) => ({ ...d, retirement: { ...d.retirement, contributions: [...d.retirement.contributions, c] } }))
          toast('Contribution logged')
          setAmount(null)
          onClose()
        }}
      >
        Save
      </Button>
    </Sheet>
  )
}
