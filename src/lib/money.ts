import type { Frequency } from '../types'

/** Parse what the user typed ("1,234.5", "$80") into integer cents. */
export function toCents(input: string): number | null {
  const cleaned = input.replace(/[^0-9.]/g, '')
  if (cleaned === '' || cleaned === '.') return null
  if ((cleaned.match(/\./g) ?? []).length > 1) return null
  const n = Number(cleaned)
  if (!Number.isFinite(n)) return null
  return Math.round(n * 100)
}

export function centsToInput(cents: number): string {
  if (!cents) return ''
  const s = (cents / 100).toFixed(2)
  return s.endsWith('.00') ? s.slice(0, -3) : s
}

const formatters = new Map<string, Intl.NumberFormat>()
export function fmt(cents: number, currency = 'USD', noCents = false): string {
  const key = `${currency}|${noCents}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: noCents ? 0 : 2,
      maximumFractionDigits: noCents ? 0 : 2,
    })
    formatters.set(key, f)
  }
  return f.format((noCents ? Math.round(cents / 100) * 100 : cents) / 100)
}

export const FREQ_PER_WEEK: Record<Frequency, number> = {
  weekly: 1,
  biweekly: 1 / 2,
  monthly: 12 / 52,
  quarterly: 4 / 52,
  yearly: 1 / 52,
}

export const FREQ_LABEL: Record<Frequency, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
}

/** Exact (unrounded) weekly equivalent in cents. */
export function weeklyEquivalent(amountCents: number, frequency: Frequency): number {
  return amountCents * FREQ_PER_WEEK[frequency]
}

export const weeklyToMonthly = (weekly: number) => (weekly * 52) / 12

export function pct(part: number, whole: number): number {
  if (whole <= 0) return 0
  return Math.round((part / whole) * 100)
}

export function uid(): string {
  return crypto.randomUUID()
}
