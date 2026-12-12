import { useState, type ReactNode } from 'react'
import { Area, AreaChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { cx } from './ui'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const CHART_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#14b8a6', '#ec4899', '#64748b']

export function compactMoney(v: number, currency = 'USD'): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(v)
}

const axisTick = { fontSize: 11, fill: '#a1a1aa' }

function TooltipBox({ active, payload, label, format, labelFormat }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; dataKey?: string }[]; label?: string | number; format: (v: number) => string; labelFormat?: (l: string | number) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-zinc-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95">
      <div className="mb-1 font-medium text-zinc-500">{labelFormat && label !== undefined ? labelFormat(label) : label}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2 tabular-nums">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-zinc-600 dark:text-zinc-300">{p.name}</span>
          <span className="ml-auto pl-3 font-semibold">{typeof p.value === 'number' ? format(p.value) : '—'}</span>
        </div>
      ))}
    </div>
  )
}

export interface Series {
  key: string
  name: string
  color: string
  dashed?: boolean
}

/**
 * Responsive time/value chart. `data` rows hold an `x` label plus one numeric field per series.
 * Includes a screen-reader summary.
 */
export function TrendChart({
  data,
  series,
  height = 220,
  format = (v) => compactMoney(v),
  labelFormat,
  area = true,
  summary,
  yDomain,
  showLegend,
}: {
  data: Record<string, number | string | null>[]
  series: Series[]
  height?: number
  format?: (v: number) => string
  labelFormat?: (l: string | number) => string
  area?: boolean
  summary: string
  yDomain?: [number | 'auto' | 'dataMin', number | 'auto' | 'dataMax']
  showLegend?: boolean
}) {
  const anim = !reduced()
  const common = (
    <>
      <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-zinc-200 dark:stroke-zinc-800" />
      <XAxis dataKey="x" tick={axisTick} tickLine={false} axisLine={false} minTickGap={24} />
      <YAxis tick={axisTick} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => format(v)} domain={yDomain ?? ['auto', 'auto']} />
      <Tooltip content={<TooltipBox format={format} labelFormat={labelFormat} />} />
      {showLegend && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />}
    </>
  )
  return (
    <div>
      <p className="sr-only">{summary}</p>
      <div style={{ height }} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          {area ? (
            <AreaChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <defs>
                {series.map((s) => (
                  <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              {common}
              {series.map((s) => (
                <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} fill={s.dashed ? 'transparent' : `url(#g-${s.key})`} isAnimationActive={anim} connectNulls dot={false} />
              ))}
            </AreaChart>
          ) : (
            <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              {common}
              {series.map((s) => (
                <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} isAnimationActive={anim} connectNulls dot={false} />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export interface DonutSlice {
  key: string
  label: string
  value: number
  color: string
}

/** Generic donut with tap-to-focus and an accessible summary. */
export function DonutChart({ slices, center, centerLabel, format, size = 200 }: { slices: DonutSlice[]; center: ReactNode; centerLabel: string; format: (v: number) => string; size?: number }) {
  const [sel, setSel] = useState<string | null>(null)
  const total = slices.reduce((a, s) => a + Math.max(0, s.value), 0)
  const data = slices.filter((s) => s.value > 0)
  const selected = data.find((d) => d.key === sel)
  const pct = (v: number) => (total ? Math.round((v / total) * 1000) / 10 : 0)
  return (
    <div>
      <p className="sr-only">
        {centerLabel}: {data.map((d) => `${d.label} ${format(d.value)} (${pct(d.value)}%)`).join(', ')}
      </p>
      <div className="relative mx-auto" style={{ width: size, height: size }} aria-hidden="true">
        <PieChart accessibilityLayer={false} width={size} height={size}>
          <Pie
            data={data.length ? data : [{ key: 'empty', label: '', value: 1, color: '#d4d4d8' }]}
            dataKey="value"
            innerRadius={size * 0.33}
            outerRadius={size * 0.47}
            paddingAngle={data.length > 1 ? 2 : 0}
            cornerRadius={5}
            stroke="none"
            startAngle={90}
            endAngle={-270}
            isAnimationActive={!reduced()}
            onClick={(_, i) => setSel((s) => (data[i] && s !== data[i].key ? data[i].key : null))}
          >
            {(data.length ? data : [{ key: 'empty', color: '#d4d4d8' }]).map((d) => (
              <Cell key={d.key} fill={d.color} opacity={sel && sel !== d.key ? 0.3 : 1} className="cursor-pointer outline-none" />
            ))}
          </Pie>
        </PieChart>
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{selected ? selected.label : centerLabel}</div>
            <div className="text-xl font-semibold tabular-nums">{selected ? format(selected.value) : center}</div>
            {selected && <div className="text-xs text-zinc-500">{pct(selected.value)}%</div>}
          </div>
        </div>
      </div>
    </div>
  )
}

export function Legend2({ items, className }: { items: { label: string; color: string; value?: ReactNode }[]; className?: string }) {
  return (
    <ul className={cx('grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm', className)}>
      {items.map((i) => (
        <li key={i.label} className="flex min-w-0 items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: i.color }} />
          <span className="truncate text-zinc-600 dark:text-zinc-300">{i.label}</span>
          {i.value !== undefined && <span className="ml-auto shrink-0 tabular-nums font-medium">{i.value}</span>}
        </li>
      ))}
    </ul>
  )
}
