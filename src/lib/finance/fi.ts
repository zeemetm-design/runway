import { monthlyRateFromAnnual, realReturnPct } from './compound'

/** Amount needed to cover annual expenses at a given safe withdrawal rate (%). */
export function fiNumber(annualExpensesCents: number, withdrawalRatePct: number): number {
  if (withdrawalRatePct <= 0) return Infinity
  return Math.round(annualExpensesCents / (withdrawalRatePct / 100))
}

export interface FiResult {
  fiNumberCents: number
  /** months until invested assets reach the FI number; null if not reached within 100 years */
  months: number | null
  /** yearly points in today's dollars (real terms) */
  series: { year: number; investedCents: number; targetCents: number }[]
  progressPct: number
  realReturnPct: number
}

/**
 * Years to financial independence, simulated monthly in real (inflation-adjusted) terms,
 * so savings and expenses stay in today's dollars.
 */
export function yearsToFi(opts: {
  investedCents: number
  annualSavingsCents: number
  annualExpensesCents: number
  expectedReturnPct: number
  inflationPct: number
  withdrawalRatePct: number
}): FiResult {
  const target = fiNumber(opts.annualExpensesCents, opts.withdrawalRatePct)
  const real = realReturnPct(opts.expectedReturnPct, opts.inflationPct)
  const r = monthlyRateFromAnnual(real)
  const monthly = opts.annualSavingsCents / 12
  let bal = opts.investedCents
  const series = [{ year: 0, investedCents: Math.round(bal), targetCents: target }]
  let months: number | null = bal >= target ? 0 : null
  for (let m = 1; m <= 1200; m++) {
    bal = bal * (1 + r) + monthly
    if (months === null && bal >= target) months = m
    if (m % 12 === 0) series.push({ year: m / 12, investedCents: Math.round(bal), targetCents: target })
    if (months !== null && m >= Math.max(months + 24, 120)) break
  }
  return {
    fiNumberCents: target,
    months,
    series,
    progressPct: target > 0 && Number.isFinite(target) ? Math.min(100, (opts.investedCents / target) * 100) : 0,
    realReturnPct: real,
  }
}

/** Invested amount needed today so that, with no new contributions, you reach the FI number in `years`. */
export function coastFiNumber(fiNumberCents: number, realReturn: number, years: number): number {
  return Math.round(fiNumberCents / Math.pow(1 + realReturn / 100, Math.max(0, years)))
}

/** The classic "savings rate → years to FI" table, starting from zero. */
export function savingsRateTable(realReturn = 5, withdrawalRatePct = 4): { ratePct: number; years: number | null }[] {
  const rates = [10, 15, 20, 25, 30, 40, 50, 60, 70]
  return rates.map((s) => {
    const income = 100_000_00
    const res = yearsToFi({
      investedCents: 0,
      annualSavingsCents: income * (s / 100),
      annualExpensesCents: income * (1 - s / 100),
      expectedReturnPct: realReturn,
      inflationPct: 0,
      withdrawalRatePct,
    })
    return { ratePct: s, years: res.months === null ? null : Math.round((res.months / 12) * 10) / 10 }
  })
}
