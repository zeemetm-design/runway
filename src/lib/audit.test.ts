/**
 * Audit tests: randomized ("fuzz") checks of the money engine plus input edge cases.
 * A seeded PRNG keeps failures reproducible.
 */
import { describe, expect, it } from 'vitest'
import { computeAllocation, fixedMonthlyCents, fixedWeeklyCents } from './budget'
import { defaultData } from './data'
import { MAX_CENTS, toCents } from './money'
import type { Allocation, Expense, Frequency, Goal, Priority } from '../types'

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const FREQS: Frequency[] = ['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']
const total = (a: Allocation) => a.bills + a.goalsTotal + a.emergencyFund + a.savings + a.investing
const today = new Date(2026, 11, 7)

function randomCase(r: () => number) {
  const big = r() < 0.05
  const income = r() < 0.08 ? 0 : Math.floor(r() * (big ? 1e9 : 500_000)) + (r() < 0.3 ? 1 : 0)
  const expenses: Expense[] = Array.from({ length: Math.floor(r() * 8) }, (_, i) => ({
    id: 'e' + i,
    name: 'e',
    amountCents: Math.floor(r() * (big ? 1e8 : 300_000)) + 1,
    frequency: FREQS[Math.floor(r() * FREQS.length)],
    category: 'other',
    active: r() > 0.15,
    createdAt: 0,
    updatedAt: 0,
  }))
  const goals: Goal[] = Array.from({ length: Math.floor(r() * 6) }, (_, i) => {
    const target = Math.floor(r() * 5_000_000) + 1
    const y = 2025 + Math.floor(r() * 4)
    return {
      id: 'g' + i,
      name: 'g',
      emoji: '🎯',
      targetCents: target,
      savedCents: Math.floor(r() * target * 1.2),
      targetDate: r() < 0.6 ? `${y}-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-15` : undefined,
      priority: (1 + Math.floor(r() * 3)) as Priority,
      status: r() < 0.85 ? 'active' : 'paused',
      createdAt: 0,
    }
  })
  const d = defaultData()
  const settings = {
    ...d.settings,
    efPct: Math.floor(r() * 101),
    goalsCapPct: Math.floor(r() * 101),
    efTargetMonths: Math.floor(r() * 13),
    risk: (['conservative', 'balanced', 'growth'] as const)[Math.floor(r() * 3)],
    investPctOverride: r() < 0.3 ? Math.floor(r() * 101) : null,
  }
  const balances = { ...d.balances, emergencyFundCents: Math.floor(r() * 3_000_000) }
  return { incomeCents: income, expenses, goals, balances, settings, today }
}

describe('allocation fuzz (5,000 random budgets)', () => {
  it('always reconciles to the exact cent with no negative or fractional parts', () => {
    const r = rng(42)
    for (let n = 0; n < 5000; n++) {
      const input = randomCase(r)
      const a = computeAllocation(input)
      const parts = [a.bills, a.goalsTotal, a.emergencyFund, a.savings, a.investing, ...a.goals.map((g) => g.cents)]
      for (const p of parts) {
        expect(Number.isInteger(p), `case ${n}: fractional cents ${p}`).toBe(true)
        expect(p, `case ${n}: negative part`).toBeGreaterThanOrEqual(0)
      }
      expect(total(a), `case ${n}`).toBe(a.incomeCents)
      expect(a.goals.reduce((s, g) => s + g.cents, 0)).toBe(a.goalsTotal)
      // never over-fund: goal gets at most what's left; EF at most its gap
      for (const g of a.goals) {
        const src = input.goals.find((x) => x.id === g.goalId)!
        expect(g.cents).toBeLessThanOrEqual(Math.max(0, src.targetCents - src.savedCents))
      }
      const efTarget = fixedMonthlyCents(input.expenses) * input.settings.efTargetMonths
      expect(a.emergencyFund).toBeLessThanOrEqual(Math.max(0, efTarget - input.balances.emergencyFundCents))
      if (a.incomeCents <= fixedWeeklyCents(input.expenses)) expect(a.bills).toBe(a.incomeCents)
    }
  })
})

describe('money input edge cases', () => {
  it('parses exact cents without floating-point drift', () => {
    expect(toCents('1.005')).toBe(101) // half-up on the decimal string, not 100.49999…
    expect(toCents('0.29')).toBe(29) // 0.29*100 = 28.999… in floating point
    expect(toCents('1.15')).toBe(115)
    expect(toCents('19.99')).toBe(1999)
    expect(toCents('.5')).toBe(50)
    expect(toCents('5.')).toBe(500)
    expect(toCents('  $1,234.56 ')).toBe(123456)
    expect(toCents('0')).toBe(0)
    expect(toCents('0.00')).toBe(0)
  })
  it('rejects negative, scientific and absurd values instead of silently changing them', () => {
    expect(toCents('-50')).toBeNull()
    expect(toCents('−50')).toBeNull() // unicode minus
    expect(toCents('1e5')).toBeNull()
    expect(toCents('abc')).toBeNull()
    expect(toCents('99999999999999')).toBeNull() // > max
    expect(toCents(String(MAX_CENTS / 100))).toBe(MAX_CENTS)
  })
})

describe('exact percentages', () => {
  it('always sum to 100 for any non-empty split', async () => {
    const { exactPercents } = await import('./money')
    const r = rng(7)
    expect(exactPercents([1, 1, 1])).toEqual([34, 33, 33])
    expect(exactPercents([0, 0])).toEqual([0, 0])
    expect(exactPercents([1, 0, 999_999])).toEqual([0, 0, 100]) // tiny slices round to 0; the UI shows them as "<1%"
    for (let n = 0; n < 2000; n++) {
      const v = Array.from({ length: 1 + Math.floor(r() * 6) }, () => (r() < 0.2 ? 0 : Math.floor(r() * 1e7)))
      const p = exactPercents(v)
      if (v.some((x) => x > 0)) expect(p.reduce((a, b) => a + b, 0)).toBe(100)
      v.forEach((x, i) => x === 0 && expect(p[i]).toBe(0))
    }
  })
})
