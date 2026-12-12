import { Component, Suspense, lazy, useEffect, type ReactNode } from 'react'
import { useStore } from './store'
import { match, navigate, routeTitle, sectionOf, useRoute } from './lib/router'
import { Button, EmptyState, Icon, Skeleton, Tabs, cx } from './components/ui'
import { Dashboard } from './screens/Dashboard'
import { Home as WeeklyBudget } from './screens/Home'
import { Bills } from './screens/Bills'
import { Goals } from './screens/Goals'
import { Settings } from './screens/Settings'

const Portfolios = lazy(() => import('./screens/invest/Portfolios').then((m) => ({ default: m.Portfolios })))
const PortfolioDetail = lazy(() => import('./screens/invest/Portfolios').then((m) => ({ default: m.PortfolioDetail })))
const Markets = lazy(() => import('./screens/invest/Markets').then((m) => ({ default: m.Markets })))
const StockDetail = lazy(() => import('./screens/invest/Security').then((m) => ({ default: m.StockDetail })))
const CryptoDetail = lazy(() => import('./screens/invest/Security').then((m) => ({ default: m.CryptoDetail })))
const Ideas = lazy(() => import('./screens/invest/Ideas').then((m) => ({ default: m.Ideas })))
const PlanHub = lazy(() => import('./screens/plan/PlanHub').then((m) => ({ default: m.PlanHub })))
const FiCalculator = lazy(() => import('./screens/plan/Fi').then((m) => ({ default: m.FiCalculator })))
const NetWorth = lazy(() => import('./screens/plan/NetWorth').then((m) => ({ default: m.NetWorth })))
const DebtPlanner = lazy(() => import('./screens/plan/Debt').then((m) => ({ default: m.DebtPlanner })))
const Savings = lazy(() => import('./screens/plan/Savings').then((m) => ({ default: m.Savings })))
const Retirement = lazy(() => import('./screens/plan/Retirement').then((m) => ({ default: m.Retirement })))
const Learn = lazy(() => import('./screens/plan/Learn').then((m) => ({ default: m.Learn })))
const Lesson = lazy(() => import('./screens/plan/Learn').then((m) => ({ default: m.Lesson })))
const Assistant = lazy(() => import('./screens/Assistant').then((m) => ({ default: m.Assistant })))

type Section = ReturnType<typeof sectionOf>

const NAV: { id: Section; label: string; icon: string; to: string }[] = [
  { id: 'home', label: 'Home', icon: 'home', to: '/' },
  { id: 'budget', label: 'Budget', icon: 'wallet', to: '/budget' },
  { id: 'invest', label: 'Invest', icon: 'invest', to: '/invest' },
  { id: 'plan', label: 'Plan', icon: 'flag', to: '/plan' },
  { id: 'assistant', label: 'Assistant', icon: 'sparkle', to: '/assistant' },
]

const SUBNAV: Partial<Record<Section, { id: string; label: string }[]>> = {
  budget: [
    { id: '/budget', label: 'This week' },
    { id: '/budget/bills', label: 'Expenses' },
    { id: '/budget/goals', label: 'Goals' },
  ],
  invest: [
    { id: '/invest', label: 'Portfolios' },
    { id: '/invest/markets', label: 'Markets' },
    { id: '/invest/ideas', label: 'Ideas' },
  ],
  plan: [
    { id: '/plan', label: 'Overview' },
    { id: '/plan/fi', label: 'FI calculator' },
    { id: '/plan/networth', label: 'Net worth' },
    { id: '/plan/savings', label: 'Savings & HYSA' },
    { id: '/plan/retirement', label: 'Roth & retirement' },
    { id: '/plan/debt', label: 'Debt' },
    { id: '/plan/learn', label: 'Learn' },
  ],
}

function Screen({ path }: { path: string }) {
  let p: Record<string, string> | null
  switch (path) {
    case '/':
      return <Dashboard />
    case '/budget':
      return <WeeklyBudget />
    case '/budget/bills':
      return <Bills />
    case '/budget/goals':
      return <Goals />
    case '/invest':
      return <Portfolios />
    case '/invest/markets':
      return <Markets />
    case '/invest/ideas':
      return <Ideas />
    case '/plan':
      return <PlanHub />
    case '/plan/fi':
      return <FiCalculator />
    case '/plan/networth':
      return <NetWorth />
    case '/plan/debt':
      return <DebtPlanner />
    case '/plan/savings':
      return <Savings />
    case '/plan/retirement':
      return <Retirement />
    case '/plan/learn':
      return <Learn />
    case '/assistant':
      return <Assistant />
    case '/settings':
      return <Settings />
  }
  if ((p = match('/invest/p/:id', path))) return <PortfolioDetail id={p.id} />
  if ((p = match('/invest/stock/:symbol', path))) return <StockDetail symbol={p.symbol} />
  if ((p = match('/invest/crypto/:id', path))) return <CryptoDetail id={p.id} />
  if ((p = match('/plan/learn/:slug', path))) return <Lesson slug={p.slug} />
  return (
    <EmptyState icon="compass" title="Page not found" action={<Button onClick={() => navigate('/', { replace: true })}>Go home</Button>}>
      That link doesn’t match any screen in Runway.
    </EmptyState>
  )
}

export function Shell({ banner }: { banner?: ReactNode }) {
  const path = useRoute()
  const section = sectionOf(path)
  const { lock } = useStore()
  const sub = SUBNAV[section]
  const subActive = sub ? (sub.find((s) => s.id === path)?.id ?? sub.find((s) => s.id !== sub[0].id && path.startsWith(s.id + '/'))?.id ?? (path.startsWith('/invest/') ? '' : sub[0].id)) : ''
  const isChat = path === '/assistant'

  useEffect(() => {
    document.title = path === '/' ? 'Runway' : `${routeTitle(path)} · Runway`
  }, [path])

  return (
    <div className="lg:flex">
      {/* Desktop / tablet-landscape sidebar */}
      <aside className="sticky top-0 hidden h-[100dvh] w-60 shrink-0 flex-col border-r border-zinc-200/80 bg-white/60 px-3 py-5 backdrop-blur lg:flex dark:border-zinc-800 dark:bg-zinc-950/60">
        <button type="button" onClick={() => navigate('/')} className="mb-6 flex items-center gap-2.5 px-2 text-left">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="size-8 rounded-[9px]" />
          <span className="text-lg font-semibold tracking-tight">Runway</span>
        </button>
        <nav aria-label="Main" className="flex-1 space-y-0.5">
          {[...NAV, { id: 'settings' as Section, label: 'Settings', icon: 'settings', to: '/settings' }].map((n) => (
            <div key={n.id}>
              <button
                type="button"
                aria-current={section === n.id ? 'page' : undefined}
                onClick={() => navigate(n.to)}
                className={cx(
                  'tap flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium transition',
                  section === n.id ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900',
                )}
              >
                <Icon name={n.icon} className="size-5" />
                {n.label}
              </button>
              {section === n.id && SUBNAV[n.id] && (
                <ul className="mb-1 ml-6 mt-0.5 space-y-0.5 border-l border-zinc-200 pl-3 dark:border-zinc-800">
                  {SUBNAV[n.id]!.map((s) => (
                    <li key={s.id}>
                      <button type="button" onClick={() => navigate(s.id)} aria-current={subActive === s.id ? 'page' : undefined} className={cx('tap w-full rounded-lg px-2 py-1.5 text-left text-sm', subActive === s.id ? 'font-semibold text-zinc-900 dark:text-white' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200')}>
                        {s.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </nav>
        <div className="space-y-2 px-1">
          <p className="px-2 text-[11px] leading-snug text-zinc-500">Encrypted on this device. No bank logins, no servers.</p>
          <Button variant="outline" size="sm" className="w-full" onClick={lock}>
            <Icon name="lock" className="size-4" /> Lock
          </Button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <main
          className={cx(
            'mx-auto px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] sm:px-6 lg:px-10 lg:pt-8',
            isChat ? 'max-w-3xl pb-[calc(env(safe-area-inset-bottom)+4.5rem)] lg:pb-6' : 'max-w-5xl pb-[calc(env(safe-area-inset-bottom)+6rem)] lg:pb-12',
          )}
        >
          {path === "/" && banner}
          {sub && subActive !== '' && (
            <div className="lg:hidden">
              <Tabs items={sub} active={subActive} onSelect={(id) => navigate(id)} />
            </div>
          )}
          <div key={path} className={cx('page-in', (section === 'budget' || section === 'settings') && 'max-w-3xl')}>
            <ScreenBoundary>
              <Suspense fallback={<ScreenLoading />}>
                <Screen path={path} />
              </Suspense>
            </ScreenBoundary>
          </div>
        </main>
      </div>

      {/* Phone / tablet-portrait bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-black/5 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden dark:border-white/10 dark:bg-zinc-950/85" aria-label="Main">
        <ul className="mx-auto flex max-w-xl">
          {NAV.map((t) => (
            <li key={t.id} className="flex-1">
              <button
                type="button"
                aria-current={section === t.id ? 'page' : undefined}
                onClick={() => navigate(t.to)}
                className={cx('tap flex w-full flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] font-medium', section === t.id ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-500')}
              >
                <Icon name={t.icon} className="size-6" />
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

function ScreenLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

/** Catches render errors (or a failed chunk load after an update) so one screen can't blank the app. */
class ScreenBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    const chunk = /dynamically imported module|Failed to fetch|Loading chunk/i.test(this.state.error.message)
    return (
      <EmptyState
        icon="alert"
        title={chunk ? 'This screen needs a refresh' : 'Something went wrong on this screen'}
        action={<Button onClick={() => (chunk ? window.location.reload() : this.setState({ error: null }))}>{chunk ? 'Reload' : 'Try again'}</Button>}
      >
        {chunk ? 'Runway was updated or you’re offline. Reload to get the latest version.' : 'Your data is safe. Try again, or go to another screen.'}
      </EmptyState>
    )
  }
}
