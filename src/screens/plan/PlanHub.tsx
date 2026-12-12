import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../../store'
import { fmt, uid } from '../../lib/money'
import { navigate } from '../../lib/router'
import { milestones, overview } from '../../lib/finance/overview'
import { checkup } from '../../lib/finance/checkup'
import { Button, Card, DataBadge, Disclaimer, Icon, PageHeader, ProgressBar, ProgressRing, SectionTitle, Stat, cx, inputCls } from '../../components/ui'

const TOOLS = [
  { to: '/plan/fi', icon: 'flag', title: 'FI calculator', text: 'Your FI number, years to FI and Coast FI.' },
  { to: '/plan/networth', icon: 'scale', title: 'Net worth', text: 'Assets, debts and the trend over time.' },
  { to: '/plan/savings', icon: 'piggy', title: 'Savings & HYSA', text: 'Rates benchmark and interest calculator.' },
  { to: '/plan/retirement', icon: 'sun', title: 'Roth & retirement', text: 'IRS limits, eligibility and projections.' },
  { to: '/plan/debt', icon: 'debt', title: 'Debt payoff', text: 'Avalanche vs snowball with your debts.' },
  { to: '/plan/learn', icon: 'book', title: 'Learn', text: 'Short lessons and a glossary.' },
]

export function PlanHub() {
  const { data, update, celebrate, toast } = useStore()
  const cur = data.settings.currency
  const ov = useMemo(() => overview(data), [data])
  const ms = useMemo(() => milestones(data, ov), [data, ov])
  const ck = checkup(data, ov)
  const [newTitle, setNewTitle] = useState('')
  const years = ov.fi.months !== null ? ov.fi.months / 12 : null

  // Record newly achieved milestones once, with a celebration.
  useEffect(() => {
    const fresh = ms.filter((m) => m.achieved && !m.custom && !data.milestones.achieved[m.id])
    if (!fresh.length) return
    update((d) => ({ ...d, milestones: { ...d.milestones, achieved: { ...d.milestones.achieved, ...Object.fromEntries(fresh.map((m) => [m.id, Date.now()])) } } }))
    if (Object.keys(data.milestones.achieved).length > 0) {
      celebrate()
      toast(`Milestone reached: ${fresh[0].title} 🎉`)
    }
  }, [ms, data.milestones.achieved, update, celebrate, toast])

  return (
    <div>
      <PageHeader title="Plan" subtitle="Your path to financial independence" />

      <Card className="mb-4 overflow-hidden border-0 bg-gradient-to-br from-zinc-900 to-zinc-800 text-white dark:from-zinc-900 dark:to-emerald-950">
        <div className="flex flex-wrap items-center gap-5">
          <ProgressRing value={ov.fi.progressPct} size={92} stroke={8}>
            <span className="text-base font-semibold tabular-nums">{ov.fi.progressPct.toFixed(0)}%</span>
          </ProgressRing>
          <div className="min-w-[11rem] flex-1">
            <div className="text-sm text-zinc-300">Progress to financial independence</div>
            {ov.annualExpensesCents > 0 ? (
              <>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {fmt(ov.investedCents, cur, true)} <span className="text-base font-normal text-zinc-500">of {fmt(ov.fi.fiNumberCents, cur, true)}</span>
                </div>
                <div className="mt-1 text-sm text-zinc-300">{years === null ? 'Not reached within 100 years at current savings.' : years === 0 ? 'You’ve reached your FI number on these assumptions.' : `About ${years.toFixed(1)} years to go at your current pace.`}</div>
              </>
            ) : (
              <div className="mt-1 text-sm text-zinc-300">Add your bills or yearly spending to calculate your FI number.</div>
            )}
          </div>
          <Button variant="secondary" className="w-full !bg-white/10 !text-white hover:!bg-white/20 sm:w-auto" onClick={() => navigate('/plan/fi')}>
            Open calculator
          </Button>
        </div>
        <div className="mt-4">
          <DataBadge kind="estimate" />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <SectionTitle action={<span className="text-sm text-zinc-500">{ck.doneCount}/{ck.steps.length}</span>}>Money checkup</SectionTitle>
          <ol className="space-y-1">
            {ck.steps.map((s, i) => (
              <li key={s.id}>
                <button type="button" onClick={() => navigate(s.to)} className={cx('tap flex w-full items-start gap-3 rounded-xl p-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50', ck.next?.id === s.id && 'bg-emerald-50 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-900')}>
                  <span className={cx('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold', s.done ? 'bg-emerald-500 text-white' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300')}>{s.done ? <Icon name="check" className="size-3.5" /> : i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block font-medium', s.done && 'text-zinc-500 line-through decoration-zinc-300')}>{s.title}</span>
                    <span className="text-sm text-zinc-500">{s.text}</span>
                  </span>
                  {ck.next?.id === s.id && <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">Next</span>}
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-zinc-500">A common order of priorities, not a rule. Your situation may call for a different order.</p>
        </Card>

        <Card>
          <SectionTitle>At a glance</SectionTitle>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Net worth" value={fmt(ov.nw.netWorthCents, cur, true)} />
            <Stat label="Savings rate" value={ov.savingsRatePct !== null ? `${ov.savingsRatePct.toFixed(0)}%` : '—'} sub="Income left after bills" />
            <Stat label="Months covered" value={ov.monthsCovered !== null ? ov.monthsCovered.toFixed(1) : '—'} sub="Bills covered by cash" />
            <Stat label="Coast FI" value={ov.coastFiCents ? fmt(ov.coastFiCents, cur, true) : '—'} sub={ov.coastFiCents ? `${Math.min(100, (ov.investedCents / ov.coastFiCents) * 100).toFixed(0)}% there` : 'Add your age'} />
          </div>
        </Card>
      </div>

      <h2 className="mb-3 mt-6 text-[15px] font-semibold">Tools</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map((t) => (
          <button key={t.to} type="button" onClick={() => navigate(t.to)} className="tap text-left">
            <Card className="flex h-full items-start gap-3 !p-4 transition hover:border-emerald-300 dark:hover:border-emerald-800">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                <Icon name={t.icon} className="size-5" />
              </span>
              <span>
                <span className="block font-semibold">{t.title}</span>
                <span className="text-sm text-zinc-500">{t.text}</span>
              </span>
            </Card>
          </button>
        ))}
      </div>

      <Card className="mt-6">
        <SectionTitle>Milestones</SectionTitle>
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {ms.map((m) => (
            <li key={m.id} className="flex items-center gap-3 border-b border-zinc-100 py-3 dark:border-zinc-800">
              {m.custom ? (
                <button
                  type="button"
                  aria-label={m.achieved ? `Mark ${m.title} not done` : `Mark ${m.title} done`}
                  onClick={() => {
                    update((d) => ({ ...d, milestones: { ...d.milestones, custom: d.milestones.custom.map((c) => (c.id === m.id ? { ...c, done: !c.done, doneAt: !c.done ? Date.now() : undefined } : c)) } }))
                    if (!m.achieved) celebrate()
                  }}
                  className={cx('tap grid size-8 shrink-0 place-items-center rounded-full border-2', m.achieved ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-zinc-300 dark:border-zinc-600')}
                >
                  {m.achieved && <Icon name="check" className="size-4" />}
                </button>
              ) : (
                <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-sm', m.achieved ? 'bg-emerald-500 text-white' : 'bg-zinc-100 dark:bg-zinc-800')}>{m.achieved ? <Icon name="check" className="size-4" /> : `${Math.round(m.progress * 100)}%`.replace('100%', '✓')}</span>
              )}
              <span className="min-w-0 flex-1">
                <span className={cx('block truncate text-sm font-medium', m.achieved && 'text-emerald-700 dark:text-emerald-400')}>{m.title}</span>
                {!m.achieved && !m.custom ? <ProgressBar value={m.progress * 100} label={`${m.title} progress`} className="mt-1.5 !h-1" /> : <span className="text-xs text-zinc-500">{m.achieved && data.milestones.achieved[m.id] ? `Reached ${new Date(data.milestones.achieved[m.id]).toLocaleDateString()}` : m.detail}</span>}
              </span>
              {m.custom && (
                <button type="button" aria-label={`Delete ${m.title}`} onClick={() => update((d) => ({ ...d, milestones: { ...d.milestones, custom: d.milestones.custom.filter((c) => c.id !== m.id) } }))} className="tap grid size-8 place-items-center text-zinc-400 hover:text-red-600">
                  <Icon name="close" className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const t = newTitle.trim()
            if (!t) return
            update((d) => ({ ...d, milestones: { ...d.milestones, custom: [...d.milestones.custom, { id: uid(), title: t.slice(0, 80), done: false }] } }))
            setNewTitle('')
          }}
        >
          <input className={inputCls} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Add your own milestone, e.g. “Max my 2027 Roth IRA”" aria-label="New milestone" maxLength={80} />
          <Button type="submit" variant="secondary" disabled={!newTitle.trim()}>
            Add
          </Button>
        </form>
      </Card>
      <Disclaimer className="mt-6" />
    </div>
  )
}
