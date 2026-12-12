export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly'
export type Category =
  | 'housing'
  | 'insurance'
  | 'food'
  | 'transport'
  | 'utilities'
  | 'subscriptions'
  | 'debt'
  | 'other'
export type Risk = 'conservative' | 'balanced' | 'growth'
export type Priority = 1 | 2 | 3

export interface Expense {
  id: string
  name: string
  amountCents: number
  frequency: Frequency
  category: Category
  active: boolean
  createdAt: number
  updatedAt: number
}

export interface Goal {
  id: string
  name: string
  emoji: string
  targetCents: number
  savedCents: number
  /** YYYY-MM-DD, optional */
  targetDate?: string
  priority: Priority
  status: 'active' | 'paused' | 'completed'
  createdAt: number
}

export interface Settings {
  currency: string
  /** 0 = Sunday, 1 = Monday */
  weekStartsOn: 0 | 1
  autoLockMinutes: number
  efTargetMonths: number
  /** % of money left after bills that goes to the emergency fund while it's not full */
  efPct: number
  /**
   * Safety net first: fund a starter emergency fund aggressively, and invest at half
   * the usual share (the rest tops up the fund) until the full target is reached.
   */
  efPriority: boolean
  /** max % of money left after bills that goes to goals */
  goalsCapPct: number
  /** % of the final remainder that goes to investing; null = use the risk profile default */
  investPctOverride: number | null
  risk: Risk
  apiKey: string
  /** optional: Twelve Data key for historical charts */
  twelveDataKey: string
  /** optional: CoinGecko demo key (keyless access works with lower limits) */
  coingeckoKey: string
  ai: AISettings
  lastBackupAt?: number
}

export interface Balances {
  emergencyFundCents: number
  savingsCents: number
  /** allocated to investing but not yet marked as invested */
  investingPoolCents: number
  investedTotalCents: number
  /** set aside for irregular (quarterly/yearly) bills, drawn down when they're paid */
  sinkingFundCents: number
}

export type Bucket = 'bills' | 'goals' | 'emergencyFund' | 'savings' | 'investing'

export interface GoalAllocation {
  goalId: string
  name: string
  emoji: string
  cents: number
  requiredCents: number
  behind: boolean
}

export interface Allocation {
  incomeCents: number
  bills: number
  goals: GoalAllocation[]
  goalsTotal: number
  emergencyFund: number
  savings: number
  investing: number
  /** part of `bills` set aside for quarterly/yearly bills (sinking fund); not extra money */
  sinking?: number
  /** 'starter' | 'building' | 'funded' | 'off': emergency fund stage this week */
  efStage?: 'starter' | 'building' | 'funded' | 'off'
  /** how much the bills exceed income (0 when fine) */
  shortfall: number
  why: Record<Bucket, string>
}

export interface CheckIn {
  id: string
  /** YYYY-MM-DD of the first day of the week */
  weekKey: string
  incomeCents: number
  note?: string
  allocation: Allocation
  createdAt: number
}

export interface AppData extends AppDataV2Extras {
  schemaVersion: 2
  onboardingComplete: boolean
  /** setup wizard step to resume at if the app is closed mid-setup */
  onboardingStep?: number
  startWeekKey: string
  settings: Settings
  expenses: Expense[]
  goals: Goal[]
  checkIns: CheckIn[]
  skippedWeeks: string[]
  balances: Balances
  watchlist: string[]
}

/* ===================== v2: wealth & planning ===================== */

export type AssetClass = 'us_stock' | 'intl_stock' | 'bond' | 'cash' | 'real_estate' | 'crypto' | 'commodity' | 'other'
export type HoldingKind = 'stock' | 'etf' | 'mutual_fund' | 'bond' | 'crypto' | 'cash' | 'other'
/** where a holding's price comes from */
export type PriceSource = 'market' | 'crypto' | 'manual'

export interface Holding {
  id: string
  /** ticker (market), CoinGecko id (crypto) or free label (manual) */
  symbol: string
  name: string
  kind: HoldingKind
  assetClass: AssetClass
  quantity: number
  /** total amount paid for the whole position, in cents */
  costBasisCents: number
  priceSource: PriceSource
  /** price per unit, used when priceSource is manual (or as a fallback) */
  manualPriceCents?: number
  sector?: string
  /** annual expense ratio in %, e.g. 0.03 */
  expenseRatio?: number
  addedAt: number
}

export interface PortfolioSnapshot {
  /** YYYY-MM-DD */
  date: string
  valueCents: number
  costCents: number
}

export interface Portfolio {
  id: string
  name: string
  purpose: string
  /** simulated portfolios are practice/paper portfolios and are excluded from net worth */
  simulated: boolean
  benchmark: string
  /** target % per asset class (sums to 100 when set) */
  targets: Partial<Record<AssetClass, number>>
  holdings: Holding[]
  history: PortfolioSnapshot[]
  createdAt: number
}

export type NWCategory =
  | 'checking'
  | 'savings'
  | 'hysa'
  | 'brokerage'
  | 'retirement'
  | 'real_estate'
  | 'vehicle'
  | 'other_asset'
  | 'credit_card'
  | 'student_loan'
  | 'auto_loan'
  | 'mortgage'
  | 'personal_loan'
  | 'other_debt'

export interface NWItem {
  id: string
  name: string
  kind: 'asset' | 'liability'
  category: NWCategory
  balanceCents: number
  /** APY for savings accounts, APR for debts (%) */
  ratePct?: number
  /** monthly minimum payment for debts */
  minPaymentCents?: number
  /** optional savings target for cash accounts */
  targetCents?: number
  updatedAt: number
}

export interface NWSnapshot {
  date: string
  assetsCents: number
  liabilitiesCents: number
}

export type FilingStatus = 'single' | 'mfj' | 'mfs' | 'hoh'

export interface RothContribution {
  id: string
  taxYear: number
  amountCents: number
  /** YYYY-MM-DD */
  date: string
  note?: string
}

export interface RetirementProfile {
  birthYear?: number
  filingStatus: FilingStatus
  magiCents?: number
  earnedIncomeCents?: number
  rothBalanceCents: number
  expectedReturnPct: number
  inflationPct: number
  retireAge: number
  annualContributionCents: number
  currentTaxRatePct: number
  retireTaxRatePct: number
}

export interface FiPlan {
  currentAge?: number
  /** overrides; when undefined they are derived from the rest of the app */
  annualExpensesCents?: number
  annualSavingsCents?: number
  investedCents?: number
  withdrawalRatePct: number
  expectedReturnPct: number
  inflationPct: number
}

export interface CustomMilestone {
  id: string
  title: string
  done: boolean
  doneAt?: number
}

export interface StoredChat {
  /** API-format messages (kept so a conversation can continue) */
  messages: unknown[]
  updatedAt: number
}

export interface AppDataV2Extras {
  portfolios: Portfolio[]
  netWorth: { items: NWItem[]; snapshots: NWSnapshot[] }
  retirement: { profile: RetirementProfile; contributions: RothContribution[] }
  fi: FiPlan
  milestones: { custom: CustomMilestone[]; achieved: Record<string, number> }
  chat: StoredChat | null
}

export interface AISettings {
  anthropicKey: string
  model: string
  shareAppData: boolean
  webSearch: boolean
}
