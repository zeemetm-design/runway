import type { AppData, CheckIn, Goal } from '../types'
import { weekKey } from './weeks'

export function defaultData(now = new Date()): AppData {
  return {
    schemaVersion: 1,
    onboardingComplete: false,
    startWeekKey: weekKey(now, 1),
    settings: {
      currency: 'USD',
      weekStartsOn: 1,
      autoLockMinutes: 1,
      efTargetMonths: 3,
      efPct: 40,
      goalsCapPct: 30,
      investPctOverride: null,
      risk: 'balanced',
      apiKey: '',
    },
    expenses: [],
    goals: [],
    checkIns: [],
    skippedWeeks: [],
    balances: { emergencyFundCents: 0, savingsCents: 0, investingPoolCents: 0, investedTotalCents: 0 },
    watchlist: [],
  }
}

/** Bring older saved data up to the current schema. Add a case per future schema version. */
export function migrate(raw: unknown): AppData {
  const base = defaultData()
  const d = (raw ?? {}) as Partial<AppData>
  return {
    ...base,
    ...d,
    settings: { ...base.settings, ...(d.settings ?? {}) },
    balances: { ...base.balances, ...(d.balances ?? {}) },
    schemaVersion: 1,
  }
}

/** Light structural check for imported plain-JSON backups. Returns an error message or null. */
export function validateData(x: unknown): string | null {
  if (!x || typeof x !== 'object') return 'Not a Runway backup.'
  const d = x as Record<string, unknown>
  if (d.schemaVersion !== 1) return 'Unknown backup version.'
  for (const k of ['expenses', 'goals', 'checkIns'] as const) {
    if (!Array.isArray(d[k])) return `Backup is missing “${k}”.`
  }
  if (!d.settings || typeof d.settings !== 'object') return 'Backup is missing settings.'
  const bad = (d.expenses as unknown[]).some((e) => {
    const r = e as Record<string, unknown>
    return typeof r.name !== 'string' || typeof r.amountCents !== 'number'
  })
  if (bad) return 'Backup has an invalid expense.'
  return null
}

/**
 * Apply (sign = 1) or reverse (sign = -1) a check-in's allocation to goals and balances.
 * Returns the new data plus the ids of goals that just got completed.
 */
export function applyCheckIn(data: AppData, ci: CheckIn, sign: 1 | -1): { data: AppData; completed: string[] } {
  const a = ci.allocation
  const completed: string[] = []
  const byGoal = new Map(a.goals.map((g) => [g.goalId, g.cents]))
  const goals: Goal[] = data.goals.map((g) => {
    const c = byGoal.get(g.id)
    if (!c) return g
    const savedCents = Math.max(0, g.savedCents + sign * c)
    let status = g.status
    if (sign === 1 && status === 'active' && savedCents >= g.targetCents) {
      status = 'completed'
      completed.push(g.id)
    }
    if (sign === -1 && status === 'completed' && savedCents < g.targetCents) status = 'active'
    return { ...g, savedCents, status }
  })
  const b = data.balances
  return {
    completed,
    data: {
      ...data,
      goals,
      balances: {
        ...b,
        emergencyFundCents: Math.max(0, b.emergencyFundCents + sign * a.emergencyFund),
        savingsCents: Math.max(0, b.savingsCents + sign * a.savings),
        investingPoolCents: Math.max(0, b.investingPoolCents + sign * a.investing),
      },
    },
  }
}
