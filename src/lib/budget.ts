import type { Allocation, Balances, CheckIn, Expense, Frequency, Goal, GoalAllocation, Risk, Settings } from '../types'
import { fmt, weeklyEquivalent, weeklyToMonthly } from './money'
import { parseKey, toKey, weeksUntil } from './weeks'

export const RISK_INVEST_PCT: Record<Risk, number> = {
  conservative: 30,
  balanced: 60,
  growth: 80,
}

export const RISK_LABEL: Record<Risk, string> = {
  conservative: 'Conservative',
  balanced: 'Balanced',
  growth: 'Growth',
}

const PRIORITY_WEIGHT = { 1: 3, 2: 2, 3: 1 } as const

export function investPct(settings: Pick<Settings, 'investPctOverride' | 'risk'>): number {
  return settings.investPctOverride ?? RISK_INVEST_PCT[settings.risk]
}

export function fixedWeeklyCents(expenses: Expense[]): number {
  return Math.round(
    expenses.filter((e) => e.active).reduce((s, e) => s + weeklyEquivalent(e.amountCents, e.frequency), 0),
  )
}

export function fixedMonthlyCents(expenses: Expense[]): number {
  return Math.round(
    weeklyToMonthly(expenses.filter((e) => e.active).reduce((s, e) => s + weeklyEquivalent(e.amountCents, e.frequency), 0)),
  )
}

export function efTargetCents(expenses: Expense[], months: number): number {
  return fixedMonthlyCents(expenses) * months
}

/** Bills that come up only a few times a year; their weekly share builds a sinking fund. */
export const IRREGULAR_FREQUENCIES: Frequency[] = ['quarterly', 'yearly']

/** Weekly amount to set aside for quarterly/yearly bills (part of the bills bucket). */
export function sinkingWeeklyCents(expenses: Expense[]): number {
  return fixedWeeklyCents(expenses.filter((e) => IRREGULAR_FREQUENCIES.includes(e.frequency)))
}

/** Starter emergency fund: one month of bills, at least $1,000, never more than the full target. */
export function starterTargetCents(expenses: Expense[], efTarget: number): number {
  if (efTarget <= 0) return 0
  return Math.min(efTarget, Math.max(100_000, fixedMonthlyCents(expenses)))
}

/** Share of what's left after bills that goes to the emergency fund while the starter fund is filling. */
export const STARTER_EF_PCT = 60

export interface GoalPace {
  status: 'done' | 'paused' | 'overdue' | 'behind' | 'on-track' | 'not-started' | 'no-date'
  leftCents: number
  /** weekly amount needed to finish by the target date (0 without a date) */
  requiredWeeklyCents: number
  /** average weekly contribution over recent check-ins */
  avgWeeklyCents: number
  weeksLeft: number | null
  /** YYYY-MM-DD at the recent pace, or null if there is no pace yet */
  projectedDate: string | null
}

/** Deadline pacing for a goal, based on what recent check-ins actually put toward it. */
export function goalPace(goal: Goal, checkIns: CheckIn[], today: Date, recentWeeks = 8): GoalPace {
  const left = Math.max(0, goal.targetCents - goal.savedCents)
  const recent = [...checkIns].sort((a, b) => b.weekKey.localeCompare(a.weekKey)).slice(0, recentWeeks)
  const contributed = recent.reduce((s, c) => s + (c.allocation.goals.find((g) => g.goalId === goal.id)?.cents ?? 0), 0)
  const avg = recent.length ? Math.round(contributed / recent.length) : 0
  const todayKey = toKey(today)
  const weeksLeft = goal.targetDate ? (goal.targetDate < todayKey ? 0 : weeksUntil(goal.targetDate, today)) : null
  const required = goal.targetDate && weeksLeft ? Math.ceil(left / weeksLeft) : goal.targetDate ? left : 0
  let projectedDate: string | null = null
  if (left > 0 && avg > 0) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    d.setDate(d.getDate() + Math.ceil(left / avg) * 7)
    projectedDate = toKey(d)
  }
  let status: GoalPace['status']
  if (goal.status === 'completed' || left === 0) status = 'done'
  else if (goal.status === 'paused') status = 'paused'
  else if (goal.targetDate && goal.targetDate < todayKey) status = 'overdue'
  else if (contributed === 0) status = goal.targetDate ? 'not-started' : 'no-date'
  else if (!goal.targetDate) status = 'no-date'
  else status = projectedDate && projectedDate <= goal.targetDate ? 'on-track' : 'behind'
  return { status, leftCents: left, requiredWeeklyCents: required, avgWeeklyCents: avg, weeksLeft, projectedDate }
}

export const parseDateKey = parseKey

/** Required weekly contribution to hit a dated goal on time. */
export function requiredWeekly(goal: Goal, today: Date): number {
  const left = Math.max(0, goal.targetCents - goal.savedCents)
  if (!goal.targetDate || left === 0) return 0
  return Math.min(left, Math.ceil(left / weeksUntil(goal.targetDate, today)))
}

/**
 * Split `pool` cents across items proportionally to weight, never giving an item more than its cap.
 * Returns integer cents; leftover (if every item is capped) is returned separately.
 */
export function distribute(
  pool: number,
  items: { weight: number; cap: number }[],
): { amounts: number[]; leftover: number } {
  const amounts = items.map(() => 0)
  let left = pool
  for (let round = 0; round < 50 && left > 0; round++) {
    const open = items.map((_, i) => i).filter((i) => amounts[i] < items[i].cap && items[i].weight > 0)
    if (open.length === 0) break
    const totalW = open.reduce((s, i) => s + items[i].weight, 0)
    let given = 0
    for (const i of open) {
      const share = Math.floor((left * items[i].weight) / totalW)
      const add = Math.min(share, items[i].cap - amounts[i])
      amounts[i] += add
      given += add
    }
    if (given === 0) {
      // hand out remaining single cents in order of weight
      const order = [...open].sort((a, b) => items[b].weight - items[a].weight)
      for (const i of order) {
        if (left - given <= 0) break
        if (amounts[i] < items[i].cap) {
          amounts[i] += 1
          given += 1
        }
      }
      if (given === 0) break
    }
    left -= given
  }
  return { amounts, leftover: left }
}

export interface BudgetInput {
  incomeCents: number
  expenses: Expense[]
  goals: Goal[]
  balances: Balances
  settings: Settings
  today: Date
}

export function computeAllocation(input: BudgetInput): Allocation {
  const { expenses, goals, balances, settings, today } = input
  const income = Math.max(0, Math.round(input.incomeCents))
  const cur = settings.currency
  const billsNeeded = fixedWeeklyCents(expenses)
  const sinkingNeeded = Math.min(billsNeeded, sinkingWeeklyCents(expenses))
  const efTarget = efTargetCents(expenses, settings.efTargetMonths)
  const efGap = Math.max(0, efTarget - balances.emergencyFundCents)
  const starter = starterTargetCents(expenses, efTarget)
  const efStage: NonNullable<Allocation['efStage']> =
    efTarget === 0 ? 'off' : efGap === 0 ? 'funded' : settings.efPriority && balances.emergencyFundCents < starter ? 'starter' : 'building'
  const emptyWhy = {
    bills: '',
    goals: '',
    emergencyFund: '',
    savings: '',
    investing: '',
  }

  if (income <= billsNeeded) {
    const shortfall = billsNeeded - income
    return {
      incomeCents: income,
      bills: income,
      goals: [],
      goalsTotal: 0,
      emergencyFund: 0,
      savings: 0,
      investing: 0,
      shortfall,
      // when income can't cover bills, the sinking fund gets its proportional share
      sinking: billsNeeded > 0 ? Math.floor((sinkingNeeded * income) / billsNeeded) : 0,
      efStage,
      why: {
        ...emptyWhy,
        bills:
          shortfall > 0
            ? `Your weekly share of bills is ${fmt(billsNeeded, cur)}, so all income goes to bills (short by ${fmt(shortfall, cur)}).`
            : billsNeeded === 0
              ? 'No income was entered for this week.'
              : 'All of this week’s income covers your weekly share of bills.',
      },
    }
  }

  const remaining = income - billsNeeded

  // 1. Emergency fund (a starter cushion gets at least STARTER_EF_PCT when "safety net first" is on)
  const efShare = efStage === 'starter' ? Math.max(settings.efPct, STARTER_EF_PCT) : settings.efPct
  const efBase = efGap > 0 ? Math.min(efGap, Math.round((remaining * efShare) / 100)) : 0
  const afterEf = remaining - efBase

  // 2. Goals
  const active = goals.filter((g) => g.status === 'active' && g.savedCents < g.targetCents)
  const goalsBudget = Math.min(afterEf, Math.round((remaining * settings.goalsCapPct) / 100))
  const dated = active.filter((g) => g.targetDate)
  const undated = active.filter((g) => !g.targetDate)
  const required = dated.map((g) => requiredWeekly(g, today))
  const totalRequired = required.reduce((a, b) => a + b, 0)

  let datedAmounts: number[]
  let goalsLeft: number
  if (totalRequired <= goalsBudget) {
    datedAmounts = required
    goalsLeft = goalsBudget - totalRequired
  } else {
    const r = distribute(
      goalsBudget,
      dated.map((g, i) => ({ weight: required[i] * PRIORITY_WEIGHT[g.priority], cap: required[i] })),
    )
    datedAmounts = r.amounts
    goalsLeft = r.leftover
  }
  const und = distribute(
    goalsLeft,
    undated.map((g) => ({ weight: PRIORITY_WEIGHT[g.priority], cap: g.targetCents - g.savedCents })),
  )

  const goalAllocs: GoalAllocation[] = [
    ...dated.map((g, i) => ({
      goalId: g.id,
      name: g.name,
      emoji: g.emoji,
      cents: datedAmounts[i],
      requiredCents: required[i],
      behind: datedAmounts[i] < required[i],
    })),
    ...undated.map((g, i) => ({
      goalId: g.id,
      name: g.name,
      emoji: g.emoji,
      cents: und.amounts[i],
      requiredCents: 0,
      behind: false,
    })),
  ].filter((g) => g.cents > 0 || g.requiredCents > 0)
  const goalsTotal = goalAllocs.reduce((s, g) => s + g.cents, 0)

  // 3. Savings vs investing
  const rest = afterEf - goalsTotal
  const ip = investPct(settings)
  const investNormal = Math.round((rest * ip) / 100)
  // Safety net first: until the fund is full, half of the investing share tops it up instead.
  const efTopUp = settings.efPriority ? Math.min(efGap - efBase, Math.floor(investNormal / 2)) : 0
  const investing = investNormal - efTopUp
  const emergencyFund = efBase + efTopUp
  const savings = rest - investNormal // rounding remainder lands here

  const efPctFunded = efTarget > 0 ? Math.min(100, Math.round((balances.emergencyFundCents / efTarget) * 100)) : 100
  const behindCount = goalAllocs.filter((g) => g.behind).length

  return {
    incomeCents: income,
    bills: billsNeeded,
    goals: goalAllocs,
    goalsTotal,
    emergencyFund,
    savings,
    investing,
    shortfall: 0,
    sinking: sinkingNeeded,
    efStage,
    why: {
      bills: `Your recurring bills average ${fmt(billsNeeded, cur)} a week.${sinkingNeeded > 0 ? ` That includes ${fmt(sinkingNeeded, cur)} set aside for quarterly and yearly bills (your sinking fund).` : ''}`,
      emergencyFund:
        efStage === 'off'
          ? 'Emergency fund target is off (0 months).'
          : efStage === 'funded'
            ? 'Emergency fund is fully funded, so its share flows to savings and investing.'
            : efStage === 'starter'
              ? `Safety net first: building a starter emergency fund of ${fmt(starter, cur)}, so ${efShare}% of what’s left after bills goes here${efTopUp > 0 ? `, plus ${fmt(efTopUp, cur)} held back from investing` : ''}.`
              : `Emergency fund is ${efPctFunded}% funded, so ${settings.efPct}% of what’s left after bills goes here${efTopUp > 0 ? `, plus ${fmt(efTopUp, cur)} held back from investing until it’s full` : ''}.`,
      goals:
        active.length === 0
          ? 'No active goals right now.'
          : behindCount > 0
            ? `Goals are capped at ${settings.goalsCapPct}% of what’s left after bills; ${behindCount} goal${behindCount > 1 ? 's are' : ' is'} behind schedule.`
            : `Covers what your dated goals need this week (up to ${settings.goalsCapPct}% of what’s left after bills).`,
      savings: `${100 - ip}% of what remains is kept as flexible cash savings.`,
      investing:
        efTopUp > 0
          ? `Your ${RISK_LABEL[settings.risk].toLowerCase()} profile invests ${ip}% of what remains; half of that tops up the emergency fund until it’s full, then investing goes back to the full ${ip}%.`
          : `${ip}% of what remains goes to investing, based on your ${RISK_LABEL[settings.risk].toLowerCase()} profile${settings.investPctOverride !== null ? ' (custom)' : ''}.`,
    },
  }
}
