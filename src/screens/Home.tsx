import { useState } from 'react'
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis } from 'recharts'
import type { CheckIn } from '../types'
import { useStore } from '../store'
import { efTargetCents } from '../lib/budget'
import { applyCheckIn } from '../lib/data'
import { fmt, pct } from '../lib/money'
import { addWeeks, missingWeeks, parseKey, streak, weekKey, weekLabel } from '../lib/weeks'
import { Banner, Button, Card, Icon, ProgressBar, ScreenHeader, Sheet } from '../components/ui'
import { Donut } from '../components/Donut'
import { CheckInSheet } from './CheckIn'

export function Home() {
  const { data, update, openCheckIn, toast } = useStore()
  const [viewing, setViewing] = useState<CheckIn | null>(null)
  const [editing, setEditing] = useState<CheckIn | null>(null)
  const s = data.settings
  const cur = s.currency
  const nowKey = weekKey(new Date(), s.weekStartsOn)
  const done = new Set(data.checkIns.map((c) => c.weekKey))
  const thisWeek = data.checkIns.find((c) => c.weekKey === nowKey)
  const missing = missingWeeks(data.startWeekKey, nowKey, done, new Set(data.skippedWeeks)).filter((k) => k !== nowKey)
  const st = streak(nowKey, done)
  const efTarget = efTargetCents(data.expenses, s.efTargetMonths)
  const ef = data.balances.emergencyFundCents
  const activeGoals = data.goals.filter((g) => g.status !== 'completed')
  const goalSaved = data.goals.reduce((sum, g) => sum + g.savedCents, 0)
  const recent = [...data.checkIns].sort((a, b) => a.weekKey.localeCompare(b.weekKey)).slice(-12)
  const avg = recent.length ? Math.round(recent.reduce((a, c) => a + c.incomeCents, 0) / recent.length) : 0
  const nextDate = parseKey(addWeeks(nowKey, 1)).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  function remove(ci: CheckIn) {
    const before = data
    update((d) => ({ ...applyCheckIn(d, ci, -1).data, checkIns: d.checkIns.filter((c) => c.id !== ci.id) }))
    setViewing(null)
    toast('Check-in deleted', () => update(() => before))
  }

  return (
    <div>
      <ScreenHeader subtitle={greet} title="This week" />

      {missing.length > 0 && (
        <Card className="mb-4">
          <h2 className="font-semibold">Catch up on missed weeks</h2>
          <p className="mb-2 text-sm text-zinc-500">Fill them in for accurate totals, or skip any you don’t want to track.</p>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {missing.slice(0, 6).map((k) => (
              <li key={k} className="flex items-center justify-between py-2">
                <span className="font-medium">{weekLabel(k)}</span>
                <span className="flex gap-1">
                  <Button variant="ghost" className="!min-h-9 !px-3 text-sm" onClick={() => update((d) => ({ ...d, skippedWeeks: [...d.skippedWeeks, k] }))}>
                    Skip
                  </Button>
                  <Button className="!min-h-9 !px-3 text-sm" onClick={() => openCheckIn(k)}>
                    Fill in
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mb-4">
        {thisWeek ? (
          <>
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h2 className="font-semibold">{weekLabel(nowKey)}</h2>
                <p className="text-sm text-zinc-500">Income {fmt(thisWeek.incomeCents, cur)}</p>
              </div>
              <Button variant="secondary" className="!min-h-9 text-sm" onClick={() => setEditing(thisWeek)}>
                Edit
              </Button>
            </div>
            {thisWeek.allocation.shortfall > 0 && <Banner tone="warn">Short {fmt(thisWeek.allocation.shortfall, cur)} on bills this week.</Banner>}
            <Donut allocation={thisWeek.allocation} currency={cur} />
          </>
        ) : (
          <div className="py-4 text-center">
            <div className="text-5xl">👋</div>
            <h2 className="mt-3 text-xl font-bold">Time for your weekly check-in</h2>
            <p className="mx-auto mt-1 max-w-xs text-sm text-zinc-500">Enter what you made this week and Runway will split it across bills, goals, savings and investing.</p>
            <Button className="mt-5 w-full" onClick={() => openCheckIn(nowKey)}>
              Check in for {weekLabel(nowKey).replace('Week of ', '')}
            </Button>
          </div>
        )}
      </Card>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <Stat label="Streak" value={`${st} wk${st === 1 ? '' : 's'}`} sub={st >= 4 ? 'On a roll 🔥' : 'Keep it going'} />
        <Stat label="Saved toward goals" value={fmt(goalSaved, cur, true)} sub={`${activeGoals.length} active goal${activeGoals.length === 1 ? '' : 's'}`} />
        <Stat label="Ready to invest" value={fmt(data.balances.investingPoolCents, cur, true)} sub={`${fmt(data.balances.investedTotalCents, cur, true)} invested so far`} />
        <Stat label="Cash savings" value={fmt(data.balances.savingsCents, cur, true)} sub={`Next check-in ${nextDate.split(',')[0]}`} />
      </div>

      <Card className="mb-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-semibold">Emergency fund</h2>
          <span className="text-sm tabular-nums text-zinc-500">
            {fmt(ef, cur, true)} / {fmt(efTarget, cur, true)}
          </span>
        </div>
        <ProgressBar value={efTarget ? (ef / efTarget) * 100 : 100} color="bg-teal-500" label="Emergency fund progress" />
        <p className="mt-2 text-sm text-zinc-500">
          {efTarget === 0 ? 'Target is set to 0 months in Settings.' : ef >= efTarget ? 'Fully funded. Your safety net is in place. 🛟' : `${pct(ef, efTarget)}% of your ${s.efTargetMonths}-month safety net.`}
        </p>
      </Card>

      {recent.length > 0 && (
        <Card className="mb-4">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-semibold">Income trend</h2>
            <span className="text-sm text-zinc-500">avg {fmt(avg, cur, true)}/wk</span>
          </div>
          <p className="sr-only">Weekly income for the last {recent.length} weeks: {recent.map((c) => `${weekLabel(c.weekKey)} ${fmt(c.incomeCents, cur, true)}`).join(', ')}</p>
          <div aria-hidden="true" className="h-[120px] overflow-hidden">
            <ResponsiveContainer width="100%" height="100%">
            <BarChart accessibilityLayer={false} data={recent.map((c) => ({ k: c.weekKey, v: c.incomeCents / 100, label: parseKey(c.weekKey).getDate() }))} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#a1a1aa' }} />
              <Bar dataKey="v" radius={[6, 6, 6, 6]} maxBarSize={28} isAnimationActive={false}>
                {recent.map((c) => (
                  <Cell key={c.id}fill={c.weekKey === nowKey ? '#059669' : '#6ee7b7'} />
                ))}
              </Bar>
            </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {data.checkIns.length > 0 && (
        <Card className="mb-4 !pb-2">
          <h2 className="mb-1 font-semibold">History</h2>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.checkIns.slice(0, 20).map((c) => (
              <li key={c.id}>
                <button type="button" className="tap flex w-full items-center justify-between py-3 text-left" onClick={() => setViewing(c)}>
                  <span>
                    <span className="block font-medium">{weekLabel(c.weekKey)}</span>
                    {c.note && <span className="text-sm text-zinc-500">{c.note}</span>}
                  </span>
                  <span className="flex items-center gap-1 font-semibold tabular-nums">
                    {fmt(c.incomeCents, cur)}
                    <Icon name="chevron" className="size-4 text-zinc-400" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Sheet open={!!viewing} onClose={() => setViewing(null)} title={viewing ? weekLabel(viewing.weekKey) : ''}>
        {viewing && (
          <>
            <p className="mb-3 text-zinc-500">
              Income <b className="text-zinc-900 dark:text-zinc-100">{fmt(viewing.incomeCents, cur)}</b>
              {viewing.note ? ` · ${viewing.note}` : ''}
            </p>
            <Donut allocation={viewing.allocation} currency={cur} />
            <div className="mt-4 flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={() => { setEditing(viewing); setViewing(null) }}>
                Edit income
              </Button>
              <Button variant="danger" className="flex-1" onClick={() => remove(viewing)}>
                Delete
              </Button>
            </div>
            <p className="mt-3 text-xs text-zinc-500">Editing or deleting reverses this week’s contributions to your goals and balances.</p>
          </>
        )}
      </Sheet>
      <CheckInSheet weekKey={editing?.weekKey ?? null} existing={editing} onClose={() => setEditing(null)} />
    </div>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="!p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums">{value}</div>
      <div className="mt-0.5 truncate text-xs text-zinc-500">{sub}</div>
    </Card>
  )
}
