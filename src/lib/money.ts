import type { Frequency } from '../types'

/** Largest amount the app accepts: $1 billion (well inside exact integer range). */
export const MAX_CENTS = 100_000_000_000

/**
 * Parse what the user typed ("1,234.5", "$80", "12,50") into integer cents, exactly.
 * Works on the decimal string (no floating-point multiply), rounds half-up at the
 * third decimal, and returns null for negatives, scientific notation, junk or > MAX_CENTS.
 */
export function toCents(input: string): number | null {
  let s = input.trim().replace(/[\s\u00a0$€£¥₹]/g, '')
  if (s === '' || /[-−]/.test(s)) return null
  // "12,50" (a single comma followed by 1-2 digits, no dot) is a decimal comma.
  if (!s.includes('.') && /^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.')
  else s = s.replace(/,/g, '')
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s)
  if (!m || (m[1] === '' && !m[2])) return null
  const whole = m[1].replace(/^0+(?=\d)/, '')
  if (whole.length > 12) return null
  const frac = (m[2] ?? '').padEnd(3, '0')
  let cents = Number(whole || '0') * 100 + Number(frac.slice(0, 2))
  if (Number(frac[2]) >= 5) cents += 1
  return cents > MAX_CENTS ? null : cents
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

/**
 * Format to fit a space of about `maxChars` characters: exact with cents when it fits, then whole units,
 * then compact ("$1.2B"). Use for big headline numbers; pair with the exact figure in a title/aria-label.
 */
export function fmtFit(cents: number, currency = 'USD', maxChars = 12): string {
  const exact = fmt(cents, currency)
  if (exact.length <= maxChars) return exact
  const whole = fmt(cents, currency, true)
  if (whole.length <= maxChars) return whole
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100)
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

/**
 * Whole-number percentages for parts of a total that always add up to exactly 100
 * (largest-remainder method), so a split never shows 99% or 101%.
 */
export function exactPercents(values: number[]): number[] {
  const total = values.reduce((a, b) => a + Math.max(0, b), 0)
  if (total <= 0) return values.map(() => 0)
  const raw = values.map((v) => (Math.max(0, v) * 100) / total)
  const out = raw.map(Math.floor)
  let left = 100 - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || values[b.i] - values[a.i])
  for (const { i } of order) {
    if (left <= 0) break
    if (values[i] > 0) {
      out[i]++
      left--
    }
  }
  return out
}

export function pct(part: number, whole: number): number {
  if (whole <= 0) return 0
  return Math.round((part / whole) * 100)
}

export function uid(): string {
  return crypto.randomUUID()
}
