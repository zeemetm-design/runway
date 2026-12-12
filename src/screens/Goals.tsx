import { useState } from 'react'
import type { Goal } from '../types'
import { useStore } from '../store'
import { goalPace, type GoalPace } from '../lib/budget'
import { fmt, pct } from '../lib/money'
import { parseKey, shortDate } from '../lib/weeks'
import { Button, Card, Field, IconButton, MoneyInput, ProgressRing, ScreenHeader, Segmented, Sheet, cx } from '../components/ui'
import { GoalForm, newGoal } from '../components/Editors'

export function Goals() {
  const { data, update, toast, celebrate } = useStore()
  const [editing, setEditing] = useState<Goal | null>(null)
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [moveCents, setMoveCents] = useState<number | null>(null)
  const [moveKey, setMoveKey] = useState(0)
  const cur = data.settings.currency
  const viewing = data.goals.find((g) => g.id === viewingId) ?? null
  const order = { active: 0, paused: 1, completed: 2 }
  const goals = [...data.goals].sort((a, b) => order[a.status] - order[b.status] || a.priority - b.priority)

  function save(g: Goal) {
    const reached = g.savedCents >= g.targetCents
    const fixed: Goal = { ...g, status: reached ? 'completed' : g.status === 'completed' ? 'active' : g.status }
    const wasDone = data.goals.find((x) => x.id === g.id)?.status === 'completed'
    update((d) => ({ ...d, goals: d.goals.some((x) => x.id === g.id) ? d.goals.map((x) => (x.id === g.id ? fixed : x)) : [...d.goals, fixed] }))
    if (reached && !wasDone) celebrate()
    setEditing(null)
  }

  function move(sign: 1 | -1) {
    if (!viewing || !moveCents) return
    const savedCents = Math.max(0, viewing.savedCents + sign * moveCents)
    const reached = savedCents >= viewing.targetCents
    const status = reached ? 'completed' : viewing.status === 'completed' ? 'active' : viewing.status
    update((d) => ({ ...d, goals: d.goals.map((x) => (x.id === viewing.id ? { ...x, savedCents, status } : x)) }))
    if (reached && viewing.status !== 'completed') {
      celebrate()
      toast(`🎉 ${viewing.name} fully funded!`)
    } else toast(sign === 1 ? `Added ${fmt(moveCents, cur)}` : `Withdrew ${fmt(moveCents, cur)}`)
    setMoveCents(null)
    setMoveKey((k) => k + 1)
  }

  function remove(g: Goal) {
    update((d) => ({ ...d, goals: d.goals.filter((x) => x.id !== g.id) }))
    setViewingId(null)
    toast(`Deleted “${g.name}”`, () => update((d) => ({ ...d, goals: [...d.goals, g] })))
  }

  return (
    <div>
      <ScreenHeader title="Goals" subtitle="Things you’re saving for" action={<IconButton icon="plus" label="New goal" onClick={() => setEditing(newGoal())} className="!bg-emerald-600 text-white" />} />

      {goals.length === 0 && (
        <Card className="text-center">
          <div className="text-5xl">🎯</div>
          <p className="mt-2 text-zinc-500">Create a goal, like a trip or a new laptop, and Runway will set money aside for it every week.</p>
          <Button className="mt-4" onClick={() => setEditing(newGoal())}>
            Create a goal
          </Button>
        </Card>
      )}

      <div className="space-y-3">
        {goals.map((g) => {
          const p = pct(g.savedCents, g.targetCents)
          const pace = goalPace(g, data.checkIns, new Date())
          return (
            <button key={g.id} type="button" onClick={() => setViewingId(g.id)} className={cx('tap w-full text-left', g.status === 'paused' && 'opacity-60')}>
              <Card className="flex items-center gap-4">
                <ProgressRing value={p}>{g.emoji}</ProgressRing>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-lg font-semibold">{g.name}</span>
                    {g.status === 'completed' && <Badge tone="good">Done</Badge>}
                    {g.status === 'paused' && <Badge>Paused</Badge>}
                    {pace.status === 'behind' && <Badge tone="warn">Behind</Badge>}
                    {pace.status === 'on-track' && <Badge tone="good">On track</Badge>}
                    {pace.status === 'overdue' && <Badge tone="warn">Past due</Badge>}
                  </div>
                  <div className="text-sm tabular-nums text-zinc-600 dark:text-zinc-400">
                    {fmt(g.savedCents, cur, true)} of {fmt(g.targetCents, cur, true)} · {p}%
                  </div>
                  {g.status === 'active' && <div className="mt-0.5 text-xs text-zinc-500">{paceText(g, pace, cur)}</div>}
                </div>
              </Card>
            </button>
          )
        })}
      </div>

      <Sheet open={!!viewing} onClose={() => setViewingId(null)} title={viewing ? `${viewing.emoji} ${viewing.name}` : ''}>
        {viewing && (
          <>
            <div className="mb-5 flex items-center gap-4">
              <ProgressRing value={pct(viewing.savedCents, viewing.targetCents)} size={88}>
                <span className="text-base font-bold">{pct(viewing.savedCents, viewing.targetCents)}%</span>
              </ProgressRing>
              <div>
                <div className="text-2xl font-bold tabular-nums">{fmt(viewing.savedCents, cur)}</div>
                <div className="text-zinc-500">of {fmt(viewing.targetCents, cur)}</div>
                {viewing.targetDate && <div className="text-sm text-zinc-500">by {shortDate(viewing.targetDate)}</div>}
              </div>
            </div>
            <Field label="Move money manually">{(id) => <MoneyInput key={moveKey} id={id} cents={moveCents} onChange={setMoveCents} />}</Field>
            <div className="mb-5 flex gap-3">
              <Button variant="secondary" className="flex-1" disabled={!moveCents} onClick={() => move(-1)}>
                Withdraw
              </Button>
              <Button className="flex-1" disabled={!moveCents} onClick={() => move(1)}>
                Deposit
              </Button>
            </div>
            {viewing.status !== 'completed' && (
              <div className="mb-4">
                <Segmented
                  label="Status"
                  value={viewing.status}
                  onChange={(status) => update((d) => ({ ...d, goals: d.goals.map((x) => (x.id === viewing.id ? { ...x, status } : x)) }))}
                  options={[
                    { value: 'active', label: 'Active' },
                    { value: 'paused', label: 'Paused' },
                  ]}
                />
              </div>
            )}
            <div className="flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={() => { setEditing(viewing); setViewingId(null) }}>
                Edit goal
              </Button>
              <Button variant="danger" className="flex-1" onClick={() => remove(viewing)}>
                Delete
              </Button>
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.name ? 'Edit goal' : 'New goal'}>
        {editing && <GoalForm key={editing.id} goal={editing} onSave={save} />}
      </Sheet>
    </div>
  )
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: 'good' | 'warn' }) {
  return (
    <span
      className={cx(
        'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold',
        tone === 'good' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300' : tone === 'warn' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300' : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-300',
      )}
    >
      {children}
    </span>
  )
}

const monthYear = (key: string) => parseKey(key).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })

/** One line of deadline pacing for a goal card. */
export function paceText(g: Goal, p: GoalPace, cur: string): string {
  const eta = p.projectedDate ? ` · at your recent pace: ${monthYear(p.projectedDate)}` : ''
  const weeks = p.weeksLeft === 1 ? '1 wk' : `${p.weeksLeft} wks`
  switch (p.status) {
    case 'overdue':
      return `The target date (${shortDate(g.targetDate!)}) has passed with ${fmt(p.leftCents, cur)} to go. Pick a new date so it gets paced again.`
    case 'behind':
      return `Needs ${fmt(p.requiredWeeklyCents, cur)}/wk to hit ${shortDate(g.targetDate!)} (${weeks}); recent pace ${fmt(p.avgWeeklyCents, cur)}/wk.`
    case 'on-track':
      return `${fmt(p.requiredWeeklyCents, cur)}/wk to hit ${shortDate(g.targetDate!)} (${weeks})${eta}`
    case 'not-started':
      return `${fmt(p.requiredWeeklyCents, cur)}/wk to hit ${shortDate(g.targetDate!)} (${weeks}). Starts with your next check-in.`
    case 'no-date':
      return `No deadline: gets a share of leftover goal money${eta}`
    default:
      return ''
  }
}
