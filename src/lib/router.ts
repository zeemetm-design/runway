import { useSyncExternalStore } from 'react'

/** Hash-based routing (#/invest/markets) so deep links work on any static host, including GitHub Pages. */

function current(): string {
  const h = window.location.hash.replace(/^#/, '')
  return h.startsWith('/') ? h : '/'
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

// Remember the last screen before the assistant so it can answer in context.
let prevPath = typeof window !== 'undefined' ? current() : '/'
let lastPath: string | null = null
if (typeof window !== 'undefined')
  window.addEventListener('hashchange', () => {
    const now = current()
    if (now !== prevPath) {
      lastPath = prevPath
      prevPath = now
    }
  })
export function previousRoute(): string | null {
  return lastPath
}

export function useRoute(): string {
  return useSyncExternalStore(subscribe, current, () => '/')
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const target = '#' + (to.startsWith('/') ? to : '/' + to)
  if (opts.replace) window.history.replaceState(null, '', target)
  else window.location.hash = target
  if (opts.replace) window.dispatchEvent(new HashChangeEvent('hashchange'))
  window.scrollTo({ top: 0 })
}

export function goBack(fallback = '/') {
  if (window.history.length > 1) window.history.back()
  else navigate(fallback, { replace: true })
}

/** Match "/invest/p/:id" against a path. Returns params or null. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean)
  const b = path.split('?')[0].split('/').filter(Boolean)
  if (a.length !== b.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i])
    else if (a[i] !== b[i]) return null
  }
  return params
}

/** Every screen, with a description. Used by navigation and by the assistant's navigate tool. */
export const ROUTES: { path: string; title: string; section: 'home' | 'budget' | 'invest' | 'plan' | 'assistant' | 'settings'; description: string }[] = [
  { path: '/', title: 'Home', section: 'home', description: 'Dashboard: net worth, this week’s budget split, FI progress, money checkup and market snapshot.' },
  { path: '/budget', title: 'Weekly budget', section: 'budget', description: 'Weekly income check-in, how it was split, catch-up for missed weeks and history.' },
  { path: '/budget/bills', title: 'Expenses', section: 'budget', description: 'Recurring fixed expenses (bills, insurance, food) with weekly and monthly totals. Add, edit or delete them any time.' },
  { path: '/budget/goals', title: 'Savings goals', section: 'budget', description: 'Goals like trips or purchases, with progress and weekly contributions.' },
  { path: '/invest', title: 'Portfolios', section: 'invest', description: 'Create and monitor real or simulated investment portfolios.' },
  { path: '/invest/markets', title: 'Markets', section: 'invest', description: 'Market dashboard: index ETFs, sectors, movers, crypto, news and watchlist.' },
  { path: '/invest/ideas', title: 'Investing ideas', section: 'invest', description: 'Suggested low-cost ETF mix for money set aside for investing, based on risk profile.' },
  { path: '/plan', title: 'Plan', section: 'plan', description: 'Financial independence center: FI progress, milestones and planning tools.' },
  { path: '/plan/fi', title: 'FI calculator', section: 'plan', description: 'Financial independence number, years to FI, coast FI and savings-rate table.' },
  { path: '/plan/networth', title: 'Net worth', section: 'plan', description: 'Track assets and debts and net worth over time.' },
  { path: '/plan/debt', title: 'Debt payoff', section: 'plan', description: 'Avalanche vs snowball debt payoff planner.' },
  { path: '/plan/savings', title: 'High-yield savings', section: 'plan', description: 'HYSA education, rates benchmark, interest calculator and savings accounts.' },
  { path: '/plan/retirement', title: 'Roth IRA & retirement', section: 'plan', description: 'Roth IRA rules, eligibility, contribution tracker and retirement projections.' },
  { path: '/plan/learn', title: 'Learn', section: 'plan', description: 'Library of beginner-friendly finance and investing lessons and glossary.' },
  { path: '/assistant', title: 'Assistant', section: 'assistant', description: 'AI financial education and app-help assistant.' },
  { path: '/settings', title: 'Settings', section: 'settings', description: 'Budget rules, API keys, security, backups and appearance.' },
]

export function routeTitle(path: string): string {
  const exact = ROUTES.find((r) => r.path === path)
  if (exact) return exact.title
  if (path.startsWith('/invest/p/')) return 'Portfolio'
  if (path.startsWith('/invest/stock/')) return decodeURIComponent(path.split('/')[3] ?? 'Stock')
  if (path.startsWith('/invest/crypto/')) return 'Crypto'
  if (path.startsWith('/plan/learn/')) return 'Lesson'
  return 'Runway'
}

export function sectionOf(path: string) {
  const seg = path.split('/')[1] ?? ''
  if (seg === 'budget' || seg === 'invest' || seg === 'plan' || seg === 'assistant' || seg === 'settings') return seg
  return 'home'
}
