import { useState } from 'react'
import type { Category, Expense, Frequency, Goal, Priority } from '../types'
import { FREQ_LABEL, fmt, uid, weeklyEquivalent } from '../lib/money'
import { Button, Field, MoneyInput, Segmented, Select, Sheet, TextInput, Toggle, inputCls } from './ui'

export const CATEGORY_LABEL: Record<Category, string> = {
  housing: '🏠 Housing',
  insurance: '🛡️ Insurance',
  food: '🛒 Food',
  transport: '🚗 Transport',
  utilities: '💡 Utilities',
  subscriptions: '📺 Subscriptions',
  debt: '💳 Debt',
  other: '📦 Other',
}

const FREQS = (Object.keys(FREQ_LABEL) as Frequency[]).map((f) => ({ value: f, label: FREQ_LABEL[f] }))
const CATS = (Object.keys(CATEGORY_LABEL) as Category[]).map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))

export function newExpense(p: Partial<Expense> = {}): Expense {
  const now = Date.now()
  return { id: uid(), name: '', amountCents: 0, frequency: 'monthly', category: 'other', active: true, createdAt: now, updatedAt: now, ...p }
}

export function ExpenseEditor({
  expense,
  onSave,
  onDelete,
  onClose,
  currency,
}: {
  expense: Expense | null
  onSave: (e: Expense) => void
  onDelete?: (e: Expense) => void
  onClose: () => void
  currency: string
}) {
  return (
    <Sheet open={!!expense} onClose={onClose} title={expense?.name ? 'Edit expense' : 'New expense'}>
      {expense && <ExpenseForm key={expense.id} expense={expense} onSave={onSave} onDelete={onDelete} currency={currency} />}
    </Sheet>
  )
}

function ExpenseForm({ expense, onSave, onDelete, currency }: { expense: Expense; onSave: (e: Expense) => void; onDelete?: (e: Expense) => void; currency: string }) {
  const [e, setE] = useState(expense)
  const valid = e.name.trim() !== '' && e.amountCents > 0
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault()
        if (valid) onSave({ ...e, name: e.name.trim(), updatedAt: Date.now() })
      }}
    >
      <Field label="Name">{(id) => <TextInput id={id} value={e.name} onChange={(name) => setE({ ...e, name })} placeholder="e.g. Car insurance" autoFocus={!expense.name} />}</Field>
      <Field label="Amount" hint={e.amountCents > 0 ? `≈ ${fmt(Math.round(weeklyEquivalent(e.amountCents, e.frequency)), currency)} per week` : undefined}>
        {(id) => <MoneyInput id={id} cents={e.amountCents} onChange={(c) => setE({ ...e, amountCents: c ?? 0 })} />}
      </Field>
      <Field label="How often">{(id) => <Select id={id} value={e.frequency} onChange={(frequency) => setE({ ...e, frequency })} options={FREQS} />}</Field>
      <Field label="Category">{(id) => <Select id={id} value={e.category} onChange={(category) => setE({ ...e, category })} options={CATS} />}</Field>
      <div className="mb-5 flex items-center justify-between rounded-2xl bg-white px-4 py-3 ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10">
        <span>
          <span className="block font-medium">Active</span>
          <span className="text-sm text-zinc-500">Paused bills aren’t counted</span>
        </span>
        <Toggle checked={e.active} onChange={(active) => setE({ ...e, active })} label="Active" />
      </div>
      <Button type="submit" disabled={!valid} className="w-full">
        Save
      </Button>
      {onDelete && (
        <Button variant="danger" className="mt-3 w-full" onClick={() => onDelete(e)}>
          Delete
        </Button>
      )}
    </form>
  )
}

const EMOJIS = ['✈️', '🏖️', '🚗', '🏠', '💻', '📱', '🎮', '💍', '🎓', '🎸', '🐶', '🎁', '🏋️', '🛋️', '🎯', '💰']

export function newGoal(p: Partial<Goal> = {}): Goal {
  return { id: uid(), name: '', emoji: '🎯', targetCents: 0, savedCents: 0, priority: 2, status: 'active', createdAt: Date.now(), ...p }
}

export function GoalForm({ goal, onSave, submitLabel = 'Save' }: { goal: Goal; onSave: (g: Goal) => void; submitLabel?: string }) {
  const [g, setG] = useState(goal)
  const valid = g.name.trim() !== '' && g.targetCents > 0
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) onSave({ ...g, name: g.name.trim() })
      }}
    >
      <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Emoji">
        {EMOJIS.map((em) => (
          <button
            type="button"
            role="radio"
            aria-checked={g.emoji === em}
            key={em}
            onClick={() => setG({ ...g, emoji: em })}
            className={`tap grid size-11 place-items-center rounded-xl text-2xl ${g.emoji === em ? 'bg-emerald-100 ring-2 ring-emerald-500 dark:bg-emerald-900/50' : 'bg-white dark:bg-zinc-900'}`}
          >
            {em}
          </button>
        ))}
      </div>
      <Field label="Goal name">{(id) => <TextInput id={id} value={g.name} onChange={(name) => setG({ ...g, name })} placeholder="e.g. Japan trip" autoFocus={!goal.name} />}</Field>
      <Field label="Target amount">{(id) => <MoneyInput id={id} cents={g.targetCents} onChange={(c) => setG({ ...g, targetCents: c ?? 0 })} />}</Field>
      <Field label="Already saved">{(id) => <MoneyInput id={id} cents={g.savedCents} onChange={(c) => setG({ ...g, savedCents: c ?? 0 })} />}</Field>
      <Field label="Target date (optional)" hint="With a date, Runway works out how much to set aside each week.">
        {(id) => <input id={id} type="date" className={inputCls} value={g.targetDate ?? ''} onChange={(e) => setG({ ...g, targetDate: e.target.value || undefined })} />}
      </Field>
      <Field label="Priority">
        {() => (
          <Segmented<Priority>
            label="Priority"
            value={g.priority}
            onChange={(priority) => setG({ ...g, priority })}
            options={[
              { value: 1, label: 'High' },
              { value: 2, label: 'Medium' },
              { value: 3, label: 'Low' },
            ]}
          />
        )}
      </Field>
      <Button type="submit" disabled={!valid} className="mt-2 w-full">
        {submitLabel}
      </Button>
    </form>
  )
}
