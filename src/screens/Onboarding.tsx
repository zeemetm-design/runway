import { useState } from 'react'
import type { Category, Expense, Frequency, Risk } from '../types'
import { useStore } from '../store'
import { Banner, Button, Card, Icon, Slider, cx } from '../components/ui'
import { CATEGORY_LABEL, ExpenseEditor, GoalForm, newExpense, newGoal } from '../components/Editors'
import { FREQ_LABEL, fmt } from '../lib/money'
import { efTargetCents, fixedMonthlyCents, fixedWeeklyCents, RISK_INVEST_PCT } from '../lib/budget'
import { weekKey } from '../lib/weeks'

const QUICK: { name: string; category: Category; frequency: Frequency }[] = [
  { name: 'Rent', category: 'housing', frequency: 'monthly' },
  { name: 'Car insurance', category: 'insurance', frequency: 'monthly' },
  { name: 'Health insurance', category: 'insurance', frequency: 'monthly' },
  { name: 'Groceries', category: 'food', frequency: 'weekly' },
  { name: 'Phone', category: 'utilities', frequency: 'monthly' },
  { name: 'Internet', category: 'utilities', frequency: 'monthly' },
  { name: 'Utilities', category: 'utilities', frequency: 'monthly' },
  { name: 'Gas', category: 'transport', frequency: 'weekly' },
  { name: 'Subscriptions', category: 'subscriptions', frequency: 'monthly' },
]

export const RISK_INFO: Record<Risk, { title: string; text: string }> = {
  conservative: { title: 'Conservative', text: 'Steadier ride. More goes to cash savings, and the investing mix leans on bonds.' },
  balanced: { title: 'Balanced', text: 'A middle path. Most of the leftover is invested, mostly in broad stock funds with some bonds.' },
  growth: { title: 'Growth', text: 'Long time horizon and comfortable with big swings. Almost all of the leftover is invested in stocks.' },
}

export function Onboarding() {
  const { data, update } = useStore()
  const steps = ['Expenses', 'Goal', 'Safety net', 'Style']
  // Resume where you left off if the app was closed mid-setup (progress is saved as you go).
  const [step, setStepState] = useState(() => Math.min(Math.max(data.onboardingStep ?? 0, 0), steps.length - 1))
  const setStep = (n: number) => {
    setStepState(n)
    update((d) => ({ ...d, onboardingStep: n }))
  }
  const [editing, setEditing] = useState<Expense | null>(null)
  const cur = data.settings.currency

  const finish = () =>
    update((d) => ({ ...d, onboardingComplete: true, onboardingStep: undefined, startWeekKey: weekKey(new Date(), d.settings.weekStartsOn) }))

  const next = () => (step < steps.length - 1 ? setStep(step + 1) : finish())

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col px-5 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <div className="mb-6 flex gap-1.5" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1} aria-valuetext={`Step ${step + 1} of ${steps.length}: ${steps[step]}`}>
        {steps.map((s, i) => (
          <div key={s} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-emerald-500' : 'bg-zinc-200 dark:bg-zinc-800')} />
        ))}
      </div>

      <div className="flex-1">
        {step === 0 && (
          <>
            <h1 className="text-3xl font-bold tracking-tight">Your recurring expenses</h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">Add what you pay regularly: rent, insurance, food, phone and so on. Any frequency works, and Runway converts each one to a weekly amount. You can change these any time under Budget → Expenses.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {QUICK.filter((q) => !data.expenses.some((e) => e.name === q.name)).map((q) => (
                <button key={q.name} type="button" onClick={() => setEditing(newExpense(q))} className="tap rounded-full bg-white px-3.5 py-2 text-sm font-medium ring-1 ring-black/10 active:bg-emerald-50 dark:bg-zinc-900 dark:ring-white/10">
                  + {q.name}
                </button>
              ))}
              <button type="button" onClick={() => setEditing(newExpense())} className="tap rounded-full bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white">
                + Custom
              </button>
            </div>
            {data.expenses.length > 0 && (
              <Card className="mt-5 !p-0">
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {data.expenses.map((e) => (
                    <li key={e.id}>
                      <button type="button" className="tap flex w-full items-center justify-between px-5 py-3 text-left" onClick={() => setEditing(e)}>
                        <span>
                          <span className="block font-medium">{e.name}</span>
                          <span className="text-sm text-zinc-500">
                            {CATEGORY_LABEL[e.category]} · {FREQ_LABEL[e.frequency]}
                          </span>
                        </span>
                        <span className="font-semibold tabular-nums">{fmt(e.amountCents, cur)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-between border-t border-zinc-100 px-5 py-3 text-sm dark:border-zinc-800">
                  <span className="text-zinc-500">Weekly total</span>
                  <span className="font-bold tabular-nums">{fmt(fixedWeeklyCents(data.expenses), cur)}</span>
                </div>
              </Card>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="text-3xl font-bold tracking-tight">A first savings goal</h1>
            <p className="mb-5 mt-2 text-zinc-600 dark:text-zinc-400">A trip, a new laptop, anything. This step is optional, and you can add more goals later.</p>
            {data.goals.length > 0 ? (
              <Banner tone="good">
                {data.goals[0].emoji} <b>{data.goals[0].name}</b> added. You can add more from the Goals tab.
              </Banner>
            ) : (
              <GoalForm
                goal={newGoal()}
                submitLabel="Add goal"
                onSave={(g) => {
                  update((d) => ({ ...d, goals: [...d.goals, g] }))
                  setStep(2)
                }}
              />
            )}
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-3xl font-bold tracking-tight">Emergency fund</h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">A cash cushion for surprises. A common target is 3–6 months of fixed expenses. Runway fills it first, then shifts that money to investing once it’s full.</p>
            <Card className="mt-6 text-center">
              <div className="text-5xl font-bold tabular-nums">{data.settings.efTargetMonths}</div>
              <div className="text-zinc-500">months of bills</div>
              <div className="mt-4">
                <Slider label="Emergency fund target in months" value={data.settings.efTargetMonths} min={0} max={12} onChange={(v) => update((d) => ({ ...d, settings: { ...d.settings, efTargetMonths: v } }))} />
              </div>
              <div className="mt-3 text-sm text-zinc-500">
                Target:{' '}
                <b className="text-zinc-900 dark:text-zinc-100">{fmt(efTargetCents(data.expenses, data.settings.efTargetMonths), cur, true)}</b> ({fmt(fixedMonthlyCents(data.expenses), cur, true)}/month in bills)
              </div>
            </Card>
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="text-3xl font-bold tracking-tight">Your investing style</h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">This decides how money left after bills, goals and the emergency fund is split between savings and investing, and which fund mix the Invest tab shows.</p>
            <div className="mt-5 space-y-3">
              {(Object.keys(RISK_INFO) as Risk[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => update((d) => ({ ...d, settings: { ...d.settings, risk: r } }))}
                  className={cx('tap w-full rounded-3xl bg-white p-4 text-left ring-1 dark:bg-zinc-900', data.settings.risk === r ? 'ring-2 ring-emerald-500' : 'ring-black/10 dark:ring-white/10')}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-semibold">{RISK_INFO[r].title}</span>
                    <span className="text-sm text-zinc-500">{RISK_INVEST_PCT[r]}% invest</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{RISK_INFO[r].text}</p>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Pinned to the bottom so Continue is always reachable, even with a long expense list on a small phone. */}
      <div className="sticky bottom-0 -mx-5 mt-6 flex gap-3 bg-zinc-50/95 px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 backdrop-blur dark:bg-zinc-950/95">
        {step > 0 && (
          <Button variant="secondary" onClick={() => setStep(step - 1)} aria-label="Back">
            <Icon name="back" className="size-5" />
          </Button>
        )}
        <Button className="flex-1" onClick={next}>
          {step === steps.length - 1 ? 'Finish' : step === 1 && data.goals.length === 0 ? 'Skip for now' : 'Continue'}
        </Button>
      </div>

      <ExpenseEditor
        expense={editing}
        currency={cur}
        onClose={() => setEditing(null)}
        onSave={(e) => {
          update((d) => ({ ...d, expenses: d.expenses.some((x) => x.id === e.id) ? d.expenses.map((x) => (x.id === e.id ? e : x)) : [...d.expenses, e] }))
          setEditing(null)
        }}
        onDelete={
          editing && data.expenses.some((x) => x.id === editing.id)
            ? (e) => {
                update((d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== e.id) }))
                setEditing(null)
              }
            : undefined
        }
      />
    </div>
  )
}
