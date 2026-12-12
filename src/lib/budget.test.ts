import { describe, expect, it } from 'vitest'
import { computeAllocation, distribute, efTargetCents, fixedWeeklyCents, requiredWeekly } from './budget'
import { defaultData } from './data'
import type { Allocation, Expense, Goal } from '../types'

const today = new Date(2026, 11, 7) // Mon Dec 7 2026

function exp(amountCents: number, frequency: Expense['frequency'] = 'weekly', active = true): Expense {
  return { id: Math.random().toString(), name: 'x', amountCents, frequency, category: 'other', active, createdAt: 0, updatedAt: 0 }
}
function goal(p: Partial<Goal>): Goal {
  return {
    id: Math.random().toString(),
    name: 'g',
    emoji: '🎯',
    targetCents: 100_000,
    savedCents: 0,
    priority: 2,
    status: 'active',
    createdAt: 0,
    ...p,
  }
}
function run(incomeCents: number, opts: { expenses?: Expense[]; goals?: Goal[]; ef?: number; settings?: object } = {}) {
  const d = defaultData()
  return computeAllocation({
    incomeCents,
    expenses: opts.expenses ?? [],
    goals: opts.goals ?? [],
    balances: { ...d.balances, emergencyFundCents: opts.ef ?? 0 },
    // legacy rules unless a test opts in to "safety net first"
    settings: { ...d.settings, efPriority: false, ...opts.settings },
    today,
  })
}
const total = (a: Allocation) => a.bills + a.goalsTotal + a.emergencyFund + a.savings + a.investing

describe('normalization', () => {
  it('converts every frequency to weekly', () => {
    expect(fixedWeeklyCents([exp(5200, 'weekly')])).toBe(5200)
    expect(fixedWeeklyCents([exp(5200, 'biweekly')])).toBe(2600)
    expect(fixedWeeklyCents([exp(5200, 'monthly')])).toBe(1200)
    expect(fixedWeeklyCents([exp(5200, 'quarterly')])).toBe(400)
    expect(fixedWeeklyCents([exp(5200, 'yearly')])).toBe(100)
  })
  it('ignores paused expenses', () => {
    expect(fixedWeeklyCents([exp(5000), exp(9999, 'weekly', false)])).toBe(5000)
  })
  it('computes the emergency fund target from monthly bills', () => {
    expect(efTargetCents([exp(100_000, 'monthly')], 3)).toBe(300_000)
  })
})

describe('computeAllocation', () => {
  it('handles zero income', () => {
    const a = run(0, { expenses: [exp(10_000)] })
    expect(total(a)).toBe(0)
    expect(a.shortfall).toBe(10_000)
  })

  it('puts everything in bills when income is below bills', () => {
    const a = run(30_000, { expenses: [exp(50_000)], goals: [goal({})] })
    expect(a.bills).toBe(30_000)
    expect(a.shortfall).toBe(20_000)
    expect(a.goalsTotal + a.emergencyFund + a.savings + a.investing).toBe(0)
  })

  it('funds the emergency fund at efPct while below target', () => {
    const a = run(100_000, { expenses: [exp(52_000, 'monthly')] }) // bills 12,000/wk
    // remaining 88,000 → 40% = 35,200 (target is 156,000, gap is larger)
    expect(a.emergencyFund).toBe(35_200)
    expect(total(a)).toBe(100_000)
  })

  it('only tops up the emergency fund to its target', () => {
    const expenses = [exp(52_000, 'monthly')] // target 3 × 52,000 = 156,000
    const a = run(100_000, { expenses, ef: 150_000 })
    expect(a.emergencyFund).toBe(6_000)
    expect(total(a)).toBe(100_000)
  })

  it('skips the emergency fund once it is funded', () => {
    const expenses = [exp(52_000, 'monthly')]
    const a = run(100_000, { expenses, ef: 156_000 })
    expect(a.emergencyFund).toBe(0)
    expect(a.why.emergencyFund).toMatch(/fully funded/)
  })

  it('caps goals and scales them down by priority when they need too much', () => {
    const goals = [
      goal({ priority: 1, targetDate: '2026-12-14', targetCents: 100_000 }),
      goal({ priority: 3, targetDate: '2026-12-14', targetCents: 100_000 }),
    ]
    const a = run(100_000, { goals, settings: { efTargetMonths: 0 } })
    expect(a.goalsTotal).toBe(30_000) // 30% cap of 100,000
    expect(a.goals.every((g) => g.behind)).toBe(true)
    expect(a.goals[0].cents).toBeGreaterThan(a.goals[1].cents)
    expect(total(a)).toBe(100_000)
  })

  it('treats a past target date as due now (needs everything left, still capped)', () => {
    const g = goal({ targetDate: '2026-01-01', targetCents: 10_000, savedCents: 4_000 })
    expect(requiredWeekly(g, today)).toBe(6_000)
    const a = run(100_000, { goals: [g], settings: { efTargetMonths: 0 } })
    expect(a.goals[0].cents).toBe(6_000)
  })

  it('gives leftover goal budget to undated goals without exceeding what they need', () => {
    const goals = [goal({ targetCents: 5_000 }), goal({ targetCents: 1_000_000, priority: 1 })]
    const a = run(100_000, { goals, settings: { efTargetMonths: 0 } })
    expect(a.goalsTotal).toBe(30_000)
    const small = a.goals.find((x) => x.cents <= 5_000)
    expect(small?.cents).toBe(5_000)
  })

  it('sends nothing to goals when there are none and splits the rest by risk', () => {
    const a = run(100_000, { settings: { efTargetMonths: 0, risk: 'growth' } })
    expect(a.goalsTotal).toBe(0)
    expect(a.investing).toBe(80_000)
    expect(a.savings).toBe(20_000)
  })

  it('respects a custom investing override', () => {
    const a = run(100_000, { settings: { efTargetMonths: 0, investPctOverride: 10 } })
    expect(a.investing).toBe(10_000)
  })

  it('always sums to income to the cent', () => {
    const expenses = [exp(13_337, 'monthly'), exp(9_999, 'quarterly'), exp(1_234, 'biweekly'), exp(77_777, 'yearly')]
    const goals = [
      goal({ targetDate: '2027-03-15', targetCents: 333_333, priority: 1 }),
      goal({ targetDate: '2027-07-01', targetCents: 77_777 }),
      goal({ targetCents: 12_345, priority: 3 }),
    ]
    for (const income of [1, 9_999, 33_333, 77_777, 123_457, 1_000_001]) {
      for (const risk of ['conservative', 'balanced', 'growth'] as const) {
        const a = run(income, { expenses, goals, ef: 1234, settings: { risk } })
        expect(total(a)).toBe(income)
        for (const v of [a.bills, a.goalsTotal, a.emergencyFund, a.savings, a.investing]) {
          expect(Number.isInteger(v)).toBe(true)
          expect(v).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })
})

describe('distribute', () => {
  it('never exceeds caps and reports leftover', () => {
    const r = distribute(1000, [
      { weight: 1, cap: 100 },
      { weight: 1, cap: 200 },
    ])
    expect(r.amounts).toEqual([100, 200])
    expect(r.leftover).toBe(700)
  })
  it('hands out odd cents', () => {
    const r = distribute(10, [
      { weight: 1, cap: 100 },
      { weight: 1, cap: 100 },
      { weight: 1, cap: 100 },
    ])
    expect(r.amounts.reduce((a, b) => a + b, 0)).toBe(10)
  })
})
