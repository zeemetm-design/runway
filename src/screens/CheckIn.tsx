import { useMemo, useState } from 'react'
import type { CheckIn } from '../types'
import { useStore } from '../store'
import { computeAllocation } from '../lib/budget'
import { applyCheckIn } from '../lib/data'
import { fmt, uid } from '../lib/money'
import { weekLabel } from '../lib/weeks'
import { Banner, Button, Field, MoneyInput, Sheet, TextInput } from '../components/ui'
import { Donut } from '../components/Donut'

/** Check-in sheet: new check-in for `weekKey`, or edit `existing`. */
export function CheckInSheet({ weekKey, existing, onClose }: { weekKey: string | null; existing?: CheckIn | null; onClose: () => void }) {
  return (
    <Sheet open={!!weekKey} onClose={onClose} title={weekKey ? weekLabel(weekKey) : ''}>
      {weekKey && <CheckInForm key={weekKey + (existing?.id ?? '')} weekKey={weekKey} existing={existing ?? null} onDone={onClose} />}
    </Sheet>
  )
}

function CheckInForm({ weekKey, existing, onDone }: { weekKey: string; existing: CheckIn | null; onDone: () => void }) {
  const { data, update, celebrate, toast } = useStore()
  const [income, setIncome] = useState<number | null>(existing?.incomeCents ?? null)
  const [note, setNote] = useState(existing?.note ?? '')
  const cur = data.settings.currency

  // When editing, compute against the state as if the old check-in had never happened.
  const base = useMemo(() => (existing ? applyCheckIn(data, existing, -1).data : data), [data, existing])
  const allocation = useMemo(
    () =>
      income !== null
        ? computeAllocation({ incomeCents: income, expenses: base.expenses, goals: base.goals, balances: base.balances, settings: base.settings, today: new Date() })
        : null,
    [income, base],
  )

  function confirm() {
    if (!allocation || income === null) return
    let completedAny = false
    update((d) => {
      let cur = d
      if (existing) cur = applyCheckIn(cur, existing, -1).data
      const ci: CheckIn = { id: existing?.id ?? uid(), weekKey, incomeCents: income, note: note.trim() || undefined, allocation, createdAt: existing?.createdAt ?? Date.now() }
      const r = applyCheckIn(cur, ci, 1)
      completedAny = r.completed.length > 0
      return {
        ...r.data,
        checkIns: [...r.data.checkIns.filter((c) => c.id !== ci.id), ci].sort((a, b) => b.weekKey.localeCompare(a.weekKey)),
        skippedWeeks: r.data.skippedWeeks.filter((w) => w !== weekKey),
      }
    })
    // update() runs the reducer synchronously, so completedAny is set by now
    if (completedAny) {
      celebrate()
      toast('🎉 Goal reached! Nice work.')
    } else toast(existing ? 'Check-in updated' : 'Check-in saved. See you next week!')
    onDone()
  }

  return (
    <div>
      <Field label="How much did you make this week?" hint="Take-home pay from every source, after taxes.">
        {(id) => <MoneyInput id={id} large cents={income} onChange={setIncome} autoFocus />}
      </Field>
      <Field label="Note (optional)">{(id) => <TextInput id={id} value={note} onChange={setNote} placeholder="e.g. extra shift" />}</Field>

      {allocation && (
        <div className="mb-5 rounded-3xl bg-white p-4 ring-1 ring-black/5 dark:bg-zinc-900 dark:ring-white/10">
          {allocation.shortfall > 0 && (
            <div className="mb-3">
              <Banner tone="warn">
                This week’s income is <b>{fmt(allocation.shortfall, cur)}</b> short of your weekly bills. That happens! It may even out over the month. If it keeps happening, look for one bill to trim or renegotiate.
              </Banner>
            </div>
          )}
          <Donut allocation={allocation} currency={cur} live />
        </div>
      )}
      {/* Pinned to the sheet's bottom edge so it's reachable without scrolling past the chart on small phones. */}
      <div className="sticky -bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] -mx-5 mt-2 bg-zinc-50/95 px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 backdrop-blur sm:static sm:mx-0 sm:p-0 sm:pt-2 dark:bg-zinc-950/95">
        <Button className="w-full" disabled={income === null} onClick={confirm}>
          {existing ? 'Save changes' : 'Confirm split'}
        </Button>
      </div>
    </div>
  )
}
