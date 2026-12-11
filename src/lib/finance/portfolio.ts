import type { AssetClass, Holding, Portfolio, PortfolioSnapshot } from '../../types'
import { futureValue } from './compound'

export const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  us_stock: 'US stocks',
  intl_stock: 'International stocks',
  bond: 'Bonds',
  cash: 'Cash & equivalents',
  real_estate: 'Real estate',
  crypto: 'Crypto',
  commodity: 'Commodities',
  other: 'Other',
}

export const ASSET_CLASS_COLOR: Record<AssetClass, string> = {
  us_stock: '#2563eb',
  intl_stock: '#0891b2',
  bond: '#7c3aed',
  cash: '#64748b',
  real_estate: '#d97706',
  crypto: '#db2777',
  commodity: '#ca8a04',
  other: '#94a3b8',
}

/**
 * Long-run annualized volatility assumptions by asset class (%), used only for an
 * educational risk estimate. Rounded figures in line with long-term index history.
 */
export const ASSUMED_VOLATILITY: Record<AssetClass, number> = {
  us_stock: 16,
  intl_stock: 17,
  bond: 5,
  cash: 0.5,
  real_estate: 19,
  crypto: 65,
  commodity: 15,
  other: 15,
}

export interface ValuedHolding {
  holding: Holding
  priceCents: number | null
  valueCents: number
  gainCents: number | null
  gainPct: number | null
  dayChangePct: number | null
  /** where the price came from */
  priceKind: 'live' | 'cached' | 'manual' | 'missing'
}

export interface PriceInfo {
  priceCents: number
  dayChangePct?: number | null
  cached?: boolean
}

export function valueHolding(h: Holding, price: PriceInfo | undefined): ValuedHolding {
  let priceCents: number | null = null
  let priceKind: ValuedHolding['priceKind'] = 'missing'
  if (h.priceSource === 'manual' || h.kind === 'cash') {
    priceCents = h.manualPriceCents ?? (h.kind === 'cash' ? 100 : null)
    priceKind = priceCents !== null ? 'manual' : 'missing'
  } else if (price) {
    priceCents = price.priceCents
    priceKind = price.cached ? 'cached' : 'live'
  } else if (h.manualPriceCents !== undefined) {
    priceCents = h.manualPriceCents
    priceKind = 'manual'
  }
  const valueCents = priceCents !== null ? Math.round(priceCents * h.quantity) : 0
  const gainCents = priceCents !== null ? valueCents - h.costBasisCents : null
  return {
    holding: h,
    priceCents,
    valueCents,
    gainCents,
    gainPct: gainCents !== null && h.costBasisCents > 0 ? (gainCents / h.costBasisCents) * 100 : null,
    dayChangePct: priceKind === 'live' || priceKind === 'cached' ? (price?.dayChangePct ?? null) : null,
    priceKind,
  }
}

export interface PortfolioSummary {
  valueCents: number
  costCents: number
  gainCents: number
  gainPct: number | null
  /** value-weighted day change of holdings with live quotes */
  dayChangeCents: number
  missingPrices: number
  holdings: ValuedHolding[]
}

export function summarize(p: Portfolio, prices: Record<string, PriceInfo | undefined>): PortfolioSummary {
  const holdings = p.holdings.map((h) => valueHolding(h, prices[priceKey(h)]))
  const priced = holdings.filter((v) => v.priceCents !== null)
  const valueCents = priced.reduce((s, v) => s + v.valueCents, 0)
  const costCents = priced.reduce((s, v) => s + v.holding.costBasisCents, 0)
  const dayChangeCents = holdings.reduce((s, v) => {
    if (v.dayChangePct === null || v.dayChangePct === undefined) return s
    const prev = v.valueCents / (1 + v.dayChangePct / 100)
    return s + (v.valueCents - prev)
  }, 0)
  return {
    valueCents,
    costCents,
    gainCents: valueCents - costCents,
    gainPct: costCents > 0 ? ((valueCents - costCents) / costCents) * 100 : null,
    dayChangeCents: Math.round(dayChangeCents),
    missingPrices: holdings.length - priced.length,
    holdings,
  }
}

/** Key into the price map: market tickers and crypto ids live in separate namespaces. */
export function priceKey(h: Pick<Holding, 'priceSource' | 'symbol'>): string {
  return `${h.priceSource}:${h.symbol.toUpperCase()}`
}

export interface Slice<K extends string = string> {
  key: K
  label: string
  valueCents: number
  pct: number
}

export function allocationBy<K extends string>(
  items: ValuedHolding[],
  keyOf: (v: ValuedHolding) => K,
  labelOf: (k: K) => string,
): Slice<K>[] {
  const total = items.reduce((s, v) => s + v.valueCents, 0)
  const map = new Map<K, number>()
  for (const v of items) map.set(keyOf(v), (map.get(keyOf(v)) ?? 0) + v.valueCents)
  return [...map.entries()]
    .map(([key, valueCents]) => ({ key, label: labelOf(key), valueCents, pct: total > 0 ? (valueCents / total) * 100 : 0 }))
    .filter((s) => s.valueCents > 0)
    .sort((a, b) => b.valueCents - a.valueCents)
}

export interface DriftRow {
  assetClass: AssetClass
  currentPct: number
  targetPct: number
  diffPct: number
  /** positive = buy, negative = sell, to reach the target at the current total */
  tradeCents: number
}

export function driftVsTargets(classes: Slice<AssetClass>[], targets: Partial<Record<AssetClass, number>>, totalCents: number): DriftRow[] {
  const keys = new Set<AssetClass>([...classes.map((c) => c.key), ...(Object.keys(targets) as AssetClass[])])
  return [...keys]
    .map((k) => {
      const current = classes.find((c) => c.key === k)
      const currentPct = current?.pct ?? 0
      const targetPct = targets[k] ?? 0
      return {
        assetClass: k,
        currentPct,
        targetPct,
        diffPct: currentPct - targetPct,
        tradeCents: Math.round((targetPct / 100) * totalCents - (current?.valueCents ?? 0)),
      }
    })
    .filter((r) => r.currentPct > 0 || r.targetPct > 0)
    .sort((a, b) => b.targetPct - a.targetPct || b.currentPct - a.currentPct)
}

export function targetsTotal(targets: Partial<Record<AssetClass, number>>): number {
  return Object.values(targets).reduce((s: number, v) => s + (v ?? 0), 0)
}

export interface RiskProfile {
  /** rough annualized volatility estimate, % */
  volatilityPct: number
  /** 1 (lowest) to 10 */
  score: number
  label: 'Conservative' | 'Moderately conservative' | 'Moderate' | 'Aggressive' | 'Very aggressive'
  /** share of the largest single holding, % */
  topHoldingPct: number
  /** 1 / Herfindahl index: how many equal-sized holdings this portfolio behaves like */
  effectiveHoldings: number
}

/**
 * Educational risk estimate: a weighted average of asset-class volatilities. It ignores
 * correlations (which usually lower real-world volatility), so it errs on the high side.
 */
export function riskProfile(items: ValuedHolding[]): RiskProfile {
  const total = items.reduce((s, v) => s + v.valueCents, 0)
  if (total <= 0) return { volatilityPct: 0, score: 0, label: 'Conservative', topHoldingPct: 0, effectiveHoldings: 0 }
  let vol = 0
  let hhi = 0
  let top = 0
  for (const v of items) {
    const w = v.valueCents / total
    vol += w * ASSUMED_VOLATILITY[v.holding.assetClass]
    hhi += w * w
    top = Math.max(top, w)
  }
  const score = Math.max(1, Math.min(10, Math.round(vol / 2.2)))
  const label: RiskProfile['label'] =
    vol < 6 ? 'Conservative' : vol < 10 ? 'Moderately conservative' : vol < 14 ? 'Moderate' : vol < 20 ? 'Aggressive' : 'Very aggressive'
  return { volatilityPct: vol, score, label, topHoldingPct: top * 100, effectiveHoldings: hhi > 0 ? 1 / hhi : 0 }
}

/** Value-weighted expense ratio (%) over holdings that have one, plus their share of the portfolio. */
export function weightedExpenseRatio(items: ValuedHolding[]): { ratioPct: number; coveragePct: number } {
  const total = items.reduce((s, v) => s + v.valueCents, 0)
  const withEr = items.filter((v) => v.holding.expenseRatio !== undefined && v.valueCents > 0)
  const covered = withEr.reduce((s, v) => s + v.valueCents, 0)
  if (covered === 0) return { ratioPct: 0, coveragePct: 0 }
  const ratio = withEr.reduce((s, v) => s + (v.valueCents / covered) * (v.holding.expenseRatio ?? 0), 0)
  return { ratioPct: ratio, coveragePct: total > 0 ? (covered / total) * 100 : 0 }
}

/** How much a yearly fee costs over time: the difference in ending value with and without it. */
export function feeDrag(valueCents: number, monthlyAddCents: number, grossReturnPct: number, feePct: number, years: number): number {
  const without = futureValue(valueCents, monthlyAddCents, grossReturnPct, years * 12)
  const withFee = futureValue(valueCents, monthlyAddCents, grossReturnPct - feePct, years * 12)
  return Math.round(without - withFee)
}

/** Add or replace today's snapshot; keep at most ~2 years of daily points. */
export function upsertSnapshot(history: PortfolioSnapshot[], snap: PortfolioSnapshot, max = 730): PortfolioSnapshot[] {
  const rest = history.filter((h) => h.date !== snap.date)
  return [...rest, snap].sort((a, b) => a.date.localeCompare(b.date)).slice(-max)
}

/** Total return of a price series between its first and last point, in %. */
export function seriesReturnPct(values: number[]): number | null {
  if (values.length < 2 || values[0] <= 0) return null
  return (values[values.length - 1] / values[0] - 1) * 100
}
