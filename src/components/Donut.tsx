import { useEffect, useState } from 'react'
import type { Allocation, Bucket } from '../types'
import { exactPercents, fmt } from '../lib/money'
import { cx } from './ui'

export const BUCKETS: { key: Bucket; label: string; color: string }[] = [
  { key: 'bills', label: 'Bills', color: '#3b82f6' },
  { key: 'goals', label: 'Goals', color: '#f59e0b' },
  { key: 'emergencyFund', label: 'Emergency fund', color: '#14b8a6' },
  { key: 'savings', label: 'Savings', color: '#a855f7' },
  { key: 'investing', label: 'Investing', color: '#22c55e' },
]

/** One ring segment (annular sector) from angle a0 to a1 (radians, 0 = 12 o'clock, clockwise). */
function arcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const pt = (r: number, a: number) => `${(cx + r * Math.sin(a)).toFixed(3)} ${(cy - r * Math.cos(a)).toFixed(3)}`
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    // full ring: two half arcs (an SVG arc can't start and end at the same point)
    return `M ${pt(r1, 0)} A ${r1} ${r1} 0 1 1 ${pt(r1, Math.PI)} A ${r1} ${r1} 0 1 1 ${pt(r1, 0)} M ${pt(r0, 0)} A ${r0} ${r0} 0 1 0 ${pt(r0, Math.PI)} A ${r0} ${r0} 0 1 0 ${pt(r0, 0)} Z`
  }
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M ${pt(r1, a0)} A ${r1} ${r1} 0 ${large} 1 ${pt(r1, a1)} L ${pt(r0, a1)} A ${r0} ${r0} 0 ${large} 0 ${pt(r0, a0)} Z`
}

/**
 * Lay out ring segments: a small fixed gap between slices, and a minimum visible size so a tiny
 * non-zero share (e.g. 0.3%) is still a tappable sliver. Angles always add up to a full circle.
 */
export function ringSegments(values: number[], gap = 0.09, minSweep = 0.07): { i: number; a0: number; a1: number }[] {
  const idx = values.map((v, i) => [v, i] as const).filter(([v]) => v > 0)
  if (!idx.length) return []
  if (idx.length === 1) return [{ i: idx[0][1], a0: 0, a1: Math.PI * 2 }]
  const total = idx.reduce((t, [v]) => t + v, 0)
  const avail = Math.PI * 2 - gap * idx.length
  const raw = idx.map(([v]) => (v / total) * avail)
  // Pin slices below the minimum to it and share the rest proportionally; repeat, since shrinking
  // the others can push a medium slice under the minimum too.
  const pinned = raw.map(() => false)
  let sweeps = raw
  for (let pass = 0; pass < idx.length; pass++) {
    const free = avail - pinned.filter(Boolean).length * minSweep
    const freeRaw = raw.reduce((t, w, k) => t + (pinned[k] ? 0 : w), 0)
    sweeps = raw.map((w, k) => (pinned[k] ? minSweep : (w / freeRaw) * free))
    const more = sweeps.map((w, k) => !pinned[k] && w < minSweep)
    if (!more.some(Boolean)) break
    more.forEach((m, k) => m && (pinned[k] = true))
  }
  let a = gap / 2
  return idx.map(([, i], k) => {
    const seg = { i, a0: a, a1: a + sweeps[k] }
    a += sweeps[k] + gap
    return seg
  })
}

export function bucketValue(a: Allocation, k: Bucket): number {
  return k === 'goals' ? a.goalsTotal : a[k]
}

/** `live`: the split changes as the user types, so draw instantly instead of animating. */
export function Donut({ allocation, currency, live }: { allocation: Allocation; currency: string; live?: boolean }) {
  const [sel, setSel] = useState<Bucket | null>(null)
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Animate the first draw only; later updates (e.g. while typing an amount) redraw instantly
  // so the ring never disappears mid-animation.
  const [animate, setAnimate] = useState(!reduced && !live)
  useEffect(() => {
    const t = setTimeout(() => setAnimate(false), 750)
    return () => clearTimeout(t)
  }, [])
  const total = allocation.incomeCents
  const values = BUCKETS.map((b) => bucketValue(allocation, b.key))
  const pcts = exactPercents(values)
  const rows = BUCKETS.map((b, i) => ({ ...b, value: values[i], pct: values[i] > 0 && pcts[i] === 0 ? '<1' : String(pcts[i]) }))
  const data = rows.filter((r) => r.value > 0)
  const summary = rows.map((r) => `${r.label} ${fmt(r.value, currency)} (${r.pct}%)`).join(', ')
  const selected = rows.find((r) => r.key === sel)

  return (
    <div>
      <p className="sr-only">This week’s split of {fmt(total, currency)}: {summary}.</p>
      <div className="relative mx-auto size-[220px]" aria-hidden="true">
        <svg width={220} height={220} viewBox="0 0 220 220" className={cx('block', animate && 'donut-in')}>
          {data.length === 0 ? (
            <path d={arcPath(110, 110, 70, 104, 0, Math.PI * 2)} fill="#d4d4d8" className="dark:fill-zinc-700" fillRule="evenodd" />
          ) : (
            ringSegments(data.map((d) => d.value)).map(({ i, a0, a1 }) => {
              const d = data[i]
              const full = a1 - a0 >= Math.PI * 2 - 1e-6
              return (
                <path
                  key={d.key}
                  d={full ? arcPath(110, 110, 70, 104, a0, a1) : arcPath(110, 110, 72, 102, a0, a1)}
                  fill={d.color}
                  fillRule="evenodd"
                  // a same-colour rounded stroke softens the corners without changing the geometry
                  stroke={full ? 'none' : d.color}
                  strokeWidth={4}
                  strokeLinejoin="round"
                  opacity={sel && sel !== d.key ? 0.35 : 1}
                  className="cursor-pointer transition-opacity"
                  onClick={() => setSel((s) => (s !== d.key ? d.key : null))}
                />
              )
            })
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{selected ? selected.label : 'This week'}</div>
            {(() => {
              const v = selected ? selected.value : total
              const t = fmt(v, currency, v >= 1_000_000) // whole dollars only for $10,000+
              // Shrink long amounts so they always fit inside the ring (inner diameter ~136px).
              return <div className={cx('max-w-[130px] font-bold tabular-nums leading-tight', t.length > 12 ? 'text-base' : t.length > 9 ? 'text-xl' : 'text-2xl')}>{t}</div>
            })()}
            {selected && <div className="text-xs text-zinc-500">{selected.pct}%</div>}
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
                    {fmt(r.value, currency)} <span className="ml-1 text-xs font-normal text-zinc-500">{r.pct}%</span>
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
      <p className="mt-1 text-center text-xs text-zinc-500">Tap a slice or row to see why</p>
    </div>
  )
}
