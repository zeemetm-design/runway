import { useState } from 'react'
import type { Category, Expense } from '../types'
import { useStore } from '../store'
import { fixedMonthlyCents, fixedWeeklyCents } from '../lib/budget'
import { FREQ_LABEL, fmt, weeklyEquivalent } from '../lib/money'
import { Card, IconButton, ScreenHeader, cx } from '../components/ui'
import { CATEGORY_LABEL, ExpenseEditor, newExpense } from '../components/Editors'

export function Bills() {
  const { data, update, toast } = useStore()
  const [editing, setEditing] = useState<Expense | null>(null)
  const cur = data.settings.currency
  const groups = (Object.keys(CATEGORY_LABEL) as Category[])
    .map((c) => ({ c, items: data.expenses.filter((e) => e.category === c).sort((a, b) => b.amountCents - a.amountCents) }))
    .filter((g) => g.items.length)

  function save(e: Expense) {
    update((d) => ({ ...d, expenses: d.expenses.some((x) => x.id === e.id) ? d.expenses.map((x) => (x.id === e.id ? e : x)) : [...d.expenses, e] }))
    setEditing(null)
  }
  function remove(e: Expense) {
    update((d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== e.id) }))
    setEditing(null)
    toast(`Deleted “${e.name}”`, () => update((d) => ({ ...d, expenses: [...d.expenses, e] })))
  }

  return (
    <div>
      <ScreenHeader title="Expenses" subtitle="Bills, insurance, food and other recurring costs. Tap one to edit it." action={<IconButton icon="plus" label="Add expense" onClick={() => setEditing(newExpense())} className="!bg-emerald-600 text-white" />} />

      <Card className="mb-4 bg-gradient-to-br from-blue-600 to-indigo-600 !ring-0 text-white">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-blue-100">Per week</div>
            <div className="text-3xl font-bold tabular-nums">{fmt(fixedWeeklyCents(data.expenses), cur)}</div>
          </div>
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-blue-100">Per month</div>
            <div className="text-3xl font-bold tabular-nums">{fmt(fixedMonthlyCents(data.expenses), cur, true)}</div>
          </div>
        </div>
      </Card>

      {groups.length === 0 && (
        <Card className="text-center">
          <p className="text-zinc-500">No bills yet. Tap + to add rent, insurance, groceries and the rest.</p>
        </Card>
      )}

      {groups.map(({ c, items }) => (
        <section key={c} className="mb-4">
          <h2 className="mb-2 px-1 text-sm font-semibold text-zinc-500">{CATEGORY_LABEL[c]}</h2>
          <Card className="!px-0 !py-1">
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {items.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setEditing(e)} className={cx('tap flex w-full items-center justify-between gap-3 px-5 py-3 text-left', !e.active && 'opacity-50')}>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {e.name} {!e.active && <span className="ml-1 rounded-full bg-zinc-200 px-2 text-xs dark:bg-zinc-700">paused</span>}
                      </span>
                      <span className="text-sm text-zinc-500">
                        {fmt(e.amountCents, cur)} · {FREQ_LABEL[e.frequency].toLowerCase()}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold tabular-nums">{fmt(Math.round(weeklyEquivalent(e.amountCents, e.frequency)), cur)}</span>
                      <span className="text-xs text-zinc-500">/ week</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ))}

      <ExpenseEditor
        expense={editing}
        currency={cur}
        onClose={() => setEditing(null)}
        onSave={save}
        onDelete={editing && data.expenses.some((x) => x.id === editing.id) ? remove : undefined}
      />
    </div>
  )
}
