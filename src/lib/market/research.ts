/**
 * Fund research model: an objective, explainable score for each fund in the curated list.
 *
 * Score (0–100) = 40% cost + 30% diversification + 30% volatility fit for your risk profile.
 *  - Cost: expense ratio (lower is better). 0% → 100, 0.25% → 0.
 *  - Diversification: number of holdings on a log scale. 10,000+ → 100, 100 → 50, 10 → 25.
 *  - Volatility fit: annualized volatility vs the most your profile is built to accept.
 *    Measured from the past year of daily closes when price history is available,
 *    otherwise a typical long-run figure for that kind of fund (clearly labelled).
 * Nothing here predicts returns; it ranks funds on cost, breadth and steadiness.
 */
import type { Risk } from '../../types'
import { ETFS, MODEL_MIX, type Etf, type ModelSlice } from './universe'

export type FundStyle = 'broad-market' | 'large-cap' | 'international' | 'bonds' | 'dividend' | 'growth'

export interface FundFacts {
  /** approximate number of holdings (reference data, verify on the fund's site) */
  holdings: number
  style: FundStyle
  index: string
  /** typical long-run annualized volatility (%) for this kind of fund; used only when live history is unavailable */
  typicalVolPct: number
}

export const FUND_FACTS: Record<string, FundFacts> = {
  VTI: { holdings: 3600, style: 'broad-market', index: 'CRSP US Total Market', typicalVolPct: 16 },
  ITOT: { holdings: 2500, style: 'broad-market', index: 'S&P Total Market', typicalVolPct: 16 },
  VOO: { holdings: 500, style: 'large-cap', index: 'S&P 500', typicalVolPct: 15 },
  IVV: { holdings: 500, style: 'large-cap', index: 'S&P 500', typicalVolPct: 15 },
  SPLG: { holdings: 500, style: 'large-cap', index: 'S&P 500', typicalVolPct: 15 },
  VXUS: { holdings: 8600, style: 'international', index: 'FTSE Global All Cap ex US', typicalVolPct: 16 },
  IXUS: { holdings: 4300, style: 'international', index: 'MSCI ACWI ex USA IMI', typicalVolPct: 16 },
  BND: { holdings: 11000, style: 'bonds', index: 'Bloomberg US Aggregate Float Adjusted', typicalVolPct: 6 },
  AGG: { holdings: 12000, style: 'bonds', index: 'Bloomberg US Aggregate', typicalVolPct: 6 },
  SCHD: { holdings: 100, style: 'dividend', index: 'Dow Jones US Dividend 100', typicalVolPct: 15 },
  QQQM: { holdings: 100, style: 'growth', index: 'Nasdaq-100', typicalVolPct: 22 },
}

export const STYLE_LABEL: Record<FundStyle, string> = {
  'broad-market': 'Broad market index',
  'large-cap': 'Large-company index',
  international: 'International index',
  bonds: 'Bond index',
  dividend: 'Dividend strategy',
  growth: 'Growth tilt',
}

export const STYLE_EXPLAIN: Record<FundStyle, string> = {
  'broad-market': 'Owns nearly every publicly traded US company, large and small, in proportion to its size.',
  'large-cap': 'Owns the ~500 largest US companies, about 80% of the US market’s value.',
  international: 'Owns companies outside the US, in developed and emerging markets, so you aren’t betting on one country.',
  bonds: 'Owns thousands of investment-grade US bonds. Lower returns than stocks over time, but much steadier.',
  dividend: 'Picks about 100 US companies with strong, consistent dividends. Narrower than an index of the whole market.',
  growth: 'Concentrated in ~100 large Nasdaq companies, mostly technology. Bigger swings in both directions.',
}

/** The most annualized volatility each profile's stock-heavy core is built to ride out (%). */
export const RISK_VOL_LIMIT: Record<Risk, number> = { conservative: 10, balanced: 16, growth: 20 }

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

/** Annualized volatility (%) from daily closes (oldest first). Needs ~3 months of data. */
export function annualizedVolPct(closes: number[]): number | null {
  const c = closes.filter((x) => Number.isFinite(x) && x > 0)
  if (c.length < 60) return null
  const r: number[] = []
  for (let i = 1; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]))
  const mean = r.reduce((a, b) => a + b, 0) / r.length
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1)
  return Math.sqrt(variance) * Math.sqrt(252) * 100
}

export interface FundScore {
  symbol: string
  fund: Etf
  facts: FundFacts
  total: number
  cost: number
  diversification: number
  volatility: number
  volPct: number
  volSource: 'measured' | 'typical'
  /** plain-language reasons, most important first */
  reasons: string[]
}

export function scoreFund(fund: Etf, risk: Risk, measuredVolPct?: number | null): FundScore {
  const facts = FUND_FACTS[fund.symbol] ?? { holdings: 100, style: 'broad-market' as const, index: '', typicalVolPct: 16 }
  const cost = clamp(100 - fund.expenseRatio * 400)
  const diversification = clamp((Math.log10(Math.max(1, facts.holdings)) / 4) * 100)
  const volPct = measuredVolPct ?? facts.typicalVolPct
  const limit = RISK_VOL_LIMIT[risk]
  // Bonds are the stabilizer in every mix, so they always fit; stock funds are judged against the profile's limit.
  const volatility = facts.style === 'bonds' || volPct <= limit ? 100 : clamp(100 - (volPct - limit) * 6)
  const total = clamp(cost * 0.4 + diversification * 0.3 + volatility * 0.3)
  const per10k = (fund.expenseRatio / 100) * 10_000
  const reasons = [
    `${STYLE_LABEL[facts.style]}: ${STYLE_EXPLAIN[facts.style]}`,
    `Costs about ${fund.expenseRatio.toFixed(2)}% a year (≈ $${per10k.toFixed(per10k < 10 ? 2 : 0)} per $10,000 invested).`,
    `Holds about ${facts.holdings.toLocaleString()} ${facts.style === 'bonds' ? 'bonds' : 'companies'}${facts.index ? `, tracking the ${facts.index} index` : ''}.`,
    `${volSourceText(volPct, measuredVolPct != null)}${facts.style === 'bonds' ? '; bonds steady the mix at every risk level.' : volPct <= limit ? `, within the ~${limit}% your ${risk} profile is built for.` : `, above the ~${limit}% your ${risk} profile is built for.`}`,
  ]
  return { symbol: fund.symbol, fund, facts, total, cost, diversification, volatility, volPct, volSource: measuredVolPct != null ? 'measured' : 'typical', reasons }
}

function volSourceText(v: number, measured: boolean) {
  return measured ? `Swung about ${v.toFixed(1)}% a year over the past year (measured)` : `Typically swings about ${Math.round(v)}% a year (long-run figure for this kind of fund)`
}

/** Rank the primary fund and its alternatives for one slice of the model mix. Best first; ties favour lower cost, then the usual pick. */
export function rankSlice(slice: ModelSlice, risk: Risk, vols: Record<string, number | null | undefined> = {}): FundScore[] {
  const syms = [slice.primary, ...slice.alternatives]
  return syms
    .map((s) => ETFS.find((e) => e.symbol === s))
    .filter((e): e is Etf => !!e)
    .map((e) => scoreFund(e, risk, vols[e.symbol]))
    .sort((a, b) => b.total - a.total || a.fund.expenseRatio - b.fund.expenseRatio || Number(b.symbol === slice.primary) - Number(a.symbol === slice.primary) || b.facts.holdings - a.facts.holdings)
}

/** One sentence on why the top pick beat the runner-up. */
export function whyOver(best: FundScore, next?: FundScore): string | null {
  if (!next) return null
  const bits: string[] = []
  if (best.fund.expenseRatio < next.fund.expenseRatio) bits.push(`costs less (${best.fund.expenseRatio.toFixed(2)}% vs ${next.fund.expenseRatio.toFixed(2)}%)`)
  else if (best.fund.expenseRatio === next.fund.expenseRatio) bits.push('costs the same')
  if (best.facts.holdings > next.facts.holdings * 1.2) bits.push(`is more diversified (~${best.facts.holdings.toLocaleString()} vs ~${next.facts.holdings.toLocaleString()} holdings)`)
  if (best.volatility > next.volatility) bits.push('fits your risk profile better')
  if (!bits.length) return `Chosen over ${next.symbol}: the two are close; either is a reasonable pick.`
  return `Chosen over ${next.symbol}: it ${bits.join(', ')}.`
}

/**
 * Symbols whose measured volatility could change a profile's picks, primaries first.
 * Bond funds are skipped: they always fit, so measuring them can't change a score (and saves rate-limited calls).
 */
export function mixCandidates(risk: Risk): string[] {
  const slices = MODEL_MIX[risk]
  const all = [...slices.map((s) => s.primary), ...slices.flatMap((s) => s.alternatives)]
  return [...new Set(all)].filter((s) => FUND_FACTS[s]?.style !== 'bonds')
}

/** Weighted expense ratio (%) of the chosen funds. */
export function blendedExpenseRatio(picks: { pct: number; expenseRatio: number }[]): number {
  const w = picks.reduce((s, p) => s + p.pct, 0)
  return w ? picks.reduce((s, p) => s + p.pct * p.expenseRatio, 0) / w : 0
}
