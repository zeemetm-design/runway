import { describe, expect, it } from 'vitest'
import { addWeeks, missingWeeks, streak, weekKey, weeksBetween, weeksUntil } from './weeks'
import { toCents } from './money'
import { newSession, open, seal, WrongPinError } from './crypto'
import { applyCheckIn, defaultData, migrate, validateData } from './data'
import { splitByMix } from './market'
import type { CheckIn } from '../types'

describe('weeks', () => {
  it('finds the week start for Monday and Sunday starts', () => {
    const thu = new Date(2026, 11, 10)
    expect(weekKey(thu, 1)).toBe('2026-12-07')
    expect(weekKey(thu, 0)).toBe('2026-12-06')
    expect(weekKey(new Date(2026, 11, 13), 1)).toBe('2026-12-07') // Sunday belongs to the Monday week
  })
  it('adds weeks across month/year/DST boundaries', () => {
    expect(addWeeks('2026-12-28', 1)).toBe('2027-01-04')
    expect(addWeeks('2026-03-02', 1)).toBe('2026-03-09')
    expect(weeksBetween('2026-01-05', '2026-12-28')).toBe(51)
  })
  it('lists missing weeks newest first and respects skips', () => {
    const m = missingWeeks('2026-11-16', '2026-12-07', new Set(['2026-11-23']), new Set(['2026-11-16']))
    expect(m).toEqual(['2026-12-07', '2026-11-30'])
  })
  it('counts a streak', () => {
    const done = new Set(['2026-11-23', '2026-11-30'])
    expect(streak('2026-12-07', done)).toBe(2)
    expect(streak('2026-12-14', done)).toBe(0)
  })
  it('weeksUntil is at least 1', () => {
    expect(weeksUntil('2020-01-01', new Date(2026, 0, 1))).toBe(1)
    expect(weeksUntil('2026-01-15', new Date(2026, 0, 1))).toBe(2)
  })
})

describe('money', () => {
  it('parses user input to cents', () => {
    expect(toCents('1,234.56')).toBe(123456)
    expect(toCents('$80')).toBe(8000)
    expect(toCents('0.1')).toBe(10)
    expect(toCents('')).toBeNull()
    expect(toCents('1.2.3')).toBeNull()
  })
})

describe('crypto', () => {
  it('round-trips data and rejects a wrong PIN', async () => {
    const s = await newSession('1234', 1000)
    const vault = await seal(s, { hello: 'world' })
    expect(vault.ct).not.toContain('world')
    const { data } = await open<{ hello: string }>('1234', vault)
    expect(data.hello).toBe('world')
    await expect(open('9999', vault)).rejects.toBeInstanceOf(WrongPinError)
  })
})

describe('data', () => {
  it('migrates partial data and validates backups', () => {
    const m = migrate({ schemaVersion: 1, settings: { risk: 'growth' } })
    expect(m.settings.risk).toBe('growth')
    expect(m.settings.efPct).toBe(40)
    expect(validateData(defaultData())).toBeNull()
    expect(validateData({ foo: 1 })).not.toBeNull()
  })

  it('applies and reverses a check-in exactly', () => {
    const d = defaultData()
    d.goals = [{ id: 'g', name: 'Trip', emoji: '✈️', targetCents: 1000, savedCents: 900, priority: 1, status: 'active', createdAt: 0 }]
    const ci: CheckIn = {
      id: 'c',
      weekKey: '2026-12-07',
      incomeCents: 5000,
      createdAt: 0,
      allocation: {
        incomeCents: 5000,
        bills: 1000,
        goals: [{ goalId: 'g', name: 'Trip', emoji: '✈️', cents: 100, requiredCents: 0, behind: false }],
        goalsTotal: 100,
        emergencyFund: 1000,
        savings: 900,
        investing: 2000,
        shortfall: 0,
        why: { bills: '', goals: '', emergencyFund: '', savings: '', investing: '' },
      },
    }
    const applied = applyCheckIn(d, ci, 1)
    expect(applied.completed).toEqual(['g'])
    expect(applied.data.balances.investingPoolCents).toBe(2000)
    const reversed = applyCheckIn(applied.data, ci, -1).data
    expect(reversed.goals[0]).toMatchObject({ savedCents: 900, status: 'active' })
    expect(reversed.balances).toEqual(d.balances)
  })
})

describe('market', () => {
  it('splits an amount across the model mix exactly', () => {
    const parts = splitByMix(10_001, 'balanced')
    expect(parts.reduce((s, p) => s + p.cents, 0)).toBe(10_001)
    expect(parts.map((p) => p.slice.primary)).toEqual(['VTI', 'VXUS', 'BND'])
  })
})
