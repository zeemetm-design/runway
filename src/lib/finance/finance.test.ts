import { describe, expect, it } from 'vitest'
import { apyFromApr, futureValue, projectGrowth, realReturnPct, toTodaysDollars } from './compound'
import { IRA_RULES, openTaxYears, projectRetirement, rothEligibility, rothVsTraditional } from './retirement'
import { coastFiNumber, fiNumber, savingsRateTable, yearsToFi } from './fi'
import { payoffPlan } from './debt'
import { allocationBy, driftVsTargets, feeDrag, riskProfile, summarize, upsertSnapshot, valueHolding, weightedExpenseRatio, ASSET_CLASS_LABEL, seriesReturnPct } from './portfolio'
import { changeSince, netWorthTotals, recordNetWorth } from './networth'
import { milestones, overview } from './overview'
import { defaultData, migrate } from '../data'
import type { Holding, Portfolio } from '../../types'

describe('compound growth', () => {
  it('applies APY exactly over a year', () => {
    const pts = projectGrowth({ initialCents: 1_000_000, monthlyDepositCents: 0, annualRatePct: 4, months: 12 })
    expect(pts[12].balanceCents).toBe(1_040_000)
    expect(pts[12].interestCents).toBe(40_000)
  })
  it('matches the closed-form future value with deposits', () => {
    const pts = projectGrowth({ initialCents: 500_000, monthlyDepositCents: 20_000, annualRatePct: 4.5, months: 60 })
    expect(Math.abs(pts[60].balanceCents - futureValue(500_000, 20_000, 4.5, 60))).toBeLessThanOrEqual(1)
    expect(pts[60].contributedCents).toBe(500_000 + 20_000 * 60)
  })
  it('handles a zero rate', () => {
    expect(futureValue(0, 10_000, 0, 12)).toBe(120_000)
  })
  it('converts APR to APY and nominal to real', () => {
    expect(apyFromApr(4, 12)).toBeCloseTo(4.0742, 3)
    expect(apyFromApr(5, 365)).toBeCloseTo(5.1267, 3)
    expect(realReturnPct(7, 3)).toBeCloseTo(3.8835, 3)
    expect(toTodaysDollars(103, 3, 1)).toBeCloseTo(100, 6)
  })
})

describe('Roth IRA rules (IRS worksheet)', () => {
  it('has the published limits', () => {
    expect(IRA_RULES[2026].iraLimit).toBe(750_000)
    expect(IRA_RULES[2026].catchUp50).toBe(110_000)
    expect(IRA_RULES[2026].phaseOut.single).toEqual([15_300_000, 16_800_000])
    expect(IRA_RULES[2027].phaseOut.mfj).toEqual([25_000_000, 26_000_000])
  })
  it('allows the full limit below the range, with catch-up at 50+', () => {
    expect(rothEligibility({ taxYear: 2026, status: 'single', magiCents: 15_000_000, age: 30 }).maxCents).toBe(750_000)
    expect(rothEligibility({ taxYear: 2026, status: 'single', magiCents: 5_000_000, age: 55 }).maxCents).toBe(860_000)
  })
  it('reduces proportionally inside the range and rounds up to $10', () => {
    const r = rothEligibility({ taxYear: 2026, status: 'single', magiCents: 16_000_000, age: 30 })
    expect(r.phase).toBe('partial')
    expect(r.maxCents).toBe(400_000)
    // 7,500 × 1,234/15,000 = 616.97 reduction → 6,883.03 → round up → 6,890
    expect(rothEligibility({ taxYear: 2026, status: 'single', magiCents: 15_423_400, age: 30 }).maxCents).toBe(689_000)
  })
  it('applies the $200 minimum near the top of the range', () => {
    expect(rothEligibility({ taxYear: 2026, status: 'single', magiCents: 16_790_000, age: 30 }).maxCents).toBe(20_000)
  })
  it('allows nothing at or above the top', () => {
    expect(rothEligibility({ taxYear: 2026, status: 'single', magiCents: 16_800_000, age: 30 }).phase).toBe('none')
    expect(rothEligibility({ taxYear: 2027, status: 'mfj', magiCents: 30_000_000, age: 30 }).maxCents).toBe(0)
  })
  it('handles joint and separate filers', () => {
    expect(rothEligibility({ taxYear: 2027, status: 'mfj', magiCents: 25_500_000, age: 30 }).maxCents).toBe(375_000)
    expect(rothEligibility({ taxYear: 2026, status: 'mfs', magiCents: 500_000, age: 30 }).maxCents).toBe(375_000)
    expect(rothEligibility({ taxYear: 2026, status: 'mfs', magiCents: 0, age: 30 }).maxCents).toBe(750_000)
  })
  it('caps at taxable compensation', () => {
    expect(rothEligibility({ taxYear: 2026, status: 'single', magiCents: 300_000, age: 20, earnedIncomeCents: 300_000 }).maxCents).toBe(300_000)
  })
  it('knows which tax years are open', () => {
    expect(openTaxYears(new Date(2027, 2, 1))).toEqual([2026, 2027])
    expect(openTaxYears(new Date(2026, 11, 11))).toEqual([2026])
  })
})

describe('retirement projections', () => {
  it('projects balances and real values', () => {
    const pts = projectRetirement({ balanceCents: 0, annualContributionCents: 750_000, returnPct: 7, inflationPct: 3, years: 30, startAge: 30 })
    expect(pts).toHaveLength(31)
    expect(pts[30].age).toBe(60)
    expect(pts[30].contributedCents).toBe(750_000 * 30)
    // ~$7.5k/yr for 30 yrs at 7% ≈ $730k nominal (monthly deposits)
    expect(pts[30].balanceCents / 100).toBeGreaterThan(700_000)
    expect(pts[30].balanceCents / 100).toBeLessThan(760_000)
    expect(pts[30].realBalanceCents).toBeLessThan(pts[30].balanceCents)
  })
  it('compares Roth and Traditional correctly', () => {
    const tie = rothVsTraditional({ annualCostCents: 600_000, years: 30, returnPct: 7, currentTaxPct: 22, retireTaxPct: 22 })
    expect(tie.better).toBe('tie')
    expect(rothVsTraditional({ annualCostCents: 600_000, years: 30, returnPct: 7, currentTaxPct: 12, retireTaxPct: 22 }).better).toBe('roth')
    expect(rothVsTraditional({ annualCostCents: 600_000, years: 30, returnPct: 7, currentTaxPct: 32, retireTaxPct: 12 }).better).toBe('traditional')
  })
})

describe('financial independence', () => {
  it('computes the FI number from the withdrawal rate', () => {
    expect(fiNumber(4_000_000, 4)).toBe(100_000_000)
    expect(fiNumber(4_000_000, 3.5)).toBe(114_285_714)
  })
  it('reproduces the classic savings-rate table', () => {
    const t = savingsRateTable(5, 4)
    const at = (r: number) => t.find((x) => x.ratePct === r)!.years!
    expect(at(10)).toBeGreaterThan(48)
    expect(at(10)).toBeLessThan(53)
    expect(at(50)).toBeGreaterThan(16)
    expect(at(50)).toBeLessThan(18)
    expect(at(70)).toBeLessThan(at(50))
  })
  it('is already FI when invested ≥ FI number', () => {
    const r = yearsToFi({ investedCents: 200_000_000, annualSavingsCents: 0, annualExpensesCents: 4_000_000, expectedReturnPct: 7, inflationPct: 3, withdrawalRatePct: 4 })
    expect(r.months).toBe(0)
    expect(r.progressPct).toBe(100)
  })
  it('returns null when FI is unreachable', () => {
    const r = yearsToFi({ investedCents: 0, annualSavingsCents: 0, annualExpensesCents: 4_000_000, expectedReturnPct: 7, inflationPct: 3, withdrawalRatePct: 4 })
    expect(r.months).toBeNull()
  })
  it('computes coast FI', () => {
    expect(coastFiNumber(100_000_000, 5, 10)).toBe(61_391_325)
  })
})

describe('debt payoff', () => {
  it('pays a 0% debt in balance/payment months', () => {
    const r = payoffPlan([{ id: 'a', name: 'A', balanceCents: 100_000, aprPct: 0, minPaymentCents: 10_000 }], 0, 'avalanche')
    expect(r.feasible).toBe(true)
    expect(r.months).toBe(10)
    expect(r.totalInterestCents).toBe(0)
  })
  it('avalanche never costs more interest than snowball', () => {
    const debts = [
      { id: 'a', name: 'Card', balanceCents: 500_000, aprPct: 24, minPaymentCents: 10_000 },
      { id: 'b', name: 'Car', balanceCents: 150_000, aprPct: 6, minPaymentCents: 5_000 },
    ]
    const av = payoffPlan(debts, 20_000, 'avalanche')
    const sn = payoffPlan(debts, 20_000, 'snowball')
    expect(av.order[0]).toBe('a')
    expect(sn.order[0]).toBe('b')
    expect(av.totalInterestCents).toBeLessThanOrEqual(sn.totalInterestCents)
    expect(av.balances[av.balances.length - 1]).toBe(0)
  })
  it('flags payments that never catch up with interest', () => {
    const r = payoffPlan([{ id: 'a', name: 'A', balanceCents: 1_000_000, aprPct: 24, minPaymentCents: 10_000 }], 0, 'avalanche')
    expect(r.feasible).toBe(false)
  })
})

function holding(p: Partial<Holding>): Holding {
  return { id: Math.random().toString(), symbol: 'VTI', name: 'x', kind: 'etf', assetClass: 'us_stock', quantity: 10, costBasisCents: 200_000, priceSource: 'market', addedAt: 0, ...p }
}

describe('portfolio analytics', () => {
  it('values holdings and gains', () => {
    const v = valueHolding(holding({}), { priceCents: 25_000, dayChangePct: 1 })
    expect(v.valueCents).toBe(250_000)
    expect(v.gainCents).toBe(50_000)
    expect(v.gainPct).toBe(25)
    expect(v.priceKind).toBe('live')
    expect(valueHolding(holding({}), undefined).priceKind).toBe('missing')
    expect(valueHolding(holding({ priceSource: 'manual', manualPriceCents: 1000 }), undefined).valueCents).toBe(10_000)
    expect(valueHolding(holding({ kind: 'cash', priceSource: 'manual', quantity: 500, costBasisCents: 50_000 }), undefined).valueCents).toBe(50_000)
  })
  it('summarizes, allocates and computes drift trades', () => {
    const p: Portfolio = {
      id: 'p', name: 'P', purpose: '', simulated: false, benchmark: 'SPY', history: [], createdAt: 0,
      targets: { us_stock: 60, bond: 40 },
      holdings: [holding({ symbol: 'VTI' }), holding({ symbol: 'BND', assetClass: 'bond', costBasisCents: 100_000 })],
    }
    const s = summarize(p, { 'market:VTI': { priceCents: 30_000 }, 'market:BND': { priceCents: 10_000 } })
    expect(s.valueCents).toBe(400_000)
    expect(s.gainCents).toBe(100_000)
    const classes = allocationBy(s.holdings, (v) => v.holding.assetClass, (k) => ASSET_CLASS_LABEL[k])
    expect(classes[0]).toMatchObject({ key: 'us_stock', pct: 75 })
    const drift = driftVsTargets(classes, p.targets, s.valueCents)
    expect(drift.find((d) => d.assetClass === 'us_stock')!.tradeCents).toBe(-60_000)
    expect(drift.find((d) => d.assetClass === 'bond')!.tradeCents).toBe(60_000)
  })
  it('estimates risk and concentration', () => {
    const bonds = riskProfile([valueHolding(holding({ assetClass: 'bond' }), { priceCents: 100 })])
    expect(bonds.label).toBe('Conservative')
    const two = riskProfile([
      valueHolding(holding({}), { priceCents: 100 }),
      valueHolding(holding({ symbol: 'X' }), { priceCents: 100 }),
    ])
    expect(two.effectiveHoldings).toBeCloseTo(2, 6)
    expect(two.topHoldingPct).toBeCloseTo(50, 6)
  })
  it('weights expense ratios and prices fee drag', () => {
    const items = [valueHolding(holding({ expenseRatio: 0.03 }), { priceCents: 100 }), valueHolding(holding({ expenseRatio: 0.5 }), { priceCents: 100 })]
    expect(weightedExpenseRatio(items).ratioPct).toBeCloseTo(0.265, 6)
    expect(feeDrag(10_000_000, 0, 7, 1, 30)).toBeGreaterThan(0)
  })
  it('keeps one snapshot per day and measures series return', () => {
    let h = upsertSnapshot([], { date: '2026-12-10', valueCents: 1, costCents: 1 })
    h = upsertSnapshot(h, { date: '2026-12-10', valueCents: 2, costCents: 1 })
    h = upsertSnapshot(h, { date: '2026-12-09', valueCents: 3, costCents: 1 })
    expect(h.map((x) => x.date)).toEqual(['2026-12-09', '2026-12-10'])
    expect(h[1].valueCents).toBe(2)
    expect(seriesReturnPct([100, 110])).toBeCloseTo(10, 6)
  })
})

describe('net worth & overview', () => {
  it('totals assets, debts and portfolios', () => {
    const t = netWorthTotals(
      [
        { id: '1', name: 'HYSA', kind: 'asset', category: 'hysa', balanceCents: 500_000, updatedAt: 0 },
        { id: '2', name: '401k', kind: 'asset', category: 'retirement', balanceCents: 1_000_000, updatedAt: 0 },
        { id: '3', name: 'Card', kind: 'liability', category: 'credit_card', balanceCents: 200_000, ratePct: 24, updatedAt: 0 },
      ],
      300_000,
    )
    expect(t).toEqual({ assetsCents: 1_800_000, liabilitiesCents: 200_000, netWorthCents: 1_600_000, investedCents: 1_300_000, cashCents: 500_000 })
  })
  it('records snapshots and change over time', () => {
    let s = recordNetWorth([], { date: '2026-11-01', assetsCents: 100, liabilitiesCents: 0 })
    s = recordNetWorth(s, { date: '2026-12-10', assetsCents: 300, liabilitiesCents: 50 })
    expect(changeSince(s, 30, new Date(2026, 11, 10))).toBe(150)
  })
  it('derives an overview and milestones from app data', () => {
    const d = defaultData()
    d.expenses = [{ id: 'e', name: 'Rent', amountCents: 200_000, frequency: 'monthly', category: 'housing', active: true, createdAt: 0, updatedAt: 0 }]
    d.netWorth.items = [{ id: '1', name: 'Brokerage', kind: 'asset', category: 'brokerage', balanceCents: 2_000_000, updatedAt: 0 }]
    d.balances.emergencyFundCents = 150_000
    const ov = overview(d)
    expect(ov.annualExpensesCents).toBe(2_400_000)
    expect(ov.fi.fiNumberCents).toBe(60_000_000)
    expect(ov.investedCents).toBe(2_000_000)
    const ms = milestones(d, ov)
    expect(ms.find((m) => m.id === 'ef-1k')!.achieved).toBe(true)
    expect(ms.find((m) => m.id === 'nw-10k')!.achieved).toBe(true)
    expect(ms.find((m) => m.id === 'fi-100')!.achieved).toBe(false)
  })
})

describe('migration v1 → v2', () => {
  it('keeps every v1 field and adds the new sections', () => {
    const v1 = {
      schemaVersion: 1,
      onboardingComplete: true,
      startWeekKey: '2026-12-07',
      settings: { currency: 'USD', weekStartsOn: 1, autoLockMinutes: 1, efTargetMonths: 6, efPct: 40, goalsCapPct: 30, investPctOverride: null, risk: 'growth', apiKey: 'abc' },
      expenses: [{ id: 'e', name: 'Rent', amountCents: 1000, frequency: 'monthly', category: 'housing', active: true, createdAt: 0, updatedAt: 0 }],
      goals: [],
      checkIns: [],
      skippedWeeks: ['2026-11-30'],
      balances: { emergencyFundCents: 5, savingsCents: 6, investingPoolCents: 7, investedTotalCents: 8 },
      watchlist: ['AAPL'],
    }
    const m = migrate(v1)
    expect(m.schemaVersion).toBe(2)
    expect(m.expenses).toHaveLength(1)
    expect(m.settings.apiKey).toBe('abc')
    expect(m.settings.risk).toBe('growth')
    expect(m.settings.efTargetMonths).toBe(6)
    expect(m.settings.ai.model).toBe('claude-opus-5-5')
    expect(m.settings.twelveDataKey).toBe('')
    expect(m.watchlist).toEqual(['AAPL'])
    expect(m.balances.investedTotalCents).toBe(8)
    expect(m.portfolios).toEqual([])
    expect(m.netWorth.items).toEqual([])
    expect(m.retirement.profile.retireAge).toBe(60)
    expect(m.skippedWeeks).toEqual(['2026-11-30'])
  })
})
