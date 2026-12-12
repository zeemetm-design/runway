import type { AppData, CheckIn, Goal } from '../types'
import { rekeyWeek, weekKey } from './weeks'
import { repairData } from './sanitize'

export const DEFAULT_AI_MODEL = 'claude-opus-5-5'

export function defaultData(now = new Date()): AppData {
  return {
    schemaVersion: 2,
    onboardingComplete: false,
    startWeekKey: weekKey(now, 1),
    settings: {
      currency: 'USD',
      weekStartsOn: 1,
      autoLockMinutes: 1,
      efTargetMonths: 3,
      efPct: 40,
      efPriority: true,
      goalsCapPct: 30,
      investPctOverride: null,
      risk: 'balanced',
      apiKey: '',
      twelveDataKey: '',
      coingeckoKey: '',
      ai: { anthropicKey: '', model: DEFAULT_AI_MODEL, shareAppData: false, webSearch: true },
    },
    expenses: [],
    goals: [],
    checkIns: [],
    skippedWeeks: [],
    balances: { emergencyFundCents: 0, savingsCents: 0, investingPoolCents: 0, investedTotalCents: 0, sinkingFundCents: 0 },
    watchlist: [],
    portfolios: [],
    netWorth: { items: [], snapshots: [] },
    retirement: {
      profile: {
        filingStatus: 'single',
        rothBalanceCents: 0,
        expectedReturnPct: 7,
        inflationPct: 3,
        retireAge: 60,
        annualContributionCents: 0,
        currentTaxRatePct: 12,
        retireTaxRatePct: 12,
      },
      contributions: [],
    },
    fi: { withdrawalRatePct: 4, expectedReturnPct: 7, inflationPct: 3 },
    milestones: { custom: [], achieved: {} },
    chat: null,
  }
}

/** Bring older saved data up to the current schema. Add a case per future schema version. */
export function migrate(raw: unknown): AppData {
  return migrateWithNotes(raw).data
}

/** migrate() plus a list of anything that had to be repaired (shown after an import). */
export function migrateWithNotes(raw: unknown): { data: AppData; notes: string[] } {
  const base = defaultData()
  const merged = mergeSchema(raw, base)
  return repairData(merged, base)
}

function mergeSchema(raw: unknown, base: AppData): AppData {
  const d = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Partial<AppData>
  const settings = { ...base.settings, ...(d.settings ?? {}) }
  settings.ai = { ...base.settings.ai, ...(d.settings?.ai ?? {}) }
  return {
    ...base,
    ...d,
    settings,
    balances: { ...base.balances, ...(d.balances ?? {}) },
    // v1 -> v2: new sections start empty; every v1 field above is kept as-is
    portfolios: Array.isArray(d.portfolios) ? d.portfolios : [],
    netWorth: {
      items: Array.isArray(d.netWorth?.items) ? d.netWorth.items : [],
      snapshots: Array.isArray(d.netWorth?.snapshots) ? d.netWorth.snapshots : [],
    },
    retirement: {
      profile: { ...base.retirement.profile, ...(d.retirement?.profile ?? {}) },
      contributions: Array.isArray(d.retirement?.contributions) ? d.retirement.contributions : [],
    },
    fi: { ...base.fi, ...(d.fi ?? {}) },
    milestones: {
      custom: Array.isArray(d.milestones?.custom) ? d.milestones.custom : [],
      achieved: d.milestones?.achieved ?? {},
    },
    chat: d.chat ?? null,
    schemaVersion: 2,
  }
}

/** Change the week start day, re-keying past weeks so a week that's already checked in isn't asked for again. */
export function changeWeekStart(d: AppData, to: 0 | 1): AppData {
  const from = d.settings.weekStartsOn
  if (from === to) return d
  const rk = (k: string) => rekeyWeek(k, from, to)
  return {
    ...d,
    settings: { ...d.settings, weekStartsOn: to },
    startWeekKey: rk(d.startWeekKey),
    checkIns: d.checkIns.map((c) => ({ ...c, weekKey: rk(c.weekKey) })),
    skippedWeeks: d.skippedWeeks.map(rk),
  }
}

/** Light structural check for imported plain-JSON backups. Returns an error message or null. */
export function validateData(x: unknown): string | null {
  if (!x || typeof x !== 'object') return 'Not a Runway backup.'
  const d = x as Record<string, unknown>
  if (d.schemaVersion !== 1 && d.schemaVersion !== 2) return 'Unknown backup version.'
  for (const k of ['expenses', 'goals', 'checkIns'] as const) {
    if (!Array.isArray(d[k])) return `Backup is missing “${k}”.`
  }
  if (!d.settings || typeof d.settings !== 'object') return 'Backup is missing settings.'
  // Individual bad entries don't reject the whole backup: migrateWithNotes() repairs or skips them and says so.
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
        sinkingFundCents: Math.max(0, (b.sinkingFundCents ?? 0) + sign * (a.sinking ?? 0)),
        investingPoolCents: Math.max(0, b.investingPoolCents + sign * a.investing),
      },
    },
  }
}
