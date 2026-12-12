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
    efPriority: r() < 0.6,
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

describe('wealth-building rules', () => {
  const d = defaultData()
  const bills = (monthly: number): Expense[] => [{ id: 'r', name: 'Rent', amountCents: monthly, frequency: 'monthly', category: 'housing', active: true, createdAt: 0, updatedAt: 0 }]
  const alloc = (income: number, ef: number, extra: Partial<typeof d.settings> = {}, expenses = bills(200_000)) =>
    computeAllocation({ incomeCents: income, expenses, goals: [], balances: { ...d.balances, emergencyFundCents: ef }, settings: { ...d.settings, ...extra }, today })

  it('builds a starter emergency fund first (at least 60% of what is left)', () => {
    const a = alloc(150_000, 0) // bills ≈ $461.54/wk
    const left = 150_000 - a.bills
    expect(a.efStage).toBe('starter')
    expect(a.emergencyFund).toBeGreaterThanOrEqual(Math.round(left * 0.6))
    expect(total(a)).toBe(150_000)
  })
  it('invests at half the usual share until the fund is full, then the full share', () => {
    const building = alloc(150_000, 300_000) // past the starter ($2,000), below target ($6,000)
    const full = alloc(150_000, 600_000)
    expect(building.efStage).toBe('building')
    expect(full.efStage).toBe('funded')
    expect(full.emergencyFund).toBe(0)
    expect(building.investing).toBeLessThan(full.investing)
    const legacy = alloc(150_000, 300_000, { efPriority: false })
    expect(Math.abs(building.investing - Math.ceil(legacy.investing / 2))).toBeLessThanOrEqual(1) // half, never zero
    expect(total(building)).toBe(150_000)
  })
  it('never tops the fund past its target', () => {
    const a = alloc(10_000_000, 599_000)
    expect(a.emergencyFund).toBe(1_000)
  })
  it('can be turned off (legacy split)', () => {
    const a = alloc(150_000, 0, { efPriority: false })
    expect(a.emergencyFund).toBe(Math.round(((150_000 - a.bills) * 40) / 100))
  })
  it('tracks the sinking-fund share of irregular bills inside bills', () => {
    const ex: Expense[] = [...bills(200_000), { id: 'i', name: 'Car insurance', amountCents: 52_000, frequency: 'yearly', category: 'insurance', active: true, createdAt: 0, updatedAt: 0 }]
    const a = alloc(150_000, 0, {}, ex)
    expect(a.sinking).toBe(1_000) // $520/yr = $10/wk
    expect(a.sinking!).toBeLessThanOrEqual(a.bills)
    const short = alloc(10_000, 0, {}, ex)
    expect(short.sinking!).toBeLessThanOrEqual(short.bills)
  })
})

describe('goal pacing', () => {
  const g = (p: Partial<Goal>): Goal => ({ id: 'g', name: 'Trip', emoji: '✈️', targetCents: 120_000, savedCents: 20_000, priority: 2, status: 'active', createdAt: 0, ...p })
  const ci = (weekKey: string, cents: number) => ({ id: weekKey, weekKey, incomeCents: 0, createdAt: 0, allocation: { incomeCents: 0, bills: 0, goals: [{ goalId: 'g', name: 'Trip', emoji: '', cents, requiredCents: 0, behind: false }], goalsTotal: cents, emergencyFund: 0, savings: 0, investing: 0, shortfall: 0, why: {} as never } })
  it('is on track when the recent pace finishes before the date', async () => {
    const { goalPace } = await import('./budget')
    const p = goalPace(g({ targetDate: '2027-06-01' }), [ci('2026-11-30', 10_000), ci('2026-11-23', 10_000)], today)
    expect(p.status).toBe('on-track')
    expect(p.leftCents).toBe(100_000)
    expect(p.projectedDate! <= '2027-06-01').toBe(true)
  })
  it('is behind when the pace is too slow, and reports what is needed', async () => {
    const { goalPace } = await import('./budget')
    const p = goalPace(g({ targetDate: '2027-01-15' }), [ci('2026-11-30', 1_000)], today)
    expect(p.status).toBe('behind')
    expect(p.requiredWeeklyCents).toBeGreaterThan(1_000)
  })
  it('flags overdue, done, paused and new goals', async () => {
    const { goalPace } = await import('./budget')
    expect(goalPace(g({ targetDate: '2026-01-01' }), [], today).status).toBe('overdue')
    expect(goalPace(g({ savedCents: 120_000 }), [], today).status).toBe('done')
    expect(goalPace(g({ status: 'paused', targetDate: '2027-01-01' }), [], today).status).toBe('paused')
    expect(goalPace(g({ targetDate: '2027-01-01' }), [], today).status).toBe('not-started')
  })
})

describe('fund research model', () => {
  it('scores are bounded, explainable and favour low cost + breadth', async () => {
    const { scoreFund, rankSlice, annualizedVolPct, blendedExpenseRatio, whyOver } = await import('./market/research')
    const { ETFS, MODEL_MIX } = await import('./market/universe')
    for (const risk of ['conservative', 'balanced', 'growth'] as const) {
      for (const e of ETFS) {
        const s = scoreFund(e, risk)
        expect(s.total).toBeGreaterThanOrEqual(0)
        expect(s.total).toBeLessThanOrEqual(100)
        expect(s.reasons.length).toBe(4)
        expect(s.volSource).toBe('typical')
      }
      for (const slice of MODEL_MIX[risk]) {
        const r = rankSlice(slice, risk)
        expect(r.length).toBe(1 + slice.alternatives.length)
        for (let i = 1; i < r.length; i++) expect(r[i - 1].total).toBeGreaterThanOrEqual(r[i].total)
      }
    }
    // growth slice offers QQQM as an alternative, but a cheaper, broader fund should win
    const us = rankSlice(MODEL_MIX.growth[0], 'growth')
    expect(us[0].symbol).not.toBe('QQQM')
    expect(us[us.length - 1].symbol).toBe('QQQM')
    expect(whyOver(us[0], us[1])).toMatch(/^Chosen over/)
    // conservative profile penalizes a volatile growth fund more than growth profile does
    const q = ETFS.find((e) => e.symbol === 'QQQM')!
    expect(scoreFund(q, 'conservative').volatility).toBeLessThan(scoreFund(q, 'growth').volatility)
    // measured volatility replaces the typical figure
    const m = scoreFund(ETFS[0], 'balanced', 30)
    expect(m.volSource).toBe('measured')
    expect(m.volatility).toBeLessThan(100)
    // volatility math: a flat series is 0; too little data is null
    expect(annualizedVolPct(Array(100).fill(50))).toBe(0)
    expect(annualizedVolPct([1, 2, 3])).toBeNull()
    const r = rng(3)
    let p = 100
    const walk = Array.from({ length: 252 }, () => (p *= Math.exp((r() - 0.5) * 0.02 * Math.sqrt(12))))
    const v = annualizedVolPct(walk)!
    expect(v).toBeGreaterThan(10)
    expect(v).toBeLessThan(45)
    expect(blendedExpenseRatio([{ pct: 60, expenseRatio: 0.03 }, { pct: 40, expenseRatio: 0.08 }])).toBeCloseTo(0.05, 10)
  })
})

describe('fund research ties', () => {
  it('keeps the usual pick when scores and cost tie', async () => {
    const { rankSlice } = await import('./market/research')
    const { MODEL_MIX } = await import('./market/universe')
    for (const risk of ['conservative', 'balanced', 'growth'] as const) {
      const bonds = MODEL_MIX[risk].find((s) => s.role === 'bonds')!
      expect(rankSlice(bonds, risk)[0].symbol).toBe('BND')
    }
  })
  it('never measures bond funds (their score cannot change)', async () => {
    const { mixCandidates } = await import('./market/research')
    for (const risk of ['conservative', 'balanced', 'growth'] as const) expect(mixCandidates(risk)).not.toContain('BND')
    expect(mixCandidates('balanced').length).toBeLessThanOrEqual(7)
  })
})

describe('donut ring layout', () => {
  it('segments never overlap, keep tiny shares visible, and fill exactly one circle', async () => {
    const { ringSegments } = await import('../components/Donut')
    const r = rng(7)
    for (let n = 0; n < 2000; n++) {
      const vals = Array.from({ length: 5 }, () => (r() < 0.3 ? 0 : r() < 0.2 ? 1 : Math.floor(r() * 1e8)))
      const segs = ringSegments(vals)
      const nz = vals.filter((v) => v > 0).length
      expect(segs.length).toBe(nz)
      if (nz === 0) continue
      if (nz === 1) {
        expect(segs[0].a1 - segs[0].a0).toBeCloseTo(Math.PI * 2, 9)
        continue
      }
      for (let k = 0; k < segs.length; k++) {
        expect(segs[k].a1).toBeGreaterThan(segs[k].a0)
        expect(segs[k].a1 - segs[k].a0).toBeGreaterThanOrEqual(0.07 - 1e-9)
        if (k) expect(segs[k].a0).toBeGreaterThan(segs[k - 1].a1)
      }
      const used = segs.reduce((t, s) => t + (s.a1 - s.a0), 0) + 0.09 * segs.length
      expect(used).toBeCloseTo(Math.PI * 2, 9)
    }
  })
})
