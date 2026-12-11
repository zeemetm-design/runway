import type { AppData, Portfolio } from '../../types'
import { efTargetCents, fixedMonthlyCents } from '../budget'
import { coastFiNumber, yearsToFi, type FiResult } from './fi'
import { netWorthTotals, type NetWorthTotals } from './networth'

/** Latest known value of a portfolio: its last valuation snapshot, else what was paid. */
export function lastPortfolioValue(p: Portfolio): { valueCents: number; asOf: string | null } {
  const last = p.history[p.history.length - 1]
  if (last) return { valueCents: last.valueCents, asOf: last.date }
  return { valueCents: p.holdings.reduce((s, h) => s + h.costBasisCents, 0), asOf: null }
}

export function realPortfoliosValue(data: AppData): number {
  return data.portfolios.filter((p) => !p.simulated).reduce((s, p) => s + lastPortfolioValue(p).valueCents, 0)
}

export interface Overview {
  nw: NetWorthTotals
  monthlyExpensesCents: number
  annualExpensesCents: number
  expensesSource: 'plan' | 'bills' | 'none'
  annualSavingsCents: number
  savingsSource: 'plan' | 'check-ins' | 'none'
  investedCents: number
  /** average share of income not spent on bills, over recent check-ins */
  savingsRatePct: number | null
  emergencyFundCents: number
  efTargetCents: number
  /** months of fixed bills covered by emergency fund + cash accounts */
  monthsCovered: number | null
  debtCents: number
  highInterestDebtCents: number
  fi: FiResult
  coastFiCents: number | null
  yearsToRetireAge: number | null
}

export function overview(data: AppData, today = new Date()): Overview {
  const portfolios = realPortfoliosValue(data)
  const nw = netWorthTotals(data.netWorth.items, portfolios)
  const monthlyBills = fixedMonthlyCents(data.expenses)

  const expensesSource = data.fi.annualExpensesCents !== undefined ? 'plan' : monthlyBills > 0 ? 'bills' : 'none'
  const annualExpenses = data.fi.annualExpensesCents ?? monthlyBills * 12

  const recent = [...data.checkIns].sort((a, b) => b.weekKey.localeCompare(a.weekKey)).slice(0, 8)
  const weeklySaved = recent.length
    ? recent.reduce((s, c) => s + c.allocation.emergencyFund + c.allocation.goalsTotal + c.allocation.savings + c.allocation.investing, 0) / recent.length
    : 0
  const savingsSource = data.fi.annualSavingsCents !== undefined ? 'plan' : recent.length ? 'check-ins' : 'none'
  const annualSavings = data.fi.annualSavingsCents ?? Math.round(weeklySaved * 52)
  const incomeSum = recent.reduce((s, c) => s + c.incomeCents, 0)
  const savingsRatePct = incomeSum > 0 ? (recent.reduce((s, c) => s + (c.incomeCents - c.allocation.bills), 0) / incomeSum) * 100 : null

  // Invested = brokerage/retirement accounts + real portfolios (the weekly investing pool is cash waiting to be invested).
  const invested = data.fi.investedCents ?? nw.investedCents
  const ef = data.balances.emergencyFundCents
  const efTarget = efTargetCents(data.expenses, data.settings.efTargetMonths)
  const monthsCovered = monthlyBills > 0 ? (ef + nw.cashCents) / monthlyBills : null
  const debts = data.netWorth.items.filter((i) => i.kind === 'liability')

  const fi = yearsToFi({
    investedCents: invested,
    annualSavingsCents: annualSavings,
    annualExpensesCents: annualExpenses,
    expectedReturnPct: data.fi.expectedReturnPct,
    inflationPct: data.fi.inflationPct,
    withdrawalRatePct: data.fi.withdrawalRatePct,
  })
  const age = data.fi.currentAge ?? (data.retirement.profile.birthYear ? today.getFullYear() - data.retirement.profile.birthYear : undefined)
  const yearsToRetireAge = age !== undefined ? Math.max(0, data.retirement.profile.retireAge - age) : null
  const coast = yearsToRetireAge !== null && Number.isFinite(fi.fiNumberCents) && annualExpenses > 0 ? coastFiNumber(fi.fiNumberCents, fi.realReturnPct, yearsToRetireAge) : null

  return {
    nw,
    monthlyExpensesCents: Math.round(annualExpenses / 12),
    annualExpensesCents: annualExpenses,
    expensesSource,
    annualSavingsCents: annualSavings,
    savingsSource,
    investedCents: invested,
    savingsRatePct,
    emergencyFundCents: ef,
    efTargetCents: efTarget,
    monthsCovered,
    debtCents: debts.reduce((s, d) => s + d.balanceCents, 0),
    highInterestDebtCents: debts.filter((d) => (d.ratePct ?? 0) >= 8).reduce((s, d) => s + d.balanceCents, 0),
    fi,
    coastFiCents: coast,
    yearsToRetireAge,
  }
}

export interface Milestone {
  id: string
  title: string
  detail: string
  progress: number
  achieved: boolean
  custom?: boolean
}

export function milestones(data: AppData, ov: Overview): Milestone[] {
  const nw = ov.nw.netWorthCents
  const fiPct = ov.fi.progressPct
  const list: Milestone[] = [
    { id: 'first-checkin', title: 'First weekly check-in', detail: 'Start the habit.', progress: data.checkIns.length ? 1 : 0, achieved: data.checkIns.length > 0 },
    { id: 'ef-1k', title: '$1,000 starter emergency fund', detail: 'A buffer for small surprises.', progress: Math.min(1, ov.emergencyFundCents / 100_000), achieved: ov.emergencyFundCents >= 100_000 },
    {
      id: 'ef-full',
      title: 'Emergency fund fully funded',
      detail: `${data.settings.efTargetMonths} months of bills set aside.`,
      progress: ov.efTargetCents > 0 ? Math.min(1, ov.emergencyFundCents / ov.efTargetCents) : 0,
      achieved: ov.efTargetCents > 0 && ov.emergencyFundCents >= ov.efTargetCents,
    },
    {
      id: 'no-high-debt',
      title: 'No high-interest debt',
      detail: 'No debts at 8% APR or more.',
      progress: data.netWorth.items.some((i) => i.kind === 'liability') ? (ov.highInterestDebtCents === 0 ? 1 : 0) : 0,
      achieved: data.netWorth.items.some((i) => i.kind === 'liability') && ov.highInterestDebtCents === 0,
    },
    { id: 'nw-10k', title: '$10,000 net worth', detail: 'Your first five figures.', progress: clamp(nw / 1_000_000), achieved: nw >= 1_000_000 },
    { id: 'nw-100k', title: '$100,000 net worth', detail: 'Often called the hardest $100k. Compounding starts to show after this.', progress: clamp(nw / 10_000_000), achieved: nw >= 10_000_000 },
    {
      id: 'coast',
      title: 'Coast FI',
      detail: 'Invested enough that growth alone could reach your FI number by your retirement age.',
      progress: ov.coastFiCents ? clamp(ov.investedCents / ov.coastFiCents) : 0,
      achieved: !!ov.coastFiCents && ov.investedCents >= ov.coastFiCents,
    },
    { id: 'fi-25', title: '25% of the way to FI', detail: 'A quarter of your FI number invested.', progress: clamp(fiPct / 25), achieved: fiPct >= 25 },
    { id: 'fi-50', title: 'Halfway to FI', detail: 'Half of your FI number invested.', progress: clamp(fiPct / 50), achieved: fiPct >= 50 },
    { id: 'fi-100', title: 'Financially independent', detail: 'Investments could cover your expenses at your withdrawal rate.', progress: clamp(fiPct / 100), achieved: fiPct >= 100 && ov.annualExpensesCents > 0 },
  ]
  for (const c of data.milestones.custom) {
    list.push({ id: c.id, title: c.title, detail: 'Your milestone', progress: c.done ? 1 : 0, achieved: c.done, custom: true })
  }
  return list
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0))
