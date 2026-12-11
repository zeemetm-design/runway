export interface DebtInput {
  id: string
  name: string
  balanceCents: number
  aprPct: number
  minPaymentCents: number
}

export type Strategy = 'avalanche' | 'snowball'

export interface PayoffResult {
  feasible: boolean
  months: number
  totalInterestCents: number
  totalPaidCents: number
  /** month each debt is paid off (1-based) */
  payoffMonth: Record<string, number>
  order: string[]
  /** remaining total balance at the end of each month (index 0 = today) */
  balances: number[]
}

/**
 * Month-by-month payoff simulation. Interest accrues monthly at APR/12, every debt gets its
 * minimum, and the extra payment (plus minimums freed up by paid-off debts) goes to the
 * target debt: highest APR first (avalanche) or smallest balance first (snowball).
 */
export function payoffPlan(debts: DebtInput[], extraMonthlyCents: number, strategy: Strategy, maxMonths = 600): PayoffResult {
  const live = debts.filter((d) => d.balanceCents > 0).map((d) => ({ ...d, bal: d.balanceCents }))
  const order = [...live]
    .sort((a, b) => (strategy === 'avalanche' ? b.aprPct - a.aprPct || a.bal - b.bal : a.bal - b.bal || b.aprPct - a.aprPct))
    .map((d) => d.id)
  const budget = live.reduce((s, d) => s + d.minPaymentCents, 0) + Math.max(0, extraMonthlyCents)
  const payoffMonth: Record<string, number> = {}
  const balances = [live.reduce((s, d) => s + d.bal, 0)]
  let interestTotal = 0
  let paidTotal = 0
  let month = 0
  while (live.some((d) => d.bal > 0) && month < maxMonths) {
    month++
    // accrue interest
    for (const d of live) {
      if (d.bal <= 0) continue
      const i = (d.bal * d.aprPct) / 100 / 12
      d.bal += i
      interestTotal += i
    }
    let pool = budget
    // minimums
    for (const d of live) {
      if (d.bal <= 0) continue
      const pay = Math.min(d.minPaymentCents, d.bal, pool)
      d.bal -= pay
      pool -= pay
      paidTotal += pay
    }
    // extra to targets in order
    for (const id of order) {
      if (pool <= 0) break
      const d = live.find((x) => x.id === id)!
      if (d.bal <= 0) continue
      const pay = Math.min(pool, d.bal)
      d.bal -= pay
      pool -= pay
      paidTotal += pay
    }
    for (const d of live) {
      if (d.bal <= 0.5 && payoffMonth[d.id] === undefined) {
        d.bal = 0
        payoffMonth[d.id] = month
      }
    }
    balances.push(Math.round(live.reduce((s, d) => s + Math.max(0, d.bal), 0)))
  }
  const feasible = !live.some((d) => d.bal > 0)
  return {
    feasible,
    months: feasible ? month : maxMonths,
    totalInterestCents: Math.round(interestTotal),
    totalPaidCents: Math.round(paidTotal),
    payoffMonth,
    order,
    balances,
  }
}
