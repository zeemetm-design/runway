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
  /** max % of money left after bills that goes to goals */
  goalsCapPct: number
  /** % of the final remainder that goes to investing; null = use the risk profile default */
  investPctOverride: number | null
  risk: Risk
  apiKey: string
  lastBackupAt?: number
}

export interface Balances {
  emergencyFundCents: number
  savingsCents: number
  /** allocated to investing but not yet marked as invested */
  investingPoolCents: number
  investedTotalCents: number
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

export interface AppData {
  schemaVersion: 1
  onboardingComplete: boolean
  startWeekKey: string
  settings: Settings
  expenses: Expense[]
  goals: Goal[]
  checkIns: CheckIn[]
  skippedWeeks: string[]
  balances: Balances
  watchlist: string[]
}
