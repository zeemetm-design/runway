import { useMemo, useState } from 'react'
import type { NWItem } from '../../types'
import { useStore } from '../../store'
import { fmt } from '../../lib/money'
import { useFetched } from '../../lib/hooks'
import { FDIC_NATIONAL_SAVINGS, treasuryBillRate } from '../../lib/market'
import { apyFromApr, futureValue, projectGrowth, yearly } from '../../lib/finance/compound'
import { NW_CATEGORY } from '../../lib/finance/networth'
import { overview } from '../../lib/finance/overview'
import { Button, Card, Collapsible, DataBadge, Disclaimer, EmptyState, ErrorNote, ExtLink, Field, Icon, MoneyInput, NumberInput, PageHeader, ProgressBar, SectionTitle, Segmented, Select, Skeleton, Stat } from '../../components/ui'
import { TrendChart, compactMoney } from '../../components/charts'
import { NWItemForm } from './NWItemForm'

export function Savings() {
  const { data } = useStore()
  const cur = data.settings.currency
  const tbill = useFetched('tbill', () => treasuryBillRate())
  const accounts = data.netWorth.items.filter((i) => i.category === 'hysa' || i.category === 'savings')
  const [editing, setEditing] = useState<NWItem | null | 'new'>(null)
  const ov = useMemo(() => overview(data), [data])
  const bestApy = Math.max(0, ...accounts.map((a) => a.ratePct ?? 0))

  // calculator state
  const [initial, setInitial] = useState<number | null>(accounts.reduce((s, a) => s + a.balanceCents, 0) || 500_000)
  const [monthly, setMonthly] = useState<number | null>(20_000)
  const [rate, setRate] = useState<number | null>(bestApy || 4)
  const [rateType, setRateType] = useState<'apy' | 'apr'>('apy')
  const [compounding, setCompounding] = useState<365 | 12>(365)
  const [years, setYears] = useState<number | null>(5)

  const apy = rate === null ? 0 : rateType === 'apy' ? rate : apyFromApr(rate, compounding)
  const yrs = Math.max(0, Math.min(50, years ?? 0))
  const growth = useMemo(() => projectGrowth({ initialCents: initial ?? 0, monthlyDepositCents: monthly ?? 0, annualRatePct: apy, months: yrs * 12 }), [initial, monthly, apy, yrs])
  const end = growth[growth.length - 1]
  const natEnd = futureValue(initial ?? 0, monthly ?? 0, FDIC_NATIONAL_SAVINGS.ratePct, yrs * 12)
  const chart = yearly(growth).map((p) => ({
    x: `Yr ${p.month / 12}`,
    hysa: p.balanceCents / 100,
    nat: Math.round(futureValue(initial ?? 0, monthly ?? 0, FDIC_NATIONAL_SAVINGS.ratePct, p.month)) / 100,
    deposits: p.contributedCents / 100,
  }))

  const efGap = Math.max(0, ov.efTargetCents - ov.emergencyFundCents)
  const monthsToEf = efGap > 0 && (monthly ?? 0) > 0 ? Math.ceil(efGap / (monthly ?? 1)) : null

  return (
    <div>
      <PageHeader title="Savings & HYSA" subtitle="Make your cash work while it waits" />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="!p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13px] font-medium text-zinc-500">Treasury bill average rate</div>
            {tbill.fetchedAt && <DataBadge kind={tbill.stale ? 'stale' : 'cached'} at={tbill.fetchedAt} />}
          </div>
          {tbill.loading && !tbill.data ? (
            <Skeleton className="mt-2 h-7 w-20" />
          ) : tbill.data ? (
            <>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{tbill.data.ratePct.toFixed(2)}%</div>
              <div className="text-xs text-zinc-500">Avg rate on outstanding T-bills, {new Date(tbill.data.recordDate + 'T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} · U.S. Treasury</div>
            </>
          ) : (
            <div className="mt-2">
              <ErrorNote error={tbill.error ?? 'Unavailable'} onRetry={tbill.reload} />
            </div>
          )}
        </Card>
        <Card className="!p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13px] font-medium text-zinc-500">National average savings</div>
            <DataBadge kind="reference" />
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{FDIC_NATIONAL_SAVINGS.ratePct.toFixed(2)}%</div>
          <div className="text-xs text-zinc-500">
            FDIC, {FDIC_NATIONAL_SAVINGS.asOf} · <ExtLink href={FDIC_NATIONAL_SAVINGS.url}>source</ExtLink>
          </div>
        </Card>
        <Card className="!p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13px] font-medium text-zinc-500">Your best APY</div>
            <DataBadge kind="manual" />
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{bestApy ? `${bestApy.toFixed(2)}%` : '—'}</div>
          <div className="text-xs text-zinc-500">{bestApy ? `${(bestApy / FDIC_NATIONAL_SAVINGS.ratePct).toFixed(0)}× the national average` : 'Add your accounts below'}</div>
        </Card>
      </div>
      <p className="mb-6 text-xs leading-relaxed text-zinc-500">
        Bank APYs change often and no free source publishes them reliably, so Runway doesn’t show bank-by-bank rates. Online HYSAs usually pay somewhat below short-term Treasury yields; use the T-bill figure as a yardstick when comparing offers on banks’ own websites.
      </p>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <Card>
          <SectionTitle>Interest calculator</SectionTitle>
          <Field label="Starting balance">{(id) => <MoneyInput id={id} cents={initial} onChange={setInitial} />}</Field>
          <Field label="Monthly deposit">{(id) => <MoneyInput id={id} cents={monthly} onChange={setMonthly} />}</Field>
          <div className="mb-2">
            <Segmented
              size="sm"
              label="Rate type"
              value={rateType}
              onChange={setRateType}
              options={[
                { value: 'apy', label: 'APY' },
                { value: 'apr', label: 'APR / interest rate' },
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-x-4">
            <Field label={rateType === 'apy' ? 'APY' : 'Interest rate'}>{(id) => <NumberInput id={id} value={rate} onChange={setRate} min={0} max={25} suffix="%" />}</Field>
            <Field label="Years">{(id) => <NumberInput id={id} value={years} onChange={setYears} min={0} max={50} decimals={false} />}</Field>
          </div>
          {rateType === 'apr' && (
            <Field label="Compounding" hint={`Equivalent APY: ${apy.toFixed(3)}%`}>
              {(id) => (
                <Select
                  id={id}
                  value={compounding}
                  onChange={setCompounding}
                  options={[
                    { value: 365, label: 'Daily (most banks)' },
                    { value: 12, label: 'Monthly' },
                  ]}
                />
              )}
            </Field>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2">
            <DataBadge kind="estimate" />
            <span className="text-xs text-zinc-500">Assumes the rate stays the same</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Balance" value={fmt(end.balanceCents, cur, true)} sub={`after ${yrs} yr${yrs === 1 ? '' : 's'}`} />
            <Stat label="Interest earned" value={fmt(end.interestCents, cur, true)} tone="up" sub={`on ${fmt(end.contributedCents, cur, true)} deposited`} />
            <Stat label="vs national avg" value={`+${fmt(Math.max(0, end.balanceCents - Math.round(natEnd)), cur, true)}`} sub={`at ${FDIC_NATIONAL_SAVINGS.ratePct}%`} />
          </div>
          {chart.length > 1 && (
            <div className="mt-4">
              <TrendChart
                data={chart}
                series={[
                  { key: 'hysa', name: `At ${apy.toFixed(2)}% APY`, color: '#10b981' },
                  { key: 'nat', name: `At ${FDIC_NATIONAL_SAVINGS.ratePct}% (national avg)`, color: '#f59e0b' },
                  { key: 'deposits', name: 'Deposits', color: '#94a3b8', dashed: true },
                ]}
                showLegend
                format={(v) => compactMoney(v, cur)}
                height={220}
                summary={`After ${yrs} years: ${fmt(end.balanceCents, cur)} at ${apy.toFixed(2)}% versus ${fmt(Math.round(natEnd), cur)} at the national average.`}
              />
            </div>
          )}
          <p className="mt-2 text-xs text-zinc-500">Before tax. Interest is generally taxed as ordinary income in the year it’s paid.</p>
        </Card>
      </div>

      <Card className="mt-4 !pb-2">
        <SectionTitle
          action={
            <Button size="sm" variant="ghost" onClick={() => setEditing('new')}>
              <Icon name="plus" className="size-4" /> Add account
            </Button>
          }
        >
          Your savings accounts
        </SectionTitle>
        {accounts.length === 0 ? (
          <EmptyState icon="piggy" title="Track your savings accounts" action={<Button onClick={() => setEditing('new')}>Add a savings account</Button>}>
            Add each account’s balance and APY to see yearly interest and progress toward a target. They also count toward your net worth.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {accounts.map((a) => {
              const yearlyInterest = a.ratePct ? Math.round((a.balanceCents * a.ratePct) / 100) : null
              return (
                <li key={a.id}>
                  <button type="button" className="tap w-full py-3 text-left" onClick={() => setEditing(a)}>
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{NW_CATEGORY[a.category].emoji}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{a.name}</span>
                        <span className="text-xs text-zinc-500">
                          {a.ratePct !== undefined ? `${a.ratePct}% APY` : 'No APY set'}
                          {yearlyInterest !== null ? ` · ≈ ${fmt(yearlyInterest, cur)}/yr interest` : ''}
                          {a.ratePct !== undefined && a.ratePct < 1 ? ' · consider a higher-yield account' : ''}
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums">{fmt(a.balanceCents, cur)}</span>
                    </div>
                    {a.targetCents ? (
                      <div className="ml-9 mt-2">
                        <ProgressBar value={(a.balanceCents / a.targetCents) * 100} label={`${a.name} progress`} />
                        <div className="mt-1 text-xs text-zinc-500">
                          {fmt(a.balanceCents, cur, true)} of {fmt(a.targetCents, cur, true)} target
                        </div>
                      </div>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card className="mt-4">
        <SectionTitle>Emergency fund</SectionTitle>
        <div className="flex items-baseline justify-between text-sm">
          <span>
            {fmt(ov.emergencyFundCents, cur, true)} of {fmt(ov.efTargetCents, cur, true)} ({data.settings.efTargetMonths} months of bills)
          </span>
        </div>
        <ProgressBar value={ov.efTargetCents ? (ov.emergencyFundCents / ov.efTargetCents) * 100 : 0} color="bg-teal-500" label="Emergency fund progress" className="mt-2" />
        <p className="mt-2 text-sm text-zinc-500">
          {ov.efTargetCents === 0 ? 'Add bills to set a target.' : efGap === 0 ? 'Fully funded. Keeping it in a HYSA means it earns interest while staying available.' : monthsToEf ? `At ${fmt(monthly ?? 0, cur, true)}/month (from the calculator) you’d close the ${fmt(efGap, cur, true)} gap in about ${monthsToEf} months, before interest.` : `${fmt(efGap, cur, true)} to go.`}
        </p>
      </Card>

      <Card className="mt-4">
        <SectionTitle>Learn: high-yield savings</SectionTitle>
        <Collapsible title="What is a high-yield savings account?" defaultOpen>
          A savings account, usually at an online bank or credit union, that pays well above the national average because the bank has lower costs. It works like any savings account: you can deposit and withdraw, and your balance doesn’t go down with the market.
        </Collapsible>
        <Collapsible title="APY vs APR, and how compounding works">
          APR (or “interest rate”) is the yearly rate before compounding. APY is what you actually earn in a year once interest is added to your balance and starts earning interest itself. Daily compounding at 4.00% APR equals about 4.08% APY. Compare accounts by APY.
        </Collapsible>
        <Collapsible title="HYSA vs a traditional savings account">
          Traditional accounts at big branch banks often pay 0.01%–0.5%. On $10,000, that’s about $1–$50 a year versus roughly $400 at 4% APY. Both are equally safe if FDIC-insured; the difference is mostly convenience (branches) versus yield.
        </Collapsible>
        <Collapsible title="Safety: FDIC and NCUA insurance">
          Deposits at FDIC-insured banks are protected up to $250,000 per depositor, per insured bank, for each account ownership category (credit unions: NCUA, same limit). Check a bank at{' '}
          <ExtLink href="https://banks.data.fdic.gov/bankfind-suite/bankfind">FDIC BankFind</ExtLink>. Fintech apps sometimes hold your money at partner banks, so confirm how the insurance applies.
        </Collapsible>
        <Collapsible title="Liquidity: getting your money out">
          HYSA money is usually available within 1–3 business days by transfer to checking. Some banks limit withdrawals to around six a month. That small delay makes it a good home for an emergency fund: available, but not tempting to spend.
        </Collapsible>
        <Collapsible title="Rates are variable">
          HYSA rates aren’t locked in. They tend to follow the Federal Reserve’s policy rate and can drop after rate cuts. To lock a rate, people use CDs or Treasury bills, which trade some flexibility for certainty.
        </Collapsible>
        <Collapsible title="Alternatives: CDs, money market funds and T-bills">
          CDs pay a fixed rate for a set term with a penalty for early withdrawal. Money market funds (at brokerages) aren’t FDIC insured but invest in very short-term, high-quality debt. Treasury bills are backed by the U.S. government and their interest is exempt from state income tax.
        </Collapsible>
        <Collapsible title="How to choose an account">
          Look for: FDIC/NCUA insurance, a competitive APY without teaser periods, no monthly fees or minimums, fast transfers to your checking account, and a good app. Avoid chasing tiny rate differences if it means juggling many accounts.
        </Collapsible>
      </Card>
      <Disclaimer className="mt-6">Educational information, not a recommendation of any bank. Rates shown are benchmarks with their dates; verify current APYs with each institution.</Disclaimer>
      <NWItemForm open={editing !== null} onClose={() => setEditing(null)} item={editing && editing !== 'new' ? editing : null} restrict={['hysa', 'savings', 'checking']} defaultCategory="hysa" />
    </div>
  )
}
