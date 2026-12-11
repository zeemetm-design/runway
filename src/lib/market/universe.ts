import type { AssetClass, Risk } from '../../types'

/* ---------- Curated ETF universe (static, educational) ---------- */

export type Role = 'us' | 'intl' | 'bonds' | 'dividend' | 'growth'

export interface Etf {
  symbol: string
  name: string
  role: Role
  /** approximate annual expense ratio in %, verify on the fund's site */
  expenseRatio: number
  why: string
}

export const ETF_DATA_AS_OF = 'late 2025'

export const ETFS: Etf[] = [
  { symbol: 'VTI', name: 'Vanguard Total Stock Market', role: 'us', expenseRatio: 0.03, why: 'Owns ~3,500 US companies in one fund, at a tiny cost.' },
  { symbol: 'ITOT', name: 'iShares Core S&P Total US Stock', role: 'us', expenseRatio: 0.03, why: 'Same idea as VTI from a different provider.' },
  { symbol: 'VOO', name: 'Vanguard S&P 500', role: 'us', expenseRatio: 0.03, why: 'The 500 largest US companies.' },
  { symbol: 'IVV', name: 'iShares Core S&P 500', role: 'us', expenseRatio: 0.03, why: 'S&P 500 alternative to VOO.' },
  { symbol: 'SPLG', name: 'SPDR Portfolio S&P 500', role: 'us', expenseRatio: 0.02, why: 'S&P 500 with a lower share price, so it’s easier to buy whole shares.' },
  { symbol: 'VXUS', name: 'Vanguard Total International Stock', role: 'intl', expenseRatio: 0.05, why: 'Thousands of companies outside the US, for global diversification.' },
  { symbol: 'IXUS', name: 'iShares Core MSCI Total Intl Stock', role: 'intl', expenseRatio: 0.07, why: 'International alternative to VXUS.' },
  { symbol: 'BND', name: 'Vanguard Total Bond Market', role: 'bonds', expenseRatio: 0.03, why: 'Investment-grade US bonds that cushion stock drops.' },
  { symbol: 'AGG', name: 'iShares Core US Aggregate Bond', role: 'bonds', expenseRatio: 0.03, why: 'Bond alternative to BND.' },
  { symbol: 'SCHD', name: 'Schwab US Dividend Equity', role: 'dividend', expenseRatio: 0.06, why: 'Quality dividend-paying US companies.' },
  { symbol: 'QQQM', name: 'Invesco Nasdaq-100', role: 'growth', expenseRatio: 0.15, why: 'Tech-heavy growth tilt; more volatile and overlaps with total-market funds.' },
]

export const ROLE_LABEL: Record<Role, string> = {
  us: 'US stocks',
  intl: 'International stocks',
  bonds: 'Bonds',
  dividend: 'Dividend stocks',
  growth: 'Growth tilt',
}

export interface ModelSlice {
  role: Role
  pct: number
  primary: string
  alternatives: string[]
}

export const MODEL_MIX: Record<Risk, ModelSlice[]> = {
  conservative: [
    { role: 'us', pct: 40, primary: 'VTI', alternatives: ['ITOT', 'VOO'] },
    { role: 'intl', pct: 15, primary: 'VXUS', alternatives: ['IXUS'] },
    { role: 'bonds', pct: 45, primary: 'BND', alternatives: ['AGG'] },
  ],
  balanced: [
    { role: 'us', pct: 60, primary: 'VTI', alternatives: ['ITOT', 'VOO', 'SPLG'] },
    { role: 'intl', pct: 20, primary: 'VXUS', alternatives: ['IXUS'] },
    { role: 'bonds', pct: 20, primary: 'BND', alternatives: ['AGG'] },
  ],
  growth: [
    { role: 'us', pct: 70, primary: 'VTI', alternatives: ['VOO', 'SPLG', 'QQQM'] },
    { role: 'intl', pct: 25, primary: 'VXUS', alternatives: ['IXUS'] },
    { role: 'bonds', pct: 5, primary: 'BND', alternatives: ['AGG'] },
  ],
}

export const etf = (symbol: string) => ETFS.find((e) => e.symbol === symbol)

/** Split an amount (cents) across the model mix. Remainder cents go to the largest slice. */
export function splitByMix(amountCents: number, risk: Risk): { slice: ModelSlice; cents: number }[] {
  const mix = MODEL_MIX[risk]
  const out = mix.map((slice) => ({ slice, cents: Math.floor((amountCents * slice.pct) / 100) }))
  const rem = amountCents - out.reduce((s, x) => s + x.cents, 0)
  out[0].cents += rem
  return out
}

/* ---------- Dashboard universes ---------- */

/** Index levels need paid data; these liquid ETFs track the indices and are free to quote. */
export const INDEX_PROXIES = [
  { symbol: 'SPY', name: 'S&P 500', note: 'via SPY' },
  { symbol: 'QQQ', name: 'Nasdaq-100', note: 'via QQQ' },
  { symbol: 'DIA', name: 'Dow Jones Industrial Avg', note: 'via DIA' },
  { symbol: 'IWM', name: 'Russell 2000 (small caps)', note: 'via IWM' },
  { symbol: 'VXUS', name: 'International stocks', note: 'via VXUS' },
  { symbol: 'BND', name: 'US bond market', note: 'via BND' },
]

export const SECTOR_ETFS = [
  { symbol: 'XLK', name: 'Technology' },
  { symbol: 'XLC', name: 'Communication' },
  { symbol: 'XLY', name: 'Consumer discretionary' },
  { symbol: 'XLP', name: 'Consumer staples' },
  { symbol: 'XLV', name: 'Health care' },
  { symbol: 'XLF', name: 'Financials' },
  { symbol: 'XLI', name: 'Industrials' },
  { symbol: 'XLE', name: 'Energy' },
  { symbol: 'XLB', name: 'Materials' },
  { symbol: 'XLU', name: 'Utilities' },
  { symbol: 'XLRE', name: 'Real estate' },
]

/** Gainers/losers are ranked within this fixed list of large US companies (free data has no market-wide scan). */
export const MOVERS_UNIVERSE = [
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO', 'JPM', 'LLY',
  'V', 'UNH', 'XOM', 'MA', 'COST', 'WMT', 'NFLX', 'AMD', 'ORCL', 'KO',
]

/** Best-effort classification for well-known funds, used to pre-fill new holdings. */
export const KNOWN_FUNDS: Record<string, { assetClass: AssetClass; name: string; expenseRatio?: number }> = {
  VTI: { assetClass: 'us_stock', name: 'Vanguard Total Stock Market ETF', expenseRatio: 0.03 },
  ITOT: { assetClass: 'us_stock', name: 'iShares Core S&P Total US Stock Market ETF', expenseRatio: 0.03 },
  VOO: { assetClass: 'us_stock', name: 'Vanguard S&P 500 ETF', expenseRatio: 0.03 },
  IVV: { assetClass: 'us_stock', name: 'iShares Core S&P 500 ETF', expenseRatio: 0.03 },
  SPY: { assetClass: 'us_stock', name: 'SPDR S&P 500 ETF Trust', expenseRatio: 0.0945 },
  SPLG: { assetClass: 'us_stock', name: 'SPDR Portfolio S&P 500 ETF', expenseRatio: 0.02 },
  QQQ: { assetClass: 'us_stock', name: 'Invesco QQQ Trust', expenseRatio: 0.2 },
  QQQM: { assetClass: 'us_stock', name: 'Invesco Nasdaq-100 ETF', expenseRatio: 0.15 },
  SCHD: { assetClass: 'us_stock', name: 'Schwab US Dividend Equity ETF', expenseRatio: 0.06 },
  SCHB: { assetClass: 'us_stock', name: 'Schwab US Broad Market ETF', expenseRatio: 0.03 },
  VUG: { assetClass: 'us_stock', name: 'Vanguard Growth ETF', expenseRatio: 0.04 },
  VTV: { assetClass: 'us_stock', name: 'Vanguard Value ETF', expenseRatio: 0.04 },
  IWM: { assetClass: 'us_stock', name: 'iShares Russell 2000 ETF', expenseRatio: 0.19 },
  DIA: { assetClass: 'us_stock', name: 'SPDR Dow Jones Industrial Average ETF', expenseRatio: 0.16 },
  VXUS: { assetClass: 'intl_stock', name: 'Vanguard Total International Stock ETF', expenseRatio: 0.05 },
  IXUS: { assetClass: 'intl_stock', name: 'iShares Core MSCI Total Intl Stock ETF', expenseRatio: 0.07 },
  VEA: { assetClass: 'intl_stock', name: 'Vanguard FTSE Developed Markets ETF', expenseRatio: 0.03 },
  VWO: { assetClass: 'intl_stock', name: 'Vanguard FTSE Emerging Markets ETF', expenseRatio: 0.07 },
  EFA: { assetClass: 'intl_stock', name: 'iShares MSCI EAFE ETF', expenseRatio: 0.32 },
  VT: { assetClass: 'us_stock', name: 'Vanguard Total World Stock ETF (≈60% US)', expenseRatio: 0.06 },
  BND: { assetClass: 'bond', name: 'Vanguard Total Bond Market ETF', expenseRatio: 0.03 },
  AGG: { assetClass: 'bond', name: 'iShares Core US Aggregate Bond ETF', expenseRatio: 0.03 },
  BNDX: { assetClass: 'bond', name: 'Vanguard Total International Bond ETF', expenseRatio: 0.07 },
  TLT: { assetClass: 'bond', name: 'iShares 20+ Year Treasury Bond ETF', expenseRatio: 0.15 },
  SHY: { assetClass: 'bond', name: 'iShares 1-3 Year Treasury Bond ETF', expenseRatio: 0.15 },
  SGOV: { assetClass: 'cash', name: 'iShares 0-3 Month Treasury Bond ETF', expenseRatio: 0.09 },
  BIL: { assetClass: 'cash', name: 'SPDR Bloomberg 1-3 Month T-Bill ETF', expenseRatio: 0.1359 },
  TIP: { assetClass: 'bond', name: 'iShares TIPS Bond ETF', expenseRatio: 0.18 },
  VNQ: { assetClass: 'real_estate', name: 'Vanguard Real Estate ETF', expenseRatio: 0.13 },
  GLD: { assetClass: 'commodity', name: 'SPDR Gold Shares', expenseRatio: 0.4 },
  IAU: { assetClass: 'commodity', name: 'iShares Gold Trust', expenseRatio: 0.25 },
  XLK: { assetClass: 'us_stock', name: 'Technology Select Sector SPDR', expenseRatio: 0.08 },
}
