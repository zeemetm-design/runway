import { useState } from 'react'
import { Cell, Pie, PieChart } from 'recharts'
import type { Allocation, Bucket } from '../types'
import { fmt, pct } from '../lib/money'
import { cx } from './ui'

export const BUCKETS: { key: Bucket; label: string; color: string }[] = [
  { key: 'bills', label: 'Bills', color: '#3b82f6' },
  { key: 'goals', label: 'Goals', color: '#f59e0b' },
  { key: 'emergencyFund', label: 'Emergency fund', color: '#14b8a6' },
  { key: 'savings', label: 'Savings', color: '#a855f7' },
  { key: 'investing', label: 'Investing', color: '#22c55e' },
]

export function bucketValue(a: Allocation, k: Bucket): number {
  return k === 'goals' ? a.goalsTotal : a[k]
}

export function Donut({ allocation, currency }: { allocation: Allocation; currency: string }) {
  const [sel, setSel] = useState<Bucket | null>(null)
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const total = allocation.incomeCents
  const rows = BUCKETS.map((b) => ({ ...b, value: bucketValue(allocation, b.key) }))
  const data = rows.filter((r) => r.value > 0)
  const summary = rows.map((r) => `${r.label} ${fmt(r.value, currency)} (${pct(r.value, total)}%)`).join(', ')
  const selected = rows.find((r) => r.key === sel)

  return (
    <div>
      <p className="sr-only">This week’s split of {fmt(total, currency)}: {summary}.</p>
      <div className="relative mx-auto size-[220px]" aria-hidden="true">
        <PieChart width={220} height={220}>
          <Pie
            data={data.length ? data : [{ key: 'empty', value: 1, color: '#d4d4d8' }]}
            dataKey="value"
            nameKey="label"
            innerRadius={70}
            outerRadius={104}
            paddingAngle={data.length > 1 ? 2 : 0}
            cornerRadius={6}
            stroke="none"
            startAngle={90}
            endAngle={-270}
            isAnimationActive={!reduced}
            animationDuration={700}
            onClick={(_, i) => setSel((s) => (data[i] && s !== data[i].key ? data[i].key : null))}
          >
            {(data.length ? data : [{ key: 'empty', color: '#d4d4d8' }]).map((d) => (
              <Cell key={d.key} fill={d.color} opacity={sel && sel !== d.key ? 0.35 : 1} className="cursor-pointer outline-none" />
            ))}
          </Pie>
        </PieChart>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{selected ? selected.label : 'This week'}</div>
            <div className="text-2xl font-bold tabular-nums">{fmt(selected ? selected.value : total, currency, true)}</div>
            {selected && <div className="text-xs text-zinc-500">{pct(selected.value, total)}%</div>}
          </div>
        </div>
      </div>

      <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
        {rows.map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => setSel((s) => (s === r.key ? null : r.key))} className={cx('tap flex w-full items-start gap-3 py-2.5 text-left', sel && sel !== r.key && 'opacity-50')}>
              <span className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: r.color }} />
              <span className="flex-1">
                <span className="flex justify-between gap-2">
                  <span className="font-medium">{r.label}</span>
                  <span className="tabular-nums font-semibold">
                    {fmt(r.value, currency)} <span className="ml-1 text-xs font-normal text-zinc-500">{pct(r.value, total)}%</span>
                  </span>
                </span>
                {sel === r.key && allocation.why[r.key] && <span className="mt-0.5 block text-sm text-zinc-500">{allocation.why[r.key]}</span>}
                {r.key === 'goals' && sel === 'goals' && allocation.goals.length > 0 && (
                  <span className="mt-1 block space-y-0.5 text-sm">
                    {allocation.goals.map((g) => (
                      <span key={g.goalId} className="flex justify-between">
                        <span>
                          {g.emoji} {g.name} {g.behind && <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">behind</span>}
                        </span>
                        <span className="tabular-nums">{fmt(g.cents, currency)}</span>
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-center text-xs text-zinc-400">Tap a slice or row to see why</p>
    </div>
  )
}
