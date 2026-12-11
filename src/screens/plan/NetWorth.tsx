import { useEffect, useState } from 'react'
import type { NWItem } from '../../types'
import { useStore } from '../../store'
import { fmt } from '../../lib/money'
import { toKey } from '../../lib/weeks'
import { navigate } from '../../lib/router'
import { NW_CATEGORY, changeSince, netWorthTotals, recordNetWorth } from '../../lib/finance/networth'
import { lastPortfolioValue, realPortfoliosValue } from '../../lib/finance/overview'
import { Button, Card, DataBadge, Delta, Disclaimer, EmptyState, Icon, PageHeader, SectionTitle, Stat, timeAgo } from '../../components/ui'
import { TrendChart, compactMoney } from '../../components/charts'
import { NWItemForm } from './NWItemForm'

export function NetWorth() {
  const { data, update } = useStore()
  const cur = data.settings.currency
  const portfolios = realPortfoliosValue(data)
  const t = netWorthTotals(data.netWorth.items, portfolios)
  const [editing, setEditing] = useState<NWItem | null | 'asset' | 'liability'>(null)
  const assets = data.netWorth.items.filter((i) => i.kind === 'asset')
  const debts = data.netWorth.items.filter((i) => i.kind === 'liability')
  const realPortfolios = data.portfolios.filter((p) => !p.simulated)
  const hasAny = data.netWorth.items.length > 0 || realPortfolios.length > 0

  // Record one snapshot per day whenever totals change.
  useEffect(() => {
    if (!hasAny) return
    const today = toKey(new Date())
    const last = data.netWorth.snapshots[data.netWorth.snapshots.length - 1]
    if (last && last.date === today && last.assetsCents === t.assetsCents && last.liabilitiesCents === t.liabilitiesCents) return
    update((d) => ({ ...d, netWorth: { ...d.netWorth, snapshots: recordNetWorth(d.netWorth.snapshots, { date: today, assetsCents: t.assetsCents, liabilitiesCents: t.liabilitiesCents }) } }))
  }, [hasAny, t.assetsCents, t.liabilitiesCents, data.netWorth.snapshots, update])

  const snaps = data.netWorth.snapshots
  const d30 = changeSince(snaps, 30, new Date())
  const chart = snaps.map((s) => ({ x: new Date(s.date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), nw: (s.assetsCents - s.liabilitiesCents) / 100, assets: s.assetsCents / 100 }))

  return (
    <div>
      <PageHeader
        title="Net worth"
        subtitle="Everything you own minus everything you owe"
        actions={
          <Button size="sm" onClick={() => setEditing('asset')}>
            <Icon name="plus" className="size-4" /> Add
          </Button>
        }
      />

      <Card className="mb-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="Net worth" value={fmt(t.netWorthCents, cur)} sub={d30 !== null ? <span>30 days <Delta cents={d30} currency={cur} /></span> : 'Change appears after a few updates'} />
          <Stat label="Assets" value={fmt(t.assetsCents, cur)} sub={`${fmt(t.cashCents, cur, true)} cash · ${fmt(t.investedCents, cur, true)} invested`} />
          <Stat label="Debts" value={fmt(t.liabilitiesCents, cur)} sub={t.assetsCents > 0 ? `Debt-to-asset ${((t.liabilitiesCents / t.assetsCents) * 100).toFixed(0)}%` : undefined} />
        </div>
        {chart.length >= 2 && (
          <div className="mt-5">
            <TrendChart
              data={chart}
              series={[
                { key: 'nw', name: 'Net worth', color: '#10b981' },
                { key: 'assets', name: 'Assets', color: '#94a3b8', dashed: true },
              ]}
              format={(v) => compactMoney(v, cur)}
              height={200}
              summary={`Net worth history: ${chart[0].x} ${fmt(chart[0].nw * 100, cur)} to ${chart[chart.length - 1].x} ${fmt(chart[chart.length - 1].nw * 100, cur)}.`}
            />
          </div>
        )}
        <div className="mt-3 flex items-center gap-2">
          <DataBadge kind="manual" title="Balances you enter; real portfolios use their latest valuation" />
          <span className="text-xs text-zinc-500">A snapshot is saved each day your balances change.</span>
        </div>
      </Card>

      {!hasAny ? (
        <Card>
          <EmptyState icon="scale" title="Start tracking your net worth" action={<Button onClick={() => setEditing('asset')}>Add an account</Button>}>
            Add balances for checking, savings, retirement accounts, your car or home, and any debts. Just a nickname and a number. Real portfolios are included automatically.
          </EmptyState>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="!pb-2">
            <SectionTitle
              action={
                <Button variant="ghost" size="sm" onClick={() => setEditing('asset')}>
                  <Icon name="plus" className="size-4" /> Asset
                </Button>
              }
            >
              Assets
            </SectionTitle>
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {assets.map((i) => (
                <ItemRow key={i.id} item={i} cur={cur} onClick={() => setEditing(i)} />
              ))}
              {realPortfolios.map((p) => {
                const v = lastPortfolioValue(p)
                return (
                  <li key={p.id}>
                    <button type="button" className="tap flex w-full items-center gap-3 py-3 text-left" onClick={() => navigate(`/invest/p/${p.id}`)}>
                      <span className="text-xl">📊</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="text-xs text-zinc-500">Portfolio · {v.asOf ? `valued ${v.asOf}` : 'at cost (open it to value)'}</span>
                      </span>
                      <span className="font-semibold tabular-nums">{fmt(v.valueCents, cur)}</span>
                    </button>
                  </li>
                )
              })}
              {assets.length === 0 && realPortfolios.length === 0 && <li className="py-3 text-sm text-zinc-500">No assets yet.</li>}
            </ul>
          </Card>
          <Card className="!pb-2">
            <SectionTitle
              action={
                <Button variant="ghost" size="sm" onClick={() => setEditing('liability')}>
                  <Icon name="plus" className="size-4" /> Debt
                </Button>
              }
            >
              Debts
            </SectionTitle>
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {debts.map((i) => (
                <ItemRow key={i.id} item={i} cur={cur} onClick={() => setEditing(i)} />
              ))}
              {debts.length === 0 && <li className="py-3 text-sm text-zinc-500">No debts recorded. 🎉</li>}
            </ul>
            {debts.length > 0 && (
              <Button variant="outline" size="sm" className="my-3 w-full" onClick={() => navigate('/plan/debt')}>
                Plan your payoff
              </Button>
            )}
          </Card>
        </div>
      )}

      <p className="mt-4 text-xs text-zinc-500">Runway’s weekly budget envelopes (emergency fund, savings, ready-to-invest) are not added here, to avoid double counting the same money. Add your real accounts instead.</p>
      <Disclaimer className="mt-4">Net worth is based on balances you enter and may not reflect current values.</Disclaimer>
      <NWItemForm open={editing !== null} onClose={() => setEditing(null)} item={typeof editing === 'object' ? editing : null} restrict={editing === 'asset' ? 'asset' : editing === 'liability' ? 'liability' : undefined} />
    </div>
  )
}

function ItemRow({ item, cur, onClick }: { item: NWItem; cur: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" className="tap flex w-full items-center gap-3 py-3 text-left" onClick={onClick}>
        <span className="text-xl">{NW_CATEGORY[item.category].emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{item.name}</span>
          <span className="text-xs text-zinc-500">
            {NW_CATEGORY[item.category].label}
            {item.ratePct !== undefined ? ` · ${item.ratePct}% ${item.kind === 'liability' ? 'APR' : 'APY'}` : ''} · updated {timeAgo(item.updatedAt)}
          </span>
        </span>
        <span className={item.kind === 'liability' ? 'font-semibold tabular-nums text-red-600 dark:text-red-400' : 'font-semibold tabular-nums'}>
          {item.kind === 'liability' ? '−' : ''}
          {fmt(item.balanceCents, cur)}
        </span>
      </button>
    </li>
  )
}
