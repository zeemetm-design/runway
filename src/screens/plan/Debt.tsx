import { useMemo, useState } from 'react'
import type { NWItem } from '../../types'
import { useStore } from '../../store'
import { fmt } from '../../lib/money'
import { payoffPlan, type Strategy } from '../../lib/finance/debt'
import { NW_CATEGORY } from '../../lib/finance/networth'
import { Banner, Button, Card, Collapsible, DataBadge, Disclaimer, EmptyState, Field, Icon, MoneyInput, PageHeader, SectionTitle, Segmented, Stat } from '../../components/ui'
import { TrendChart, compactMoney } from '../../components/charts'
import { NWItemForm } from './NWItemForm'

function monthsLabel(m: number) {
  const y = Math.floor(m / 12)
  const r = m % 12
  return [y ? `${y} yr${y === 1 ? '' : 's'}` : '', r ? `${r} mo` : ''].filter(Boolean).join(' ') || '0 mo'
}
function dateIn(months: number) {
  const d = new Date()
  d.setMonth(d.getMonth() + months)
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
}

export function DebtPlanner() {
  const { data } = useStore()
  const cur = data.settings.currency
  const debts = data.netWorth.items.filter((i) => i.kind === 'liability')
  const [extra, setExtra] = useState<number | null>(10_000)
  const [strategy, setStrategy] = useState<Strategy>('avalanche')
  const [editing, setEditing] = useState<NWItem | null | 'new'>(null)

  const inputs = debts.map((d) => ({ id: d.id, name: d.name, balanceCents: d.balanceCents, aprPct: d.ratePct ?? 0, minPaymentCents: d.minPaymentCents ?? 0 }))
  const missing = debts.filter((d) => d.ratePct === undefined || !d.minPaymentCents)
  const plans = useMemo(() => {
    const e = extra ?? 0
    return {
      avalanche: payoffPlan(inputs, e, 'avalanche'),
      snowball: payoffPlan(inputs, e, 'snowball'),
      minimums: payoffPlan(inputs, 0, 'avalanche'),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(inputs), extra])
  const plan = plans[strategy]
  const saved = plans.minimums.feasible && plan.feasible ? plans.minimums.totalInterestCents - plan.totalInterestCents : null
  const total = debts.reduce((s, d) => s + d.balanceCents, 0)
  const chart = plan.balances.filter((_, i) => i % Math.max(1, Math.ceil(plan.balances.length / 60)) === 0 || i === plan.balances.length - 1).map((b, i, arr) => ({ x: i === 0 ? 'Now' : dateIn(Math.round((i / (arr.length - 1)) * (plan.balances.length - 1))), bal: b / 100 }))

  return (
    <div>
      <PageHeader
        title="Debt payoff"
        subtitle="Avalanche vs snowball, with your real numbers"
        actions={
          <Button size="sm" onClick={() => setEditing('new')}>
            <Icon name="plus" className="size-4" /> Add debt
          </Button>
        }
      />

      {debts.length === 0 ? (
        <Card>
          <EmptyState icon="debt" title="No debts added" action={<Button onClick={() => setEditing('new')}>Add a debt</Button>}>
            Add credit cards, loans or other debts with their APR and minimum payment to see when you’ll be debt-free and how much interest a payoff strategy saves.
          </EmptyState>
        </Card>
      ) : (
        <>
          {missing.length > 0 && (
            <div className="mb-4">
              <Banner tone="warn">
                {missing.map((m) => m.name).join(', ')} {missing.length === 1 ? 'is' : 'are'} missing an APR or minimum payment, so results may be off. Tap a debt to fill it in.
              </Banner>
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
            <Card>
              <SectionTitle>Your plan</SectionTitle>
              <Field label="Extra payment each month" hint="On top of all minimum payments.">
                {(id) => <MoneyInput id={id} cents={extra} onChange={setExtra} />}
              </Field>
              <Segmented
                label="Strategy"
                value={strategy}
                onChange={setStrategy}
                options={[
                  { value: 'avalanche', label: 'Avalanche' },
                  { value: 'snowball', label: 'Snowball' },
                ]}
              />
              <p className="mt-2 text-sm text-zinc-500">{strategy === 'avalanche' ? 'Highest interest rate first. Saves the most money.' : 'Smallest balance first. Quick wins that keep you motivated.'}</p>
              <div className="mt-5 grid grid-cols-2 gap-4">
                {plan.feasible ? (
                  <>
                    <Stat label="Debt-free in" value={monthsLabel(plan.months)} sub={dateIn(plan.months)} />
                    <Stat label="Total interest" value={fmt(plan.totalInterestCents, cur, true)} sub={saved !== null && saved > 0 ? `Saves ${fmt(saved, cur, true)} vs minimums only` : undefined} tone={saved ? 'up' : null} />
                  </>
                ) : (
                  <div className="col-span-2">
                    <Banner tone="error">At these payments the debt never gets paid off (interest grows faster than you pay). Increase the extra payment or check the minimums.</Banner>
                  </div>
                )}
              </div>
              {plans.avalanche.feasible && plans.snowball.feasible && (
                <p className="mt-4 rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">
                  Avalanche: {monthsLabel(plans.avalanche.months)}, {fmt(plans.avalanche.totalInterestCents, cur, true)} interest. Snowball: {monthsLabel(plans.snowball.months)}, {fmt(plans.snowball.totalInterestCents, cur, true)} interest.
                </p>
              )}
            </Card>

            <Card>
              <SectionTitle action={<DataBadge kind="estimate" />}>Balance over time</SectionTitle>
              {plan.feasible && chart.length > 1 ? (
                <TrendChart data={chart} series={[{ key: 'bal', name: 'Total owed', color: '#ef4444' }]} format={(v) => compactMoney(v, cur)} height={200} summary={`Total debt falls from ${fmt(total, cur)} to zero in ${monthsLabel(plan.months)}.`} />
              ) : (
                <p className="text-sm text-zinc-500">No payoff projection.</p>
              )}
              <h3 className="mb-2 mt-4 text-sm font-semibold">Payoff order</h3>
              <ol className="space-y-2">
                {plan.order.map((id, i) => {
                  const d = debts.find((x) => x.id === id)
                  if (!d) return null
                  return (
                    <li key={id}>
                      <button type="button" onClick={() => setEditing(d)} className="tap flex w-full items-center gap-3 rounded-xl bg-zinc-50 p-3 text-left dark:bg-zinc-800/60">
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-zinc-900 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900">{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {NW_CATEGORY[d.category].emoji} {d.name}
                          </span>
                          <span className="text-xs text-zinc-500">
                            {fmt(d.balanceCents, cur)} · {d.ratePct ?? '?'}% APR · min {d.minPaymentCents ? fmt(d.minPaymentCents, cur) : '?'}
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-xs text-zinc-500">{plan.payoffMonth[id] ? `Paid off ${dateIn(plan.payoffMonth[id])}` : '—'}</span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </Card>
          </div>

          <Card className="mt-4">
            <SectionTitle>Good to know</SectionTitle>
            <Collapsible title="Avalanche or snowball?">
              Avalanche always costs the least interest. Snowball can help you stick with it because you close accounts sooner. Research on real borrowers suggests the quick wins of the snowball method help many people stay motivated. The best plan is the one you’ll follow.
            </Collapsible>
            <Collapsible title="When does paying off debt beat investing?">
              Paying off a debt is a guaranteed “return” equal to its interest rate. High-interest debt (credit cards often charge 20%+) usually beats expected investment returns. Many people still contribute enough to get a full employer 401(k) match first, since that’s an instant 50–100% return.
            </Collapsible>
            <Collapsible title="Other ways to lower the cost">
              Ask your card issuer for a lower rate, look at 0% balance-transfer offers (watch the transfer fee and the end date), or refinance high-rate loans. Avoid adding new balances while you pay down old ones.
            </Collapsible>
          </Card>
        </>
      )}
      <Disclaimer className="mt-6">Estimates assume fixed rates, monthly interest at APR/12 and on-time payments. Your lender’s calculations may differ slightly.</Disclaimer>
      <NWItemForm open={editing !== null} onClose={() => setEditing(null)} item={editing && editing !== 'new' ? editing : null} restrict="liability" />
    </div>
  )
}
