/**
 * Compound-growth math. All money is in cents; rates are percentages (7 = 7%).
 * Conventions:
 *  - APY already includes compounding, so the monthly growth factor is (1 + APY)^(1/12).
 *  - Deposits are made at the end of each month (an "ordinary annuity").
 */

export function monthlyRateFromAnnual(annualPct: number): number {
  return Math.pow(1 + annualPct / 100, 1 / 12) - 1
}

/** Convert a nominal APR compounded n times per year into APY (both in %). */
export function apyFromApr(aprPct: number, periodsPerYear: number): number {
  if (periodsPerYear <= 0) return aprPct
  return (Math.pow(1 + aprPct / 100 / periodsPerYear, periodsPerYear) - 1) * 100
}

export interface GrowthPoint {
  month: number
  balanceCents: number
  contributedCents: number
  interestCents: number
}

/** Month-by-month projection. Point 0 is the starting balance. */
export function projectGrowth(opts: {
  initialCents: number
  monthlyDepositCents: number
  annualRatePct: number
  months: number
}): GrowthPoint[] {
  const r = monthlyRateFromAnnual(opts.annualRatePct)
  const months = Math.max(0, Math.min(1200, Math.round(opts.months)))
  let balance = opts.initialCents
  let contributed = opts.initialCents
  const out: GrowthPoint[] = [{ month: 0, balanceCents: Math.round(balance), contributedCents: contributed, interestCents: 0 }]
  for (let m = 1; m <= months; m++) {
    balance = balance * (1 + r) + opts.monthlyDepositCents
    contributed += opts.monthlyDepositCents
    out.push({
      month: m,
      balanceCents: Math.round(balance),
      contributedCents: contributed,
      interestCents: Math.round(balance) - contributed,
    })
  }
  return out
}

/** Closed-form future value, used to cross-check the simulation in tests. */
export function futureValue(initialCents: number, monthlyDepositCents: number, annualRatePct: number, months: number): number {
  const r = monthlyRateFromAnnual(annualRatePct)
  if (r === 0) return initialCents + monthlyDepositCents * months
  const g = Math.pow(1 + r, months)
  return initialCents * g + monthlyDepositCents * ((g - 1) / r)
}

/** Real (inflation-adjusted) return in % from nominal return and inflation. */
export function realReturnPct(nominalPct: number, inflationPct: number): number {
  return ((1 + nominalPct / 100) / (1 + inflationPct / 100) - 1) * 100
}

/** Value of future cents in today's money. */
export function toTodaysDollars(cents: number, inflationPct: number, years: number): number {
  return cents / Math.pow(1 + inflationPct / 100, years)
}

/** Keep one point per 12 months (plus the last) for charts. */
export function yearly<T extends { month: number }>(points: T[]): T[] {
  return points.filter((p, i) => p.month % 12 === 0 || i === points.length - 1)
}
