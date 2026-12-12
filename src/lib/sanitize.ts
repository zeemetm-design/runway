/**
 * Field-level repair for data that came from outside the running app (an imported backup, or a vault written by an
 * older version). Anything malformed is coerced to a safe value or dropped, so one bad field can't crash a screen or
 * skew every total. Valid data passes through unchanged.
 */
import type { AppData, Category, CheckIn, Expense, Frequency, Goal, Risk } from '../types'
import { MAX_CENTS } from './money'

const FREQS: Frequency[] = ['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']
const CATS: Category[] = ['housing', 'insurance', 'food', 'transport', 'utilities', 'subscriptions', 'debt', 'other']
const RISKS: Risk[] = ['conservative', 'balanced', 'growth']
const WEEK_KEY = /^\d{4}-\d{2}-\d{2}$/

export interface Repair {
  data: AppData
  /** human-readable notes on what was fixed or dropped */
  notes: string[]
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const str = (x: unknown, def = '', max = 200) => (typeof x === 'string' ? x.slice(0, max) : typeof x === 'number' && Number.isFinite(x) ? String(x) : def)
const toNum = (x: unknown) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN)

/** Non-negative whole cents within the app's limit, or `def` when the value isn't a usable number. */
export function cleanCents(x: unknown, def = 0): number {
  const n = toNum(x)
  if (!Number.isFinite(n)) return def
  return Math.min(MAX_CENTS, Math.max(0, Math.round(n)))
}

function clampNum(x: unknown, min: number, max: number, def: number): number {
  const n = toNum(x)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}

function validCurrency(c: unknown): string {
  if (typeof c !== 'string' || !/^[A-Za-z]{3}$/.test(c)) return 'USD'
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: c.toUpperCase() })
    return c.toUpperCase()
  } catch {
    return 'USD'
  }
}

function validDateKey(x: unknown): string | undefined {
  if (typeof x !== 'string' || !WEEK_KEY.test(x)) return undefined
  const t = Date.parse(x + 'T00:00:00Z')
  return Number.isFinite(t) ? x : undefined
}

let idSeq = 0
const newId = () => `fix-${Date.now().toString(36)}-${(idSeq++).toString(36)}`

export function repairData(d: AppData, base: AppData): Repair {
  const notes: string[] = []
  const now = Date.now()

  // settings
  const s = isObj(d.settings) ? d.settings : base.settings
  const settings = {
    ...s,
    currency: validCurrency(s.currency),
    weekStartsOn: (s.weekStartsOn === 0 ? 0 : 1) as 0 | 1,
    autoLockMinutes: clampNum(s.autoLockMinutes, 0, 60, base.settings.autoLockMinutes),
    efTargetMonths: Math.round(clampNum(s.efTargetMonths, 0, 12, base.settings.efTargetMonths)),
    efPct: Math.round(clampNum(s.efPct, 0, 100, base.settings.efPct)),
    efPriority: typeof s.efPriority === 'boolean' ? s.efPriority : base.settings.efPriority,
    goalsCapPct: Math.round(clampNum(s.goalsCapPct, 0, 100, base.settings.goalsCapPct)),
    investPctOverride: s.investPctOverride === null || s.investPctOverride === undefined ? null : Math.round(clampNum(s.investPctOverride, 0, 100, 0)),
    risk: RISKS.includes(s.risk) ? s.risk : base.settings.risk,
    apiKey: str(s.apiKey),
    twelveDataKey: str(s.twelveDataKey),
    coingeckoKey: str(s.coingeckoKey),
    ai: {
      ...base.settings.ai,
      ...(isObj(s.ai) ? s.ai : {}),
      anthropicKey: str(isObj(s.ai) ? s.ai.anthropicKey : ''),
      model: str(isObj(s.ai) ? s.ai.model : '', base.settings.ai.model) || base.settings.ai.model,
      shareAppData: isObj(s.ai) && s.ai.shareAppData === true,
      webSearch: !isObj(s.ai) || s.ai.webSearch !== false,
    },
  }
  if (settings.currency !== s.currency) notes.push(`Unknown currency “${String(s.currency)}” replaced with USD.`)

  // expenses
  const seen = new Set<string>()
  const uniqueId = (id: unknown) => {
    let v = str(id, '', 80)
    if (!v || seen.has(v)) v = newId()
    seen.add(v)
    return v
  }
  let droppedExp = 0
  const expenses: Expense[] = []
  for (const e of Array.isArray(d.expenses) ? d.expenses : []) {
    if (!isObj(e) || !Number.isFinite(toNum(e.amountCents)) || toNum(e.amountCents) < 0) {
      droppedExp++
      continue
    }
    expenses.push({
      id: uniqueId(e.id),
      name: str(e.name, 'Expense', 80).trim() || 'Expense',
      amountCents: cleanCents(e.amountCents),
      frequency: FREQS.includes(e.frequency as Frequency) ? (e.frequency as Frequency) : 'monthly',
      category: CATS.includes(e.category as Category) ? (e.category as Category) : 'other',
      active: e.active !== false,
      createdAt: Number.isFinite(toNum(e.createdAt)) ? toNum(e.createdAt) : now,
      updatedAt: Number.isFinite(toNum(e.updatedAt)) ? toNum(e.updatedAt) : now,
    })
  }
  if (droppedExp) notes.push(`${droppedExp} expense${droppedExp > 1 ? 's' : ''} with an invalid amount skipped.`)

  // goals
  let droppedGoals = 0
  const goals: Goal[] = []
  for (const g of Array.isArray(d.goals) ? d.goals : []) {
    if (!isObj(g) || !(cleanCents(g.targetCents) > 0)) {
      droppedGoals++
      continue
    }
    const targetCents = cleanCents(g.targetCents)
    const savedCents = cleanCents(g.savedCents)
    const p = Math.round(toNum(g.priority))
    const status = g.status === 'paused' || g.status === 'completed' ? g.status : 'active'
    goals.push({
      id: uniqueId(g.id),
      name: str(g.name, 'Goal', 80).trim() || 'Goal',
      emoji: str(g.emoji, '🎯', 16) || '🎯',
      targetCents,
      savedCents,
      targetDate: validDateKey(g.targetDate),
      priority: (p === 1 || p === 2 || p === 3 ? p : 2) as 1 | 2 | 3,
      status: status === 'completed' && savedCents < targetCents ? 'active' : status,
      createdAt: Number.isFinite(toNum(g.createdAt)) ? toNum(g.createdAt) : now,
    })
  }
  if (droppedGoals) notes.push(`${droppedGoals} goal${droppedGoals > 1 ? 's' : ''} without a valid target skipped.`)

  // check-ins: keep one per week, with a well-formed allocation
  let droppedCi = 0
  const byWeek = new Map<string, CheckIn>()
  for (const c of Array.isArray(d.checkIns) ? d.checkIns : []) {
    const wk = isObj(c) ? validDateKey(c.weekKey) : undefined
    const a = isObj(c) && isObj(c.allocation) ? c.allocation : null
    if (!wk || !a || !Number.isFinite(toNum(c.incomeCents))) {
      droppedCi++
      continue
    }
    const gl = (Array.isArray(a.goals) ? a.goals : []).filter(isObj).map((x) => ({
      goalId: str(x.goalId, '', 80),
      name: str(x.name, 'Goal', 80),
      emoji: str(x.emoji, '🎯', 16),
      cents: cleanCents(x.cents),
      requiredCents: cleanCents(x.requiredCents),
      behind: x.behind === true,
    }))
    const why: Record<string, unknown> = isObj(a.why) ? a.why : {}
    const ci: CheckIn = {
      id: str(c.id, '', 80) || newId(),
      weekKey: wk,
      incomeCents: cleanCents(c.incomeCents),
      note: typeof c.note === 'string' ? c.note.slice(0, 200) : undefined,
      allocation: {
        ...(a as object),
        incomeCents: cleanCents(a.incomeCents ?? c.incomeCents),
        bills: cleanCents(a.bills),
        goals: gl,
        goalsTotal: gl.reduce((t, x) => t + x.cents, 0),
        emergencyFund: cleanCents(a.emergencyFund),
        savings: cleanCents(a.savings),
        investing: cleanCents(a.investing),
        sinking: a.sinking === undefined ? undefined : cleanCents(a.sinking),
        shortfall: cleanCents(a.shortfall),
        why: { bills: str(why.bills, '', 2000), goals: str(why.goals, '', 2000), emergencyFund: str(why.emergencyFund, '', 2000), savings: str(why.savings, '', 2000), investing: str(why.investing, '', 2000) },
      } as CheckIn['allocation'],
      createdAt: Number.isFinite(toNum(c.createdAt)) ? toNum(c.createdAt) : now,
    }
    const prev = byWeek.get(wk)
    if (prev) droppedCi++
    if (!prev || ci.createdAt >= prev.createdAt) byWeek.set(wk, ci)
  }
  if (droppedCi) notes.push(`${droppedCi} malformed or duplicate check-in${droppedCi > 1 ? 's' : ''} skipped.`)
  const checkIns = [...byWeek.values()].sort((a, b) => a.weekKey.localeCompare(b.weekKey))

  const b: Record<string, unknown> = isObj(d.balances) ? d.balances : {}
  const balances = {
    emergencyFundCents: cleanCents(b.emergencyFundCents),
    savingsCents: cleanCents(b.savingsCents),
    investingPoolCents: cleanCents(b.investingPoolCents),
    investedTotalCents: cleanCents(b.investedTotalCents),
    sinkingFundCents: cleanCents(b.sinkingFundCents),
  }

  // portfolios and net worth: drop non-objects, coerce numbers (detailed shape is kept for the screens' own checks)
  const portfolios = (Array.isArray(d.portfolios) ? d.portfolios : []).filter(isObj).map((p) => ({
    ...p,
    id: str(p.id, '', 80) || newId(),
    name: str(p.name, 'Portfolio', 80) || 'Portfolio',
    simulated: p.simulated === true,
    targets: isObj(p.targets) ? p.targets : {},
    history: (Array.isArray(p.history) ? p.history : []).filter((h) => isObj(h) && validDateKey(h.date)).map((h) => ({ date: h.date, valueCents: cleanCents(h.valueCents), costCents: cleanCents(h.costCents) })),
    holdings: (Array.isArray(p.holdings) ? p.holdings : []).filter((h) => isObj(h) && typeof h.symbol === 'string' && h.symbol.trim()).map((h) => ({
      ...h,
      id: str(h.id, '', 80) || newId(),
      quantity: Math.max(0, Number.isFinite(toNum(h.quantity)) ? toNum(h.quantity) : 0),
      costBasisCents: cleanCents(h.costBasisCents),
      manualPriceCents: h.manualPriceCents === undefined ? undefined : cleanCents(h.manualPriceCents),
      priceSource: h.priceSource === 'crypto' || h.priceSource === 'manual' ? h.priceSource : 'market',
    })),
  })) as AppData['portfolios']
  const nw: Record<string, unknown> = isObj(d.netWorth) ? d.netWorth : {}
  const netWorth = {
    items: (Array.isArray(nw.items) ? nw.items : []).filter(isObj).map((i) => ({
      ...i,
      id: str(i.id, '', 80) || newId(),
      name: str(i.name, 'Account', 80) || 'Account',
      kind: i.kind === 'liability' ? 'liability' : 'asset',
      balanceCents: cleanCents(i.balanceCents),
      ratePct: i.ratePct === undefined ? undefined : clampNum(i.ratePct, 0, 100, 0),
      minPaymentCents: i.minPaymentCents === undefined ? undefined : cleanCents(i.minPaymentCents),
    })),
    snapshots: (Array.isArray(nw.snapshots) ? nw.snapshots : []).filter((x) => isObj(x) && validDateKey(x.date)).map((x) => ({ date: x.date, assetsCents: cleanCents(x.assetsCents), liabilitiesCents: cleanCents(x.liabilitiesCents) })),
  } as AppData['netWorth']

  return {
    notes,
    data: {
      ...d,
      portfolios,
      netWorth,
      onboardingComplete: d.onboardingComplete === true,
      onboardingStep: Number.isInteger(d.onboardingStep) ? Math.min(10, Math.max(0, d.onboardingStep as number)) : undefined,
      startWeekKey: validDateKey(d.startWeekKey) ?? checkIns[0]?.weekKey ?? base.startWeekKey,
      settings,
      expenses,
      goals,
      checkIns,
      skippedWeeks: [...new Set((Array.isArray(d.skippedWeeks) ? d.skippedWeeks : []).map(validDateKey).filter((x): x is string => !!x))],
      balances,
      watchlist: [...new Set((Array.isArray(d.watchlist) ? d.watchlist : []).filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9.\-^:]{1,20}$/.test(x)))],
    },
  }
}
