import type { FilingStatus } from '../../types'
import { futureValue, toTodaysDollars } from './compound'

/**
 * IRS limits. Sources:
 *  2026: IRS IR-2025-111 (Nov 13, 2025) and Notice 2025-67
 *  2027: IRS IR-2026-136 (Nov 12, 2026)
 * Amounts in cents. Phase-out ranges use modified AGI (MAGI).
 */
export interface IraYearRules {
  year: number
  iraLimit: number
  catchUp50: number
  k401Limit: number
  phaseOut: Record<FilingStatus, [number, number]>
  source: { label: string; url: string }
}

export const IRA_RULES: Record<number, IraYearRules> = {
  2026: {
    year: 2026,
    iraLimit: 750_000,
    catchUp50: 110_000,
    k401Limit: 2_450_000,
    phaseOut: {
      single: [15_300_000, 16_800_000],
      hoh: [15_300_000, 16_800_000],
      mfj: [24_200_000, 25_200_000],
      mfs: [0, 1_000_000],
    },
    source: { label: 'IRS IR-2025-111', url: 'https://www.irs.gov/newsroom/401k-limit-increases-to-24500-for-2026-ira-limit-increases-to-7500' },
  },
  2027: {
    year: 2027,
    iraLimit: 750_000,
    catchUp50: 110_000,
    k401Limit: 2_550_000,
    phaseOut: {
      single: [15_800_000, 17_300_000],
      hoh: [15_800_000, 17_300_000],
      mfj: [25_000_000, 26_000_000],
      mfs: [0, 1_000_000],
    },
    source: { label: 'IRS IR-2026-136', url: 'https://www.irs.gov/newsroom/401k-limit-increases-to-25500-for-2027-ira-limit-remains-7500' },
  },
}

export const RULES_VERIFIED_ON = '2026-12-11'

export const FILING_LABEL: Record<FilingStatus, string> = {
  single: 'Single',
  hoh: 'Head of household',
  mfj: 'Married filing jointly',
  mfs: 'Married filing separately',
}

/** Tax years you can still contribute to on a date (prior year until the April filing deadline). */
export function openTaxYears(today: Date): number[] {
  const y = today.getFullYear()
  const beforeDeadline = today.getMonth() < 3 || (today.getMonth() === 3 && today.getDate() <= 15)
  const years = beforeDeadline ? [y - 1, y] : [y]
  return years.filter((t) => IRA_RULES[t])
}

export function defaultTaxYear(today: Date): number {
  const y = today.getFullYear()
  if (IRA_RULES[y]) return y
  const known = Object.keys(IRA_RULES).map(Number).sort((a, b) => b - a)
  return known[0]
}

export function ageAtYearEnd(birthYear: number | undefined, taxYear: number): number | null {
  return birthYear ? taxYear - birthYear : null
}

export interface RothEligibility {
  phase: 'full' | 'partial' | 'none'
  limitCents: number
  maxCents: number
  explanation: string
}

/**
 * Maximum Roth IRA contribution for a tax year, following the IRS Pub. 590-A worksheet:
 * reduce the limit proportionally across the phase-out range, round UP to the next $10,
 * and allow at least $200 if the result is above zero. Also capped at taxable compensation.
 */
export function rothEligibility(opts: {
  taxYear: number
  status: FilingStatus
  magiCents: number
  age: number | null
  earnedIncomeCents?: number
}): RothEligibility {
  const rules = IRA_RULES[opts.taxYear]
  if (!rules) throw new Error(`No IRA rules for ${opts.taxYear}`)
  const limit = rules.iraLimit + (opts.age !== null && opts.age >= 50 ? rules.catchUp50 : 0)
  const [lo, hi] = rules.phaseOut[opts.status]
  let max: number
  let phase: RothEligibility['phase']
  if (opts.magiCents <= lo && !(opts.status === 'mfs' && opts.magiCents > 0)) {
    max = limit
    phase = 'full'
  } else if (opts.magiCents >= hi) {
    max = 0
    phase = 'none'
  } else {
    const reduced = limit - (limit * (opts.magiCents - lo)) / (hi - lo)
    max = Math.ceil(reduced / 1000) * 1000 // round up to the next $10
    if (max > 0 && max < 20_000) max = 20_000 // $200 minimum
    max = Math.min(max, limit)
    phase = 'partial'
  }
  let explanation =
    phase === 'full'
      ? 'Your income is below the phase-out range, so you can contribute the full limit.'
      : phase === 'none'
        ? 'Your income is above the phase-out range, so direct Roth contributions aren’t allowed this year.'
        : 'Your income is inside the phase-out range, so your limit is reduced.'
  if (opts.earnedIncomeCents !== undefined && opts.earnedIncomeCents < max) {
    max = Math.max(0, opts.earnedIncomeCents)
    explanation += ' Contributions also can’t exceed your taxable compensation for the year.'
  }
  return { phase, limitCents: limit, maxCents: max, explanation }
}

export interface RetirementPoint {
  year: number
  age: number | null
  balanceCents: number
  contributedCents: number
  realBalanceCents: number
}

export function projectRetirement(opts: {
  balanceCents: number
  annualContributionCents: number
  returnPct: number
  inflationPct: number
  years: number
  startAge: number | null
}): RetirementPoint[] {
  const out: RetirementPoint[] = []
  const monthly = opts.annualContributionCents / 12
  for (let y = 0; y <= Math.max(0, Math.min(80, opts.years)); y++) {
    const bal = futureValue(opts.balanceCents, monthly, opts.returnPct, y * 12)
    out.push({
      year: y,
      age: opts.startAge !== null ? opts.startAge + y : null,
      balanceCents: Math.round(bal),
      contributedCents: Math.round(opts.balanceCents + opts.annualContributionCents * y),
      realBalanceCents: Math.round(toTodaysDollars(bal, opts.inflationPct, y)),
    })
  }
  return out
}

/**
 * Roth vs Traditional with the same out-of-pocket cost today.
 * Roth: you invest C after tax; withdrawals are tax-free.
 * Traditional: the deduction lets you invest C / (1 - t_now) for the same cost; withdrawals taxed at t_retire.
 */
export function rothVsTraditional(opts: {
  annualCostCents: number
  years: number
  returnPct: number
  currentTaxPct: number
  retireTaxPct: number
}): { rothCents: number; traditionalCents: number; better: 'roth' | 'traditional' | 'tie' } {
  const monthlyRoth = opts.annualCostCents / 12
  const grossUp = 1 / (1 - opts.currentTaxPct / 100)
  const roth = futureValue(0, monthlyRoth, opts.returnPct, opts.years * 12)
  const trad = futureValue(0, monthlyRoth * grossUp, opts.returnPct, opts.years * 12) * (1 - opts.retireTaxPct / 100)
  const diff = roth - trad
  return {
    rothCents: Math.round(roth),
    traditionalCents: Math.round(trad),
    better: Math.abs(diff) < 100 ? 'tie' : diff > 0 ? 'roth' : 'traditional',
  }
}
