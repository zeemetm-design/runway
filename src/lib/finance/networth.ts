import type { NWCategory, NWItem, NWSnapshot } from '../../types'
import { toKey } from '../weeks'

export const NW_CATEGORY: Record<NWCategory, { label: string; kind: 'asset' | 'liability'; emoji: string }> = {
  checking: { label: 'Checking', kind: 'asset', emoji: '🏦' },
  savings: { label: 'Savings', kind: 'asset', emoji: '💵' },
  hysa: { label: 'High-yield savings', kind: 'asset', emoji: '📈' },
  brokerage: { label: 'Brokerage', kind: 'asset', emoji: '📊' },
  retirement: { label: 'Retirement (401k, IRA)', kind: 'asset', emoji: '🏖️' },
  real_estate: { label: 'Real estate', kind: 'asset', emoji: '🏠' },
  vehicle: { label: 'Vehicle', kind: 'asset', emoji: '🚗' },
  other_asset: { label: 'Other asset', kind: 'asset', emoji: '💎' },
  credit_card: { label: 'Credit card', kind: 'liability', emoji: '💳' },
  student_loan: { label: 'Student loan', kind: 'liability', emoji: '🎓' },
  auto_loan: { label: 'Auto loan', kind: 'liability', emoji: '🚙' },
  mortgage: { label: 'Mortgage', kind: 'liability', emoji: '🏡' },
  personal_loan: { label: 'Personal loan', kind: 'liability', emoji: '🧾' },
  other_debt: { label: 'Other debt', kind: 'liability', emoji: '📄' },
}

export const INVESTABLE: NWCategory[] = ['brokerage', 'retirement']
export const CASH: NWCategory[] = ['checking', 'savings', 'hysa']

export interface NetWorthTotals {
  assetsCents: number
  liabilitiesCents: number
  netWorthCents: number
  investedCents: number
  cashCents: number
}

/** Totals across manual items plus the value of real (non-simulated) portfolios. */
export function netWorthTotals(items: NWItem[], portfoliosValueCents: number): NetWorthTotals {
  const assets = items.filter((i) => i.kind === 'asset').reduce((s, i) => s + i.balanceCents, 0) + portfoliosValueCents
  const liabilities = items.filter((i) => i.kind === 'liability').reduce((s, i) => s + i.balanceCents, 0)
  const invested = items.filter((i) => INVESTABLE.includes(i.category)).reduce((s, i) => s + i.balanceCents, 0) + portfoliosValueCents
  const cash = items.filter((i) => CASH.includes(i.category)).reduce((s, i) => s + i.balanceCents, 0)
  return { assetsCents: assets, liabilitiesCents: liabilities, netWorthCents: assets - liabilities, investedCents: invested, cashCents: cash }
}

/** One snapshot per day; the latest values for a day replace earlier ones. */
export function recordNetWorth(snapshots: NWSnapshot[], snap: NWSnapshot, max = 1000): NWSnapshot[] {
  const last = snapshots.find((s) => s.date === snap.date)
  if (last && last.assetsCents === snap.assetsCents && last.liabilitiesCents === snap.liabilitiesCents) return snapshots
  return [...snapshots.filter((s) => s.date !== snap.date), snap].sort((a, b) => a.date.localeCompare(b.date)).slice(-max)
}

/** Change in net worth versus the closest snapshot at least `days` ago. */
export function changeSince(snapshots: NWSnapshot[], days: number, today: Date): number | null {
  if (snapshots.length < 2) return null
  const cutoff = new Date(today.getTime() - days * 86400000)
  const key = toKey(cutoff)
  const past = [...snapshots].reverse().find((s) => s.date <= key) ?? null
  const last = snapshots[snapshots.length - 1]
  if (!past || past === last) return null
  return last.assetsCents - last.liabilitiesCents - (past.assetsCents - past.liabilitiesCents)
}
