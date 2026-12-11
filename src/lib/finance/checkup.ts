import type { AppData } from '../../types'
import { fmt } from '../money'
import type { Overview } from './overview'

/** An ordered "what next" checklist, similar to common personal-finance priority guides. */
export function checkup(data: AppData, ov: Overview) {
  const hasDebts = data.netWorth.items.some((i) => i.kind === 'liability')
  const steps = [
    { id: 'budget', title: 'Know your bills', done: data.expenses.length > 0, to: '/budget/bills', text: 'List recurring expenses so every plan uses real numbers.' },
    { id: 'starter', title: 'Starter emergency fund ($1,000)', done: ov.emergencyFundCents >= 100_000, to: '/plan/savings', text: 'A cushion for small surprises.' },
    { id: 'debt', title: 'Clear high-interest debt', done: hasDebts ? ov.highInterestDebtCents === 0 : data.netWorth.items.length > 0, to: '/plan/debt', text: hasDebts ? `${fmt(ov.highInterestDebtCents, data.settings.currency, true)} at 8%+ APR.` : 'Add any debts in Net worth (or none).' },
    { id: 'ef', title: `Full emergency fund (${data.settings.efTargetMonths} months)`, done: ov.efTargetCents > 0 && ov.emergencyFundCents >= ov.efTargetCents, to: '/plan/savings', text: 'Keep it in a high-yield savings account.' },
    { id: 'roth', title: 'Use tax-advantaged accounts', done: data.retirement.contributions.some((c) => c.taxYear === new Date().getFullYear()) || data.retirement.profile.rothBalanceCents > 0, to: '/plan/retirement', text: 'Employer match first, then a Roth IRA.' },
    { id: 'invest', title: 'Invest consistently', done: data.portfolios.some((p) => !p.simulated && p.holdings.length > 0) || ov.investedCents > 0, to: '/invest', text: 'Low-cost, diversified funds, every week or month.' },
  ]
  const next = steps.find((s) => !s.done)
  return { steps, next, doneCount: steps.filter((s) => s.done).length }
}

