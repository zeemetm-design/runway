/** Weeks are identified by the local date (YYYY-MM-DD) of their first day. */

const pad = (n: number) => String(n).padStart(2, '0')

export function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function weekStart(d: Date, startsOn: 0 | 1): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diff = (out.getDay() - startsOn + 7) % 7
  out.setDate(out.getDate() - diff)
  return out
}

export function weekKey(d: Date, startsOn: 0 | 1): string {
  return toKey(weekStart(d, startsOn))
}

/**
 * Move a week key to the start day of a new week setting, keeping it the same real week.
 * Monday→Sunday shifts back one day (Mon 7th → Sun 6th); Sunday→Monday shifts forward one day.
 */
export function rekeyWeek(key: string, from: 0 | 1, to: 0 | 1): string {
  if (from === to) return key
  const d = parseKey(key)
  d.setDate(d.getDate() + (to === 0 ? -1 : 1))
  return toKey(d)
}

export function addWeeks(key: string, n: number): string {
  const d = parseKey(key)
  d.setDate(d.getDate() + n * 7)
  return toKey(d)
}

/** Whole weeks from a to b (b later => positive). DST-safe via rounding. */
export function weeksBetween(a: string, b: string): number {
  return Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / (7 * 86400000))
}

/** Weeks from startKey up to and including currentKey with no check-in and not skipped, newest first. */
export function missingWeeks(
  startKey: string,
  currentKey: string,
  done: Set<string>,
  skipped: Set<string>,
  max = 12,
): string[] {
  const out: string[] = []
  let k = currentKey
  let guard = 0
  while (k >= startKey && out.length < max && guard < 520) {
    if (!done.has(k) && !skipped.has(k)) out.push(k)
    k = addWeeks(k, -1)
    guard++
  }
  return out
}

/** Consecutive checked-in weeks ending at the current week (or last week if this week isn't done yet). */
export function streak(currentKey: string, done: Set<string>): number {
  let k = done.has(currentKey) ? currentKey : addWeeks(currentKey, -1)
  let n = 0
  while (done.has(k) && n < 1000) {
    n++
    k = addWeeks(k, -1)
  }
  return n
}

export function weekLabel(key: string): string {
  return `Week of ${parseKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
}

export function shortDate(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

/** Weeks remaining until a YYYY-MM-DD date (minimum 1). */
export function weeksUntil(dateKey: string, today: Date): number {
  const ms = parseKey(dateKey).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.max(1, Math.ceil(ms / (7 * 86400000)))
}
