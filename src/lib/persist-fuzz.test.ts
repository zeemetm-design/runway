/**
 * Backup/import robustness: valid data must round-trip unchanged; corrupted data must load into safe values
 * that the engine can use without throwing.
 */
import { describe, expect, it } from 'vitest'
import { computeAllocation, goalPace } from './budget'
import { applyCheckIn, defaultData, migrate, migrateWithNotes, validateData } from './data'
import { MAX_CENTS } from './money'
import { fmt } from './money'
import type { AppData } from '../types'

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

function realistic(): AppData {
  let d = defaultData(new Date(2026, 0, 5))
  d = {
    ...d,
    onboardingComplete: true,
    settings: { ...d.settings, efPriority: true, risk: 'growth', currency: 'EUR' },
    expenses: [
      { id: 'e1', name: 'Rent', amountCents: 140000, frequency: 'monthly', category: 'housing', active: true, createdAt: 1, updatedAt: 2 },
      { id: 'e2', name: 'Car reg', amountCents: 52000, frequency: 'yearly', category: 'transport', active: true, createdAt: 1, updatedAt: 2 },
      { id: 'e3', name: 'Gym', amountCents: 4599, frequency: 'monthly', category: 'other', active: false, createdAt: 1, updatedAt: 2 },
    ],
    goals: [
      { id: 'g1', name: 'Japan', emoji: '🗾', targetCents: 300000, savedCents: 12345, targetDate: '2027-06-01', priority: 1, status: 'active', createdAt: 3 },
      { id: 'g2', name: 'Laptop', emoji: '💻', targetCents: 200000, savedCents: 200000, priority: 2, status: 'completed', createdAt: 4 },
    ],
    balances: { emergencyFundCents: 61234, savingsCents: 999, investingPoolCents: 3148, investedTotalCents: 100000, sinkingFundCents: 1000 },
    skippedWeeks: ['2026-01-12'],
    watchlist: ['AAPL', 'BRK.B'],
  }
  const a = computeAllocation({ incomeCents: 150000, expenses: d.expenses, goals: d.goals, balances: d.balances, settings: d.settings, today: new Date(2026, 0, 19) })
  return { ...d, checkIns: [{ id: 'c1', weekKey: '2026-01-19', incomeCents: 150000, note: 'x', allocation: a, createdAt: 5 }] }
}

/** JSON drops undefined; compare in JSON space like a real export/import does. */
const viaJson = (x: unknown) => JSON.parse(JSON.stringify(x))

describe('backup round trip', () => {
  it('valid data passes through unchanged (incl. sinking fund, safety-net setting)', () => {
    const d = realistic()
    const back = migrateWithNotes(viaJson(d))
    expect(back.notes).toEqual([])
    expect(viaJson(back.data)).toEqual(viaJson(d))
  })
  it('a v1 backup gains v2 sections and new defaults', () => {
    const d = viaJson(realistic())
    d.schemaVersion = 1
    delete d.portfolios
    delete d.netWorth
    delete d.settings.efPriority
    delete d.balances.sinkingFundCents
    expect(validateData(d)).toBeNull()
    const m = migrate(d)
    expect(m.schemaVersion).toBe(2)
    expect(m.portfolios).toEqual([])
    expect(m.settings.efPriority).toBe(true)
    expect(m.balances.sinkingFundCents).toBe(0)
    expect(m.expenses).toHaveLength(3)
  })
  it('repairs specific bad fields with notes', () => {
    const d = viaJson(realistic())
    d.settings.currency = 'XYZ1'
    d.expenses.push({ id: 'e1', name: 'Dup id', amountCents: '1250', frequency: 'fortnightly' })
    d.expenses.push({ id: 'e9', name: 'Neg', amountCents: -5 })
    d.goals.push({ id: 'g9', name: 'No target', targetCents: 0 })
    d.checkIns.push({ ...d.checkIns[0], id: 'c2', createdAt: 1 })
    d.checkIns.push({ weekKey: 'not-a-date', allocation: {} })
    d.balances.emergencyFundCents = 'NaN'
    d.settings.efPct = 900
    const { data, notes } = migrateWithNotes(d)
    expect(data.settings.currency).toBe('USD')
    expect(data.expenses.map((e) => e.name)).toEqual(['Rent', 'Car reg', 'Gym', 'Dup id'])
    expect(new Set(data.expenses.map((e) => e.id)).size).toBe(4)
    expect(data.expenses[3]).toMatchObject({ amountCents: 1250, frequency: 'monthly', category: 'other' })
    expect(data.goals).toHaveLength(2)
    expect(data.checkIns).toHaveLength(1)
    expect(data.checkIns[0].id).toBe('c1')
    expect(data.balances.emergencyFundCents).toBe(0)
    expect(data.settings.efPct).toBe(100)
    expect(notes.length).toBeGreaterThanOrEqual(4)
  })
})

const JUNK: unknown[] = [null, undefined, '', 'abc', '12.5', -1, -0.5, 0.5, 1e30, NaN, Infinity, true, {}, [], [1], { a: 1 }, '2026-13-45', 'NaN']

function mutate(x: unknown, r: () => number, depth = 0): unknown {
  if (r() < 0.04) return JUNK[Math.floor(r() * JUNK.length)]
  if (Array.isArray(x)) {
    const arr = x.map((v) => mutate(v, r, depth + 1))
    if (r() < 0.05) arr.push(JUNK[Math.floor(r() * JUNK.length)])
    return arr
  }
  if (x && typeof x === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(x)) {
      if (r() < 0.03) continue
      o[k] = mutate(v, r, depth + 1)
    }
    return o
  }
  return x
}

describe('import fuzz (3,000 corrupted backups)', () => {
  it('always loads into safe values the engine can use', () => {
    const r = rng(2026)
    const src = viaJson(realistic())
    for (let i = 0; i < 3000; i++) {
      const bad = mutate(src, r)
      const { data: d } = migrateWithNotes(bad)
      const cents = [
        ...Object.values(d.balances),
        ...d.expenses.map((e) => e.amountCents),
        ...d.goals.flatMap((g) => [g.targetCents, g.savedCents]),
        ...d.checkIns.flatMap((c) => [c.incomeCents, c.allocation.bills, c.allocation.emergencyFund, c.allocation.savings, c.allocation.investing, c.allocation.goalsTotal]),
      ]
      for (const c of cents) {
        expect(Number.isInteger(c)).toBe(true)
        expect(c).toBeGreaterThanOrEqual(0)
        expect(c).toBeLessThanOrEqual(MAX_CENTS * 10)
      }
      expect(Array.isArray(d.portfolios) && Array.isArray(d.netWorth.items)).toBe(true)
      expect(() => fmt(12345, d.settings.currency)).not.toThrow()
      const today = new Date(2026, 1, 2)
      const a = computeAllocation({ incomeCents: 150000, expenses: d.expenses, goals: d.goals, balances: d.balances, settings: d.settings, today })
      expect(a.bills + a.goalsTotal + a.emergencyFund + a.savings + a.investing).toBe(150000)
      for (const g of d.goals) expect(() => goalPace(g, d.checkIns, today)).not.toThrow()
      for (const c of d.checkIns) expect(() => applyCheckIn(d, c, -1)).not.toThrow()
      expect(new Set(d.checkIns.map((c) => c.weekKey)).size).toBe(d.checkIns.length)
    }
  })
})

describe('week start change', () => {
  it('keeps a checked-in week checked in after switching Monday→Sunday→Monday', async () => {
    const { changeWeekStart } = await import('./data')
    const { weekKey } = await import('./weeks')
    const sat = new Date(2026, 11, 12)
    let d = realistic()
    const k = weekKey(sat, 1)
    d = { ...d, checkIns: [{ ...d.checkIns[0], weekKey: k }], skippedWeeks: ['2026-11-30'], startWeekKey: '2026-11-02' }
    const sun = changeWeekStart(d, 0)
    expect(sun.checkIns[0].weekKey).toBe(weekKey(sat, 0))
    expect(sun.skippedWeeks).toEqual(['2026-11-29'])
    expect(sun.startWeekKey).toBe('2026-11-01')
    const mon = changeWeekStart(sun, 1)
    expect(viaJson(mon)).toEqual(viaJson(d))
    // every day of the week maps to the re-keyed week
    for (let i = 0; i < 6; i++) {
      const day = new Date(2026, 11, 7 + i) // Mon..Sat
      expect(weekKey(day, 0)).toBe(i === 6 ? '2026-12-13' : '2026-12-06')
    }
  })
})
