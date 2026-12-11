import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import type { AppData } from './types'
import { StoreContext, type Store, type Toast } from './store'
import { isVault, newSession, open, seal, WrongPinError, type Session, type Vault } from './lib/crypto'
import { defaultData, migrate } from './lib/data'
import { kvClear, kvGet, kvSet } from './lib/db'
import { clearMarketCache } from './lib/market'
import { weekKey } from './lib/weeks'
import { PinPad } from './components/PinPad'
import { Banner, Button, Confetti, Icon, cx } from './components/ui'
import { Onboarding } from './screens/Onboarding'
import { Home } from './screens/Home'
import { Bills } from './screens/Bills'
import { Goals } from './screens/Goals'
import { Invest } from './screens/Invest'
import { Settings } from './screens/Settings'
import { CheckInSheet } from './screens/CheckIn'

type Phase = 'loading' | 'welcome' | 'create' | 'confirm' | 'locked' | 'unlocked'
type Tab = 'home' | 'bills' | 'goals' | 'invest' | 'settings'

const LOCKOUT_KEY = 'runway.lockout'
const readLockout = (): { fails: number; until: number } => {
  try {
    return JSON.parse(localStorage.getItem(LOCKOUT_KEY) ?? '') as { fails: number; until: number }
  } catch {
    return { fails: 0, until: 0 }
  }
}

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading')
  const [vault, setVault] = useState<Vault | null>(null)
  const [data, setData] = useState<AppData | null>(null)
  const [firstPin, setFirstPin] = useState('')
  const [lockout, setLockout] = useState(readLockout)
  const [hidden, setHidden] = useState(false)
  const [tab, setTab] = useState<Tab>('home')
  const [toasts, setToasts] = useState<Toast[]>([])
  const [confetti, setConfetti] = useState(0)
  const [checkInWeek, setCheckInWeek] = useState<string | null>(null)

  const sessionRef = useRef<Session | null>(null)
  const dataRef = useRef<AppData | null>(null)
  const saveTimer = useRef<number | undefined>(undefined)
  const hiddenAt = useRef(0)
  const promptedRef = useRef(false)

  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()

  // Load the encrypted vault on start.
  useEffect(() => {
    kvGet<Vault>('vault')
      .then((v) => {
        if (v && isVault(v)) {
          setVault(v)
          setPhase('locked')
        } else setPhase('welcome')
      })
      .catch(() => setPhase('welcome'))
    navigator.storage?.persist?.().catch(() => undefined)
  }, [])

  const saveNow = useCallback(async () => {
    window.clearTimeout(saveTimer.current)
    saveTimer.current = undefined
    const s = sessionRef.current
    const d = dataRef.current
    if (!s || !d) return
    const v = await seal(s, d)
    await kvSet('vault', v)
    setVault(v)
  }, [])

  const update = useCallback(
    (fn: (d: AppData) => AppData) => {
      if (!dataRef.current) return
      const next = fn(dataRef.current)
      dataRef.current = next
      setData(next)
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => void saveNow(), 250)
    },
    [saveNow],
  )

  const lock = useCallback(() => {
    void saveNow().finally(() => {
      sessionRef.current = null
      dataRef.current = null
      setData(null)
      setCheckInWeek(null)
      setTab('home')
      setPhase('locked')
    })
  }, [saveNow])

  // Blur when hidden (app switcher) and auto-lock after the timeout.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now()
        setHidden(true)
        void saveNow()
      } else {
        setHidden(false)
        const mins = dataRef.current?.settings.autoLockMinutes ?? 1
        if (sessionRef.current && hiddenAt.current && Date.now() - hiddenAt.current >= mins * 60_000) lock()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', () => void saveNow())
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [lock, saveNow])

  // Prompt for this week's check-in once per unlock.
  useEffect(() => {
    if (phase !== 'unlocked' || !data?.onboardingComplete || promptedRef.current) return
    promptedRef.current = true
    const k = weekKey(new Date(), data.settings.weekStartsOn)
    if (!data.checkIns.some((c) => c.weekKey === k) && !data.skippedWeeks.includes(k)) setCheckInWeek(k)
  }, [phase, data])

  const toast = useCallback((message: string, undo?: () => void) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-2), { id, message, undo }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), undo ? 5000 : 3000)
  }, [])

  async function startSession(session: Session, d: AppData) {
    sessionRef.current = session
    dataRef.current = d
    setData(d)
    promptedRef.current = false
    setPhase('unlocked')
  }

  async function unlock(pin: string): Promise<string | null> {
    if (!vault) return 'No data found.'
    try {
      const { data: raw, session } = await open<unknown>(pin, vault)
      localStorage.removeItem(LOCKOUT_KEY)
      setLockout({ fails: 0, until: 0 })
      await startSession(session, migrate(raw))
      return null
    } catch (e) {
      if (!(e instanceof WrongPinError)) return 'Couldn’t open your data.'
      const fails = lockout.fails + 1
      const until = fails >= 5 ? Date.now() + 30_000 * 2 ** (fails - 5) : 0
      const next = { fails, until }
      localStorage.setItem(LOCKOUT_KEY, JSON.stringify(next))
      setLockout(next)
      return fails >= 3 ? `Wrong PIN (${fails} tries)` : 'Wrong PIN'
    }
  }

  const store: Store | null = useMemo(
    () =>
      data
        ? {
            data,
            update,
            lock,
            toast,
            celebrate: () => setConfetti((c) => c + 1),
            openCheckIn: (k) => setCheckInWeek(k ?? weekKey(new Date(), data.settings.weekStartsOn)),
            changePin: async (pin) => {
              const s = sessionRef.current
              if (!s) return
              sessionRef.current = await newSession(pin)
              await saveNow()
            },
            exportVault: async () => {
              await saveNow()
              return sessionRef.current && dataRef.current ? seal(sessionRef.current, dataRef.current) : null
            },
            replaceVault: async (v) => {
              if (!isVault(v)) return
              window.clearTimeout(saveTimer.current)
              await kvSet('vault', v)
              sessionRef.current = null
              dataRef.current = null
              setData(null)
              setVault(v)
              setPhase('locked')
            },
            wipe: async () => {
              window.clearTimeout(saveTimer.current)
              sessionRef.current = null
              dataRef.current = null
              await kvClear()
              clearMarketCache()
              localStorage.removeItem(LOCKOUT_KEY)
              setData(null)
              setVault(null)
              setTab('home')
              setPhase('welcome')
            },
          }
        : null,
    [data, update, lock, toast, saveNow],
  )

  async function forgotPin() {
    if (!window.confirm('Forgot your PIN? Your data is encrypted with it, so the only way back in is to erase everything and start fresh.')) return
    if (!window.confirm('Really erase all Runway data on this device? This cannot be undone.')) return
    await kvClear()
    clearMarketCache()
    localStorage.removeItem(LOCKOUT_KEY)
    setLockout({ fails: 0, until: 0 })
    setVault(null)
    setPhase('welcome')
  }

  const installHint = isIOS && !isStandalone() && (
    <div className="mx-auto max-w-xs text-xs text-zinc-500">
      Install: tap <Icon name="share" className="inline size-4 align-text-bottom" /> Share → <b>Add to Home Screen</b>, then open Runway from your Home Screen. (Its data is separate from this Safari tab.)
    </div>
  )

  let body: React.ReactNode
  if (phase === 'loading') body = <div className="min-h-[100dvh]" />
  else if (phase === 'welcome') body = <Welcome onStart={() => setPhase('create')} hint={installHint} />
  else if (phase === 'create')
    body = (
      <PinPad
        key="create"
        title="Create a PIN"
        subtitle="4–6 digits. It locks the app and encrypts your data on this device. There’s no way to recover it, so pick one you’ll remember."
        onSubmit={async (p) => {
          setFirstPin(p)
          setPhase('confirm')
          return null
        }}
      />
    )
  else if (phase === 'confirm')
    body = (
      <PinPad
        key="confirm"
        title="Confirm your PIN"
        length={firstPin.length}
        onSubmit={async (p) => {
          if (p !== firstPin) {
            setTimeout(() => setPhase('create'), 900)
            return 'PINs didn’t match, so let’s try again'
          }
          const session = await newSession(p)
          const d = defaultData()
          const v = await seal(session, d)
          await kvSet('vault', v)
          setVault(v)
          await startSession(session, d)
          return null
        }}
      />
    )
  else if (phase === 'locked')
    body = (
      <PinPad
        key="locked"
        title="Welcome back"
        subtitle="Enter your PIN to unlock Runway"
        length={vault?.pinLength}
        lockedUntil={lockout.until}
        onSubmit={unlock}
        footer={
          <div className="space-y-3">
            <button type="button" onClick={forgotPin} className="text-sm font-medium text-zinc-500 underline-offset-2 active:underline">
              Forgot PIN?
            </button>
            {installHint}
          </div>
        }
      />
    )
  else if (store && data) {
    const backupDue = data.onboardingComplete && data.checkIns.length >= 2 && (!data.settings.lastBackupAt || Date.now() - data.settings.lastBackupAt > 28 * 86400_000)
    body = (
      <StoreContext.Provider value={store}>
        {!data.onboardingComplete ? (
          <Onboarding />
        ) : (
          <>
            <main className="mx-auto max-w-lg px-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-[calc(env(safe-area-inset-top)+0.75rem)]">
              {tab === 'home' && backupDue && (
                <div className="mb-4">
                  <Banner>
                    💾 It’s been a while since your last backup.{' '}
                    <button type="button" className="font-semibold underline" onClick={() => setTab('settings')}>
                      Back up now
                    </button>
                  </Banner>
                </div>
              )}
              <div key={tab} className="page-in">
                {tab === 'home' && <Home />}
                {tab === 'bills' && <Bills />}
                {tab === 'goals' && <Goals />}
                {tab === 'invest' && <Invest />}
                {tab === 'settings' && <Settings />}
              </div>
            </main>
            <TabBar tab={tab} onChange={setTab} />
          </>
        )}
        <CheckInSheet weekKey={checkInWeek} onClose={() => setCheckInWeek(null)} />
      </StoreContext.Provider>
    )
  }

  return (
    <>
      <div className={cx('transition-[filter] duration-150', hidden && phase === 'unlocked' && 'blur-xl')}>{body}</div>
      {hidden && phase === 'unlocked' && <div className="fixed inset-0 z-[70] bg-zinc-50/80 dark:bg-zinc-950/80" />}
      <Confetti run={confetti} />
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast-in pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-zinc-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900">
            <span>{t.message}</span>
            {t.undo && (
              <button
                type="button"
                className="font-semibold text-emerald-400 dark:text-emerald-700"
                onClick={() => {
                  t.undo?.()
                  setToasts((x) => x.filter((y) => y.id !== t.id))
                }}
              >
                Undo
              </button>
            )}
          </div>
        ))}
        {needRefresh && (
          <div className="toast-in pointer-events-auto flex items-center gap-3 rounded-2xl bg-emerald-700 px-4 py-3 text-sm text-white shadow-lg">
            <span>A new version is available.</span>
            <Button variant="secondary" className="!min-h-8 !px-3 text-sm" onClick={() => void saveNow().then(() => updateServiceWorker(true))}>
              Refresh
            </Button>
          </div>
        )}
      </div>
    </>
  )
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'bills', label: 'Bills', icon: 'bills' },
  { id: 'goals', label: 'Goals', icon: 'goals' },
  { id: 'invest', label: 'Invest', icon: 'invest' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
]

function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-black/5 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-white/10 dark:bg-zinc-950/85" aria-label="Main">
      <ul className="mx-auto flex max-w-lg">
        {TABS.map((t) => (
          <li key={t.id} className="flex-1">
            <button
              type="button"
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => {
                onChange(t.id)
                window.scrollTo({ top: 0 })
              }}
              className={cx('tap flex w-full flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] font-medium', tab === t.id ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-500')}
            >
              <Icon name={t.icon} className="size-6" />
              {t.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function Welcome({ onStart, hint }: { onStart: () => void; hint: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-between bg-gradient-to-b from-emerald-50 to-zinc-50 px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+4rem)] dark:from-emerald-950/40 dark:to-zinc-950">
      <div>
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="size-20 rounded-[22px] shadow-xl shadow-emerald-700/20" />
        <h1 className="mt-6 text-4xl font-bold tracking-tight">Runway</h1>
        <p className="mt-2 text-lg text-zinc-600 dark:text-zinc-400">A weekly money check-in on your way to financial independence.</p>
        <ul className="mt-8 space-y-4">
          {[
            ['🔒', 'Private by design', 'Everything stays encrypted on this phone. No accounts, no bank logins, no servers.'],
            ['🗓️', 'Once a week', 'Tell it what you earned and it splits the money across bills, goals, savings and investing.'],
            ['📈', 'Invest with a plan', 'Simple, low-cost fund ideas matched to your style.'],
          ].map(([e, t, d]) => (
            <li key={t} className="flex gap-4">
              <span className="text-2xl">{e}</span>
              <span>
                <span className="block font-semibold">{t}</span>
                <span className="text-sm text-zinc-600 dark:text-zinc-400">{d}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-8 space-y-4 text-center">
        <Button className="w-full" onClick={onStart}>
          Get started
        </Button>
        {hint}
      </div>
    </div>
  )
}
